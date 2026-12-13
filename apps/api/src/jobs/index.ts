/**
 * 后台任务注册：队列 worker + 定时调度。
 * - procurement 队列：采购任务执行/轮询
 * - local_delivery 队列：卡密/文本/文件本地交付
 * - scheduler：订单超时/支付过期/自动完成/定时同步/任务兜底扫描/供应商日限额重置
 */
import { getQueue, scheduler } from '@digital-mall/queue-sdk';
import { createLogger } from '../lib/logger';
import { runProcurementJob, rescanStuckTasks, resetSupplierDailyAmount } from '../services/procurement.service';
import { runLocalDelivery } from '../services/delivery.service';
import { cancelExpiredOrders, autoCompleteDeliveredOrders } from '../services/order.service';
import { expireStalePayments } from '../services/payment.service';
import { scheduledSync } from '../services/sync.service';

const log = createLogger('jobs');

let started = false;

export interface BackgroundJobsOptions {
  /**
   * 是否启动进程内定时器。
   * - 自托管/开发：true（默认），由 NodeScheduler 的 setInterval 驱动
   * - Cloudflare Workers：false，改为由 Cron Triggers 调 runScheduledJobs()
   */
  startScheduler?: boolean;
}

export function registerBackgroundJobs(opts: BackgroundJobsOptions = {}): void {
  if (started) return;
  started = true;
  const queue = getQueue();

  queue.consume('procurement', async (payload) => {
    await runProcurementJob(payload as { taskId: string; action: 'execute' | 'poll' });
  });

  queue.consume('local_delivery', async (payload) => {
    const { orderId, orderItemId } = payload as { orderId: string; orderItemId: string };
    try {
      await runLocalDelivery(orderId, orderItemId);
    } catch (err) {
      log.error('本地交付失败', orderId, orderItemId, err instanceof Error ? err.message : err);
    }
  });

  scheduler.registerCron('orders-timeout', '*/5 * * * *', async () => {
    const n = await cancelExpiredOrders();
    if (n > 0) log.info(`超时订单自动取消 ${n} 笔`);
  });

  scheduler.registerCron('payments-expire', '*/5 * * * *', async () => {
    await expireStalePayments();
  });

  scheduler.registerCron('orders-complete', '*/5 * * * *', async () => {
    await autoCompleteDeliveredOrders();
  });

  scheduler.registerCron('supplier-sync', '*/5 * * * *', async () => {
    await scheduledSync();
  });

  scheduler.registerCron('procurements-rescan', '*/1 * * * *', async () => {
    const n = await rescanStuckTasks();
    if (n > 0) log.info(`兜底重新入队采购任务 ${n} 个`);
  });

  scheduler.registerCron('suppliers-daily-reset', '0 0 * * *', async () => {
    await resetSupplierDailyAmount();
  });

  if (opts.startScheduler !== false) scheduler.start();
  log.info(`后台任务已启动（queue=${queue.driverId}, inProcessScheduler=${opts.startScheduler !== false}）`);
}

/** 兼容原调用：默认启用进程内调度 */
export function startBackgroundJobs(opts?: BackgroundJobsOptions): void {
  registerBackgroundJobs(opts);
}

/**
 * Cloudflare Cron Triggers 入口：执行当前时间命中的定时任务。
 * Workers 无常驻进程，必须由 Worker 的 scheduled() 事件驱动。
 */
export async function runScheduledJobs(now: Date = new Date()): Promise<string[]> {
  return scheduler.runMatching(now);
}
