/** 管理员与角色权限管理 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut, apiDelete, errMsg } from '../api/client';
import { Button, Card, Input, Modal, Select, Table, Td, useFlash } from '../components/ui';

interface AdminRow {
  id: string;
  username: string;
  realName: string | null;
  roleCode: string;
  roleName: string | null;
  status: string;
  lastLoginAt: string | null;
}

interface RoleRow {
  id: string;
  code: string;
  name: string;
  remark: string | null;
  isSystem: boolean;
  permissions: string[];
}

interface PermissionRow {
  code: string;
  name: string;
  group: string;
}

export default function AdminsRoles(): JSX.Element {
  const [adminModal, setAdminModal] = useState<{ id?: string; username: string; password: string; realName: string; roleCode: string } | null>(null);
  const [rolePerm, setRolePerm] = useState<RoleRow | null>(null);
  const flash = useFlash();
  const qc = useQueryClient();

  const { data: admins } = useQuery({ queryKey: ['admins'], queryFn: () => apiGet<{ items: AdminRow[] }>('/api/admin/system/admins', { page: 1, pageSize: 100 }) });
  const { data: roles } = useQuery({ queryKey: ['roles'], queryFn: () => apiGet<RoleRow[]>('/api/admin/roles') });
  const { data: permissions } = useQuery({ queryKey: ['permissions'], queryFn: () => apiGet<PermissionRow[]>('/api/admin/permissions') });

  const refresh = (): void => {
    void qc.invalidateQueries({ queryKey: ['admins'] });
    void qc.invalidateQueries({ queryKey: ['roles'] });
  };

  const onSaveAdmin = async (): Promise<void> => {
    if (!adminModal) return;
    try {
      if (adminModal.id) {
        await apiPut(`/api/admin/system/admins/${adminModal.id}`, {
          realName: adminModal.realName || undefined,
          roleCode: adminModal.roleCode,
          password: adminModal.password || undefined,
        });
      } else {
        await apiPost('/api/admin/system/admins', adminModal);
      }
      flash('已保存');
      setAdminModal(null);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onDeleteAdmin = async (admin: AdminRow): Promise<void> => {
    if (!confirm(`确认删除管理员 ${admin.username}？`)) return;
    try {
      await apiDelete(`/api/admin/system/admins/${admin.id}`);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onSaveRolePerms = async (): Promise<void> => {
    if (!rolePerm) return;
    try {
      await apiPut(`/api/admin/system/roles/${rolePerm.id}/permissions`, { permissions: rolePerm.permissions });
      flash('角色权限已更新（重新登录后生效）');
      setRolePerm(null);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const permGroups = (permissions ?? []).reduce<Record<string, PermissionRow[]>>((acc, p) => {
    (acc[p.group] ??= []).push(p);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <Card
        title="管理员"
        extra={<Button onClick={() => setAdminModal({ username: '', password: '', realName: '', roleCode: 'operator' })}>+ 新增管理员</Button>}
      >
        <Table head={['用户名', '姓名', '角色', '状态', '最后登录', '操作']}>
          {(admins?.items ?? []).map((a) => (
            <tr key={a.id} className="border-b border-slate-50 last:border-0">
              <Td className="font-medium">{a.username}</Td>
              <Td>{a.realName ?? '-'}</Td>
              <Td>
                {a.roleName} <span className="text-xs text-slate-400">({a.roleCode})</span>
              </Td>
              <Td>
                <span className={a.status === 'active' ? 'text-emerald-600' : 'text-rose-500'}>{a.status === 'active' ? '正常' : '禁用'}</span>
              </Td>
              <Td className="text-xs text-slate-400">{a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : '-'}</Td>
              <Td>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setAdminModal({ id: a.id, username: a.username, password: '', realName: a.realName ?? '', roleCode: a.roleCode })}>
                    编辑
                  </Button>
                  {a.username !== 'admin' && (
                    <Button size="sm" variant="danger" onClick={() => void onDeleteAdmin(a)}>
                      删除
                    </Button>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="角色与权限">
        <div className="grid gap-3 md:grid-cols-2">
          {(roles ?? []).map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-100 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-slate-700">{r.name}</div>
                  <div className="text-xs text-slate-400">
                    {r.code} · {r.permissions.length} 项权限 {r.isSystem ? '· 内置' : ''}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => setRolePerm({ ...r })}>
                  配置权限
                </Button>
              </div>
              <div className="mt-2 line-clamp-2 text-xs text-slate-400">{r.remark}</div>
            </div>
          ))}
        </div>
      </Card>

      <Modal open={adminModal !== null} onClose={() => setAdminModal(null)} title={adminModal?.id ? '编辑管理员' : '新增管理员'}>
        {adminModal && (
          <div className="space-y-3">
            <Input placeholder="用户名" value={adminModal.username} disabled={Boolean(adminModal.id)} onChange={(e) => setAdminModal({ ...adminModal, username: e.target.value })} />
            <Input placeholder={adminModal.id ? '新密码（留空不修改）' : '密码'} type="password" value={adminModal.password} onChange={(e) => setAdminModal({ ...adminModal, password: e.target.value })} />
            <Input placeholder="姓名" value={adminModal.realName} onChange={(e) => setAdminModal({ ...adminModal, realName: e.target.value })} />
            <Select value={adminModal.roleCode} onChange={(e) => setAdminModal({ ...adminModal, roleCode: e.target.value })}>
              {(roles ?? []).map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </Select>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAdminModal(null)}>
                取消
              </Button>
              <Button onClick={() => void onSaveAdmin()} disabled={!adminModal.id && (!adminModal.username || !adminModal.password)}>
                保存
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={rolePerm !== null} onClose={() => setRolePerm(null)} title={`角色权限：${rolePerm?.name ?? ''}`} width="max-w-2xl">
        {rolePerm && (
          <div className="space-y-3">
            {Object.entries(permGroups).map(([group, perms]) => (
              <div key={group}>
                <div className="mb-1 text-xs font-semibold text-slate-500">{group}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {perms.map((p) => (
                    <label key={p.code} className="flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        checked={rolePerm.permissions.includes(p.code)}
                        onChange={(e) =>
                          setRolePerm({
                            ...rolePerm,
                            permissions: e.target.checked ? [...rolePerm.permissions, p.code] : rolePerm.permissions.filter((c) => c !== p.code),
                          })
                        }
                      />
                      {p.name}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRolePerm(null)}>
                取消
              </Button>
              <Button onClick={() => void onSaveRolePerms()}>保存权限</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
