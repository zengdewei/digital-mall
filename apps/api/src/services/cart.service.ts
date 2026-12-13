/** 购物车服务 */
import { and, desc, eq, sql } from 'drizzle-orm';
import { cartItems, productSkus, products } from '@digital-mall/database';
import { genId, ERROR_CODES } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';

export async function addToCart(userId: string, productId: string, skuId: string | null, quantity: number): Promise<void> {
  if (quantity <= 0 || quantity > 99) throw new ApiError(ERROR_CODES.VALIDATION, '数量不合法');
  const [product] = await db().select().from(products).where(eq(products.id, productId));
  if (!product || product.status !== 'listed') throw new ApiError(ERROR_CODES.PRODUCT_OFF_SHELF);
  const existing = await db()
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.userId, userId), eq(cartItems.productId, productId), skuId ? eq(cartItems.skuId, skuId) : sql`${cartItems.skuId} IS NULL`));
  if (existing.length > 0) {
    await db()
      .update(cartItems)
      .set({ quantity: sql`LEAST(99, ${cartItems.quantity} + ${quantity})`, updatedAt: new Date() })
      .where(eq(cartItems.id, existing[0]!.id));
  } else {
    await db().insert(cartItems).values({ id: genId('cart'), userId, productId, skuId, quantity });
  }
}

export async function getCart(userId: string) {
  const rows = await db()
    .select({ item: cartItems, product: products, sku: productSkus })
    .from(cartItems)
    .leftJoin(products, eq(products.id, cartItems.productId))
    .leftJoin(productSkus, eq(productSkus.id, cartItems.skuId))
    .where(eq(cartItems.userId, userId))
    .orderBy(desc(cartItems.createdAt));
  return rows
    .filter((r) => r.product)
    .map((r) => ({
      id: r.item.id,
      productId: r.item.productId,
      skuId: r.item.skuId,
      quantity: r.item.quantity,
      productName: r.product!.name,
      productImage: r.product!.image,
      skuName: r.sku?.name ?? null,
      price: r.sku?.price ?? r.product!.minPrice,
      stock: r.sku?.stock ?? r.product!.stockTotal,
      status: r.product!.status,
      deliveryType: r.product!.deliveryType,
    }));
}

export async function updateCartQuantity(userId: string, itemId: string, quantity: number): Promise<void> {
  if (quantity <= 0) return removeCartItem(userId, itemId);
  const [item] = await db().select().from(cartItems).where(and(eq(cartItems.id, itemId), eq(cartItems.userId, userId)));
  if (!item) throw new ApiError(ERROR_CODES.NOT_FOUND);
  await db().update(cartItems).set({ quantity: Math.min(99, quantity), updatedAt: new Date() }).where(eq(cartItems.id, itemId));
}

export async function removeCartItem(userId: string, itemId: string): Promise<void> {
  await db().delete(cartItems).where(and(eq(cartItems.id, itemId), eq(cartItems.userId, userId)));
}

export async function clearCart(userId: string): Promise<void> {
  await db().delete(cartItems).where(eq(cartItems.userId, userId));
}
