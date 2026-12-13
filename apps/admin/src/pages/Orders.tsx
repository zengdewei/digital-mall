/** 订单管理：列表 + 详情抽屉（采购/付款任务/退款处理/状态流转） */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { formatMoney, ORDER_STATUS_LABELS, ORDER_STATUSES, PROCUREMENT_STATUS_LABELS, PAYMENT_TASK_STATUS_LABELS } from '@digital-mall/shared';
import { Button, Card, Drawer, Input, Modal, Pagination, Select, Table, Td, Textarea, useFlash } from '../components/ui';
import { OrderStatusBadge, PaymentTaskBadge, ProcurementStatusBadge, RefundStatusBadge } from '../components/StatusBadges';

interface AdminOrderRow {
  id: string;
  orderNo: string;
  username: string | null;
  status: keyof typeof ORDER_STATUS_LABELS;
  payAmount: string;
  costAmount: string | null;
  couponId: string | null;
  createdAt: string;
  paidAt: string | null;
  items: { id: string; productName: string; skuName: string | null; quantity: number; subtotal: string; costPrice: string | null; supplierName: string | null; deliveryStatus: string }[];
}

interface OrderDetail {
  order: AdminOrderRow;
  procurements: { id: string; procurementNo: string; status: keyof typeof PROCUREMENT_STATUS_LABELS; supplierName: string | null; supplierOrderNo: string | null; costPrice: string; failReason: string | null }[];
  paymentTasks: { id: string; paymentNo: string; status: keyof typeof PAYMENT_TASK_STATUS_LABELS; amount: string; supplierName: string | null }[];
}

interface RefundRow {
  id: string;
  refundNo: string;
  orderNo?: string;
  amount: string;
  reason: string;
  status: string;
  adminRemark: string | null;
  createdAt: string;
}

export default function Orders(): JSX.Element {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [statusModal, setStatusModal] = useState<{ orderId: string; next: string; remark: string } | null>(null);
  const [refundsOpen, setRefundsOpen] = useState(false);
  const flash = useFlash();
  const qc = useQueryClient();

  const { data, isLoading } = useAdminPage<AdminOrderRow>('admin-orders', '/api/admin/orders', { page, pageSize: 20, q: q || undefined, status: status || undefined });
  const { data: refundData, refetch: refetchRefunds } = useQuery({
    queryKey: ['admin-refunds'],
    queryFn: () => apiGet<{ items: RefundRow[]; total: number }>('/api/admin/refunds', { page: 1, pageSize: 50 }),
    enabled: refundsOpen,
  });

  const refresh = (): void => void qc.invalidateQueries({ queryKey: ['admin-orders'] });

  const openDetail = async (id: string): Promise<void> => {
    try {
      setDetail(await apiGet<OrderDetail>(`/api/admin/orders/${id}`));
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onChangeStatus = async (): Promise<void> => {
    if (!statusModal) return;
    try {
      await apiPost(`/api/admin/orders/${statusModal.orderId}/status`, { status: statusModal.next, remark: statusModal.remark || undefined });
      flash('状态已更新');
      setStatusModal(null);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onReviewRefund = async (refundId: string, action: 'approve' | 'reject'): Promise<void> => {
    const remark = action === 'reject' ? (prompt('拒绝原因：') ?? '') : prompt('备注（可空）：') ?? '';
    try {
      await apiPost(`/api/admin/refunds/${refundId}/review`, { action, remark });
      flash('已处理');
      void refetchRefunds();
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="订单管理"
        extra={
          <Button variant="outline" onClick={() => setRefundsOpen(true)}>
            退款审核{refundData?.total ? `（${refundData.total}）` : ''}
          </Button>
        }
      >
        <div className="mb-3 flex gap-2">
          <Input className="max-w-xs" placeholder="搜索订单号" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select className="max-w-[150px]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['订单号', '用户', '金额', '成本', '状态', '时间', '操作']}>
              {data?.items.map((o) => (
                <tr key={o.id} className="border-b border-slate-50 last:border-0">
                  <Td>
                    <button className="font-medium text-brand-600 hover:underline" onClick={() => void openDetail(o.id)}>
                      {o.orderNo}
                    </button>
                  </Td>
                  <Td>{o.username ?? '-'}</Td>
                  <Td className="font-semibold">{formatMoney(o.payAmount)}</Td>
                  <Td className="text-slate-400">{o.costAmount ? formatMoney(o.costAmount) : '-'}</Td>
                  <Td>
                    <OrderStatusBadge status={o.status as never} />
                  </Td>
                  <Td className="text-xs text-slate-400">{new Date(o.createdAt).toLocaleString()}</Td>
                  <Td>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => void openDetail(o.id)}>
                        详情
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setStatusModal({ orderId: o.id, next: '', remark: '' })}>
                        状态
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>

      {/* 订单详情抽屉 */}
      <Drawer open={detail !== null} onClose={() => setDetail(null)} title={detail ? `订单 ${detail.order.orderNo}` : ''} width="max-w-3xl">
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="text-slate-500">
                用户：<span className="text-slate-700">{detail.order.username ?? '-'}</span>
              </div>
              <div className="text-slate-500">
                实付：<span className="font-semibold text-rose-600">{formatMoney(detail.order.payAmount)}</span>
              </div>
              <div className="text-slate-500">
                采购成本：<span className="text-slate-700">{detail.order.costAmount ? formatMoney(detail.order.costAmount) : '-'}</span>
              </div>
              <div className="text-slate-500">
                状态：<OrderStatusBadge status={detail.order.status as never} />
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 p-3">
              <div className="mb-2 text-xs font-semibold text-slate-500">商品明细</div>
              {detail.order.items.map((i) => (
                <div key={i.id} className="flex items-center justify-between border-b border-slate-50 py-1.5 text-sm last:border-0">
                  <span className="min-w-0 flex-1 truncate">
                    {i.productName} {i.skuName ? `(${i.skuName})` : ''}
                  </span>
                  <span className="mx-3 text-xs text-slate-400">×{i.quantity}</span>
                  <span className="mr-3">{formatMoney(i.subtotal)}</span>
                  <span className="w-28 text-right text-xs text-slate-400">{i.supplierName ?? ''}</span>
                </div>
              ))}
            </div>

            {detail.procurements.length > 0 && (
              <div className="rounded-xl border border-slate-100 p-3">
                <div className="mb-2 text-xs font-semibold text-slate-500">采购记录</div>
                {detail.procurements.map((p) => (
                  <div key={p.id} className="border-b border-slate-50 py-2 text-sm last:border-0">
                    <div className="flex items-center justify-between">
                      <span>
                        {p.procurementNo} · {p.supplierName ?? '未路由供应商'}
                      </span>
                      <ProcurementStatusBadge status={p.status as never} />
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      供应商单号：{p.supplierOrderNo ?? '-'} · 成本 {formatMoney(p.costPrice)}
                      {p.failReason ? ` · 失败原因：${p.failReason}` : ''}
                    </div>
                    {p.status === 'failed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        onClick={async () => {
                          try {
                            await apiPost(`/api/admin/procurements/${p.id}/retry`);
                            flash('已重新发起采购');
                            void openDetail(detail.order.id);
                          } catch (err) {
                            flash(errMsg(err), 'error');
                          }
                        }}
                      >
                        重试采购
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {detail.paymentTasks.length > 0 && (
              <div className="rounded-xl border border-slate-100 p-3">
                <div className="mb-2 text-xs font-semibold text-slate-500">供应商付款任务</div>
                {detail.paymentTasks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between border-b border-slate-50 py-2 text-sm last:border-0">
                    <span>
                      {t.paymentNo} · {t.supplierName} · {formatMoney(t.amount)}
                    </span>
                    <PaymentTaskBadge status={t.status as never} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* 状态流转弹窗 */}
      <Modal open={statusModal !== null} onClose={() => setStatusModal(null)} title="人工流转订单状态">
        {statusModal && (
          <div className="space-y-3">
            <Select value={statusModal.next} onChange={(e) => setStatusModal({ ...statusModal, next: e.target.value })}>
              <option value="">选择目标状态</option>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {ORDER_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <Textarea rows={2} placeholder="备注（可选）" value={statusModal.remark} onChange={(e) => setStatusModal({ ...statusModal, remark: e.target.value })} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setStatusModal(null)}>
                取消
              </Button>
              <Button onClick={() => void onChangeStatus()} disabled={!statusModal.next}>
                确认流转
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* 退款审核弹窗 */}
      <Modal open={refundsOpen} onClose={() => setRefundsOpen(false)} title="退款审核" width="max-w-3xl">
        <Table head={['退款单', '金额', '原因', '状态', '操作']}>
          {refundData?.items.map((r) => (
            <tr key={r.id} className="border-b border-slate-50 last:border-0">
              <Td>{r.refundNo}</Td>
              <Td className="font-semibold">{formatMoney(r.amount)}</Td>
              <Td className="max-w-[220px] truncate">{r.reason}</Td>
              <Td>
                <RefundStatusBadge status={r.status as never} />
              </Td>
              <Td>
                {r.status === 'requested' ? (
                  <div className="flex gap-2">
                    <Button size="sm" variant="success" onClick={() => void onReviewRefund(r.id, 'approve')}>
                      同意
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void onReviewRefund(r.id, 'reject')}>
                      拒绝
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">{r.adminRemark ?? '-'}</span>
                )}
              </Td>
            </tr>
          ))}
        </Table>
        {(refundData?.items?.length ?? 0) === 0 && <div className="py-8 text-center text-sm text-slate-400">暂无退款申请</div>}
      </Modal>
    </div>
  );
}
