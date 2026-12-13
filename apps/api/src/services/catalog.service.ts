/** 商城目录服务：分类树 / 商品列表 / 商品详情 / 首页聚合 */
import { and, asc, desc, eq, gte, inArray, like, or, sql } from 'drizzle-orm';
import { announcements, banners, categories, productSkus, products, supplierProductMappings, type Category } from '@digital-mall/database';
import { ERROR_CODES, type CategoryDTO, type ProductCardDTO, type ProductDetailDTO, PRODUCT_DELIVERY_TYPE_LABELS } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';

export async function getCategoryTree(): Promise<CategoryDTO[]> {
  const rows = await db().select().from(categories).where(eq(categories.status, 'listed')).orderBy(asc(categories.sort));
  const productCounts = await db()
    .select({ categoryId: products.categoryId, c: sql<number>`count(*)::int` })
    .from(products)
    .where(eq(products.status, 'listed'))
    .groupBy(products.categoryId);
  const countMap = new Map(productCounts.map((r) => [r.categoryId, Number(r.c)]));
  const byId = new Map<string, CategoryDTO>();
  for (const row of rows) {
    byId.set(row.id, { id: row.id, parentId: row.parentId, name: row.name, slug: row.slug, icon: row.icon, sort: row.sort, productCount: countMap.get(row.id) ?? 0, children: [] });
  }
  const tree: CategoryDTO[] = [];
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) byId.get(node.parentId)!.children!.push(node);
    else tree.push(node);
  }
  // 父分类商品数聚合全部子分类
  const aggregate = (node: CategoryDTO): number => {
    let total = countMap.get(node.id) ?? 0;
    for (const child of node.children ?? []) total += aggregate(child);
    node.productCount = total;
    return total;
  };
  for (const root of tree) aggregate(root);
  return tree;
}

function toCard(row: typeof products.$inferSelect, categoryName?: string): ProductCardDTO {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    categoryId: row.categoryId,
    categoryName,
    shortDesc: row.shortDesc,
    image: row.image,
    tags: row.tags,
    price: row.minPrice,
    minPrice: row.minPrice,
    maxPrice: row.maxPrice,
    originalPrice: row.originalPrice,
    sales: row.sales,
    status: row.status,
    isHot: row.isHot,
    isRecommended: row.isRecommended,
    stockTotal: row.stockTotal,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface ProductListQuery {
  categoryId?: string;
  categorySlug?: string;
  q?: string;
  tag?: string;
  sort?: 'newest' | 'sales' | 'price_asc' | 'price_desc';
  hot?: boolean;
  recommended?: boolean;
  page: number;
  pageSize: number;
}

export async function listProducts(query: ProductListQuery): Promise<{ items: ProductCardDTO[]; total: number; page: number; pageSize: number }> {
  const conditions = [eq(products.status, 'listed')];
  if (query.categorySlug || query.categoryId) {
    let categoryId = query.categoryId;
    if (query.categorySlug) {
      const [cat] = await db().select().from(categories).where(eq(categories.slug, query.categorySlug));
      if (!cat) throw new ApiError(ERROR_CODES.NOT_FOUND, '分类不存在');
      categoryId = cat.id;
    }
    // 包含子分类
    const children = await db().select({ id: categories.id }).from(categories).where(eq(categories.parentId, categoryId!));
    const ids = [categoryId!, ...children.map((c) => c.id)];
    conditions.push(inArray(products.categoryId, ids));
  }
  if (query.q) {
    conditions.push(or(like(products.name, `%${query.q}%`), like(products.shortDesc, `%${query.q}%`))!);
  }
  if (query.tag) conditions.push(sql`${products.tags} ? ${query.tag}`);
  if (query.hot) conditions.push(eq(products.isHot, true));
  if (query.recommended) conditions.push(eq(products.isRecommended, true));
  const where = and(...conditions);
  const orderMap = {
    newest: desc(products.createdAt),
    sales: desc(products.sales),
    price_asc: asc(products.minPrice),
    price_desc: desc(products.minPrice),
  };
  const order = orderMap[query.sort ?? 'newest'] ?? orderMap.newest;
  const rows = await db()
    .select({ product: products, categoryName: categories.name })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(where)
    .orderBy(order)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(products).where(where);
  return { items: rows.map((r) => toCard(r.product, r.categoryName ?? undefined)), total: Number(cnt?.c ?? 0), page: query.page, pageSize: query.pageSize };
}

export async function getProductDetail(idOrSlug: string): Promise<ProductDetailDTO> {
  const [row] = await db()
    .select()
    .from(products)
    .where(or(eq(products.id, idOrSlug), eq(products.slug, idOrSlug)));
  if (!row) throw new ApiError(ERROR_CODES.PRODUCT_NOT_FOUND);
  const skus = await db().select().from(productSkus).where(and(eq(productSkus.productId, row.id), eq(productSkus.status, 'listed'))).orderBy(asc(productSkus.sort));
  const [cat] = await db().select().from(categories).where(eq(categories.id, row.categoryId));
  // 供应商库存聚合（supplier 交付商品）
  let stockTotal = row.stockTotal;
  if (row.deliveryType === 'supplier') {
    const [agg] = await db()
      .select({ stock: sql<number>`coalesce(sum(${supplierProductMappings.supplierStock}), 0)::int` })
      .from(supplierProductMappings)
      .where(and(eq(supplierProductMappings.productId, row.id), eq(supplierProductMappings.enabled, true), eq(supplierProductMappings.supplierStatus, 'active')));
    stockTotal = Number(agg?.stock ?? 0) || row.stockTotal;
  }
  return {
    ...toCard(row, cat?.name ?? undefined),
    description: row.description,
    buyNotice: row.buyNotice,
    afterSaleNotice: row.afterSaleNotice,
    deliveryTypeLabel: PRODUCT_DELIVERY_TYPE_LABELS[row.deliveryType],
    images: row.images.length ? row.images : row.image ? [row.image] : [],
    skus: skus.map((s) => ({
      id: s.id,
      name: s.name,
      price: s.price,
      originalPrice: s.originalPrice,
      stock: s.stock,
      attributes: s.attributes,
    })),
    minPrice: row.minPrice,
    maxPrice: row.maxPrice,
    stockTotal,
  };
}

/** 首页聚合数据 */
export async function getHomeData() {
  const [bannerRows, categoryTree, hotRows, recRows, newRows, announcementRows] = await Promise.all([
    db().select().from(banners).where(eq(banners.status, 'listed')).orderBy(asc(banners.sort)),
    getCategoryTree(),
    listProducts({ hot: true, page: 1, pageSize: 8, sort: 'sales' }),
    listProducts({ recommended: true, page: 1, pageSize: 8, sort: 'sales' }),
    listProducts({ page: 1, pageSize: 8, sort: 'newest' }),
    db().select().from(announcements).where(eq(announcements.status, 'listed')).orderBy(desc(announcements.pinned), desc(announcements.createdAt)).limit(5),
  ]);
  return {
    banners: bannerRows.map((b) => ({ id: b.id, title: b.title, subtitle: b.subtitle, image: b.image, linkUrl: b.linkUrl, bgColor: b.bgColor })),
    categories: categoryTree,
    hot: hotRows.items,
    recommended: recRows.items,
    latest: newRows.items,
    announcements: announcementRows.map((a) => ({ id: a.id, title: a.title, content: a.content, pinned: a.pinned, createdAt: a.createdAt })),
  };
}

/** 管理端商品列表（全状态） */
export async function adminListProducts(query: { page: number; pageSize: number; q?: string; categoryId?: string; status?: string }) {
  const conditions = [];
  if (query.q) conditions.push(or(like(products.name, `%${query.q}%`), like(products.slug, `%${query.q}%`))!);
  if (query.categoryId) conditions.push(eq(products.categoryId, query.categoryId));
  if (query.status) conditions.push(eq(products.status, query.status as never));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db()
    .select({ product: products, categoryName: categories.name })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(where)
    .orderBy(desc(products.createdAt))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(products).where(where);
  return { items: rows.map((r) => ({ ...toCard(r.product, r.categoryName ?? undefined), description: r.product.description })), total: Number(cnt?.c ?? 0), page: query.page, pageSize: query.pageSize };
}

export async function getCategoriesAll(): Promise<Category[]> {
  return db().select().from(categories).orderBy(asc(categories.sort));
}
