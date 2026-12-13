/** 仪表盘：核心指标 + 销售趋势图 + 热销商品 + 供应商表现 */
import { useEffect, useRef } from 'react';
import { formatMoney } from '@digital-mall/shared';
import type { DashboardStatsDTO } from '@digital-mall/shared';
import { apiGet } from '../api/client';
import { useQuery } from '@tanstack/react-query';
import { Card, Loading, StatCard, Table, Td } from '../components/ui';

function useECharts(): { ref: React.RefObject<HTMLDivElement>; render: (option: unknown) => void } {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ReturnType<typeof import('echarts').init> | null>(null);
  useEffect(() => {
    let disposed = false;
    void import('echarts').then((echarts) => {
      if (disposed || !ref.current) return;
      chartRef.current = echarts.init(ref.current);
      const resize = (): void => chartRef.current?.resize();
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    });
    return () => {
      disposed = true;
      chartRef.current?.dispose();
    };
  }, []);
  return {
    ref,
    render: (option) => {
      const tryRender = (n = 0): void => {
        if (chartRef.current) chartRef.current.setOption(option as never);
        else if (n < 20) setTimeout(() => tryRender(n + 1), 100);
      };
      tryRender();
    },
  };
}

export default function Dashboard(): JSX.Element {
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: () => apiGet<DashboardStatsDTO>('/api/admin/dashboard/stats'), refetchInterval: 30_000 });
  const trend = useECharts();

  useEffect(() => {
    if (!data) return;
    trend.render({
      tooltip: { trigger: 'axis' },
      legend: { data: ['销售额', '利润', '订单数'] },
      grid: { left: 48, right: 48, bottom: 24, top: 36 },
      xAxis: { type: 'category', data: data.salesTrend.map((t) => t.date.slice(5)) },
      yAxis: [
        { type: 'value', name: '金额(元)' },
        { type: 'value', name: '订单', minInterval: 1 },
      ],
      series: [
        { name: '销售额', type: 'line', smooth: true, data: data.salesTrend.map((t) => Number(t.sales)), itemStyle: { color: '#4f46e5' } },
        { name: '利润', type: 'line', smooth: true, areaStyle: { opacity: 0.08 }, data: data.salesTrend.map((t) => Number(t.profit)), itemStyle: { color: '#059669' } },
        { name: '订单数', type: 'bar', yAxisIndex: 1, barMaxWidth: 18, data: data.salesTrend.map((t) => t.orders), itemStyle: { color: '#93c5fd' } },
      ],
    });
  }, [data]);

  if (isLoading || !data) return <Loading />;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard title="今日订单" value={data.todayOrders} icon="📦" />
        <StatCard title="今日销售额" value={formatMoney(data.todaySales)} icon="💰" />
        <StatCard title="今日采购额" value={formatMoney(data.todayProcurementCost)} icon="🛒" />
        <StatCard title="今日利润" value={formatMoney(data.todayProfit)} icon="📈" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard title="总用户数" value={data.totalUsers} icon="👥" />
        <StatCard title="商品数量" value={data.totalProducts} icon="🛍️" />
        <StatCard title="启用供应商" value={data.totalSuppliers} icon="🏭" />
        <StatCard title="异常订单" value={data.abnormalOrders} icon="⚠️" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard title="待采购订单" value={data.pendingPurchaseOrders} sub="pending_purchase/purchasing" icon="⏳" />
        <StatCard title="待付款采购任务" value={data.pendingPaymentTasks} sub="等待扫码付款" icon="💳" />
        <StatCard title="待交付订单" value={data.pendingDeliveryOrders} icon="🚀" />
        <StatCard title="供应商均分" value={`${Math.round((data.supplierPerformance.reduce((a, s) => a + s.successRate, 0) / Math.max(1, data.supplierPerformance.length)) * 100)}%`} sub="平均成功率" icon="✅" />
      </div>

      <Card title="近 14 天销售趋势">
        <div ref={trend.ref} className="h-72 w-full" />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="热销商品 TOP5">
          <Table head={['商品', '销量', '销售额']}>
            {data.topProducts.map((p) => (
              <tr key={p.name} className="border-b border-slate-50 last:border-0">
                <Td className="max-w-[220px] truncate">{p.name}</Td>
                <Td>{p.sales}</Td>
                <Td>{formatMoney(p.revenue)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="供应商表现">
          <Table head={['供应商', '采购单', '失败', '成功率', '均交付耗时']}>
            {data.supplierPerformance.map((s) => (
              <tr key={s.id} className="border-b border-slate-50 last:border-0">
                <Td>{s.name}</Td>
                <Td>{s.total}</Td>
                <Td>{s.failed}</Td>
                <Td>{Math.round(s.successRate * 100)}%</Td>
                <Td>{s.avgDeliverySeconds}s</Td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </div>
  );
}
