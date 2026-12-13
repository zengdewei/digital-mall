/**
 * 初始化种子数据（pnpm db:seed）。
 * 内容：权限/角色/管理员、分类、商品与SKU、卡密库存、双模拟供应商、商品映射、
 *       优惠券、演示用户、轮播与公告、系统配置。
 * 所有写入均做幂等保护（表非空则跳过该段），可安全重复执行。
 */
import { count, eq } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import bcrypt from 'bcryptjs';
import type { Database } from './client';
import {
  admins,
  announcements,
  banners,
  categories,
  coupons,
  inventory,
  permissions,
  productSkus,
  products,
  rolePermissions,
  roles,
  supplierCapabilities,
  supplierConnectors,
  supplierProductMappings,
  supplierProducts,
  suppliers,
  systemConfigs,
  userCoupons,
  users,
} from './schema';
import { PERMISSIONS, ROLE_PRESETS, DEFAULT_SITE_CONFIG, genId, randomCode, money } from '@digital-mall/shared';
import { MOCK_CATALOG } from '@digital-mall/providers';

async function isEmpty(db: Database, table: PgTable): Promise<boolean> {
  const [row] = await db.select({ c: count() }).from(table);
  return Number(row?.c ?? 0) === 0;
}

// ---------------- 分类 ----------------
const CATEGORY_SEED: { slug: string; name: string; icon: string; parent?: string }[] = [
  { slug: 'game', name: '游戏充值', icon: '🎮' },
  { slug: 'game-mobile', name: '手游充值', icon: '📱', parent: 'game' },
  { slug: 'game-pc', name: '端游与平台', icon: '🖥️', parent: 'game' },
  { slug: 'video', name: '视频会员', icon: '🎬' },
  { slug: 'video-cn', name: '国内平台', icon: '🇨🇳', parent: 'video' },
  { slug: 'video-overseas', name: '海外平台', icon: '🌍', parent: 'video' },
  { slug: 'software', name: '软件服务', icon: '💿' },
  { slug: 'telecom', name: '话费流量', icon: '📶' },
  { slug: 'music', name: '音乐娱乐', icon: '🎧' },
  { slug: 'ai', name: 'AI 服务', icon: '🤖' },
];

async function seedRbac(db: Database): Promise<void> {
  if (!(await isEmpty(db, permissions))) return;
  for (const p of PERMISSIONS) {
    await db.insert(permissions).values({ id: genId('perm'), code: p.code, name: p.name, group: p.group }).onConflictDoNothing();
  }
  const permRows = await db.select().from(permissions);
  const permByCode = new Map(permRows.map((r) => [r.code, r.id]));
  for (const preset of ROLE_PRESETS) {
    const roleId = genId('role');
    await db
      .insert(roles)
      .values({ id: roleId, code: preset.code, name: preset.name, remark: preset.remark, isSystem: true })
      .onConflictDoNothing();
    const [roleRow] = await db.select().from(roles).where(eq(roles.code, preset.code));
    for (const code of preset.permissions) {
      const pid = permByCode.get(code);
      if (roleRow && pid) await db.insert(rolePermissions).values({ roleId: roleRow.id, permissionId: pid }).onConflictDoNothing();
    }
  }
  const passwordHash = await bcrypt.hash('admin123', 10);
  await db
    .insert(admins)
    .values({ id: genId('adm'), username: 'admin', passwordHash, realName: '超级管理员', roleCode: 'superadmin', status: 'active' })
    .onConflictDoNothing();
  // 演示采购专员
  const passwordHash2 = await bcrypt.hash('ops123456', 10);
  await db
    .insert(admins)
    .values({ id: genId('adm'), username: 'ops', passwordHash: passwordHash2, realName: '采购专员', roleCode: 'supplier_ops', status: 'active' })
    .onConflictDoNothing();
  console.log('[seed] 权限/角色/管理员 完成（admin/admin123，ops/ops123456）');
}

async function seedCategories(db: Database): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!(await isEmpty(db, categories))) {
    const rows = await db.select().from(categories);
    rows.forEach((r) => map.set(r.slug, r.id));
    return map;
  }
  const slugToId = new Map<string, string>();
  for (const c of CATEGORY_SEED) {
    const id = genId('cat');
    slugToId.set(c.slug, id);
    map.set(c.slug, id);
  }
  for (const c of CATEGORY_SEED) {
    await db
      .insert(categories)
      .values({
        id: slugToId.get(c.slug)!,
        parentId: c.parent ? slugToId.get(c.parent) ?? null : null,
        name: c.name,
        slug: c.slug,
        icon: c.icon,
        sort: CATEGORY_SEED.indexOf(c),
        status: 'listed',
      })
      .onConflictDoNothing();
  }
  console.log('[seed] 分类 完成');
  return map;
}

// ---------------- 商品 ----------------
interface ProductSeedDef {
  slug: string;
  category: string;
  name: string;
  shortDesc: string;
  tags: string[];
  deliveryType: 'card' | 'text' | 'supplier';
  hot?: boolean;
  recommended?: boolean;
  skus: { name: string; price: string; originalPrice?: string }[];
  textTemplate?: string;
}

const PRODUCT_SEED: ProductSeedDef[] = [
  {
    slug: 'wzry-dianquan', category: 'game-mobile', name: '王者荣耀点券直充',
    shortDesc: '官方直充通道，秒级到账，支持全区服', tags: ['秒到', '官方渠道'], deliveryType: 'supplier', hot: true, recommended: true,
    skus: [
      { name: '100点券', price: '4.90', originalPrice: '6.00' },
      { name: '300点券', price: '12.90', originalPrice: '15.00' },
    ],
  },
  {
    slug: 'wzry-zhanling', category: 'game-mobile', name: '王者荣耀战令进阶卡',
    shortDesc: '战令进阶卡自动兑换，下单后自动发货', tags: ['自动发货'], deliveryType: 'card', hot: true,
    skus: [{ name: '进阶卡', price: '45.00', originalPrice: '51.20' }],
  },
  {
    slug: 'genshin-crystal', category: 'game-mobile', name: '原神 创世结晶×3280',
    shortDesc: '米哈游官方便捷充值，支持国际服/国服', tags: ['热门', '官方渠道'], deliveryType: 'supplier', hot: true, recommended: true,
    skus: [{ name: '3280创世结晶', price: '468.00', originalPrice: '508.00' }],
  },
  {
    slug: 'steam-card-50', category: 'game-pc', name: 'Steam 充值卡 50美元',
    shortDesc: '美区Steam充值卡密，即时发货', tags: ['卡密', '即时发货'], deliveryType: 'card', recommended: true,
    skus: [{ name: '$50 面值', price: '329.00' }],
  },
  {
    slug: 'iqiyi-vip-month', category: 'video-cn', name: '爱奇艺黄金VIP月卡',
    shortDesc: '黄金会员月卡卡密，激活即用', tags: ['卡密', '自动发货'], deliveryType: 'card', hot: true,
    skus: [{ name: '月卡', price: '13.90', originalPrice: '19.80' }],
  },
  {
    slug: 'qqvideo-vip-month', category: 'video-cn', name: '腾讯视频VIP月卡',
    shortDesc: '腾讯视频会员月卡，卡密直发', tags: ['卡密'], deliveryType: 'card',
    skus: [{ name: '月卡', price: '16.90', originalPrice: '22.50' }],
  },
  {
    slug: 'bili-vip-month', category: 'video-cn', name: '哔哩哔哩大会员月卡',
    shortDesc: 'B站大会员月卡卡密，支持兑换码激活', tags: ['卡密'], deliveryType: 'card', recommended: true,
    skus: [{ name: '月卡', price: '15.00', originalPrice: '18.00' }],
  },
  {
    slug: 'netflix-premium-month', category: 'video-overseas', name: 'Netflix Premium 一个月',
    shortDesc: '奈飞4K高级会员拼车/独享，稳定续费', tags: ['海外', '独享'], deliveryType: 'card',
    skus: [{ name: '独享 1个月', price: '58.00', originalPrice: '68.00' }],
  },
  {
    slug: 'spotify-premium-3m', category: 'music', name: 'Spotify Premium 三个月',
    shortDesc: 'Spotify 家庭组位/独享位，音质无损', tags: ['海外'], deliveryType: 'card',
    skus: [{ name: '3个月', price: '39.00', originalPrice: '48.00' }],
  },
  {
    slug: 'windows11-pro-key', category: 'software', name: 'Windows 11 Pro 专业版激活密钥',
    shortDesc: '正版零售密钥，永久激活，支持重装', tags: ['永久激活', '零售密钥'], deliveryType: 'card', hot: true,
    skus: [{ name: '零售版密钥', price: '28.00', originalPrice: '45.00' }],
  },
  {
    slug: 'office2021-pro-plus', category: 'software', name: 'Office 2021 专业增强版激活码',
    shortDesc: '批量授权密钥，支持Word/Excel/PPT全家桶', tags: ['批量授权'], deliveryType: 'card',
    skus: [{ name: '激活码', price: '39.90', originalPrice: '68.00' }],
  },
  {
    slug: 'chatgpt-plus-month', category: 'ai', name: 'ChatGPT Plus 独享账号（1个月）',
    shortDesc: '独享邮箱账号，含使用教程，稳定可用', tags: ['独享', 'AI'], deliveryType: 'text', recommended: true,
    textTemplate: '账号：{account}\n密码：{password}\n登录地址：https://chat.openai.com\n使用说明：请勿修改账号邮箱与密码，24小时内完成登录验证。',
    skus: [{ name: '独享 1个月', price: '168.00', originalPrice: '198.00' }],
  },
  {
    slug: 'cmcc-100', category: 'telecom', name: '移动话费充值 100元',
    shortDesc: '全国移动号码话费慢充，24小时内到账', tags: ['慢充'], deliveryType: 'supplier',
    skus: [{ name: '100元', price: '106.00', originalPrice: '100.00' }],
  },
];

async function seedProducts(db: Database, catMap: Map<string, string>): Promise<Map<string, string[]>> {
  // 返回 slug -> skuIds
  const skuMap = new Map<string, string[]>();
  if (!(await isEmpty(db, products))) {
    const rows = await db.select({ id: products.id, slug: products.slug }).from(products);
    const bySlug = new Map(rows.map((r) => [r.slug, r.id]));
    const skuRows = await db.select({ id: productSkus.id, productId: productSkus.productId }).from(productSkus);
    for (const r of skuRows) {
      const slug = rows.find((x) => x.id === r.productId)?.slug;
      if (slug) {
        const arr = skuMap.get(slug) ?? [];
        arr.push(r.id);
        skuMap.set(slug, arr);
      }
    }
    return skuMap;
  }
  for (const def of PRODUCT_SEED) {
    const id = genId('prod');
    const prices = def.skus.map((s) => s.price);
    const minPrice = prices.reduce((a, b) => (Number(a) < Number(b) ? a : b));
    const maxPrice = prices.reduce((a, b) => (Number(a) > Number(b) ? a : b));
    const catId = catMap.get(def.category)!;
    const cardPrefix = def.slug.slice(0, 4).toUpperCase();
    await db.insert(products).values({
      id,
      categoryId: catId,
      name: def.name,
      slug: def.slug,
      shortDesc: def.shortDesc,
      description: [
        `## ${def.name}`,
        '',
        def.shortDesc,
        '',
        '### 购买说明',
        '- 付款成功后系统自动采购并发货，全程无需人工等待。',
        '- 数字商品一经交付，请及时核对内容并妥善保存。',
        '- 如遇交付失败或内容异常，请在 24 小时内提交售后工单。',
      ].join('\n'),
      tags: def.tags,
      status: 'listed',
      deliveryType: def.deliveryType,
      deliveryConfig: def.textTemplate ? { template: def.textTemplate } : null,
      buyNotice: '请确认购买信息（账号/区服/面额）无误后再付款；数字商品虚拟属性特殊，交付后非质量问题不支持退款。',
      afterSaleNotice: '交付失败自动退款；内容异常可在售后工单提交凭证，客服将在 24 小时内处理。',
      isHot: def.hot ?? false,
      isRecommended: def.recommended ?? false,
      sales: 20 + Math.floor(Math.random() * 300),
      stockTotal: def.deliveryType === 'card' ? def.skus.length * 15 : 999,
      minPrice: money(minPrice),
      maxPrice: money(maxPrice),
      originalPrice: def.skus[0]?.originalPrice ?? null,
      sort: PRODUCT_SEED.indexOf(def),
    }).onConflictDoNothing();

    const skuIds: string[] = [];
    for (const [i, sku] of def.skus.entries()) {
      const skuId = genId('sku');
      skuIds.push(skuId);
      await db.insert(productSkus).values({
        id: skuId,
        productId: id,
        name: sku.name,
        price: money(sku.price),
        originalPrice: sku.originalPrice ?? null,
        stock: def.deliveryType === 'card' ? 15 : 999,
        attributes: null,
        status: 'listed',
        sort: i,
      }).onConflictDoNothing();
    }
    skuMap.set(def.slug, skuIds);
  }
  console.log(`[seed] 商品 完成（${PRODUCT_SEED.length} 个）`);
  return skuMap;
}

/** 卡密库存：每个卡密商品导入 15 张卡 */
async function seedInventory(db: Database): Promise<void> {
  if (!(await isEmpty(db, inventory))) return;
  const rows = await db
    .select({ id: products.id, slug: products.slug, skus: productSkus.id, skuName: productSkus.name })
    .from(products)
    .leftJoin(productSkus, eq(productSkus.productId, products.id));
  const bySlug = new Map<string, { productId: string; skuIds: string[] }>();
  for (const r of rows) {
    if (!r.skus) continue;
    const entry = bySlug.get(r.slug) ?? { productId: r.id, skuIds: [] };
    entry.skuIds.push(r.skus);
    bySlug.set(r.slug, entry);
  }
  let total = 0;
  for (const def of PRODUCT_SEED) {
    if (def.deliveryType !== 'card') continue;
    const entry = bySlug.get(def.slug);
    if (!entry) continue;
    const batchNo = `B${Date.now()}${randomCode(3)}`;
    for (const skuId of entry.skuIds) {
      for (let i = 0; i < 15; i++) {
        await db.insert(inventory).values({
          id: genId('inv'),
          productId: entry.productId,
          skuId,
          code: `${def.slug.slice(0, 6).toUpperCase()}-${randomCode(4)}-${randomCode(4)}-${randomCode(4)}`,
          status: 'available',
          batchNo,
        }).onConflictDoNothing();
        total++;
      }
    }
  }
  console.log(`[seed] 卡密库存 完成（${total} 张）`);
}

// ---------------- 供应商 ----------------
async function seedSuppliers(db: Database): Promise<Map<string, string>> {
  const codeMap = new Map<string, string>();
  if (!(await isEmpty(db, suppliers))) {
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    rows.forEach((r) => codeMap.set(r.code, r.id));
    return codeMap;
  }
  const defs = [
    {
      code: 'nebula',
      name: '星云供货中心',
      adapter: 'mock',
      connectorType: 'api',
      paymentMode: 'balance',
      priority: 8,
      syncIntervalMinutes: 30,
      failRate: 0,
      remark: '内置模拟供应商 A：余额自动付款，全自动闭环（种子默认路由优先）',
      contactName: '星云客服',
      contactPhone: '400-000-0001',
    },
    {
      code: 'flashsend',
      name: '闪发直供仓',
      adapter: 'mock',
      connectorType: 'web',
      paymentMode: 'qr_manual',
      priority: 3,
      syncIntervalMinutes: 0,
      failRate: 0,
      remark: '内置模拟供应商 B：需人工扫码付款（用于扫码付款工作台演示与备用路由）',
      contactName: '闪发客服',
      contactPhone: '400-000-0002',
    },
  ];
  for (const def of defs) {
    const id = genId('sup');
    codeMap.set(def.code, id);
    await db.insert(suppliers).values({
      id,
      code: def.code,
      name: def.name,
      adapter: def.adapter,
      connectorType: def.connectorType,
      status: 'enabled',
      baseUrl: 'https://mock-supplier.local/api',
      contactName: def.contactName,
      contactPhone: def.contactPhone,
      remark: def.remark,
      paymentMode: def.paymentMode,
      autoRoute: true,
      priority: def.priority,
      syncIntervalMinutes: def.syncIntervalMinutes,
      successRate: 1,
    }).onConflictDoNothing();
    await db.insert(supplierConnectors).values({
      id: genId('conn'),
      supplierId: id,
      apiEndpoint: def.connectorType === 'api' ? 'https://mock-supplier.local/api' : null,
      headers: null,
      params: null,
      credentialsEncrypted: null,
      extra: { failRate: def.failRate, latencyMs: 120 },
    }).onConflictDoNothing();

    const caps: [string, string][] =
      def.paymentMode === 'balance'
        ? [
            ['productSync', 'api'],
            ['stockSync', 'api'],
            ['priceSync', 'api'],
            ['purchase', 'api'],
            ['payment', 'api'],
            ['orderQuery', 'api'],
            ['delivery', 'api'],
          ]
        : [
            ['productSync', 'web'],
            ['stockSync', 'web'],
            ['priceSync', 'web'],
            ['purchase', 'web'],
            ['payment', 'manual'],
            ['orderQuery', 'web'],
            ['delivery', 'web'],
          ];
    for (const [capability, mode] of caps) {
      await db
        .insert(supplierCapabilities)
        .values({ id: genId('cap'), supplierId: id, capability, mode })
        .onConflictDoNothing();
    }
  }
  console.log('[seed] 供应商 完成（星云供货中心 / 闪发直供仓）');
  return codeMap;
}

/** 供应商商品目录 + 商城商品映射 */
async function seedSupplierCatalog(db: Database, supplierCodeMap: Map<string, string>, productSkuMap: Map<string, string[]>): Promise<void> {
  if (!(await isEmpty(db, supplierProducts))) return;
  const productIdRows = await db.select({ id: products.id, slug: products.slug, skus: productSkus.id, skuName: productSkus.name }).from(products)
    .leftJoin(productSkus, eq(productSkus.productId, products.id));
  const slugToProduct = new Map<string, { id: string; skuIds: string[]; skuNames: string[] }>();
  for (const r of productIdRows) {
    if (!r.skus) continue;
    const e = slugToProduct.get(r.slug) ?? { id: r.id, skuIds: [], skuNames: [] };
    e.skuIds.push(r.skus);
    e.skuNames.push(r.skuName ?? '');
    slugToProduct.set(r.slug, e);
  }

  // 商城 SKU -> 供应商目录条目
  const skuToCatalog: { slug: string; skuIndex: number; catalogId: string }[] = [
    { slug: 'wzry-dianquan', skuIndex: 0, catalogId: 'MP-1001' },
    { slug: 'wzry-dianquan', skuIndex: 1, catalogId: 'MP-1002' },
    { slug: 'wzry-zhanling', skuIndex: 0, catalogId: 'MP-1003' },
    { slug: 'genshin-crystal', skuIndex: 0, catalogId: 'MP-1004' },
    { slug: 'steam-card-50', skuIndex: 0, catalogId: 'MP-1014' },
    { slug: 'iqiyi-vip-month', skuIndex: 0, catalogId: 'MP-1005' },
    { slug: 'qqvideo-vip-month', skuIndex: 0, catalogId: 'MP-1006' },
    { slug: 'bili-vip-month', skuIndex: 0, catalogId: 'MP-1007' },
    { slug: 'netflix-premium-month', skuIndex: 0, catalogId: 'MP-1008' },
    { slug: 'spotify-premium-3m', skuIndex: 0, catalogId: 'MP-1009' },
    { slug: 'windows11-pro-key', skuIndex: 0, catalogId: 'MP-1010' },
    { slug: 'office2021-pro-plus', skuIndex: 0, catalogId: 'MP-1011' },
    { slug: 'chatgpt-plus-month', skuIndex: 0, catalogId: 'MP-1012' },
    { slug: 'cmcc-100', skuIndex: 0, catalogId: 'MP-1013' },
  ];

  for (const code of ['nebula', 'flashsend']) {
    const supplierId = supplierCodeMap.get(code)!;
    const markup = code === 'flashsend' ? 1.05 : 1;
    for (const item of MOCK_CATALOG) {
      await db.insert(supplierProducts).values({
        id: genId('sp'),
        supplierId,
        supplierProductId: item.supplierProductId,
        supplierSkuId: null,
        title: item.title,
        category: item.category ?? null,
        price: money(Math.round(Number(item.price) * markup * 100) / 100),
        stock: item.stock,
        status: item.status,
        raw: null,
      }).onConflictDoNothing();
    }
    for (const m of skuToCatalog) {
      const prod = slugToProduct.get(m.slug);
      if (!prod) continue;
      const skuId = prod.skuIds[m.skuIndex];
      if (!skuId) continue;
      const catalog = MOCK_CATALOG.find((c) => c.supplierProductId === m.catalogId)!;
      await db.insert(supplierProductMappings).values({
        id: genId('map'),
        productId: prod.id,
        skuId,
        supplierId,
        supplierProductId: m.catalogId,
        supplierSkuId: null,
        costPrice: money(Math.round(Number(catalog.price) * markup * 100) / 100),
        supplierStock: catalog.stock,
        supplierStatus: 'active',
        priority: code === 'nebula' ? 5 : 8,
        enabled: true,
      }).onConflictDoNothing();
    }
  }
  console.log('[seed] 供应商商品与映射 完成');
}

// ---------------- 优惠券 / 演示用户 / 轮播 / 公告 / 配置 ----------------
async function seedCoupons(db: Database): Promise<string[]> {
  const ids: string[] = [];
  if (!(await isEmpty(db, coupons))) {
    const rows = await db.select({ id: coupons.id }).from(coupons);
    return rows.map((r) => r.id);
  }
  const defs = [
    { name: '新人立减 5 元', type: 'fixed' as const, amount: '5.00', minAmount: '30.00', totalLimit: 1000, perUserLimit: 1 },
    { name: '满 100 减 10', type: 'fixed' as const, amount: '10.00', minAmount: '100.00', totalLimit: 500, perUserLimit: 2 },
    { name: '会员 95 折券', type: 'percent' as const, amount: '0.00', percent: 95, minAmount: '50.00', totalLimit: 300, perUserLimit: 1 },
  ];
  for (const def of defs) {
    const id = genId('cpn');
    ids.push(id);
    await db.insert(coupons).values({
      id,
      name: def.name,
      type: def.type,
      amount: money(def.amount),
      percent: def.percent ?? null,
      minAmount: money(def.minAmount),
      totalLimit: def.totalLimit,
      perUserLimit: def.perUserLimit,
      startTime: new Date(Date.now() - 86400_000),
      endTime: new Date(Date.now() + 90 * 86400_000),
      status: 'active',
    }).onConflictDoNothing();
  }
  console.log('[seed] 优惠券 完成');
  return ids;
}

async function seedDemoUser(db: Database, couponIds: string[]): Promise<void> {
  if (!(await isEmpty(db, users))) return;
  const passwordHash = await bcrypt.hash('demo123456', 10);
  const userId = genId('usr');
  await db.insert(users).values({
    id: userId,
    username: 'demo',
    email: 'demo@digital-mall.dev',
    phone: '13800000000',
    passwordHash,
    nickname: '演示用户',
    status: 'active',
    balance: '0',
  }).onConflictDoNothing();
  for (const cid of couponIds.slice(0, 1)) {
    await db.insert(userCoupons).values({
      id: genId('uc'),
      userId,
      couponId: cid,
      status: 'unused',
      expiredAt: new Date(Date.now() + 90 * 86400_000),
    }).onConflictDoNothing();
  }
  console.log('[seed] 演示用户 完成（demo / demo123456）');
}

async function seedBanners(db: Database): Promise<void> {
  if (!(await isEmpty(db, banners))) return;
  const defs = [
    { title: '全场数字商品 极速自动发货', subtitle: '多供应商智能路由 · 7×24 自动化履约', bg: 'from-indigo-600 via-blue-600 to-cyan-500', link: '/products' },
    { title: '新用户专享 立减 5 元', subtitle: '下单自动抵扣，首单更优惠', bg: 'from-fuchsia-600 via-pink-600 to-rose-500', link: '/coupons' },
    { title: '热门游戏充值 秒级到账', subtitle: '王者荣耀 / 原神 / Steam 等全品类', bg: 'from-emerald-600 via-teal-600 to-green-500', link: '/category/game' },
  ];
  for (const [i, def] of defs.entries()) {
    await db.insert(banners).values({
      id: genId('bn'),
      title: def.title,
      subtitle: def.subtitle,
      bgColor: def.bg,
      linkUrl: def.link,
      sort: i,
      status: 'listed',
    }).onConflictDoNothing();
  }
  console.log('[seed] 轮播 完成');
}

async function seedAnnouncements(db: Database): Promise<void> {
  if (!(await isEmpty(db, announcements))) return;
  const defs = [
    { title: '平台上线公告', content: '数字优选商城正式上线，聚合多家优质供应商，商品付款后自动采购自动发货。' },
    { title: '发货时效说明', content: '卡密/会员类商品付款后 1 分钟内自动发货；充值类商品由供应商自动处理，一般 3-10 分钟到账。' },
  ];
  for (const [i, def] of defs.entries()) {
    await db.insert(announcements).values({
      id: genId('ann'),
      title: def.title,
      content: def.content,
      pinned: i === 0,
      status: 'listed',
    }).onConflictDoNothing();
  }
  console.log('[seed] 公告 完成');
}

async function seedConfigs(db: Database): Promise<void> {
  if (!(await isEmpty(db, systemConfigs))) return;
  const defs: { key: string; group: string; value: Record<string, unknown>; remark: string }[] = [
    { key: 'site', group: 'site', value: { ...DEFAULT_SITE_CONFIG, autoCompleteHours: 0 }, remark: '站点基础配置（autoCompleteHours=0 表示交付即完成）' },
    { key: 'payment', group: 'payment', value: { feeBps: 60, mockEnabled: true }, remark: '支付配置（手续费万分比）' },
    {
      key: 'procurement',
      group: 'procurement',
      value: { maxRetries: 3, pollIntervalMs: 5000, weights: { price: 45, successRate: 25, deliverySpeed: 15, priority: 10, stability: 5 } },
      remark: '自动采购与供应商路由配置',
    },
    { key: 'sync', group: 'sync', value: { intervalMinutes: 30 }, remark: '商品同步默认周期' },
    { key: 'automation', group: 'automation', value: { mockBrowser: true, concurrency: 2 }, remark: 'Playwright 自动化服务配置' },
  ];
  for (const def of defs) {
    await db.insert(systemConfigs).values({ key: def.key, group: def.group, value: def.value, remark: def.remark }).onConflictDoNothing();
  }
  console.log('[seed] 系统配置 完成');
}

export async function seed(db: Database): Promise<void> {
  await seedRbac(db);
  const catMap = await seedCategories(db);
  const productSkuMap = await seedProducts(db, catMap);
  await seedInventory(db);
  const supplierMap = await seedSuppliers(db);
  await seedSupplierCatalog(db, supplierMap, productSkuMap);
  const couponIds = await seedCoupons(db);
  await seedDemoUser(db, couponIds);
  await seedBanners(db);
  await seedAnnouncements(db);
  await seedConfigs(db);
  console.log('[seed] 全部种子数据完成');
}
