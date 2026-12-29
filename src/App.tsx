import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './components/ui';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import POS from './pages/POS';
import Inventory from './pages/Inventory';
import StockHistory from './pages/StockHistory';
import Orders from './pages/Orders';
import Customers from './pages/Customers';
import Suppliers from './pages/Suppliers';
import Reports from './pages/Reports';
import Settings from './pages/Settings';

function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <Layout>{children}</Layout>
    </ProtectedRoute>
  );
}

function HomeRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-bold text-sm animate-pulse shadow-sm">
          D
        </div>
        <p className="text-sm text-slate-500 font-medium">Loading DukaanOS…</p>
      </div>
    );
  }

  if (!user) {
    return <Landing />;
  }

  return (
    <Layout>
      <Dashboard />
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/home" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<HomeRoute />} />
            <Route path="/pos" element={<AppShell><POS /></AppShell>} />
            <Route path="/billing" element={<Navigate to="/pos" replace />} />
            <Route path="/inventory" element={<AppShell><Inventory /></AppShell>} />
            <Route path="/inventory/stock-history" element={<AppShell><StockHistory /></AppShell>} />
            <Route path="/orders" element={<AppShell><Orders /></AppShell>} />
            <Route path="/customers" element={<AppShell><Customers /></AppShell>} />
            <Route path="/suppliers" element={<AppShell><Suppliers /></AppShell>} />
            <Route path="/reports" element={<AppShell><Reports /></AppShell>} />
            <Route path="/settings" element={<AppShell><Settings /></AppShell>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
