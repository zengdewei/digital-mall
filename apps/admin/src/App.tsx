import { Routes, Route, Navigate } from 'react-router-dom';
import { AdminLayout } from './components/AdminLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Products from './pages/Products';
import Categories from './pages/Categories';
import Users from './pages/Users';
import Orders from './pages/Orders';
import Suppliers from './pages/Suppliers';
import SupplierProducts from './pages/SupplierProducts';
import Mappings from './pages/Mappings';
import SyncTasks from './pages/SyncTasks';
import Procurements from './pages/Procurements';
import PaymentWorkbench from './pages/PaymentWorkbench';
import Deliveries from './pages/Deliveries';
import Finance from './pages/Finance';
import Coupons from './pages/Coupons';
import Tickets from './pages/Tickets';
import SystemSettings from './pages/SystemSettings';
import AdminsRoles from './pages/AdminsRoles';
import AuditLogs from './pages/AuditLogs';
import AutomationJobs from './pages/AutomationJobs';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<AdminLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/products" element={<Products />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/users" element={<Users />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/suppliers" element={<Suppliers />} />
        <Route path="/supplier-products" element={<SupplierProducts />} />
        <Route path="/mappings" element={<Mappings />} />
        <Route path="/sync" element={<SyncTasks />} />
        <Route path="/procurements" element={<Procurements />} />
        <Route path="/payment-workbench" element={<PaymentWorkbench />} />
        <Route path="/deliveries" element={<Deliveries />} />
        <Route path="/finance" element={<Finance />} />
        <Route path="/coupons" element={<Coupons />} />
        <Route path="/tickets" element={<Tickets />} />
        <Route path="/system/settings" element={<SystemSettings />} />
        <Route path="/system/admins" element={<AdminsRoles />} />
        <Route path="/system/logs" element={<AuditLogs />} />
        <Route path="/automation" element={<AutomationJobs />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
