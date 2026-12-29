import { useState, useEffect, useCallback } from 'react';
import {
  Download,
  IndianRupee,
  TrendingUp,
  Package,
  ReceiptIndianRupee,
  Calendar,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportToCSV, formatDate, formatINR } from '../lib/format';
import { StatCard, ErrorBanner, LoadingSkeleton, useToast } from '../components/ui';

interface ReportsResponse {
  summary: {
    grossRevenue: number;
    netTaxableSales: number;
    totalTaxCollected: number;
    totalDiscounts: number;
    totalCOGS: number;
    estimatedGrossProfit: number;
    grossMarginPct: number;
    ordersCount: number;
    averageOrderValue: number;
  };
  paymentBreakdown: { method: string; count: number; amount: number }[];
  productPerformance: {
    product_id: number;
    name: string;
    sku: string;
    units_sold: number;
    taxable_revenue: number;
    total_revenue: number;
    estimated_cost: number;
    estimated_profit: number;
  }[];
  gstSummary: { rate: number; taxable_value: number; cgst: number; sgst: number; total_tax: number }[];
  inventorySummary: {
    totalSkus: number;
    totalUnits: number;
    totalCostValue: number;
    totalRetailValue: number;
    potentialProfit: number;
    lowStockCount: number;
  };
  inventoryItems: {
    id: number;
    name: string;
    sku: string;
    category: string;
    stock_quantity: number;
    unit: string;
    purchase_price: number;
    selling_price: number;
    gst_rate: number;
    cost_value: number;
    retail_value: number;
    potential_profit: number;
  }[];
  salesLedger: {
    id: number;
    invoice_number: string;
    date: string;
    customer_name: string;
    payment_method: string;
    payment_status: string;
    subtotal: number;
    discount_amount: number;
    tax_amount: number;
    grand_total: number;
  }[];
}

function daysAgoStr(days: number) {
  const d = new Date(Date.now() - days * 86400000);
  return d.toISOString().slice(0, 10);
}

export default function Reports() {
  const [from, setFrom] = useState(daysAgoStr(30));
  const [to, setTo] = useState(daysAgoStr(0));
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'products' | 'inventory' | 'gst'>('products');
  const { toast } = useToast();

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await apiFetch<ReportsResponse>(`/api/reports?${qs}`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load business reports.');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const applyPreset = (days: number | null) => {
    if (days === null) {
      setFrom('');
      setTo('');
    } else {
      setFrom(daysAgoStr(days));
      setTo(daysAgoStr(0));
    }
  };

  const exportSalesCSV = () => {
    if (!data) return;
    exportToCSV(
      `dukaanos-sales-${from || 'all'}-to-${to || 'now'}.csv`,
      ['Invoice #', 'Date', 'Customer', 'Payment Mode', 'Status', 'Subtotal (INR)', 'Discount (INR)', 'GST (INR)', 'Grand Total (INR)'],
      data.salesLedger.map((r) => [
        r.invoice_number,
        formatDate(r.date),
        r.customer_name,
        r.payment_method,
        r.payment_status,
        r.subtotal,
        r.discount_amount,
        r.tax_amount,
        r.grand_total,
      ])
    );
    toast('Sales report CSV exported.', 'success');
  };

  const exportProductsCSV = () => {
    if (!data) return;
    exportToCSV(
      `dukaanos-product-performance.csv`,
      ['SKU', 'Product Name', 'Units Sold', 'Taxable Revenue (INR)', 'Total Revenue incl. GST (INR)', 'Est. Cost (INR)', 'Est. Gross Profit (INR)'],
      data.productPerformance.map((p) => [
        p.sku,
        p.name,
        p.units_sold,
        p.taxable_revenue,
        p.total_revenue,
        p.estimated_cost,
        p.estimated_profit,
      ])
    );
    toast('Product performance CSV exported.', 'success');
  };

  const exportInventoryCSV = () => {
    if (!data) return;
    exportToCSV(
      `dukaanos-inventory-valuation.csv`,
      ['SKU', 'Product Name', 'Category', 'Stock Qty', 'Unit', 'Purchase Price', 'Selling Price', 'GST %', 'Cost Valuation', 'Retail Valuation', 'Potential Profit'],
      data.inventoryItems.map((i) => [
        i.sku,
        i.name,
        i.category,
        i.stock_quantity,
        i.unit,
        i.purchase_price,
        i.selling_price,
        i.gst_rate,
        i.cost_value,
        i.retail_value,
        i.potential_profit,
      ])
    );
    toast('Inventory valuation CSV exported.', 'success');
  };

  const totalPayAmount = (data?.paymentBreakdown || []).reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-5">
      {/* Filter Bar + Exports */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="w-4 h-4 text-slate-400" />
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
          />
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
            <button onClick={() => applyPreset(7)} className="px-2.5 py-1 rounded-md hover:bg-white text-slate-700">7D</button>
            <button onClick={() => applyPreset(30)} className="px-2.5 py-1 rounded-md hover:bg-white text-slate-700">30D</button>
            <button onClick={() => applyPreset(90)} className="px-2.5 py-1 rounded-md hover:bg-white text-slate-700">90D</button>
            <button onClick={() => applyPreset(null)} className="px-2.5 py-1 rounded-md hover:bg-white text-slate-700">All Time</button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportSalesCSV}
            disabled={!data}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Sales CSV
          </button>
          <button
            onClick={exportProductsCSV}
            disabled={!data}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Products CSV
          </button>
          <button
            onClick={exportInventoryCSV}
            disabled={!data}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-medium text-white"
          >
            <Download className="w-3.5 h-3.5" /> Inventory CSV
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchReports} />}

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : data ? (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label="Gross Sales"
              value={formatINR(data.summary.grossRevenue)}
              subtext={`${data.summary.ordersCount} orders • Avg ${formatINR(data.summary.averageOrderValue, false)}`}
              icon={<IndianRupee className="w-5 h-5" />}
              tone="indigo"
            />
            <StatCard
              label="Estimated Gross Profit"
              value={formatINR(data.summary.estimatedGrossProfit)}
              subtext={`Margin ${data.summary.grossMarginPct}% on taxable sales`}
              icon={<TrendingUp className="w-5 h-5" />}
              tone="emerald"
            />
            <StatCard
              label="GST Collected"
              value={formatINR(data.summary.totalTaxCollected)}
              subtext={`CGST ${formatINR(data.summary.totalTaxCollected / 2, false)} + SGST ${formatINR(data.summary.totalTaxCollected / 2, false)}`}
              icon={<ReceiptIndianRupee className="w-5 h-5" />}
              tone="default"
            />
            <StatCard
              label="Inventory Valuation"
              value={formatINR(data.inventorySummary.totalCostValue, false)}
              subtext={`Retail value ${formatINR(data.inventorySummary.totalRetailValue, false)}`}
              icon={<Package className="w-5 h-5" />}
              tone="amber"
            />
          </div>

          {/* Payment Modes Breakdown */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Sales by Payment Mode</h3>
            {data.paymentBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400">No sales in the selected period.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {data.paymentBreakdown.map((pm) => {
                  const pct = totalPayAmount > 0 ? Math.round((pm.amount / totalPayAmount) * 100) : 0;
                  return (
                    <div key={pm.method} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">{pm.method}</span>
                        <span className="text-slate-500">{pct}%</span>
                      </div>
                      <p className="text-base font-bold text-slate-900 tabular-nums mt-1">
                        {formatINR(pm.amount)}
                      </p>
                      <div className="w-full h-1.5 bg-slate-200 rounded-full mt-2 overflow-hidden">
                        <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5">{pm.count} bills</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Report Table Tabs */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
                <button
                  onClick={() => setActiveTab('products')}
                  className={`px-3 py-1.5 rounded-md ${activeTab === 'products' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                >
                  Product Performance
                </button>
                <button
                  onClick={() => setActiveTab('inventory')}
                  className={`px-3 py-1.5 rounded-md ${activeTab === 'inventory' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                >
                  Inventory Valuation
                </button>
                <button
                  onClick={() => setActiveTab('gst')}
                  className={`px-3 py-1.5 rounded-md ${activeTab === 'gst' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                >
                  GST Tax Summary (GSTR-1)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              {activeTab === 'products' ? (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="text-left py-2.5 px-4 font-semibold">Product</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Units Sold</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Taxable Sales</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Total Revenue</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Est. Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.productPerformance.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          No product sales in selected date range.
                        </td>
                      </tr>
                    ) : (
                      data.productPerformance.map((p) => (
                        <tr key={p.sku} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{p.name}</div>
                            <div className="text-[11px] text-slate-400 font-mono">{p.sku}</div>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums font-medium">{p.units_sold}</td>
                          <td className="py-3 px-4 text-right tabular-nums text-slate-600">{formatINR(p.taxable_revenue)}</td>
                          <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900">{formatINR(p.total_revenue)}</td>
                          <td className="py-3 px-4 text-right tabular-nums font-semibold text-emerald-700">{formatINR(p.estimated_profit)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : activeTab === 'inventory' ? (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="text-left py-2.5 px-4 font-semibold">Product</th>
                      <th className="text-left py-2.5 px-4 font-semibold">Category</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Stock</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Cost Value</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Retail Value</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Potential Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.inventoryItems.map((i) => (
                      <tr key={i.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{i.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{i.sku}</div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{i.category}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums">{i.stock_quantity} {i.unit}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums">{formatINR(i.cost_value)}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-medium text-slate-900">{formatINR(i.retail_value)}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-emerald-700">{formatINR(i.potential_profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="text-left py-2.5 px-4 font-semibold">GST Slab</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Taxable Value</th>
                      <th className="text-right py-2.5 px-4 font-semibold">CGST</th>
                      <th className="text-right py-2.5 px-4 font-semibold">SGST</th>
                      <th className="text-right py-2.5 px-4 font-semibold">Total GST</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.gstSummary.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          No taxable sales in selected date range.
                        </td>
                      </tr>
                    ) : (
                      data.gstSummary.map((g) => (
                        <tr key={g.rate}>
                          <td className="py-3 px-4 font-semibold text-slate-900">{g.rate}% GST</td>
                          <td className="py-3 px-4 text-right tabular-nums">{formatINR(g.taxable_value)}</td>
                          <td className="py-3 px-4 text-right tabular-nums">{formatINR(g.cgst)}</td>
                          <td className="py-3 px-4 text-right tabular-nums">{formatINR(g.sgst)}</td>
                          <td className="py-3 px-4 text-right tabular-nums font-semibold text-indigo-700">{formatINR(g.total_tax)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
