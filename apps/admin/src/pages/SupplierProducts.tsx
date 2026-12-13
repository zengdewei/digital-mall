/** 供应商商品列表 */
import { useState } from 'react';
import { useAdminPage } from '../api/hooks';
import { formatDateTime } from '@digital-mall/shared';
import { Card, Input, Pagination, Select, Table, Td } from '../components/ui';

interface SupplierProductRow {
  id: string;
  supplierName?: string;
  supplierProductId: string;
  title: string;
  category: string | null;
  price: string;
  stock: number;
  status: string;
  updatedAt: string;
}

export default function SupplierProducts(): JSX.Element {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const { data, isLoading } = useAdminPage<SupplierProductRow>('supplier-products', '/api/admin/supplier-products', {
    page,
    pageSize: 20,
    q: q || undefined,
    supplierId: supplierId || undefined,
  });

  return (
    <div className="space-y-4">
      <Card title="供应商商品（同步得到的供应商侧目录）">
        <div className="mb-3 flex gap-2">
          <Input className="max-w-xs" placeholder="搜索商品标题" value={q} onChange={(e) => setQ(e.target.value)} />
          <Input className="max-w-[220px]" placeholder="供应商 ID（可选，精确过滤）" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} />
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['供应商商品ID', '标题', '供应商', '成本价', '库存', '状态', '更新时间']}>
              {data?.items.map((p) => (
                <tr key={p.id} className="border-b border-slate-50 last:border-0">
                  <Td className="font-mono text-xs">{p.supplierProductId}</Td>
                  <Td className="max-w-[260px] truncate">{p.title}</Td>
                  <Td>{p.supplierName}</Td>
                  <Td>¥{p.price}</Td>
                  <Td>{p.stock}</Td>
                  <Td>
                    <span className={p.status === 'active' ? 'text-emerald-600' : 'text-slate-400'}>{p.status === 'active' ? '在售' : '已下架'}</span>
                  </Td>
                  <Td className="text-xs text-slate-400">{formatDateTime(p.updatedAt)}</Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
