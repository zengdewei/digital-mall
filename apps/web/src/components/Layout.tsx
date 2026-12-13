/** 站点布局：顶部导航 + 内容 + 底部 */
import { useEffect, useState } from 'react';
import { Link, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../store/auth';
import { useCart } from '../api/hooks';
import { useCategories } from '../api/hooks';

export function SiteLayout(): JSX.Element {
  const { user, logout, setCartCount } = useAuth();
  const navigate = useNavigate();
  const { data: categories } = useCategories();
  const { data: cart } = useCart(Boolean(user));
  const [search] = useSearchParams();
  const [keyword, setKeyword] = useState(search.get('q') ?? '');
  const qc = useQueryClient();

  useEffect(() => {
    setCartCount(cart?.length ?? 0);
  }, [cart, setCartCount]);

  const onLogout = (): void => {
    logout();
    void qc.invalidateQueries();
    navigate('/');
  };

  const onSearch = (e: React.FormEvent): void => {
    e.preventDefault();
    navigate(`/products?q=${encodeURIComponent(keyword.trim())}`);
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* 顶部公告条 */}
      <div className="bg-slate-900 text-xs text-slate-300">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-1.5">
          <span>数字优选 · 多供应商聚合 · 付款后自动采购自动发货</span>
          <div className="flex items-center gap-3">
            <Link to="/help" className="hover:text-white">
              帮助中心
            </Link>
            {user ? (
              <>
                <Link to="/user" className="hover:text-white">
                  用户中心
                </Link>
                <button onClick={onLogout} className="hover:text-white">
                  退出
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="hover:text-white">
                  登录
                </Link>
                <Link to="/register" className="hover:text-white">
                  注册
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 主导航 */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-cyan-500 text-lg font-bold text-white">D</div>
            <div>
              <div className="text-lg font-bold text-slate-800">数字优选</div>
              <div className="-mt-0.5 text-[10px] text-slate-400">DIGITAL MALL</div>
            </div>
          </Link>
          <form onSubmit={onSearch} className="hidden flex-1 items-center md:flex">
            <div className="flex h-10 w-full max-w-xl overflow-hidden rounded-full border border-brand-200 bg-brand-50/60">
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索商品名称，如：爱奇艺、Windows 11、王者荣耀"
                className="flex-1 bg-transparent px-4 text-sm outline-none"
              />
              <button type="submit" className="bg-brand-600 px-6 text-sm font-medium text-white hover:bg-brand-700">
                搜索
              </button>
            </div>
          </form>
          <div className="ml-auto flex items-center gap-4">
            <Link to="/cart" className="relative text-sm text-slate-600 hover:text-brand-600">
              🛒 购物车
              {useAuth.getState().cartCount > 0 && (
                <span className="absolute -right-3 -top-2 rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{useAuth.getState().cartCount}</span>
              )}
            </Link>
            {user ? (
              <Link to="/user" className="text-sm font-medium text-brand-600 hover:text-brand-700">
                {user.nickname ?? user.username}
              </Link>
            ) : (
              <Link to="/login" className="text-sm font-medium text-brand-600 hover:text-brand-700">
                登录 / 注册
              </Link>
            )}
          </div>
        </div>
        {/* 分类导航 */}
        <div className="border-t border-slate-100">
          <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 py-1.5 text-sm">
            <Link to="/products" className="whitespace-nowrap rounded-full px-3 py-1 text-slate-600 hover:bg-brand-50 hover:text-brand-600">
              全部商品
            </Link>
            {(categories ?? []).map((cat) => (
              <Link
                key={cat.id}
                to={`/category/${cat.slug}`}
                className="whitespace-nowrap rounded-full px-3 py-1 text-slate-600 hover:bg-brand-50 hover:text-brand-600"
              >
                {cat.icon ? `${cat.icon} ` : ''}
                {cat.name}
              </Link>
            ))}
            <Link to="/coupons" className="whitespace-nowrap rounded-full px-3 py-1 text-rose-500 hover:bg-rose-50">
              🎫 领券中心
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-4">
          <div>
            <div className="mb-2 text-base font-bold text-slate-700">数字优选</div>
            <p className="text-xs leading-5 text-slate-400">多供应商数字商品聚合分销商城，聚合优质货源，自动采购、自动发货，7×24 极速履约。</p>
          </div>
          <div>
            <div className="mb-2 text-sm font-semibold text-slate-600">帮助中心</div>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <Link to="/help" className="hover:text-brand-600">
                  购买须知
                </Link>
              </li>
              <li>
                <Link to="/help" className="hover:text-brand-600">
                  自动发货说明
                </Link>
              </li>
              <li>
                <Link to="/help" className="hover:text-brand-600">
                  退款政策
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <div className="mb-2 text-sm font-semibold text-slate-600">快速入口</div>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <Link to="/user/orders" className="hover:text-brand-600">
                  我的订单
                </Link>
              </li>
              <li>
                <Link to="/user/tickets" className="hover:text-brand-600">
                  售后工单
                </Link>
              </li>
              <li>
                <Link to="/coupons" className="hover:text-brand-600">
                  领券中心
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <div className="mb-2 text-sm font-semibold text-slate-600">联系我们</div>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>客服邮箱：support@digital-mall.example.com</li>
              <li>客服时间：7×24 小时</li>
              <li>ICP备00000000号（示例）</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-100 py-3 text-center text-xs text-slate-400">© {new Date().getFullYear()} 数字优选 Digital Mall · 演示站点</div>
      </footer>
    </div>
  );
}
