/**
 * 自动采购流水线（系统核心状态机）。
 *
 * 流程：订单支付 -> 为每个订单明细创建采购单+任务入队 ->
 *   路由供应商 -> 实时价格/库存 -> 创建供应商采购 ->
 *   （余额/接口付款：直接进入处理中；扫码付款：生成付款任务等人工确认）->
 *   轮询采购状态 -> 供应商交付 -> 获取交付内容 -> 交付服务发货 -> 订单完成。
 * 失败：自动重试，超过次数自动切换供应商，最终失败进入 purchase_failed 人工处理。
 */
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import {
  orderItems,
  orders,
  procurementLogs,
  procurementPayments,
  procurementTasks,
  procurements,
  suppliers,
  supplierProductMappings,
  supplierPriceLogs,
  type Procurement,
  type ProcurementTask,
} from '@digital-mall/database';
import {
  genBizNo,
  genId,
  money,
  mulMoney,
  addMoney,
  type ProcurementStatus,
  type ProcurementTaskStatus,
  type PaymentTaskStatus,
  ERROR_CODES,
} from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db, type Executor } from '../lib/db';
import { getQueue, getCache } from '@digital-mall/queue-sdk';
import { getSupplierAdapter } from '../lib/adapter';
import { chooseSupplier, type RouteCandidate } from './route.service';
import { createDeliveryFromSupplier } from './delivery.service';
import { progressOrderAfterDelivery } from './order.service';
import { notifyUser } from '../lib/notify';
import { getSettings } from '../lib/settings';

const QUEUE = 'procurement';

interface TaskJobPayload {
  taskId: string;
  action: 'execute' | 'poll';
}

export function enqueueProcurementTask(taskId: string, action: 'execute' | 'poll', delayMs = 0): Promise<string> {
  return getQueue().enqueue(QUEUE, { taskId, action } satisfies TaskJobPayload, { delayMs, attempts: 1 });
}

/** 订单支付成功后入口：为供应商交付明细创建采购任务，本地交付明细直接发货 */
export async function onOrderPaid(orderId: string): Promise<void> {
  const items = await db().select().from(orderItems).where(eq(orderItems.orderId, orderId));
  let needProcurement = false;
  for (const item of items) {
    if (item.deliveryType === 'supplier') {
      needProcurement = true;
      const procurement = await createProcurementForItem(orderId, item);
      await enqueueProcurementTask(procurement.taskId, 'execute');
    } else {
      // 本地交付（卡密/文本/文件）直接发货，延迟由队列串行化
      await getQueue().enqueue('local_delivery', { orderId, orderItemId: item.id });
    }
  }
  if (needProcurement) {
    await db().transaction(async (tx) => {
      const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
      if (order && order.status === 'paid') {
        await tx
          .update(orders)
          .set({ status: 'pending_purchase', updatedAt: new Date() })
          .where(eq(orders.id, orderId));
      }
    });
  }
}

export async function createProcurementForItem(orderId: string, item: typeof orderItems.$inferSelect): Promise<{ procurement: Procurement; taskId: string }> {
  const procurementNo = genBizNo('PR');
  const procurement: Procurement = {
    id: genId('prc'),
    procurementNo,
    orderId,
    orderItemId: item.id,
    productId: item.productId,
    supplierId: null,
    supplierOrderNo: null,
    status: 'pending',
    costPrice: '0',
    quantity: item.quantity,
    snapshot: {
      orderNo: (await db().select({ no: orders.orderNo }).from(orders).where(eq(orders.id, orderId)))[0]?.no ?? null,
      productName: item.productName,
      skuName: item.skuName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
    },
    failReason: null,
    attempts: 0,
    deliveredAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const taskId = genId('ptask');
  await db().transaction(async (tx) => {
    await tx.insert(procurements).values(procurement);
    await tx.insert(procurementTasks).values({
      id: taskId,
      procurementId: procurement.id,
      status: 'queued',
      attempts: 0,
      maxRetries: 3,
      nextRunAt: null,
      lastError: null,
      startedAt: null,
      finishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
  await logProcurement(null, procurement.id, orderId, 'info', 'task_created', `采购任务创建 ${procurementNo}`);
  return { procurement, taskId };
}

async function logProcurement(
  taskId: string | null,
  procurementId: string | null,
  orderId: string | null,
  level: string,
  action: string,
  message: string,
  detail?: Record<string, unknown>,
): Promise<void> {
  await db().insert(procurementLogs).values({
    id: genId('plog'),
    taskId,
    procurementId,
    orderId,
    level,
    action,
    message,
    detail: detail ?? null,
    createdAt: new Date(),
  });
}

async function updateTask(taskId: string, patch: Partial<typeof procurementTasks.$inferInsert>, exec?: Executor): Promise<void> {
  const target = exec ?? db();
  await target
    .update(procurementTasks)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(procurementTasks.id, taskId));
}

async function updateProcurement(procurementId: string, patch: Partial<typeof procurements.$inferInsert>, exec?: Executor): Promise<void> {
  const target = exec ?? db();
  await target
    .update(procurements)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(procurements.id, procurementId));
}

// ---------------- 任务执行 ----------------
export async function runProcurementJob(payload: TaskJobPayload): Promise<void> {
  if (payload.action === 'execute') await executeProcurementTask(payload.taskId);
  else await pollProcurementTask(payload.taskId);
}

/** 执行采购任务：路由供应商 -> 创建供应商采购单 -> 处理付款/轮询 */
export async function executeProcurementTask(taskId: string): Promise<void> {
  const [task] = await db().select().from(procurementTasks).where(eq(procurementTasks.id, taskId));
  if (!task || ['succeeded', 'cancelled'].includes(task.status)) return;
  const [procurement] = await db().select().from(procurements).where(eq(procurements.id, task.procurementId));
  if (!procurement) return;

  await updateTask(taskId, { status: 'running', attempts: task.attempts + 1, startedAt: task.startedAt ?? new Date() });
  await updateProcurement(procurement.id, { attempts: procurement.attempts + 1 });

  const [item] = await db().select().from(orderItems).where(eq(orderItems.id, procurement.orderItemId));
  if (!item) {
    await failProcurement(taskId, procurement.id, '订单明细不存在');
    return;
  }

  try {
    const candidate = await chooseSupplier({
      productId: item.productId,
      skuId: item.skuId,
      quantity: item.quantity,
      excludeSupplierIds: procurement.supplierId ? [procurement.supplierId] : [],
    });
    await executeWithCandidate(task, procurement, item, candidate);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logProcurement(taskId, procurement.id, procurement.orderId, 'error', 'route_failed', `供应商路由失败: ${message}`);
    await retryOrFail(taskId, procurement.id, message);
  }
}

async function executeWithCandidate(task: ProcurementTask, procurement: Procurement, item: typeof orderItems.$inferSelect, candidate: RouteCandidate): Promise<void> {
  const { adapter, supplier } = await getSupplierAdapter(candidate.supplierId);
  await logProcurement(task.id, procurement.id, procurement.orderId, 'info', 'supplier_selected', `路由供应商「${supplier.name}」，成本 ${candidate.costPrice}，评分 ${candidate.score.toFixed(1)}`);

  // 实时价格同步（具备价格同步能力时）
  let unitCost = candidate.costPrice;
  const priceResult = await adapter.getPrice(candidate.supplierProductId);
  if (priceResult.ok && priceResult.data?.price) {
    const livePrice = money(priceResult.data.price);
    if (livePrice !== candidate.costPrice) {
      await db().insert(supplierPriceLogs).values({
        id: genId('spl'),
        supplierId: candidate.supplierId,
        supplierProductId: candidate.supplierProductId,
        oldPrice: candidate.costPrice,
        newPrice: livePrice,
        oldStock: candidate.supplierStock,
        newStock: candidate.supplierStock,
        source: 'order',
        createdAt: new Date(),
      });
      await db()
        .update(supplierProductMappings)
        .set({ costPrice: livePrice, updatedAt: new Date() })
        .where(eq(supplierProductMappings.id, candidate.mappingId));
      unitCost = livePrice;
      await logProcurement(task.id, procurement.id, procurement.orderId, 'info', 'price_updated', `供应商实时价格 ${candidate.costPrice} -> ${livePrice}`);
    }
  }

  const purchase = await adapter.createPurchase({
    procurementNo: procurement.procurementNo,
    supplierProductId: candidate.supplierProductId,
    supplierSkuId: candidate.supplierSkuId,
    quantity: item.quantity,
    unitPrice: unitCost,
    remark: `商城订单 ${procurement.procurementNo}`,
  });

  if (!purchase.ok || !purchase.data) {
    const message = `供应商采购失败: ${purchase.message}`;
    await logProcurement(task.id, procurement.id, procurement.orderId, 'error', 'purchase_failed', message, { raw: purchase.raw ?? null });
    await bumpSupplierFailure(candidate.supplierId, message);
    await retryOrFail(task.id, procurement.id, message, candidate.supplierId);
    return;
  }

  const supplierOrderNo = purchase.data.supplierOrderNo;
  const costPrice = mulMoney(purchase.data.amount, item.quantity);

  // 更新采购单归属供应商
  await db().transaction(async (tx) => {
    await tx
      .update(procurements)
      .set({
        supplierId: candidate.supplierId,
        supplierOrderNo,
        costPrice,
        status: purchase.data!.payment ? 'awaiting_payment' : 'purchasing',
        updatedAt: new Date(),
      })
      .where(eq(procurements.id, procurement.id));
    await tx
      .update(orderItems)
      .set({ costPrice, supplierId: candidate.supplierId, supplierName: supplier.name })
      .where(eq(orderItems.id, item.id));
    await tx
      .update(supplierProductMappings)
      .set({ supplierStock: sql`GREATEST(0, ${supplierProductMappings.supplierStock} - ${item.quantity})`, updatedAt: new Date() })
      .where(eq(supplierProductMappings.id, candidate.mappingId));
  });
  await bumpSupplierUsage(candidate.supplierId, costPrice);

  if (purchase.data.payment) {
    // 需要人工付款（扫码工作台）
    const pay = purchase.data.payment;
    const paymentTaskNo = genBizNo('PT');
    await db().insert(procurementPayments).values({
      id: genId('ppay'),
      paymentNo: paymentTaskNo,
      procurementId: procurement.id,
      orderId: procurement.orderId,
      supplierId: candidate.supplierId,
      amount: purchase.data.amount,
      currency: 'CNY',
      qrCodeUrl: pay.qrCodeUrl ?? null,
      qrContent: pay.qrContent ?? null,
      payPageUrl: pay.payPageUrl ?? null,
      status: 'awaiting_payment',
      expireAt: pay.expireAt ? new Date(pay.expireAt) : new Date(Date.now() + 15 * 60_000),
      paidAt: null,
      payerAccount: null,
      evidenceUrl: null,
      operatorAdminId: null,
      operatorName: null,
      remark: `采购单 ${procurement.procurementNo}`,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await updateTask(task.id, { status: 'waiting_payment', lastError: null });
    await logProcurement(task.id, procurement.id, procurement.orderId, 'warn', 'payment_required', `供应商「${supplier.name}」需要人工付款 ${purchase.data.amount} 元，付款任务 ${paymentTaskNo} 已生成`);
    const [order] = await db().select().from(orders).where(eq(orders.id, procurement.orderId));
    if (order) {
      await notifyUser(order.userId, 'procurement', '订单正在采购', `订单 ${order.orderNo} 已进入自动采购流程，供应商确认付款后即自动发货。`, order.id);
    }
    return;
  }

  // 自动付款（余额/接口）：进入轮询
  await updateTask(task.id, { status: 'polling', lastError: null });
  await logProcurement(task.id, procurement.id, procurement.orderId, 'info', 'purchase_created', `供应商采购单 ${supplierOrderNo} 创建成功，成本 ${costPrice} 元，自动付款完成`);
  const { pollIntervalMs } = await getSettings<{ pollIntervalMs?: number }>('procurement');
  await enqueueProcurementTask(task.id, 'poll', pollIntervalMs ?? 5000);
}

/** 轮询供应商采购状态 -> 交付 */
export async function pollProcurementTask(taskId: string, pollCount = 0): Promise<void> {
  const [task] = await db().select().from(procurementTasks).where(eq(procurementTasks.id, taskId));
  if (!task || !['polling'].includes(task.status)) return;
  const [procurement] = await db().select().from(procurements).where(eq(procurements.id, task.procurementId));
  if (!procurement || !procurement.supplierId || !procurement.supplierOrderNo) return;

  const { adapter, supplier } = await getSupplierAdapter(procurement.supplierId);
  const statusResult = await adapter.getPurchaseStatus(procurement.supplierOrderNo);
  if (!statusResult.ok) {
    await logProcurement(taskId, procurement.id, procurement.orderId, 'error', 'status_query_failed', `供应商订单状态查询失败: ${statusResult.message}`);
    if (pollCount >= 20) {
      await retryOrFail(taskId, procurement.id, `状态查询持续失败: ${statusResult.message}`, procurement.supplierId);
      return;
    }
    await schedulePoll(taskId, pollCount + 1);
    return;
  }

  const status = statusResult.data!.status;
  switch (status) {
    case 'delivered': {
      const deliveryResult = await adapter.getDelivery(procurement.supplierOrderNo);
      if (!deliveryResult.ok || !deliveryResult.data) {
        if (pollCount >= 15) {
          await failProcurement(taskId, procurement.id, `获取交付内容失败: ${deliveryResult.message}`);
        } else {
          await logProcurement(taskId, procurement.id, procurement.orderId, 'warn', 'delivery_pending', `交付内容未就绪: ${deliveryResult.message}`);
          await schedulePoll(taskId, pollCount + 1);
        }
        return;
      }
      await db().transaction(async (tx) => {
        await tx
          .update(procurements)
          .set({ status: 'delivered', deliveredAt: new Date(), updatedAt: new Date() })
          .where(eq(procurements.id, procurement.id));
        await tx
          .update(procurementTasks)
          .set({ status: 'succeeded', finishedAt: new Date(), lastError: null, updatedAt: new Date() })
          .where(eq(procurementTasks.id, taskId));
      });
      await bumpSupplierSuccess(procurement.supplierId);
      await logProcurement(taskId, procurement.id, procurement.orderId, 'info', 'supplier_delivered', `供应商「${supplier.name}」已交付，正在执行自动发货`);
      await createDeliveryFromSupplier(procurement, deliveryResult.data);
      await progressOrderAfterDelivery(procurement.orderId);
      return;
    }
    case 'failed': {
      const message = `供应商采购失败（供应商侧返回 failed）`;
      await logProcurement(taskId, procurement.id, procurement.orderId, 'error', 'supplier_failed', message);
      await bumpSupplierFailure(procurement.supplierId, message);
      await retryOrFail(taskId, procurement.id, message, procurement.supplierId);
      return;
    }
    default: {
      // created / paid / processing / unknown -> 继续轮询
      if (pollCount >= 60) {
        await failProcurement(taskId, procurement.id, '供应商处理超时（轮询超过上限）');
        return;
      }
      await schedulePoll(taskId, pollCount + 1);
    }
  }
}

async function schedulePoll(taskId: string, pollCount: number): Promise<void> {
  const { pollIntervalMs } = await getSettings<{ pollIntervalMs?: number }>('procurement');
  await getCache().set(`poll_count:${taskId}`, pollCount, 3600);
  await enqueueProcurementTask(taskId, 'poll', pollIntervalMs ?? 5000);
}

/** 重试或最终失败：自动切换供应商 */
async function retryOrFail(taskId: string, procurementId: string, reason: string, failedSupplierId?: string): Promise<void> {
  const [task] = await db().select().from(procurementTasks).where(eq(procurementTasks.id, taskId));
  const [procurement] = await db().select().from(procurements).where(eq(procurements.id, procurementId));
  if (!task || !procurement) return;
  const { maxRetries } = await getSettings<{ maxRetries?: number }>('procurement');
  const maxAttempts = maxRetries ?? task.maxRetries ?? 3;

  if (task.attempts < maxAttempts) {
    const exclude: string[] = [];
    if (failedSupplierId) exclude.push(failedSupplierId);
    else if (procurement.supplierId) exclude.push(procurement.supplierId);
    await updateTask(taskId, { status: 'queued', lastError: reason });
    await updateProcurement(procurementId, { status: 'pending', supplierId: exclude[0] === procurement.supplierId ? null : procurement.supplierId, failReason: reason });
    await logProcurement(taskId, procurementId, procurement.orderId, 'warn', 'retry', `第 ${task.attempts} 次失败，准备重试（已排除供应商: ${exclude.join(', ') || '无'}）: ${reason}`);
    await enqueueProcurementTask(taskId, 'execute', 3000);
    return;
  }

  await failProcurement(taskId, procurementId, `重试次数用尽: ${reason}`);
}

/** 最终失败：采购单/任务置失败，订单进入 purchase_failed */
export async function failProcurement(taskId: string, procurementId: string, reason: string): Promise<void> {
  await db().transaction(async (tx) => {
    await tx
      .update(procurementTasks)
      .set({ status: 'failed', lastError: reason, finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(procurementTasks.id, taskId));
    await tx
      .update(procurements)
      .set({ status: 'failed', failReason: reason, updatedAt: new Date() })
      .where(eq(procurements.id, procurementId));
    const [procurement] = await tx.select().from(procurements).where(eq(procurements.id, procurementId));
    if (procurement) {
      const [order] = await tx.select().from(orders).where(eq(orders.id, procurement.orderId));
      if (order && !['completed', 'delivered', 'refunded', 'cancelled', 'refund_pending'].includes(order.status)) {
        await tx
          .update(orders)
          .set({ status: 'purchase_failed', updatedAt: new Date() })
          .where(eq(orders.id, order.id));
        await notifyUser(order.userId, 'procurement', '采购异常', `订单 ${order.orderNo} 自动采购失败（${reason}），客服将尽快为您处理或安排退款。`, order.id);
      }
    }
  });
  await logProcurement(taskId, procurementId, null, 'error', 'procurement_failed', `采购最终失败: ${reason}`);
}

// ---------------- 付款任务（扫码工作台） ----------------
export async function confirmPaymentTask(paymentTaskId: string, admin: { id: string; username: string }, evidence?: { evidenceUrl?: string; payerAccount?: string; remark?: string }): Promise<void> {
  const [task] = await db().select().from(procurementPayments).where(eq(procurementPayments.id, paymentTaskId));
  if (!task) throw new ApiError(ERROR_CODES.PAYMENT_TASK_INVALID);
  if (['paid'].includes(task.status)) return;
  const [procurement] = await db().select().from(procurements).where(eq(procurements.id, task.procurementId));
  if (!procurement) throw new ApiError(ERROR_CODES.PROCUREMENT_INVALID);

  await db().transaction(async (tx) => {
    await tx
      .update(procurementPayments)
      .set({
        status: 'paid',
        paidAt: new Date(),
        evidenceUrl: evidence?.evidenceUrl ?? task.evidenceUrl,
        payerAccount: evidence?.payerAccount ?? task.payerAccount,
        remark: evidence?.remark ?? task.remark,
        operatorAdminId: admin.id,
        operatorName: admin.username,
        updatedAt: new Date(),
      })
      .where(eq(procurementPayments.id, paymentTaskId));
    await tx
      .update(procurements)
      .set({ status: 'purchasing', updatedAt: new Date() })
      .where(eq(procurements.id, procurement.id));
    await tx
      .update(procurementTasks)
      .set({ status: 'polling', updatedAt: new Date() })
      .where(and(eq(procurementTasks.procurementId, procurement.id), inArray(procurementTasks.status, ['waiting_payment', 'queued', 'running'])));
  });
  await logProcurement(null, procurement.id, procurement.orderId, 'info', 'payment_confirmed', `付款任务 ${task.paymentNo} 已由 ${admin.username} 确认付款`);

  // 通知供应商侧付款已到账（mock 适配器；真实供应商通过轮询感知收款）
  const { adapter } = await getSupplierAdapter(task.supplierId);
  if (procurement.supplierOrderNo && typeof (adapter as unknown as { simulatePaymentReceived?: unknown }).simulatePaymentReceived === 'function') {
    await (adapter as unknown as { simulatePaymentReceived: (no: string) => Promise<unknown> }).simulatePaymentReceived(procurement.supplierOrderNo);
  }
  if (procurement.supplierOrderNo) {
    await enqueueProcurementTask((await db().select().from(procurementTasks).where(eq(procurementTasks.procurementId, procurement.id)))[0]?.id ?? '', 'poll', 1000);
  }
}

/** 重新获取二维码 */
export async function refreshPaymentQr(paymentTaskId: string): Promise<void> {
  const [task] = await db().select().from(procurementPayments).where(eq(procurementPayments.id, paymentTaskId));
  if (!task) throw new ApiError(ERROR_CODES.PAYMENT_TASK_INVALID);
  if (task.status === 'paid') throw new ApiError(ERROR_CODES.PAYMENT_TASK_INVALID, '付款任务已完成');
  const [procurement] = await db().select().from(procurements).where(eq(procurements.id, task.procurementId));
  if (!procurement?.supplierId || !procurement.supplierOrderNo) throw new ApiError(ERROR_CODES.PROCUREMENT_INVALID);
  const { adapter } = await getSupplierAdapter(procurement.supplierId);
  const qrContent = `mocksupplier://pay/${procurement.supplierOrderNo}/${task.amount}?t=${Date.now()}`;
  const { generateQrSvg } = await import('@digital-mall/providers/qr');
  await generateQrSvg(qrContent); // 预生成确保编码正确
  await db()
    .update(procurementPayments)
    .set({
      qrContent,
      qrCodeUrl: `/api/assets/qr.svg?data=${encodeURIComponent(qrContent)}`,
      status: 'awaiting_payment',
      expireAt: new Date(Date.now() + 15 * 60_000),
      updatedAt: new Date(),
    })
    .where(eq(procurementPayments.id, paymentTaskId));
  await logProcurement(null, procurement.id, procurement.orderId, 'info', 'qr_refreshed', `付款任务 ${task.paymentNo} 二维码已刷新`);
}

/** 上传付款凭证（提交待复核） */
export async function submitPaymentEvidence(paymentTaskId: string, admin: { id: string; username: string }, evidence: { evidenceUrl: string; payerAccount?: string; remark?: string }): Promise<void> {
  const [task] = await db().select().from(procurementPayments).where(eq(procurementPayments.id, paymentTaskId));
  if (!task) throw new ApiError(ERROR_CODES.PAYMENT_TASK_INVALID);
  if (task.status === 'paid') throw new ApiError(ERROR_CODES.PAYMENT_TASK_INVALID, '付款任务已完成');
  await db()
    .update(procurementPayments)
    .set({
      status: 'payment_submitted',
      evidenceUrl: evidence.evidenceUrl,
      payerAccount: evidence.payerAccount ?? task.payerAccount,
      remark: evidence.remark ?? task.remark,
      operatorAdminId: admin.id,
      operatorName: admin.username,
      updatedAt: new Date(),
    })
    .where(eq(procurementPayments.id, paymentTaskId));
  await logProcurement(null, task.procurementId, task.orderId, 'info', 'evidence_submitted', `付款任务 ${task.paymentNo} 凭证已由 ${admin.username} 提交`);
}

// ---------------- 供应商统计 ----------------
async function bumpSupplierSuccess(supplierId: string): Promise<void> {
  await db().transaction(async (tx) => {
    const [s] = await tx.select().from(suppliers).where(eq(suppliers.id, supplierId));
    if (!s) return;
    const total = s.totalPurchases + 1;
    const success = total - s.failedPurchases;
    await tx
      .update(suppliers)
      .set({
        totalPurchases: total,
        successRate: success / total,
        avgDeliverySeconds: s.avgDeliverySeconds > 0 ? Math.round(s.avgDeliverySeconds * 0.8 + 3 * 0.2) : 3,
        updatedAt: new Date(),
      })
      .where(eq(suppliers.id, supplierId));
  });
}

async function bumpSupplierFailure(supplierId: string, message: string): Promise<void> {
  await db().transaction(async (tx) => {
    const [s] = await tx.select().from(suppliers).where(eq(suppliers.id, supplierId));
    if (!s) return;
    const total = s.totalPurchases + 1;
    const failed = s.failedPurchases + 1;
    await tx
      .update(suppliers)
      .set({
        totalPurchases: total,
        failedPurchases: failed,
        successRate: (total - failed) / total,
        lastErrorAt: new Date(),
        lastErrorText: message.slice(0, 500),
        updatedAt: new Date(),
      })
      .where(eq(suppliers.id, supplierId));
  });
}

async function bumpSupplierUsage(supplierId: string, amount: string): Promise<void> {
  await db()
    .update(suppliers)
    .set({ todayPurchaseAmount: addMoney((await db().select({ a: suppliers.todayPurchaseAmount }).from(suppliers).where(eq(suppliers.id, supplierId)))[0]?.a ?? '0', amount), updatedAt: new Date() })
    .where(eq(suppliers.id, supplierId));
}

/** 每日重置供应商当日采购额（定时任务） */
export async function resetSupplierDailyAmount(): Promise<void> {
  await db().update(suppliers).set({ todayPurchaseAmount: '0' });
}

/** 兜底扫描：排队/轮询任务重新入队（进程重启或队列丢失时恢复） */
export async function rescanStuckTasks(): Promise<number> {
  const rows = await db()
    .select()
    .from(procurementTasks)
    .where(inArray(procurementTasks.status, ['queued', 'polling']));
  let n = 0;
  for (const task of rows) {
    if (task.nextRunAt && task.nextRunAt > new Date()) continue;
    const action = task.status === 'queued' ? 'execute' : 'poll';
    await enqueueProcurementTask(task.id, action, 500);
    await db()
      .update(procurementTasks)
      .set({ nextRunAt: new Date(Date.now() + 30_000), updatedAt: new Date() })
      .where(eq(procurementTasks.id, task.id));
    n++;
  }
  return n;
}

/** 手动重试（后台） */
export async function retryProcurement(procurementId: string): Promise<void> {
  const [procurement] = await db().select().from(procurements).where(eq(procurements.id, procurementId));
  if (!procurement) throw new ApiError(ERROR_CODES.PROCUREMENT_INVALID);
  const [task] = await db().select().from(procurementTasks).where(eq(procurementTasks.procurementId, procurementId));
  if (!task) throw new ApiError(ERROR_CODES.PROCUREMENT_INVALID);
  await db().transaction(async (tx) => {
    await tx
      .update(procurementTasks)
      .set({ status: 'queued', attempts: 0, lastError: null, finishedAt: null, updatedAt: new Date() })
      .where(eq(procurementTasks.id, task.id));
    await tx
      .update(procurements)
      .set({ status: 'pending', failReason: null, attempts: 0, updatedAt: new Date() })
      .where(eq(procurements.id, procurementId));
    const [order] = await tx.select().from(orders).where(eq(orders.id, procurement.orderId));
    if (order && ['purchase_failed'].includes(order.status)) {
      await tx.update(orders).set({ status: 'pending_purchase', updatedAt: new Date() }).where(eq(orders.id, order.id));
    }
  });
  await logProcurement(task.id, procurementId, procurement.orderId, 'info', 'manual_retry', '管理员手动重试采购');
  await enqueueProcurementTask(task.id, 'execute', 500);
}

/** 手动标记供应商已到货/完成采购（人工采购兜底） */
export async function markProcurementDeliveredManually(procurementId: string, admin: { id: string; username: string }): Promise<void> {
  const [procurement] = await db().select().from(procurements).where(eq(procurements.id, procurementId));
  if (!procurement) throw new ApiError(ERROR_CODES.PROCUREMENT_INVALID);
  await db().transaction(async (tx) => {
    await tx.update(procurements).set({ status: 'delivered', deliveredAt: new Date(), updatedAt: new Date() }).where(eq(procurements.id, procurementId));
    await tx
      .update(procurementTasks)
      .set({ status: 'succeeded', finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(procurementTasks.procurementId, procurementId));
  });
  await logProcurement(null, procurementId, procurement.orderId, 'info', 'manual_delivered', `管理员 ${admin.username} 手动标记采购完成`);
  await progressOrderAfterDelivery(procurement.orderId);
}

export async function getProcurementLogs(procurementId: string) {
  return db().select().from(procurementLogs).where(eq(procurementLogs.procurementId, procurementId)).orderBy(procurementLogs.createdAt);
}

export type { ProcurementStatus, ProcurementTaskStatus, PaymentTaskStatus };
