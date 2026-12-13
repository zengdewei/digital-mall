/**
 * 自动交付服务：卡密分配 / 固定文本 / 文件 / 供应商交付 / 人工交付。
 * 所有交付内容都关联订单，敏感内容 AES-GCM 加密落库，读取时按权限解密。
 */
import { and, eq, sql } from 'drizzle-orm';
import { deliveryLogs, deliveries, inventory, orderItems, orders, products, procurements, type Procurement } from '@digital-mall/database';
import { genBizNo, genId, randomCode, type DeliveryType, ERROR_CODES } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db, type Executor } from '../lib/db';
import { encrypt, decrypt } from '../lib/crypto';
import { notifyUser } from '../lib/notify';
import { progressOrderAfterDelivery } from './order.service';
import { getQueue } from '@digital-mall/queue-sdk';

async function logDelivery(deliveryId: string, action: string, message: string, operatorName?: string, detail?: Record<string, unknown>): Promise<void> {
  await db().insert(deliveryLogs).values({
    id: genId('dlog'),
    deliveryId,
    level: 'info',
    action,
    message,
    detail: detail ?? null,
    operatorName: operatorName ?? null,
    createdAt: new Date(),
  });
}

async function insertDelivery(values: typeof deliveries.$inferInsert): Promise<typeof deliveries.$inferSelect> {
  await db().insert(deliveries).values(values);
  const [row] = await db().select().from(deliveries).where(eq(deliveries.id, values.id));
  return row!;
}

async function markItemDelivered(orderItemId: string): Promise<void> {
  await db().update(orderItems).set({ deliveryStatus: 'delivered' }).where(eq(orderItems.id, orderItemId));
}

/** 本地交付队列入口 */
export function enqueueLocalDelivery(orderId: string, orderItemId: string): Promise<string> {
  return getQueue().enqueue('local_delivery', { orderId, orderItemId });
}

export async function runLocalDelivery(orderId: string, orderItemId: string): Promise<void> {
  const [item] = await db().select().from(orderItems).where(eq(orderItems.id, orderItemId));
  if (!item || item.deliveryStatus === 'delivered') return;
  const [product] = await db().select().from(products).where(eq(products.id, item.productId));
  if (!product) return;
  const quantity = item.quantity;
  let delivery: typeof deliveries.$inferSelect | null = null;

  if (product.deliveryType === 'card') {
    const codes = await allocateCards(item.productId, item.skuId, quantity, orderId);
    const content = codes.map((c) => c.code).join('\n');
    delivery = await insertDelivery({
      id: genId('dlv'),
      deliveryNo: genBizNo('DLV'),
      orderId,
      orderItemId,
      type: 'card',
      status: 'delivered',
      contentEncrypted: encrypt(content),
      supplierId: null,
      supplierOrderNo: null,
      method: 'auto',
      deliveredAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  } else if (product.deliveryType === 'text') {
    const config = (product.deliveryConfig ?? {}) as { template?: string };
    const template = config.template ?? '账号：{account}\n密码：{password}';
    const content = template
      .replaceAll('{account}', `user_${randomCode(8).toLowerCase()}@mailbox.auto`)
      .replaceAll('{password}', randomCode(12))
      .replaceAll('{date}', new Date().toISOString().slice(0, 10));
    delivery = await insertDelivery({
      id: genId('dlv'),
      deliveryNo: genBizNo('DLV'),
      orderId,
      orderItemId,
      type: 'text',
      status: 'delivered',
      contentEncrypted: encrypt(content),
      method: 'auto',
      deliveredAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  } else if (product.deliveryType === 'file') {
    const config = (product.deliveryConfig ?? {}) as { fileUrl?: string; fileName?: string; expireHours?: number };
    delivery = await insertDelivery({
      id: genId('dlv'),
      deliveryNo: genBizNo('DLV'),
      orderId,
      orderItemId,
      type: 'file',
      status: 'delivered',
      fileUrl: config.fileUrl ?? null,
      fileName: config.fileName ?? 'download.zip',
      downloadExpireAt: new Date(Date.now() + (config.expireHours ?? 72) * 3600_000),
      method: 'auto',
      deliveredAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  if (delivery) {
    await markItemDelivered(orderItemId);
    await logDelivery(delivery.id, 'auto_delivered', `自动交付完成（${product.deliveryType}）`);
    const [order] = await db().select().from(orders).where(eq(orders.id, orderId));
    if (order) {
      await notifyUser(order.userId, 'delivery', '商品已自动发货', `订单 ${order.orderNo} 的「${item.productName}」已自动交付，请到订单详情查看。`, orderId);
    }
    await progressOrderAfterDelivery(orderId);
  }
}

/** 从卡密库存池分配卡密（事务内行锁防并发重复分配） */
async function allocateCards(productId: string, skuId: string | null, quantity: number, orderId: string): Promise<{ code: string; id: string }[]> {
  return db().transaction(async (tx) => {
    const conditions = [eq(inventory.productId, productId), eq(inventory.status, 'available')];
    if (skuId) conditions.push(eq(inventory.skuId, skuId));
    const rows = await tx
      .select()
      .from(inventory)
      .where(and(...conditions))
      .limit(quantity)
      .for('update', { skipLocked: true });
    if (rows.length < quantity) {
      throw new ApiError(ERROR_CODES.CARD_STOCK_INSUFFICIENT, '卡密库存不足，请联系客服');
    }
    const out: { code: string; id: string }[] = [];
    for (const row of rows) {
      await tx
        .update(inventory)
        .set({ status: 'sold', orderId, usedAt: new Date() })
        .where(eq(inventory.id, row.id));
      out.push({ code: row.code, id: row.id });
    }
    // 同步商品库存计数
    await tx
      .update(products)
      .set({ stockTotal: sql`GREATEST(0, ${products.stockTotal} - ${quantity})`, updatedAt: new Date() })
      .where(eq(products.id, productId));
    return out;
  });
}

/** 供应商交付内容落地为交付记录 */
export async function createDeliveryFromSupplier(procurement: Procurement, content: { type: string; content?: string; fileUrl?: string; fileName?: string; expireAt?: string }): Promise<void> {
  const type: DeliveryType = content.type === 'card' ? 'card' : content.type === 'file' ? 'file' : 'text';
  await db().transaction(async (tx) => {
    await tx.insert(deliveries).values({
      id: genId('dlv'),
      deliveryNo: genBizNo('DLV'),
      orderId: procurement.orderId,
      orderItemId: procurement.orderItemId,
      type,
      status: 'delivered',
      contentEncrypted: content.content ? encrypt(content.content) : null,
      fileUrl: content.fileUrl ?? null,
      fileName: content.fileName ?? null,
      downloadExpireAt: content.expireAt ? new Date(content.expireAt) : null,
      supplierId: procurement.supplierId,
      supplierOrderNo: procurement.supplierOrderNo,
      procurementId: procurement.id,
      method: 'auto',
      deliveredAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await tx.update(orderItems).set({ deliveryStatus: 'delivered' }).where(eq(orderItems.id, procurement.orderItemId));
  });
  const [order] = await db().select().from(orders).where(eq(orders.id, procurement.orderId));
  const [item] = await db().select().from(orderItems).where(eq(orderItems.id, procurement.orderItemId));
  if (order) {
    await notifyUser(order.userId, 'delivery', '商品已自动发货', `订单 ${order.orderNo} 的「${item?.productName ?? '商品'}」已由供应商交付完成。`, order.id);
  }
}

/** 用户查看交付内容（校验归属 + 解密） */
export async function getOrderDeliveriesForUser(orderId: string, userId: string) {
  const [order] = await db().select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
  const rows = await db().select().from(deliveries).where(eq(deliveries.orderId, orderId)).orderBy(deliveries.createdAt);
  return rows.map((r) => ({
    id: r.id,
    deliveryNo: r.deliveryNo,
    type: r.type,
    status: r.status,
    content: r.contentEncrypted ? decrypt(r.contentEncrypted) : null,
    fileUrl: r.fileUrl,
    fileName: r.fileName,
    downloadExpireAt: r.downloadExpireAt,
    deliveredAt: r.deliveredAt,
    createdAt: r.createdAt,
  }));
}

/** 管理后台交付列表（内容脱敏显示） */
export async function listDeliveries(opts: { page: number; pageSize: number; orderId?: string; status?: string }) {
  const conditions = [];
  if (opts.orderId) conditions.push(eq(deliveries.orderId, opts.orderId));
  if (opts.status) conditions.push(eq(deliveries.status, opts.status as never));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db()
    .select()
    .from(deliveries)
    .where(where)
    .orderBy(sql`${deliveries.createdAt} DESC`)
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(deliveries).where(where);
  return { items: rows, total: Number(cnt?.c ?? 0), page: opts.page, pageSize: opts.pageSize };
}

export async function getDeliveryDetail(deliveryId: string) {
  const [row] = await db().select().from(deliveries).where(eq(deliveries.id, deliveryId));
  if (!row) throw new ApiError(ERROR_CODES.DELIVERY_NOT_FOUND);
  const logs = await db().select().from(deliveryLogs).where(eq(deliveryLogs.deliveryId, deliveryId)).orderBy(deliveryLogs.createdAt);
  return { ...row, content: row.contentEncrypted ? decrypt(row.contentEncrypted) : null, logs };
}

/** 人工交付：管理员手动填写交付内容 */
export async function manualDeliver(admin: { id: string; username: string }, input: { orderId: string; orderItemId: string; type: DeliveryType; content: string; fileName?: string }): Promise<void> {
  const [order] = await db().select().from(orders).where(eq(orders.id, input.orderId));
  if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
  const [item] = await db().select().from(orderItems).where(and(eq(orderItems.id, input.orderItemId), eq(orderItems.orderId, input.orderId)));
  if (!item) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND, '订单明细不存在');
  const delivery = await insertDelivery({
    id: genId('dlv'),
    deliveryNo: genBizNo('DLV'),
    orderId: input.orderId,
    orderItemId: input.orderItemId,
    type: input.type,
    status: 'delivered',
    contentEncrypted: encrypt(input.content),
    fileName: input.fileName ?? null,
    method: 'manual',
    operatorAdminId: admin.id,
    operatorName: admin.username,
    deliveredAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await markItemDelivered(input.orderItemId);
  await logDelivery(delivery.id, 'manual_delivered', `管理员 ${admin.username} 手动交付`, admin.username);
  await notifyUser(order.userId, 'delivery', '商品已发货', `订单 ${order.orderNo} 的「${item.productName}」已完成交付，请到订单详情查看。`, order.id);
  await progressOrderAfterDelivery(input.orderId);
}

/** 重新交付：供应商交付重新拉取 / 卡密追加分配 / 内容替换 */
export async function redeliver(deliveryId: string, admin: { id: string; username: string }, newContent?: string): Promise<void> {
  const [delivery] = await db().select().from(deliveries).where(eq(deliveries.id, deliveryId));
  if (!delivery) throw new ApiError(ERROR_CODES.DELIVERY_NOT_FOUND);
  if (newContent) {
    await db()
      .update(deliveries)
      .set({ contentEncrypted: encrypt(newContent), status: 'delivered', deliveredAt: new Date(), updatedAt: new Date() })
      .where(eq(deliveries.id, deliveryId));
    await logDelivery(deliveryId, 'manual_redeliver', `管理员 ${admin.username} 更新交付内容`, admin.username);
    return;
  }
  if (delivery.procurementId) {
    // 供应商交付：重新拉取
    const [procurement] = await db().select().from(procurements).where(eq(procurements.id, delivery.procurementId));
    if (procurement?.supplierOrderNo) {
      const { getSupplierAdapter } = await import('../lib/adapter');
      const { adapter } = await getSupplierAdapter(procurement.supplierId!);
      const result = await adapter.getDelivery(procurement.supplierOrderNo);
      if (result.ok && result.data) {
        await db()
          .update(deliveries)
          .set({ contentEncrypted: result.data.content ? encrypt(result.data.content) : null, status: 'delivered', deliveredAt: new Date(), updatedAt: new Date() })
          .where(eq(deliveries.id, deliveryId));
        await logDelivery(deliveryId, 'supplier_redeliver', `管理员 ${admin.username} 重新拉取供应商交付内容`, admin.username);
        return;
      }
      throw new ApiError(ERROR_CODES.DELIVERY_FAILED, `重新获取交付内容失败: ${result.message}`);
    }
  }
  if (delivery.type === 'card') {
    const [item] = await db().select().from(orderItems).where(eq(orderItems.id, delivery.orderItemId));
    if (item) {
      const codes = await allocateCards(item.productId, item.skuId, item.quantity, delivery.orderId);
      await db()
        .update(deliveries)
        .set({ contentEncrypted: encrypt(codes.map((c) => c.code).join('\n')), status: 'delivered', deliveredAt: new Date(), updatedAt: new Date() })
        .where(eq(deliveries.id, deliveryId));
      await logDelivery(deliveryId, 'card_redeliver', `管理员 ${admin.username} 重新分配卡密`, admin.username);
      return;
    }
  }
  throw new ApiError(ERROR_CODES.DELIVERY_FAILED, '无法自动重新交付，请手动填写交付内容');
}

export { logDelivery };
export type { Executor };
