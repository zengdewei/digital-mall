import { Routes, Route } from 'react-router-dom';
import { SiteLayout } from './components/Layout';
import { UserLayout } from './pages/user/UserLayout';
import Home from './pages/Home';
import Products from './pages/Products';
import ProductDetail from './pages/ProductDetail';
import Login from './pages/Login';
import Register from './pages/Register';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import PayPage from './pages/PayPage';
import PayResult from './pages/PayResult';
import CouponsPage from './pages/Coupons';
import Help from './pages/Help';
import Profile from './pages/user/Profile';
import UserOrders from './pages/user/Orders';
import OrderDetail from './pages/user/OrderDetail';
import UserRefunds from './pages/user/Refunds';
import UserTickets from './pages/user/Tickets';
import TicketDetail from './pages/user/TicketDetail';
import Notifications from './pages/user/Notifications';
import UserCoupons from './pages/user/MyCoupons';
import Transactions from './pages/user/Transactions';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/products" element={<Products />} />
        <Route path="/products/:id" element={<ProductDetail />} />
        <Route path="/category/:slug" element={<Products />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/pay/:orderNo" element={<PayPage />} />
        <Route path="/pay/result" element={<PayResult />} />
        <Route path="/coupons" element={<CouponsPage />} />
        <Route path="/help" element={<Help />} />
      </Route>
      <Route path="/user" element={<UserLayout />}>
        <Route index element={<Profile />} />
        <Route path="orders" element={<UserOrders />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="refunds" element={<UserRefunds />} />
        <Route path="tickets" element={<UserTickets />} />
        <Route path="tickets/:id" element={<TicketDetail />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="coupons" element={<UserCoupons />} />
        <Route path="transactions" element={<Transactions />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
