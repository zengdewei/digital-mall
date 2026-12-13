/** 支付结果页：展示订单履约进度 */
import { Link, useSearchParams } from 'react-router-dom';
import { ORDER_STATUS_LABELS, formatMoney } from '@digital-mall/shared';
import { useOrder } from '../api/hooks';
import { Badge, Button, Loading } from '../components/ui';

const STEPS = [
  { key: 'paid', label: '支付成功' },
  { key: 'purchasing', label: '自动采购' },
  { key: 'pending_delivery', label: '待交付' },
  { key: 'delivered', label: '已交付' },
  { key: 'completed', label: '完成' },
];

export default function PayResult(): JSX.Element {
  const [search] = useSearchParams();
  const orderNo = search.get('orderNo');
  const { data, isLoading } = useOrder(orderNo ?? undefined);

  if (isLoading) return <Loading />;
  if (!data) return <div className="py-20 text-center text-slate-400">订单不存在</div>;

  const status = data.order.status;
  const stepIndex = (() => {
    if (['pending_payment', 'cancelled', 'refunded'].includes(status)) return -1;
    if (status === 'paid') return 0;
    if (['pending_purchase', 'purchasing', 'awaiting_payment'].includes(status)) return 1;
    if (status === 'pending_delivery') return 2;
    if (status === 'delivered') return 3;
    if (status === 'completed') return 4;
    return 1;
  })();

  return (
    <div className="mx-auto max-w-2xl space-y-4 py-8">
      <div className="rounded-2xl bg-white p-8 text-center shadow-card">
        {status === 'pending_payment' ? (
          <>
            <div className="text-4xl">⏳</div>
            <div className="mt-3 text-lg font-bold text-slate-700">订单尚未支付</div>
            <Link to={`/pay/${orderNo}`} className="mt-3 inline-block">
              <Button>继续支付</Button>
            </Link>
          </>
        ) : status === 'purchase_failed' ? (
          <>
            <div className="text-4xl">⚠️</div>
            <div className="mt-3 text-lg font-bold text-rose-600">自动采购遇到问题</div>
            <div className="mt-1 text-sm text-slate-400">客服正在处理，可申请退款或联系客服</div>
          </>
        ) : (
          <>
            <div className="text-4xl">✅</div>
            <div className="mt-3 text-lg font-bold text-emerald-600">支付成功，正在为您自动发货</div>
            <div className="mt-1 text-sm text-slate-400">卡密/会员类秒级发货；充值类通常 3-10 分钟</div>
          </>
        )}
        <div className="mt-6 flex justify-center">
          {STEPS.map((step, i) => (
            <div key={step.key} className="flex items-center">
              <div className="flex flex-col items-center">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium ${
                    i <= stepIndex ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  {i + 1}
                </div>
                <span className={`mt-1 text-xs ${i <= stepIndex ? 'text-brand-600' : 'text-slate-400'}`}>{step.label}</span>
              </div>
              {i < STEPS.length - 1 && <div className={`mx-2 mb-4 h-0.5 w-10 ${i < stepIndex ? 'bg-brand-600' : 'bg-slate-200'}`} />}
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-center gap-2 text-sm text-slate-500">
          当前状态：
          <Badge
            color={
              ['completed', 'delivered'].includes(status) ? 'green' : status === 'purchase_failed' ? 'red' : 'blue'
            }
          >
            {ORDER_STATUS_LABELS[status]}
          </Badge>
          <span className="ml-2">
            实付：<span className="font-semibold text-rose-600">{formatMoney(data.order.payAmount)}</span>
          </span>
        </div>
        <div className="mt-6 flex justify-center gap-3">
          <Link to={`/user/orders/${data.order.id}`}>
            <Button variant="outline">查看订单</Button>
          </Link>
          <Link to="/user">
            <Button>进入用户中心</Button>
          </Link>
        </div>
      </div>
      <div className="rounded-xl bg-amber-50 p-4 text-xs leading-5 text-amber-700">
        本站为演示环境，支付环节使用模拟渠道完成（页面已明确标注）。生产接入微信/支付宝/Stripe 后，由支付渠道异步回调驱动同样的自动履约流程。
      </div>
    </div>
  );
}
