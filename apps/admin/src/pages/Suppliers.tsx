/** 供应商管理：列表 + 详情抽屉（能力配置/凭据/连通性测试/同步/统计）+ 新增 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut, apiDelete, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { formatMoney, SUPPLIER_CAPABILITY_KEYS, SUPPLIER_CAPABILITY_LABELS, CAPABILITY_MODE_LABELS } from '@digital-mall/shared';
import type { CapabilityMode, SupplierCapabilityKey } from '@digital-mall/shared';
import { Button, Card, Drawer, Input, Modal, Pagination, Select, StatCard, Table, Td, Textarea, useFlash } from '../components/ui';
import { SupplierStatusBadge } from '../components/StatusBadges';

interface SupplierRow {
  id: string;
  code: string;
  name: string;
  adapter: string;
  connectorType: string;
  status: string;
  paymentMode: string;
  priority: number;
  successRate: number;
  totalPurchases: number;
  failedPurchases: number;
  avgDeliverySeconds: number;
  syncIntervalMinutes: number;
  autoRoute: boolean;
  remark: string | null;
  capabilities?: Record<string, string>;
}

interface SupplierDetail {
  supplier: SupplierRow & { baseUrl: string | null; contactName: string | null; contactPhone: string | null; purchaseQuota: string | null };
  capabilities: { capability: string; mode: string }[];
  connector: { apiEndpoint: string | null; hasCredentials: boolean; credentialsMasked: Record<string, unknown> | null } | null;
  stats: { products: number; mappings: number };
  recentProcurements: { id: string; procurementNo: string; status: string; costPrice: string; createdAt: string }[];
}

const emptyForm = () => ({
  code: '',
  name: '',
  adapter: 'mock',
  connectorType: 'api',
  baseUrl: '',
  apiEndpoint: '',
  contactName: '',
  contactPhone: '',
  paymentMode: 'qr_manual',
  priority: 5,
  syncIntervalMinutes: 0,
  autoRoute: true,
  status: 'disabled',
  remark: '',
  apiKey: '',
  username: '',
  password: '',
  capabilities: Object.fromEntries(SUPPLIER_CAPABILITY_KEYS.map((k) => [k, k === 'payment' ? 'manual' : 'api'])) as Record<string, string>,
});

export default function Suppliers(): JSX.Element {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<SupplierDetail | null>(null);
  const [form, setForm] = useState<ReturnType<typeof emptyForm> | null>(null);
  const [editCaps, setEditCaps] = useState<Record<string, string> | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string } | null> | null>(null);
  const flash = useFlash();
  const qc = useQueryClient();

  const { data, isLoading } = useAdminPage<SupplierRow>('admin-suppliers', '/api/admin/suppliers', { page, pageSize: 20, q: q || undefined });
  const { data: stats } = useQuery({ queryKey: ['supplier-count'], queryFn: () => apiGet<{ items: SupplierRow[] }>('/api/admin/suppliers/all') });

  const refresh = (): void => void qc.invalidateQueries({ queryKey: ['admin-suppliers'] });

  const openDetail = async (id: string): Promise<void> => {
    try {
      const d = await apiGet<SupplierDetail>(`/api/admin/suppliers/${id}`);
      setDetail(d);
      setTestResults(null);
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onTest = async (id: string): Promise<void> => {
    try {
      setTestResults(null);
      const results = await apiPost<Record<string, { ok: boolean; message: string }>>(`/api/admin/suppliers/${id}/test`);
      setTestResults(results);
      flash('测试完成，结果见下方');
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onSync = async (id: string): Promise<void> => {
    try {
      const result = await apiPost<{ result: { total: number; created: number; updated: number; removed: number; failed: number } }>(`/api/admin/suppliers/${id}/sync`, { type: 'manual' });
      flash(`同步完成：新增 ${result.result.created}，更新 ${result.result.updated}，下架 ${result.result.removed}，失败 ${result.result.failed}`);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onToggle = async (row: SupplierRow): Promise<void> => {
    try {
      await apiPut(`/api/admin/suppliers/${row.id}`, { status: row.status === 'enabled' ? 'disabled' : 'enabled' });
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onCreate = async (): Promise<void> => {
    if (!form) return;
    try {
      const credentials: Record<string, string> = {};
      if (form.apiKey) credentials.apiKey = form.apiKey;
      if (form.username) credentials.username = form.username;
      if (form.password) credentials.password = form.password;
      await apiPost('/api/admin/suppliers', {
        code: form.code,
        name: form.name,
        adapter: form.adapter,
        connectorType: form.connectorType,
        baseUrl: form.baseUrl || null,
        apiEndpoint: form.apiEndpoint || null,
        contactName: form.contactName || null,
        contactPhone: form.contactPhone || null,
        paymentMode: form.paymentMode,
        priority: form.priority,
        syncIntervalMinutes: form.syncIntervalMinutes,
        autoRoute: form.autoRoute,
        status: form.status,
        remark: form.remark || null,
        capabilities: form.capabilities,
        credentials: Object.keys(credentials).length ? credentials : null,
      });
      flash('供应商已创建');
      setForm(null);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onSaveCaps = async (): Promise<void> => {
    if (!detail || !editCaps) return;
    try {
      await apiPut(`/api/admin/suppliers/${detail.supplier.id}`, { capabilities: editCaps });
      flash('能力配置已更新');
      void openDetail(detail.supplier.id);
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const capsOf = (row: SupplierRow): string =>
    SUPPLIER_CAPABILITY_KEYS.map((k) => {
      const mode = row.capabilities?.[k] ?? 'none';
      return `${SUPPLIER_CAPABILITY_LABELS[k]}:${CAPABILITY_MODE_LABELS[mode as CapabilityMode] ?? mode}`;
    }).join(' / ');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <StatCard title="供应商总数" value={stats?.items?.length ?? '-'} icon="🏭" />
        <StatCard title="启用中" value={stats?.items?.filter((s) => s.status === 'enabled').length ?? '-'} icon="✅" />
        <StatCard title="扫码付款模式" value={stats?.items?.filter((s) => s.paymentMode === 'qr_manual').length ?? '-'} icon="💳" />
      </div>

      <Card
        title="供应商管理"
        extra={<Button onClick={() => setForm(emptyForm())}>+ 添加供应商</Button>}
      >
        <div className="mb-3 flex gap-2">
          <Input className="max-w-xs" placeholder="搜索供应商名称/编码" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['供应商', '适配器', '付款方式', '成功率', '采购/失败', '同步周期', '状态', '操作']}>
              {data?.items.map((s) => (
                <tr key={s.id} className="border-b border-slate-50 last:border-0">
                  <Td>
                    <button className="font-medium text-brand-600 hover:underline" onClick={() => void openDetail(s.id)}>
                      {s.name}
                    </button>
                    <div className="text-xs text-slate-400">{s.code}</div>
                  </Td>
                  <Td>
                    {s.adapter} / {s.connectorType}
                  </Td>
                  <Td>
                    {{ api: '接口自动', balance: '余额', qr_manual: '扫码人工', monthly: '月结' }[s.paymentMode] ?? s.paymentMode}
                  </Td>
                  <Td>{Math.round(s.successRate * 100)}%</Td>
                  <Td>
                    {s.totalPurchases} / <span className="text-rose-500">{s.failedPurchases}</span>
                  </Td>
                  <Td>{s.syncIntervalMinutes > 0 ? `${s.syncIntervalMinutes} 分钟` : '手动'}</Td>
                  <Td>
                    <SupplierStatusBadge status={s.status as 'enabled' | 'disabled'} />
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => void openDetail(s.id)}>
                        详情
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void onSync(s.id)}>
                        同步
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void onToggle(s)}>
                        {s.status === 'enabled' ? '禁用' : '启用'}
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

      {/* 详情抽屉 */}
      <Drawer open={detail !== null} onClose={() => setDetail(null)} title={detail ? `供应商：${detail.supplier.name}` : ''} width="max-w-3xl">
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="text-slate-500">
                编码：<span className="text-slate-700">{detail.supplier.code}</span>
              </div>
              <div className="text-slate-500">
                适配器：<span className="text-slate-700">{detail.supplier.adapter}</span>
              </div>
              <div className="text-slate-500">
                API 地址：<span className="text-slate-700">{detail.connector?.apiEndpoint ?? detail.supplier.baseUrl ?? '-'}</span>
              </div>
              <div className="text-slate-500">
                付款方式：<span className="text-slate-700">{detail.supplier.paymentMode}</span>
              </div>
              <div className="text-slate-500">
                供应商商品：<span className="text-slate-700">{detail.stats.products}</span>
              </div>
              <div className="text-slate-500">
                商品映射：<span className="text-slate-700">{detail.stats.mappings}</span>
              </div>
              <div className="text-slate-500">
                凭据：<span className="text-slate-700">{detail.connector?.hasCredentials ? '已配置（加密存储）' : '未配置'}</span>
              </div>
              <div className="text-slate-500">
                备注：<span className="text-slate-700">{detail.supplier.remark ?? '-'}</span>
              </div>
            </div>

            {detail.connector?.credentialsMasked && (
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">凭据（脱敏）：{JSON.stringify(detail.connector.credentialsMasked)}</div>
            )}

            {/* 能力矩阵 */}
            <div className="rounded-xl border border-slate-100 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">能力独立配置</span>
                <Button size="sm" variant="outline" onClick={() => setEditCaps(Object.fromEntries(detail.capabilities.map((c) => [c.capability, c.mode])))}>
                  编辑能力
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-sm md:grid-cols-3">
                {detail.capabilities.map((c) => (
                  <div key={c.capability} className="flex justify-between rounded bg-slate-50 px-2 py-1">
                    <span className="text-slate-500">{SUPPLIER_CAPABILITY_LABELS[c.capability as SupplierCapabilityKey] ?? c.capability}</span>
                    <span className={c.mode === 'none' ? 'text-slate-300' : 'text-brand-600'}>{CAPABILITY_MODE_LABELS[c.mode as CapabilityMode] ?? c.mode}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 测试与操作 */}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void onTest(detail.supplier.id)}>
                🔌 测试连接/商品/价格/库存
              </Button>
              <Button variant="outline" onClick={() => void onSync(detail.supplier.id)}>
                🔄 立即同步商品
              </Button>
            </div>
            {testResults && (
              <div className="rounded-xl bg-slate-50 p-3 text-sm">
                {Object.entries(testResults).map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b border-slate-100 py-1 last:border-0">
                    <span className="text-slate-500">{{ connection: '连接', products: '商品列表', price: '实时价格', stock: '库存' }[k] ?? k}</span>
                    <span className={v?.ok ? 'text-emerald-600' : 'text-rose-600'}>
                      {v?.ok ? '✓' : '✗'} {v?.message}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* 最近采购 */}
            <div className="rounded-xl border border-slate-100 p-3">
              <div className="mb-2 text-xs font-semibold text-slate-500">最近采购记录</div>
              {detail.recentProcurements.length === 0 ? (
                <div className="py-3 text-center text-xs text-slate-400">暂无采购记录</div>
              ) : (
                detail.recentProcurements.map((p) => (
                  <div key={p.id} className="flex justify-between border-b border-slate-50 py-1.5 text-sm last:border-0">
                    <span>{p.procurementNo}</span>
                    <span className="text-slate-400">{formatMoney(p.costPrice)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* 能力编辑弹窗 */}
      <Modal open={editCaps !== null} onClose={() => setEditCaps(null)} title="配置供应商能力">
        {editCaps && (
          <div className="space-y-2">
            {SUPPLIER_CAPABILITY_KEYS.map((k) => (
              <div key={k} className="flex items-center justify-between">
                <span className="text-sm text-slate-600">{SUPPLIER_CAPABILITY_LABELS[k]}</span>
                <Select
                  className="w-36"
                  value={editCaps[k] ?? 'none'}
                  onChange={(e) => setEditCaps({ ...editCaps, [k]: e.target.value })}
                >
                  <option value="api">API</option>
                  <option value="web">网页自动化</option>
                  <option value="csv">CSV</option>
                  <option value="manual">人工</option>
                  <option value="none">不支持</option>
                </Select>
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditCaps(null)}>
                取消
              </Button>
              <Button onClick={() => void onSaveCaps()}>保存能力配置</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* 新增供应商弹窗 */}
      <Modal open={form !== null} onClose={() => setForm(null)} title="添加供应商" width="max-w-2xl">
        {form && (
          <div className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <Input placeholder="供应商编码（如 flashsend）" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
              <Input placeholder="供应商名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Select value={form.adapter} onChange={(e) => setForm({ ...form, adapter: e.target.value })}>
                <option value="mock">mock - 模拟供应商</option>
                <option value="http">http - 官方 API</option>
                <option value="csv">csv - CSV 导入</option>
                <option value="manual">manual - 手工维护</option>
              </Select>
              <Select value={form.connectorType} onChange={(e) => setForm({ ...form, connectorType: e.target.value })}>
                <option value="api">API 接入</option>
                <option value="web">网页自动化接入</option>
                <option value="csv">CSV 导入</option>
                <option value="manual">手工维护</option>
              </Select>
              <Input placeholder="API 地址 baseUrl" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />
              <Select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}>
                <option value="api">接口自动付款</option>
                <option value="balance">供应商余额</option>
                <option value="qr_manual">扫码人工付款</option>
                <option value="monthly">月结</option>
              </Select>
              <Input placeholder="联系人" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
              <Input placeholder="联系电话" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
              <Input type="number" placeholder="路由优先级（越大越优先）" value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 0 })} />
              <Input type="number" placeholder="同步周期（分钟，0 手动）" value={form.syncIntervalMinutes} onChange={(e) => setForm({ ...form, syncIntervalMinutes: Number(e.target.value) || 0 })} />
              <Input placeholder="API Key" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
              <Input placeholder="账号（网页自动化用）" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
              <Input placeholder="密码（网页自动化用）" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="disabled">创建后禁用</option>
                <option value="enabled">创建后启用</option>
              </Select>
            </div>
            <Textarea rows={2} placeholder="备注" value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setForm(null)}>
                取消
              </Button>
              <Button onClick={() => void onCreate()}>创建供应商</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
