/** 收银台：二维码 + 模拟支付按钮 + 状态轮询（明确标注模拟支付） */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { formatMoney } from '@digital-mall/shared';
import { apiGet, apiPost, apiErrorMessage } from '../api/client';
import { Badge, Button, Loading } from '../components/ui';

interface PaymentView {
  paymentNo: string;
  status: string;
  amount: string;
  method: string;
  qrCodeUrl: string | null;
  expireAt: string | null;
}

export default function PayPage(): JSX.Element {
  const { orderNo } = useParams();
  const navigate = useNavigate();
  const [payment, setPayment] = useState<PaymentView | null>(null);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    let stopped = false;
    const load = async (): Promise<void> => {
      try {
        const data = await apiPost<{ payment: PaymentView; order: unknown }>('/api/payments/create', { orderId: orderNo });
        if (!stopped) setPayment(data.payment);
      } catch (err) {
        if (!stopped) setError(apiErrorMessage(err));
      }
    };
    void load();
    const timer = setInterval(() => {
      if (!payment?.paymentNo) return;
      void apiGet<PaymentView>(`/api/payments/${payment.paymentNo}`).then((p) => {
        if (stopped) return;
        setPayment(p);
        if (p.status === 'paid') navigate(`/pay/result?orderNo=${orderNo}`);
      });
    }, 3000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [orderNo, payment?.paymentNo, navigate]);

  const onMockPay = async (): Promise<void> => {
    if (!payment) return;
    setPaying(true);
    try {
      await apiPost('/api/payments/mock-pay', { paymentNo: payment.paymentNo });
      navigate(`/pay/result?orderNo=${orderNo}`);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setPaying(false);
    }
  };

  if (error) return <div className="py-20 text-center text-rose-500">{error}</div>;
  if (!payment) return <Loading text="正在生成支付单..." />;

  return (
    <div className="mx-auto max-w-md py-10">
      <div className="rounded-2xl bg-white p-8 text-center shadow-card">
        <div className="mb-1 text-lg font-bold text-slate-800">订单支付</div>
        <div className="text-xs text-slate-400">订单号：{orderNo}</div>
        <div className="mt-4 text-3xl font-bold text-rose-600">{formatMoney(payment.amount)}</div>
        <div className="mt-1">
          <Badge color="amber">模拟支付渠道（演示环境）</Badge>
        </div>

        <div className="mx-auto mt-6 w-56 rounded-xl border border-slate-100 p-4">
          {payment.qrCodeUrl ? (
            <img src={payment.qrCodeUrl} alt="支付二维码" className="w-full" />
          ) : (
            <div className="py-10 text-sm text-slate-400">二维码生成中...</div>
          )}
          <div className="mt-2 text-xs text-slate-400">请使用手机"扫一扫"（模拟）</div>
        </div>

        <div className="mt-6 space-y-3">
          <Button size="lg" className="w-full" onClick={() => void onMockPay()} disabled={paying}>
            {paying ? '支付中...' : '模拟支付成功（演示按钮）'}
          </Button>
          <div className="text-xs text-slate-400">真实环境中此按钮由微信/支付宝回调替代；接入真实渠道见文档 PAYMENT.md</div>
          <button className="text-sm text-slate-400 hover:text-slate-600" onClick={() => navigate(`/user/orders`)}>
            稍后支付，返回订单列表
          </button>
        </div>
      </div>
    </div>
  );
}
