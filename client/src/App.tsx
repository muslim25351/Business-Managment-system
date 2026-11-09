import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from './lib/auth';
import { Layout } from './components/Layout';
import LoginPage from './pages/LoginPage';
import SetupPage from './pages/SetupPage';

const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const SalesDashboard = lazy(() => import('./pages/SalesDashboard'));
const ProductsPage = lazy(() => import('./pages/ProductsPage'));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage'));
const SuppliersPage = lazy(() => import('./pages/SuppliersPage'));
const InventoryPage = lazy(() => import('./pages/InventoryPage'));
const StockInPage = lazy(() => import('./pages/StockInPage'));
const PosPage = lazy(() => import('./pages/PosPage'));
const TransactionsPage = lazy(() => import('./pages/TransactionsPage'));
const SaleDetailPage = lazy(() => import('./pages/SaleDetailPage'));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const MyReportsPage = lazy(() => import('./pages/MyReportsPage'));
const SalespeoplePage = lazy(() => import('./pages/SalespeoplePage'));
const SalespersonDetailPage = lazy(() => import('./pages/SalespersonDetailPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AuditLogPage = lazy(() => import('./pages/AuditLogPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function FullPageSpinner() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { token, user, loading } = useAuth();
  const location = useLocation();
  if (!token) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (loading || !user) return <FullPageSpinner />;
  return <>{children}</>;
}

/** Frontend guard for admin pages (the API enforces the same rule). */
function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  return isAdmin ? <>{children}</> : <Navigate to="/" replace />;
}

export default function App() {
  const { isAdmin } = useAuth();
  const admin = (el: ReactNode) => <AdminOnly>{el}</AdminOnly>;

  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={isAdmin ? <AdminDashboard /> : <SalesDashboard />} />
          <Route path="pos" element={<PosPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="sales/:id" element={<SaleDetailPage />} />
          <Route path="my-sales" element={<TransactionsPage mine />} />
          <Route path="my-reports" element={<MyReportsPage />} />

          <Route path="categories" element={admin(<CategoriesPage />)} />
          <Route path="suppliers" element={admin(<SuppliersPage />)} />
          <Route path="inventory" element={admin(<InventoryPage />)} />
          <Route path="stock-in" element={admin(<StockInPage />)} />
          <Route path="transactions" element={admin(<TransactionsPage />)} />
          <Route path="expenses" element={admin(<ExpensesPage />)} />
          <Route path="reports" element={admin(<ReportsPage />)} />
          <Route path="salespeople" element={admin(<SalespeoplePage />)} />
          <Route path="salespeople/:id" element={admin(<SalespersonDetailPage />)} />
          <Route path="notifications" element={admin(<NotificationsPage />)} />
          <Route path="settings" element={admin(<SettingsPage />)} />
          <Route path="audit-logs" element={admin(<AuditLogPage />)} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
