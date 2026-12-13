/** 系统设置：站点/支付/采购/同步/自动化配置 */
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPut, errMsg } from '../api/client';
import { Button, Card, Input, Textarea, useFlash } from '../components/ui';

interface SettingsBundle {
  site: Record<string, unknown>;
  payment: Record<string, unknown>;
  procurement: Record<string, unknown>;
  sync: Record<string, unknown>;
  automation: Record<string, unknown>;
}

export default function SystemSettings(): JSX.Element {
  const [settings, setSettings] = useState<SettingsBundle | null>(null);
  const flash = useFlash();
  const qc = useQueryClient();

  useEffect(() => {
    void apiGet<SettingsBundle>('/api/admin/system/settings').then(setSettings);
  }, []);

  const onSave = async (key: string): Promise<void> => {
    if (!settings) return;
    try {
      const value = settings[key as keyof SettingsBundle];
      const updated = await apiPut(`/api/admin/system/settings/${key}`, value);
      setSettings({ ...settings, [key]: updated });
      void qc.invalidateQueries();
      flash('设置已保存');
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const setField = (key: keyof SettingsBundle, field: string, value: unknown): void => {
    if (!settings) return;
    setSettings({ ...settings, [key]: { ...settings[key], [field]: value } });
  };

  if (!settings) return <div className="py-10 text-center text-sm text-slate-400">加载中...</div>;

  return (
    <div className="space-y-4">
      <Card
        title="站点配置"
        extra={
          <Button size="sm" onClick={() => void onSave('site')}>
            保存
          </Button>
        }
      >
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500">商城名称</label>
            <Input value={String(settings.site.siteName ?? '')} onChange={(e) => setField('site', 'siteName', e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Slogan</label>
            <Input value={String(settings.site.siteSlogan ?? '')} onChange={(e) => setField('site', 'siteSlogan', e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">客服邮箱</label>
            <Input value={String(settings.site.serviceEmail ?? '')} onChange={(e) => setField('site', 'serviceEmail', e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">交付后自动完成小时数（0 = 交付即完成）</label>
            <Input type="number" value={Number(settings.site.autoCompleteHours ?? 0)} onChange={(e) => setField('site', 'autoCompleteHours', Number(e.target.value) || 0)} />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs text-slate-500">公告</label>
            <Textarea rows={2} value={String(settings.site.announcement ?? '')} onChange={(e) => setField('site', 'announcement', e.target.value)} />
          </div>
        </div>
      </Card>

      <Card
        title="支付配置"
        extra={
          <Button size="sm" onClick={() => void onSave('payment')}>
            保存
          </Button>
        }
      >
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500">支付手续费（万分比，60 = 0.6%）</label>
            <Input type="number" value={Number(settings.payment.feeBps ?? 60)} onChange={(e) => setField('payment', 'feeBps', Number(e.target.value) || 0)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">支付二维码有效期（分钟）</label>
            <Input type="number" value={Number(settings.payment.qrTtlMinutes ?? 15)} onChange={(e) => setField('payment', 'qrTtlMinutes', Number(e.target.value) || 15)} />
          </div>
        </div>
        <div className="mt-2 text-xs text-slate-400">当前渠道：mock 模拟支付（演示）。接入微信/支付宝/Stripe 见 docs/PAYMENT.md，实现 PaymentProvider 后注册即可。</div>
      </Card>

      <Card
        title="采购与路由配置"
        extra={
          <Button size="sm" onClick={() => void onSave('procurement')}>
            保存
          </Button>
        }
      >
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-500">采购重试次数</label>
            <Input type="number" value={Number(settings.procurement.maxRetries ?? 3)} onChange={(e) => setField('procurement', 'maxRetries', Number(e.target.value) || 3)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">轮询间隔（毫秒）</label>
            <Input type="number" value={Number(settings.procurement.pollIntervalMs ?? 5000)} onChange={(e) => setField('procurement', 'pollIntervalMs', Number(e.target.value) || 5000)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">路由策略</label>
            <select
              className="h-9 w-full rounded-lg border border-slate-300 px-2 text-sm"
              value={String(settings.procurement.strategy ?? 'balanced')}
              onChange={(e) => setField('procurement', 'strategy', e.target.value)}
            >
              <option value="balanced">综合评分</option>
              <option value="lowest_price">最低价优先</option>
              <option value="priority">优先级优先</option>
            </select>
          </div>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-5">
          {(['price', 'successRate', 'deliverySpeed', 'priority', 'stability'] as const).map((k) => (
            <div key={k}>
              <label className="mb-1 block text-xs text-slate-500">
                权重·{k === 'price' ? '价格' : k === 'successRate' ? '成功率' : k === 'deliverySpeed' ? '交付速度' : k === 'priority' ? '优先级' : '稳定性'}
              </label>
              <Input
                type="number"
                value={Number((settings.procurement.weights as Record<string, number> | undefined)?.[k] ?? 0)}
                onChange={(e) =>
                  setField('procurement', 'weights', {
                    ...((settings.procurement.weights as Record<string, number>) ?? {}),
                    [k]: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card
          title="商品同步"
          extra={
            <Button size="sm" onClick={() => void onSave('sync')}>
              保存
            </Button>
          }
        >
          <label className="mb-1 block text-xs text-slate-500">默认同步周期（分钟）</label>
          <Input type="number" value={Number(settings.sync.intervalMinutes ?? 30)} onChange={(e) => setField('sync', 'intervalMinutes', Number(e.target.value) || 30)} />
        </Card>
        <Card
          title="自动化服务"
          extra={
            <Button size="sm" onClick={() => void onSave('automation')}>
              保存
            </Button>
          }
        >
          <div className="grid gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500">并发数</label>
              <Input type="number" value={Number(settings.automation.concurrency ?? 2)} onChange={(e) => setField('automation', 'concurrency', Number(e.target.value) || 2)} />
            </div>
            <div className="text-xs text-slate-400">自动化服务部署地址与浏览器模式由环境变量 AUTOMATION_BASE_URL / AUTOMATION_MOCK_BROWSER 控制。</div>
          </div>
        </Card>
      </div>
    </div>
  );
}
