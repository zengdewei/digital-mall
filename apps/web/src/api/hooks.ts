/** TanStack Query 数据钩子：商城全部接口 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CategoryDTO, CouponDTO, OrderDTO, ProductCardDTO, ProductDetailDTO, TicketDTO, UserCouponDTO, PageResult } from '@digital-mall/shared';
import { apiGet, apiPost, apiPut, apiDelete } from './client';

export interface HomeData {
  banners: { id: string; title: string; subtitle: string | null; image: string | null; linkUrl: string | null; bgColor: string | null }[];
  categories: CategoryDTO[];
  hot: ProductCardDTO[];
  recommended: ProductCardDTO[];
  latest: ProductCardDTO[];
  announcements: { id: string; title: string; content: string; pinned: boolean; createdAt: string }[];
}

export function useHome() {
  return useQuery({ queryKey: ['home'], queryFn: () => apiGet<HomeData>('/api/home'), staleTime: 30_000 });
}

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: () => apiGet<CategoryDTO[]>('/api/categories'), staleTime: 60_000 });
}

export function useProducts(params: Record<string, unknown>) {
  return useQuery({
    queryKey: ['products', params],
    queryFn: () => apiGet<PageResult<ProductCardDTO>>('/api/products', params),
    placeholderData: (prev) => prev,
  });
}

export function useProduct(idOrSlug: string | undefined) {
  return useQuery({
    queryKey: ['product', idOrSlug],
    queryFn: () => apiGet<ProductDetailDTO>(`/api/products/${idOrSlug}`),
    enabled: Boolean(idOrSlug),
  });
}

export function useAvailableCoupons(enabled = true) {
  return useQuery({ queryKey: ['coupons'], queryFn: () => apiGet<CouponDTO[]>('/api/coupons'), enabled });
}

export function useMyCoupons(enabled = true) {
  return useQuery({ queryKey: ['my-coupons'], queryFn: () => apiGet<UserCouponDTO[]>('/api/users/coupons'), enabled });
}

export function useClaimCoupon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (couponId: string) => apiPost('/api/users/coupons/claim', { couponId }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['my-coupons'] });
      void qc.invalidateQueries({ queryKey: ['coupons'] });
    },
  });
}

// ---------------- 购物车 ----------------
export interface CartItemView {
  id: string;
  productId: string;
  skuId: string | null;
  quantity: number;
  productName: string;
  productImage: string | null;
  skuName: string | null;
  price: string;
  stock: number;
  status: string;
  deliveryType: string;
}

export function useCart(enabled = true) {
  return useQuery({ queryKey: ['cart'], queryFn: () => apiGet<CartItemView[]>('/api/cart'), enabled });
}

export function useCartMutations() {
  const qc = useQueryClient();
  const invalidate = (): void => {
    void qc.invalidateQueries({ queryKey: ['cart'] });
  };
  const add = useMutation({
    mutationFn: (input: { productId: string; skuId?: string; quantity: number }) => apiPost<CartItemView[]>('/api/cart', input),
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: (input: { id: string; quantity: number }) => apiPut<CartItemView[]>(`/api/cart/${input.id}`, { quantity: input.quantity }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<CartItemView[]>(`/api/cart/${id}`),
    onSuccess: invalidate,
  });
  const clear = useMutation({ mutationFn: () => apiDelete<CartItemView[]>('/api/cart'), onSuccess: invalidate });
  return { add, update, remove, clear };
}

// ---------------- 订单 ----------------
export interface OrderDetail {
  order: OrderDTO & {
    paidAt: string | null;
    completedAt: string | null;
    cancelledAt: string | null;
    expireAt: string | null;
    adminRemark: string | null;
    cancelReason: string | null;
  };
  items: OrderDTO['items'];
  payments: { id: string; paymentNo: string; status: string; method: string; amount: string; qrCodeUrl: string | null; expireAt: string | null; createdAt: string }[];
  deliveries: { id: string; type: string; status: string; deliveredAt: string | null }[];
  procurements: { id: string; procurementNo: string; status: string; supplierName: string | null; costPrice: string }[];
  refunds: { id: string; refundNo: string; amount: string; status: string; reason: string; adminRemark: string | null; createdAt: string }[];
}

export function useOrders(status?: string) {
  return useQuery({
    queryKey: ['orders', status ?? 'all'],
    queryFn: () => apiGet<PageResult<OrderDTO & { paidAt: string | null }>>('/api/orders', { status: status ?? 'all', page: 1, pageSize: 50 }),
  });
}

export function useOrder(orderId: string | undefined) {
  return useQuery({
    queryKey: ['order', orderId],
    queryFn: () => apiGet<OrderDetail>(`/api/orders/${orderId}`),
    enabled: Boolean(orderId),
    refetchInterval: (query) => {
      const data = query.state.data;
      const st = data?.order.status;
      if (st && ['pending_purchase', 'purchasing', 'pending_delivery'].includes(st)) return 3000;
      return false;
    },
  });
}

export interface DeliveryView {
  id: string;
  deliveryNo: string;
  type: string;
  status: string;
  content: string | null;
  fileUrl: string | null;
  fileName: string | null;
  downloadExpireAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export function useOrderDeliveries(orderId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['deliveries', orderId],
    queryFn: () => apiGet<DeliveryView[]>(`/api/orders/${orderId}/deliveries`),
    enabled: Boolean(orderId) && enabled,
  });
}

// ---------------- 工单 / 通知 ----------------
export function useTickets() {
  return useQuery({ queryKey: ['tickets'], queryFn: () => apiGet<PageResult<TicketDTO>>('/api/tickets', { page: 1, pageSize: 50 }) });
}

export function useTicket(id: string | undefined) {
  return useQuery({ queryKey: ['ticket', id], queryFn: () => apiGet<TicketDTO>(`/api/tickets/${id}`), enabled: Boolean(id) });
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  content: string;
  orderId: string | null;
  read: boolean;
  createdAt: string;
}

export function useNotifications() {
  return useQuery({ queryKey: ['notifications'], queryFn: () => apiGet<{ items: NotificationItem[]; total: number; unread: number }>('/api/users/notifications', { page: 1, pageSize: 50 }) });
}

export function useMarkNotifications() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { ids?: string[]; all?: boolean }) => apiPost('/api/users/notifications/read', input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
