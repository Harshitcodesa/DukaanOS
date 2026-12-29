import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IndianRupee,
  ShoppingBag,
  AlertTriangle,
  Wallet,
  ArrowUpRight,
  Clock,
  ReceiptIndianRupee,
  ArrowDownLeft,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import { StatCard, Badge, ErrorBanner, LoadingSkeleton } from '../components/ui';
import InvoiceModal from '../components/InvoiceModal';
import { useAuth } from '../contexts/AuthContext';
import type { Order, Product } from '../types';

interface DashboardResponse {
  kpis: {
    todaysSales: number;
    todaysOrdersCount: number;
    totalSales: number;
    totalOrders: number;
    completedOrdersCount: number;
    pendingOrdersCount: number;
    outstandingPayments: number;
    customersWithDues: number;
    lowStockCount: number;
    totalProducts: number;
  };
  chartData: { key: string; label: string; sales: number; orders: number }[];
  lowStockProducts: Product[];
  recentTransactions: Order[];
  recentActivity: {
    id: string;
    type: 'order' | 'customer_payment' | 'supplier_payment';
    title: string;
    subtitle: string;
    amount: number;
    timestamp: string;
  }[];
}

export default function Dashboard() {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const { shop } = useAuth();
  const navigate = useNavigate();

  const fetchDashboard = useCallback(async (selectedPeriod: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardResponse>(`/api/dashboard?period=${selectedPeriod}`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard(period);
  }, [period, fetchDashboard]);

  if (error && !data) {
    return <ErrorBanner message={error} onRetry={() => fetchDashboard(period)} />;
  }

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  const kpis = data?.kpis;
  const chartData = data?.chartData || [];
  const maxSales = Math.max(...chartData.map((d) => d.sales), 100);

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={() => fetchDashboard(period)} />}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Today's Sales"
          value={formatINR(kpis?.todaysSales || 0)}
          subtext={`${kpis?.todaysOrdersCount || 0} bills today • Total ${formatINR(kpis?.totalSales || 0, false)}`}
          icon={<IndianRupee className="w-5 h-5" />}
          tone="indigo"
        />
        <StatCard
          label="Total Orders"
          value={String(kpis?.totalOrders || 0)}
          subtext={`${kpis?.completedOrdersCount || 0} completed • ${kpis?.pendingOrdersCount || 0} pending`}
          icon={<ShoppingBag className="w-5 h-5" />}
          tone="emerald"
        />
        <StatCard
          label="Outstanding Payments"
          value={formatINR(kpis?.outstandingPayments || 0)}
          subtext={`Receivable across ${kpis?.customersWithDues || 0} customers`}
          icon={<Wallet className="w-5 h-5" />}
          tone={Number(kpis?.outstandingPayments || 0) > 0 ? 'amber' : 'default'}
        />
        <StatCard
          label="Low Stock Alerts"
          value={String(kpis?.lowStockCount || 0)}
          subtext={`Out of ${kpis?.totalProducts || 0} active SKUs`}
          icon={<AlertTriangle className="w-5 h-5" />}
          tone={Number(kpis?.lowStockCount || 0) > 0 ? 'rose' : 'default'}
        />
      </div>

      {/* Chart + Low Stock Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Sales Chart */}
        <div className="xl:col-span-2 saas-card rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Sales Overview</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {period === 'daily'
                  ? 'Revenue across the last 14 days'
                  : period === 'weekly'
                  ? 'Weekly revenue across the last 8 weeks'
                  : 'Monthly revenue across the last 6 months'}
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 rounded-md capitalize transition-all ${
                    period === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="relative flex-1 min-h-[240px] flex flex-col justify-end pt-8">
            {/* Horizontal grid lines */}
            <div className="absolute inset-x-0 top-6 bottom-7 flex flex-col justify-between pointer-events-none">
              {[1, 0.75, 0.5, 0.25, 0].map((tick) => (
                <div key={tick} className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400 tabular-nums w-14 text-right shrink-0">
                    {formatINR(maxSales * tick, false)}
                  </span>
                  <div className="flex-1 border-t border-slate-100" />
                </div>
              ))}
            </div>

            {/* Bars */}
            <div className="relative z-10 pl-16 flex items-end gap-1.5 sm:gap-2.5 h-[196px]">
              {chartData.map((bar, idx) => {
                const pct = Math.max(bar.sales > 0 ? 4 : 0, (bar.sales / maxSales) * 100);
                const isHovered = hoveredBar === idx;
                return (
                  <div
                    key={bar.key}
                    className="flex-1 h-full flex flex-col justify-end items-center relative group"
                    onMouseEnter={() => setHoveredBar(idx)}
                    onMouseLeave={() => setHoveredBar(null)}
                  >
                    {isHovered && (
                      <div className="absolute -top-10 left-1/2 -translate-x-1/2 z-20 bg-slate-900 text-white text-[11px] rounded-lg px-2.5 py-1.5 whitespace-nowrap shadow-lg pointer-events-none">
                        <div className="font-semibold tabular-nums">{formatINR(bar.sales)}</div>
                        <div className="text-slate-300 text-[10px]">{bar.orders} orders • {bar.label}</div>
                      </div>
                    )}
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full max-w-[38px] rounded-t-md transition-all duration-500 ease-out ${
                        bar.sales > 0
                          ? isHovered
                            ? 'bg-indigo-600 shadow-xs'
                            : 'bg-indigo-500/85'
                          : 'bg-slate-100 h-1'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {/* X-axis Labels */}
            <div className="pl-16 flex items-center gap-1.5 sm:gap-2.5 mt-2">
              {chartData.map((bar, idx) => (
                <div
                  key={bar.key}
                  className={`flex-1 text-center text-[10px] text-slate-500 truncate ${
                    period === 'daily' && idx % 2 === 1 ? 'hidden sm:block' : ''
                  }`}
                >
                  {bar.label}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Low Stock Alert Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Low Stock Alerts</h2>
              <p className="text-xs text-slate-500 mt-0.5">Items at or below reorder level</p>
            </div>
            <button
              onClick={() => navigate('/inventory')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-0.5"
            >
              Manage <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data?.lowStockProducts?.length ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <p className="text-sm font-medium text-slate-700">All products well stocked</p>
              <p className="text-xs text-slate-400 mt-1">No items below threshold right now.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1 overflow-y-auto">
              {data.lowStockProducts.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 truncate">{p.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {p.sku} • {p.category}
                    </p>
                  </div>
                  <Badge variant={p.stock_quantity === 0 ? 'rose' : 'amber'}>
                    {p.stock_quantity === 0 ? 'Out of stock' : `${p.stock_quantity} ${p.unit || 'pcs'} left`}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions + Activity Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent Transactions */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Transactions</h2>
              <p className="text-xs text-slate-500 mt-0.5">Latest retail invoices & POS bills</p>
            </div>
            <button
              onClick={() => navigate('/orders')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-0.5"
            >
              View all <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data?.recentTransactions?.length ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No transactions recorded yet. Create your first bill in POS.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="text-left py-2.5 px-4 font-semibold">Invoice</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Customer</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Mode</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Status</th>
                    <th className="text-right py-2.5 px-4 font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentTransactions.map((o) => (
                    <tr
                      key={o.id}
                      onClick={() => setInvoiceOrder(o)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-indigo-600 tabular-nums">
                        {o.invoice_number}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{o.customer_name}</div>
                        <div className="text-[11px] text-slate-400">{formatDateTime(o.created_at)}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{o.payment_method}</td>
                      <td className="py-3 px-4">
                        <Badge
                          variant={
                            o.status === 'completed'
                              ? 'emerald'
                              : o.status === 'pending'
                              ? 'amber'
                              : 'rose'
                          }
                        >
                          {o.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                        {formatINR(o.grand_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Activity Feed */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Store Activity</h2>
              <p className="text-xs text-slate-500 mt-0.5">Live sales & ledger updates</p>
            </div>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>

          {!data?.recentActivity?.length ? (
            <p className="text-xs text-slate-500 py-6 text-center">No recent activity.</p>
          ) : (
            <div className="space-y-3.5">
              {data.recentActivity.map((act) => (
                <div key={act.id} className="flex items-start gap-3">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      act.type === 'order'
                        ? 'bg-indigo-50 text-indigo-600'
                        : act.type === 'customer_payment'
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {act.type === 'order' ? (
                      <ReceiptIndianRupee className="w-3.5 h-3.5" />
                    ) : act.type === 'customer_payment' ? (
                      <ArrowDownLeft className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-800 truncate">{act.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">{act.subtitle}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">{formatDateTime(act.timestamp)}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold tabular-nums shrink-0 ${
                      act.amount < 0 ? 'text-slate-600' : 'text-slate-900'
                    }`}
                  >
                    {act.amount < 0 ? `- ${formatINR(Math.abs(act.amount))}` : formatINR(act.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <InvoiceModal order={invoiceOrder} shop={shop} onClose={() => setInvoiceOrder(null)} />
    </div>
  );
}
