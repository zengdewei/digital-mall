/** 权限目录 / 角色预设 / 系统常量 */

export interface PermissionDef {
  code: string;
  name: string;
  group: string;
}

/** 全部后台权限点（初始化时写入 permissions 表，角色按需绑定） */
export const PERMISSIONS: PermissionDef[] = [
  { code: 'dashboard:view', name: '查看仪表盘', group: '后台' },
  { code: 'product:view', name: '查看商品', group: '商品' },
  { code: 'product:manage', name: '商品管理', group: '商品' },
  { code: 'category:manage', name: '分类管理', group: '商品' },
  { code: 'user:view', name: '查看用户', group: '用户' },
  { code: 'user:manage', name: '用户管理', group: '用户' },
  { code: 'order:view', name: '查看订单', group: '订单' },
  { code: 'order:manage', name: '订单管理', group: '订单' },
  { code: 'refund:manage', name: '退款处理', group: '订单' },
  { code: 'supplier:view', name: '查看供应商', group: '供应商' },
  { code: 'supplier:manage', name: '供应商管理', group: '供应商' },
  { code: 'supplier-product:manage', name: '供应商商品与映射', group: '供应商' },
  { code: 'sync:manage', name: '商品同步', group: '供应商' },
  { code: 'procurement:view', name: '查看采购', group: '采购' },
  { code: 'procurement:manage', name: '采购管理', group: '采购' },
  { code: 'payment-task:manage', name: '付款工作台', group: '采购' },
  { code: 'delivery:manage', name: '交付管理', group: '交付' },
  { code: 'finance:view', name: '查看财务', group: '财务' },
  { code: 'finance:manage', name: '财务管理', group: '财务' },
  { code: 'coupon:manage', name: '优惠券管理', group: '营销' },
  { code: 'ticket:manage', name: '工单管理', group: '售后' },
  { code: 'automation:view', name: '查看自动化任务', group: '自动化' },
  { code: 'automation:manage', name: '自动化任务管理', group: '自动化' },
  { code: 'system:manage', name: '系统设置', group: '系统' },
  { code: 'admin:manage', name: '管理员与角色', group: '系统' },
  { code: 'log:view', name: '查看日志', group: '系统' },
];

export const PERMISSION_CODES = PERMISSIONS.map((p) => p.code);

/** 角色预设 */
export const ROLE_PRESETS: { code: string; name: string; permissions: string[]; remark: string }[] = [
  {
    code: 'superadmin',
    name: '超级管理员',
    permissions: PERMISSION_CODES,
    remark: '拥有全部权限',
  },
  {
    code: 'operator',
    name: '运营专员',
    permissions: [
      'dashboard:view',
      'product:view',
      'product:manage',
      'category:manage',
      'order:view',
      'order:manage',
      'coupon:manage',
      'ticket:manage',
    ],
    remark: '商品/订单/营销/售后日常运营',
  },
  {
    code: 'supplier_ops',
    name: '采购专员',
    permissions: [
      'dashboard:view',
      'supplier:view',
      'supplier:manage',
      'supplier-product:manage',
      'sync:manage',
      'procurement:view',
      'procurement:manage',
      'payment-task:manage',
      'delivery:manage',
      'automation:view',
    ],
    remark: '供应商接入、采购与扫码付款工作台',
  },
  {
    code: 'finance',
    name: '财务专员',
    permissions: ['dashboard:view', 'finance:view', 'finance:manage', 'refund:manage', 'order:view'],
    remark: '财务报表与退款处理',
  },
];

/** 供应商评分默认权重（综合评分策略） */
export const DEFAULT_ROUTE_WEIGHTS = {
  price: 45, // 价格越低分越高
  successRate: 25, // 历史成功率
  deliverySpeed: 15, // 历史平均交付速度
  priority: 10, // 管理员配置的优先级
  stability: 5, // 近期异常率惩罚
};

/** 系统默认配置（system_configs 表 site 分组） */
export const DEFAULT_SITE_CONFIG = {
  siteName: '数字优选',
  siteSlogan: '多供应商聚合 · 数字商品极速自动发货',
  announcement: '本站为数字商品聚合商城，付款成功后系统将自动为您采购并发货。',
  serviceEmail: 'support@digital-mall.example.com',
  serviceQQ: '800123456',
  icpBeian: 'ICP备00000000号（示例）',
  autoCompleteHours: 24,
};

/** 每页最大条数 */
export const MAX_PAGE_SIZE = 100;
