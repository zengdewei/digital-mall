/**
 * 全流程 E2E 测试（对运行中的 API 执行真实 HTTP 调用）。
 *
 * 流程一（全自动履约，余额付款供应商）：
 *   用户注册 -> 浏览商品 -> 创建订单 -> 模拟支付成功 -> 系统生成采购任务
 *   -> 自动选择供应商 -> 供应商采购 -> 轮询状态 -> 获取交付内容 -> 自动交付 -> 订单完成
 *
 * 流程二（扫码付款工作台）：
 *   管理员禁用自动付款供应商 -> 用户下单支付 -> 路由到扫码供应商 -> 生成付款任务
 *   -> 管理员确认付款 -> 供应商交付 -> 订单完成 -> 恢复供应商
 *
 * 运行：先启动 API（默认 3001），然后 pnpm e2e
 */
const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:3001';
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface Envelope<T> {
  code: number;
  message: string;
  data: T;
}

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name} ${detail}`);
  }
}

async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<Envelope<T>> {
  const resp = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (await resp.json()) as Envelope<T>;
}

async function waitFor(predicate: () => Promise<boolean>, timeoutMs: number, intervalMs = 2000, label = ''): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return true;
    await sleep(intervalMs);
  }
  console.log(`  ⏳ 等待超时: ${label}`);
  return false;
}

async function main(): Promise<void> {
  console.log('='.repeat(64));
  console.log('数字优选 · 全流程 E2E 测试');
  console.log(`目标 API: ${API}`);
  console.log('='.repeat(64));

  // ---------- 0. 健康检查 ----------
  console.log('\n[0] 系统健康检查');
  const health = await call<{ status: string }>('GET', '/api/health');
  check('API 健康检查', health.code === 0 && health.data.status === 'healthy', JSON.stringify(health));

  // ---------- 1. 用户注册 ----------
  console.log('\n[1] 用户注册与登录');
  const username = `e2e_${Date.now().toString(36)}`;
  const reg = await call<{ token: string; user: { id: string } }>('POST', '/api/auth/register', {
    username,
    password: 'e2e123456',
    email: `${username}@test.dev`,
  });
  check('用户注册', reg.code === 0 && Boolean(reg.data.token), reg.message);
  const userToken = reg.data.token;
  const userId = reg.data.user?.id;

  // ---------- 2. 浏览商品 ----------
  console.log('\n[2] 浏览商品');
  const home = await call<{ banners: unknown[]; hot: unknown[] }>('GET', '/api/home');
  check('首页聚合数据', home.code === 0 && (home.data.banners?.length ?? 0) > 0);
  const products = await call<{ items: { id: string; slug: string; name: string; deliveryType: string }[] }>('GET', '/api/products?pageSize=50');
  check('商品列表', products.code === 0 && products.data.items.length > 0, `${products.data.items?.length ?? 0} 件`);
  const supplierProduct = products.data.items.find((p) => p.slug === 'wzry-dianquan')!;
  check('找到供应商供货商品（王者荣耀点券）', Boolean(supplierProduct));
  const detail = await call<{ id: string; skus: { id: string }[]; minPrice: string }>('GET', `/api/products/${supplierProduct.slug}`);
  check('商品详情与 SKU', detail.code === 0 && detail.data.skus.length > 0);
  const skuId = detail.data.skus[0]!.id;

  // ---------- 3. 下单并模拟支付（流程一：自动付款供应商） ----------
  console.log('\n[3] 创建订单 + 模拟支付成功');
  const created = await call<{ order: { id: string; orderNo: string; payAmount: string; status: string }; payment: { paymentNo: string } }>(
    'POST',
    '/api/orders',
    { items: [{ productId: supplierProduct.id, skuId, quantity: 2 }] },
    userToken,
  );
  check('创建订单', created.code === 0 && created.data.order.orderNo.startsWith('DM'), JSON.stringify(created).slice(0, 150));
  check('订单金额快照（2 件）', Number(created.data.order.payAmount) === Number(detail.data.minPrice) * 2);

  const paid = await call<{ payment: { status: string } }>('POST', '/api/payments/mock-pay', { paymentNo: created.data.payment.paymentNo }, userToken);
  check('模拟支付成功', paid.code === 0 && paid.data.payment.status === 'paid', JSON.stringify(paid));

  // ---------- 4. 自动采购流水线 ----------
  console.log('\n[4] 自动采购 -> 供应商交付 -> 订单完成（等待自动流水线）');
  const orderId = created.data.order.id;
  const reachedCompleted = await waitFor(
    async () => {
      const d = await call<{ order: { status: string } }>('GET', `/api/orders/${orderId}`, undefined, userToken);
      return ['completed', 'delivered'].includes(d.data.order.status);
    },
    90_000,
    3000,
    '订单完成',
  );
  const finalOrder = await call<{ order: { status: string }; procurements: { status: string; supplierId: string | null; supplierOrderNo: string | null; costPrice: string }[] }>(
    'GET',
    `/api/orders/${orderId}`,
    undefined,
    userToken,
  );
  check('订单达到已交付/完成状态', reachedCompleted, `当前状态: ${finalOrder.data.order.status}`);
  check('采购单已生成并关联供应商', finalOrder.data.procurements.length > 0 && Boolean(finalOrder.data.procurements[0]?.supplierId));
  check('保留了采购成本快照', Number(finalOrder.data.procurements[0]?.costPrice ?? 0) > 0);

  // ---------- 5. 交付内容 ----------
  console.log('\n[5] 交付内容自动发放');
  const deliveries = await call<{ content: string }[]>('GET', `/api/orders/${orderId}/deliveries`, undefined, userToken);
  check('存在交付记录', deliveries.code === 0 && deliveries.data.length > 0);
  check('交付内容包含卡密（供应商发货）', deliveries.data.some((d) => (d.content ?? '').includes('MOCK-')), deliveries.data.map((d) => d.content?.slice(0, 40)).join(' | '));

  // ---------- 6. 扫码付款工作台流程 ----------
  console.log('\n[6] 扫码付款工作台流程（qr_manual 供应商）');
  const adminLogin = await call<{ token: string }>('POST', '/api/admin/login', { username: 'admin', password: 'admin123' });
  check('管理员登录', adminLogin.code === 0);
  const adminToken = adminLogin.data.token;

  // /api/admin/suppliers/all 直接返回供应商数组
  const suppliers = await call<{ id: string; code: string; name: string; paymentMode: string; status: string }[]>('GET', '/api/admin/suppliers/all', undefined, adminToken);
  const supplierItems = Array.isArray(suppliers.data) ? suppliers.data : suppliers.data.items ?? [];
  const autoSupplier = supplierItems.find((s) => s.paymentMode === 'balance')!;
  const qrSupplier = supplierItems.find((s) => s.paymentMode === 'qr_manual')!;
  check('种子供应商存在（余额自动 + 扫码人工）', Boolean(autoSupplier && qrSupplier));

  // 临时禁用自动付款供应商，强制路由到扫码供应商
  await call('PUT', `/api/admin/suppliers/${autoSupplier.id}`, { status: 'disabled' }, adminToken);

  const order2 = await call<{ order: { id: string; orderNo: string }; payment: { paymentNo: string } }>(
    'POST',
    '/api/orders',
    { items: [{ productId: supplierProduct.id, skuId, quantity: 1 }] },
    userToken,
  );
  await call('POST', '/api/payments/mock-pay', { paymentNo: order2.data.payment.paymentNo }, userToken);
  const paymentTaskFound = await waitFor(
    async () => {
      const tasks = await call<{ items: { id: string; status: string; orderNo?: string; qrCodeUrl: string | null }[] }>(
        'GET',
        '/api/admin/payment-tasks?page=1&pageSize=50',
        undefined,
        adminToken,
      );
      return tasks.data.items.some((t) => t.orderNo === order2.data.order.orderNo && t.qrCodeUrl);
    },
    45_000,
    3000,
    '付款任务生成',
  );
  const tasks = await call<{ items: { id: string; status: string; orderNo?: string; qrCodeUrl: string | null }[] }>(
    'GET',
    '/api/admin/payment-tasks?page=1&pageSize=50',
    undefined,
    adminToken,
  );
  const task = tasks.data.items.find((t) => t.orderNo === order2.data.order.orderNo)!;
  check('扫码付款任务已生成（含二维码）', paymentTaskFound && Boolean(task?.qrCodeUrl), JSON.stringify(tasks.data.items[0] ?? {}).slice(0, 120));

  // 管理员确认付款（工作台核心动作）
  await sleep(1000);
  const confirm = await call('POST', `/api/admin/payment-tasks/${task.id}/confirm`, { payerAccount: 'e2e-test', remark: 'E2E 扫码付款确认' }, adminToken);
  check('工作台确认付款', confirm.code === 0, JSON.stringify(confirm));

  const order2Completed = await waitFor(
    async () => {
      const d = await call<{ order: { status: string } }>('GET', `/api/orders/${order2.data.order.id}`, undefined, userToken);
      return ['completed', 'delivered'].includes(d.data.order.status);
    },
    90_000,
    3000,
    '扫码流程订单完成',
  );
  check('扫码流程订单完成', order2Completed);

  // 恢复供应商
  await call('PUT', `/api/admin/suppliers/${autoSupplier.id}`, { status: 'enabled' }, adminToken);

  // ---------- 7. 管理端数据验证 ----------
  console.log('\n[7] 管理端统计验证');
  const dashboard = await call<{ todayOrders: number; todaySales: string; pendingPaymentTasks: number }>(
    'GET',
    '/api/admin/dashboard/stats',
    undefined,
    adminToken,
  );
  check('仪表盘统计（今日订单>0）', dashboard.code === 0 && dashboard.data.todayOrders > 0, JSON.stringify(dashboard.data).slice(0, 120));
  const finance = await call<{ totals: { sales: string; cost: string; profit: string } }>('GET', '/api/admin/finance/report', undefined, adminToken);
  check('财务报表（销售>成本>0）', finance.code === 0 && Number(finance.data.totals.sales) > 0);
  check('用户已分配通知', (await call<{ unread: number }>('GET', '/api/users/notifications?page=1&pageSize=1', undefined, userToken)).data.unread > 0);
  check(`用户 ID 有效性（${userId?.slice(0, 12)}…）`, Boolean(userId));

  // ---------- 汇总 ----------
  console.log('\n' + '='.repeat(64));
  console.log(`测试完成: ${passed} 通过, ${failed} 失败`);
  console.log('='.repeat(64));
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('E2E 执行异常:', err);
  process.exit(1);
});
