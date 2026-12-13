/**
 * 模拟供应商商品目录（外部供应商未提供 API 时的可运行模拟实现）。
 * 目录 ID 稳定，种子数据的商品映射与 E2E 测试均依赖这些 ID。
 */
import type { SupplierProductItem } from '@digital-mall/supplier-sdk';

export interface MockCatalogItem extends SupplierProductItem {
  supplierProductId: string;
}

export const MOCK_CATALOG: MockCatalogItem[] = [
  { supplierProductId: 'MP-1001', title: '王者荣耀 100点券', category: 'game', price: '3.20', stock: 9999, status: 'active' },
  { supplierProductId: 'MP-1002', title: '王者荣耀 300点券', category: 'game', price: '9.50', stock: 5000, status: 'active' },
  { supplierProductId: 'MP-1003', title: '王者荣耀 战令进阶卡', category: 'game', price: '33.00', stock: 800, status: 'active' },
  { supplierProductId: 'MP-1004', title: '原神 创世结晶×3280', category: 'game', price: '385.00', stock: 300, status: 'active' },
  { supplierProductId: 'MP-1005', title: '爱奇艺黄金会员月卡', category: 'video', price: '9.80', stock: 2000, status: 'active' },
  { supplierProductId: 'MP-1006', title: '腾讯视频VIP月卡', category: 'video', price: '12.50', stock: 1500, status: 'active' },
  { supplierProductId: 'MP-1007', title: '哔哩哔哩大会员月卡', category: 'video', price: '10.80', stock: 1600, status: 'active' },
  { supplierProductId: 'MP-1008', title: 'Netflix Premium 1个月', category: 'video', price: '42.00', stock: 200, status: 'active' },
  { supplierProductId: 'MP-1009', title: 'Spotify Premium 3个月', category: 'music', price: '28.00', stock: 350, status: 'active' },
  { supplierProductId: 'MP-1010', title: 'Windows 11 Pro 激活密钥', category: 'software', price: '18.00', stock: 500, status: 'active' },
  { supplierProductId: 'MP-1011', title: 'Office 2021 专业增强版激活码', category: 'software', price: '28.00', stock: 400, status: 'active' },
  { supplierProductId: 'MP-1012', title: 'ChatGPT Plus 独享账号 1个月', category: 'ai', price: '128.00', stock: 120, status: 'active' },
  { supplierProductId: 'MP-1013', title: '移动话费充值 100元', category: 'telecom', price: '98.60', stock: 1000, status: 'active' },
  { supplierProductId: 'MP-1014', title: 'Steam 充值卡 50美元', category: 'game', price: '265.00', stock: 150, status: 'active' },
  { supplierProductId: 'MP-1015', title: '迅雷超级会员月卡', category: 'software', price: '12.00', stock: 900, status: 'active' },
  { supplierProductId: 'MP-1016', title: '百度网盘SVIP月卡', category: 'software', price: '15.00', stock: 700, status: 'active' },
];

export function mockCatalogItem(id: string): MockCatalogItem | undefined {
  return MOCK_CATALOG.find((i) => i.supplierProductId === id);
}
