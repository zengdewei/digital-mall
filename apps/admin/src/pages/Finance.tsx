/** 财务报表：总览 + 日期区间明细 + 商品利润 TOP */
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatMoney } from '@digital-mall/shared';
import { apiGet } from '../api/client';
import { Card, Input, Loading, StatCard, Table, Td } from '../components/ui';

interface FinanceTotals {
  sales: string;
  orders: number;
  cost: string;
  fee: string;
  refund: string;
  profit: string;
}

interface FinanceRow {
  date: string;
  sales: string;
  cost: string;
  fee: string;
  refund: string;
  profit: string;
  orders: number;
}

export default function Finance(): JSX.Element {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['finance', from, to],
    queryFn: () => apiGet<{ report: FinanceRow[]; totals: FinanceTotals }>('/api/admin/finance/report', { from: from || undefined, to: to || undefined }),
  });
  const { data: productProfit } = useQuery({ queryKey: ['product-profit'], queryFn: () => apiGet<{ productId: string; name: string; revenue: string; cost: string; profit: string; sales: number }[]>('/api/admin/finance/product-profit', { limit: 10 }) });

  const chartRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!data || !chartRef.current) return;
    void import('echarts').then((echarts) => {
      const chart = echarts.init(chartRef.current!);
      chart.setOption({
        tooltip: { trigger: 'axis' },
        legend: { data: ['销售额', '采购成本', '利润'] },
        grid: { left: 56, right: 24, bottom: 24, top: 40 },
        xAxis: { type: 'category', data: data.report.map((r) => r.date.slice(5)) },
        yAxis: { type: 'value', name: '元' },
        series: [
          { name: '销售额', type: 'bar', data: data.report.map((r) => Number(r.sales)), itemStyle: { color: '#4f46e5' } },
          { name: '采购成本', type: 'bar', data: data.report.map((r) => Number(r.cost)), itemStyle: { color: '#f59e0b' } },
          { name: '利润', type: 'line', smooth: true, data: data.report.map((r) => Number(r.profit)), itemStyle: { color: '#059669' } },
        ],
      });
      const resize = (): void => chart.resize();
      window.addEventListener('resize', resize);
    });
  }, [data]);

  if (isLoading || !data) return <Loading />;
  const t = data.totals;
  const marginRate = Number(t.sales) > 0 ? Math.round((Number(t.profit) / Number(t.sales)) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard title="累计销售额" value={formatMoney(t.sales)} sub={`${t.orders} 单`} icon="💰" />
        <StatCard title="采购成本" value={formatMoney(t.cost)} icon="🛒" />
        <StatCard title="支付手续费" value={formatMoney(t.fee)} icon="🏦" />
        <StatCard title="退款金额" value={formatMoney(t.refund)} icon="↩️" />
        <StatCard title="累计利润" value={formatMoney(t.profit)} sub={`利润率 ${marginRate}%`} icon="📈" />
      </div>

      <Card
        title="收支与利润趋势"
        extra={
          <div className="flex items-center gap-2 text-sm">
            <Input type="date" className="w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="text-slate-400">至</span>
            <Input type="date" className="w-36" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        }
      >
        <div ref={chartRef} className="h-72 w-full" />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="日期明细">
          <Table head={['日期', '订单', '销售额', '成本', '手续费', '退款', '利润']}>
            {data.report.map((r) => (
              <tr key={r.date} className="border-b border-slate-50 last:border-0">
                <Td>{r.date}</Td>
                <Td>{r.orders}</Td>
                <Td>{formatMoney(r.sales)}</Td>
                <Td className="text-slate-400">{formatMoney(r.cost)}</Td>
                <Td className="text-slate-400">{formatMoney(r.fee)}</Td>
                <Td className="text-rose-500">{formatMoney(r.refund)}</Td>
                <Td className="font-semibold text-emerald-600">{formatMoney(r.profit)}</Td>
              </tr>
            ))}
          </Table>
          {data.report.length === 0 && <div className="py-8 text-center text-sm text-slate-400">区间内暂无数据</div>}
        </Card>
        <Card title="商品利润 TOP10">
          <Table head={['商品', '销量', '收入', '成本', '利润']}>
            {(productProfit ?? []).map((p) => (
              <tr key={p.productId} className="border-b border-slate-50 last:border-0">
                <Td className="max-w-[180px] truncate">{p.name}</Td>
                <Td>{p.sales}</Td>
                <Td>{formatMoney(p.revenue)}</Td>
                <Td className="text-slate-400">{formatMoney(p.cost)}</Td>
                <Td className="font-semibold text-emerald-600">{formatMoney(p.profit)}</Td>
              </tr>
            ))}
          </Table>
          {(productProfit?.length ?? 0) === 0 && <div className="py-8 text-center text-sm text-slate-400">暂无成交数据</div>}
        </Card>
      </div>
    </div>
  );
}
