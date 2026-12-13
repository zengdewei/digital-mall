/** 订单详情：状态跟踪 / 采购进度 / 交付内容查看复制 / 取消 / 退款 / 工单 */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ORDER_STATUS_LABELS, formatMoney, PAYMENT_TASK_STATUS_LABELS, PROCUREMENT_STATUS_LABELS } from '@digital-mall/shared';
import { useOrder, useOrderDeliveries, useMarkNotifications } from '../../api/hooks';
import { apiPost, apiErrorMessage } from '../../api/client';
import { Badge, Button, Empty, Loading, Modal, Toast } from '../../components/ui';
import { StatusBadge } from './Orders';

export default function OrderDetail(): JSX.Element {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, refetch } = useOrder(id);
  const { data: deliveries } = useOrderDeliveries(data && ['delivered', 'completed'].includes(data.order.status) ? id : undefined);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [ticketOpen, setTicketOpen] = useState(false);
  const [ticketContent, setTicketContent] = useState('');
  const [copied, setCopied] = useState('');

  if (isLoading) return <Loading />;
  if (!data) return <Empty text="订单不存在" icon="📦" />;

  const { order, items, procurements } = data;

  const notify = (msg: string, type: 'success' | 'error' = 'success'): void => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2200);
  };

  const onCancel = async (): Promise<void> => {
    try {
      await apiPost(`/api/orders/${order.id}/cancel`, { reason: '用户取消' });
      notify('订单已取消');
      void refetch();
    } catch (err) {
      notify(apiErrorMessage(err), 'error');
    }
  };

  const onRefund = async (): Promise<void> => {
    try {
      await apiPost(`/api/orders/${order.id}/refund`, { reason: refundReason || '申请退款' });
      setRefundOpen(false);
      notify('退款申请已提交');
      void refetch();
    } catch (err) {
      notify(apiErrorMessage(err), 'error');
    }
  };

  const onTicket = async (): Promise<void> => {
    try {
      const t = await apiPost<{ id: string }>(`/api/orders/${order.id}/ticket`, {
        title: `订单 ${order.orderNo} 售后`,
        content: ticketContent,
        type: 'order',
      });
      setTicketOpen(false);
      notify('工单已提交');
      navigate(`/user/tickets/${t.id}`);
    } catch (err) {
      notify(apiErrorMessage(err), 'error');
    }
  };

  const copy = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast.msg} type={toast.type} />}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">订单详情</h1>
        <StatusBadge status={order.status} />
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-card">
        <div className="grid gap-2 text-sm md:grid-cols-2">
          <div className="text-slate-500">
            订单号：<span className="text-slate-700">{order.orderNo}</span>
          </div>
          <div className="text-slate-500">
            下单时间：<span className="text-slate-700">{new Date(order.createdAt).toLocaleString()}</span>
          </div>
          {order.paidAt && (
            <div className="text-slate-500">
              支付时间：<span className="text-slate-700">{new Date(order.paidAt).toLocaleString()}</span>
            </div>
          )}
          {order.completedAt && (
            <div className="text-slate-500">
              完成时间：<span className="text-slate-700">{new Date(order.completedAt).toLocaleString()}</span>
            </div>
          )}
        </div>

        {/* 自动采购进度 */}
        {procurements.length > 0 && (
          <div className="mt-4 rounded-xl bg-slate-50 p-3">
            <div className="mb-2 text-xs font-medium text-slate-500">自动采购进度</div>
            {procurements.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-1 text-xs">
                <span className="text-slate-500">
                  {p.procurementNo} {p.supplierName ? `· 供应商「${p.supplierName}」` : ''}
                </span>
                <Badge color={p.status === 'delivered' ? 'green' : p.status === 'failed' ? 'red' : 'blue'}>{PROCUREMENT_STATUS_LABELS[p.status as keyof typeof PROCUREMENT_STATUS_LABELS] ?? p.status}</Badge>
              </div>
            ))}
            <div className="mt-1 text-[11px] text-slate-400">系统正在自动完成供应商采购与交付，无需人工等待</div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {order.status === 'pending_payment' && (
            <>
              <Link to={`/pay/${order.orderNo}`}>
                <Button>立即支付 {formatMoney(order.payAmount)}</Button>
              </Link>
              <Button variant="outline" onClick={() => void onCancel()}>
                取消订单
              </Button>
            </>
          )}
          {['paid', 'pending_purchase', 'purchasing', 'purchase_failed', 'delivered', 'completed', 'disputed'].includes(order.status) && (
            <Button variant="outline" onClick={() => setRefundOpen(true)}>
              申请退款
            </Button>
          )}
          <Button variant="ghost" onClick={() => setTicketOpen(true)}>
            提交售后工单
          </Button>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-card">
        <h2 className="mb-3 text-base font-semibold text-slate-700">商品明细</h2>
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-3 border-b border-slate-50 py-2 last:border-0">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm text-slate-700">{item.productName}</div>
              {item.skuName && <div className="text-xs text-slate-400">{item.skuName}</div>}
            </div>
            <div className="text-xs text-slate-400">× {item.quantity}</div>
            <div className="w-20 text-right text-sm">{formatMoney(item.subtotal)}</div>
            <Badge color={item.deliveryStatus === 'delivered' ? 'green' : item.deliveryStatus === 'failed' ? 'red' : 'slate'}>
              {item.deliveryStatus === 'delivered' ? '已交付' : item.deliveryStatus === 'failed' ? '交付失败' : '待交付'}
            </Badge>
          </div>
        ))}
        <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
          <div className="flex justify-between text-slate-500">
            <span>商品总额</span>
            <span>{formatMoney(order.totalAmount)}</span>
          </div>
          {Number(order.discountAmount) > 0 && (
            <div className="flex justify-between text-slate-500">
              <span>优惠抵扣</span>
              <span>-{formatMoney(order.discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-bold">
            <span>实付金额</span>
            <span className="text-rose-600">{formatMoney(order.payAmount)}</span>
          </div>
        </div>
      </div>

      {/* 交付内容 */}
      {(deliveries?.length ?? 0) > 0 && (
        <div className="rounded-2xl bg-white p-5 shadow-card">
          <h2 className="mb-3 text-base font-semibold text-slate-700">交付内容</h2>
          {deliveries!.map((d) => (
            <div key={d.id} className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">
                  {d.type === 'card' ? '卡密' : d.type === 'text' ? '账号/文本' : '文件下载'}
                  <span className="ml-2 text-xs text-slate-400">{d.deliveryNo}</span>
                </span>
                <span className="text-xs text-slate-400">{d.deliveredAt ? new Date(d.deliveredAt).toLocaleString() : ''}</span>
              </div>
              {d.content && (
                <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-sm leading-6 text-slate-700">{d.content}</pre>
              )}
              {d.content && (
                <Button size="sm" variant="outline" className="mt-2" onClick={() => void copy(d.content!)}>
                  {copied === d.content ? '✓ 已复制' : '复制全部'}
                </Button>
              )}
              {d.fileUrl && (
                <a href={d.fileUrl} className="text-sm text-brand-600 hover:underline" target="_blank" rel="noreferrer">
                  下载文件：{d.fileName}
                </a>
              )}
              {d.downloadExpireAt && <div className="mt-1 text-xs text-slate-400">下载有效期至 {new Date(d.downloadExpireAt).toLocaleString()}</div>}
            </div>
          ))}
          <div className="mt-2 text-xs text-slate-400">请妥善保存交付内容，请勿泄露。卡密类商品请尽快使用。</div>
        </div>
      )}

      {/* 退款记录 */}
      {data.refunds.length > 0 && (
        <div className="rounded-2xl bg-white p-5 shadow-card">
          <h2 className="mb-3 text-base font-semibold text-slate-700">退款记录</h2>
          {data.refunds.map((r) => (
            <div key={r.id} className="flex items-center justify-between border-b border-slate-50 py-2 text-sm last:border-0">
              <span className="text-slate-500">
                {r.refundNo} · {r.reason}
              </span>
              <span className="flex items-center gap-2">
                {formatMoney(r.amount)}
                <Badge color={r.status === 'completed' ? 'green' : r.status === 'rejected' ? 'red' : 'amber'}>
                  {{ requested: '待审核', approved: '已同意', rejected: '已拒绝', completed: '已退款' }[r.status as keyof Record<string, string>] ?? r.status}
                </Badge>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 退款弹窗 */}
      <Modal open={refundOpen} onClose={() => setRefundOpen(false)} title="申请退款">
        <div className="space-y-3">
          <div className="text-sm text-slate-500">订单：{order.orderNo} · 金额 {formatMoney(order.payAmount)}</div>
          <textarea
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
            placeholder="请说明退款原因（不少于 2 个字）"
            rows={4}
            className="w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-brand-500"
          />
          <Button className="w-full" onClick={() => void onRefund()}>
            提交申请
          </Button>
        </div>
      </Modal>

      {/* 工单弹窗 */}
      <Modal open={ticketOpen} onClose={() => setTicketOpen(false)} title="提交售后工单">
        <div className="space-y-3">
          <textarea
            value={ticketContent}
            onChange={(e) => setTicketContent(e.target.value)}
            placeholder="请描述遇到的问题，可附上截图说明"
            rows={5}
            className="w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-brand-500"
          />
          <Button className="w-full" onClick={() => void onTicket()}>
            提交工单
          </Button>
        </div>
      </Modal>
    </div>
  );
}
