import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  SlidersHorizontal,
  Download,
  ArrowUpCircle,
  ArrowDownCircle,
  Activity,
  History,
  Calendar,
  Package,
  User,
  FileText,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportToCSV, formatDateTime } from '../lib/format';
import {
  StatCard,
  Badge,
  Modal,
  ErrorBanner,
  EmptyState,
  LoadingSkeleton,
  Pagination,
  useToast,
} from '../components/ui';
import AdjustStockModal from '../components/AdjustStockModal';
import ProductStockHistoryModal from '../components/ProductStockHistoryModal';
import type { Product, StockMovement } from '../types';

const MOVEMENT_FILTERS = [
  { value: 'all', label: 'All Movements' },
  { value: 'added', label: 'Stock Added (+)' },
  { value: 'removed', label: 'Stock Removed (-)' },
  { value: 'sale', label: 'Sales' },
  { value: 'purchase', label: 'Purchases / Restocking' },
  { value: 'customer_return', label: 'Customer Returns & Reversals' },
  { value: 'damaged', label: 'Damaged Goods' },
  { value: 'expired', label: 'Expired Goods' },
  { value: 'lost', label: 'Lost or Missing Stock' },
  { value: 'manual_adjustment', label: 'Manual Adjustments' },
];

const TYPE_META: Record<
  string,
  { label: string; variant: 'neutral' | 'indigo' | 'emerald' | 'amber' | 'rose' }
> = {
  sale: { label: 'Sale', variant: 'indigo' },
  purchase: { label: 'Purchase / Restock', variant: 'emerald' },
  customer_return: { label: 'Customer Return', variant: 'emerald' },
  cancellation_reversal: { label: 'Cancellation Reversal', variant: 'amber' },
  damaged: { label: 'Damaged Goods', variant: 'rose' },
  expired: { label: 'Expired Goods', variant: 'rose' },
  lost: { label: 'Lost / Missing', variant: 'rose' },
  manual_adjustment: { label: 'Manual Adjustment', variant: 'neutral' },
};

interface MovementsResponse {
  items: StockMovement[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalAdded: number;
    totalRemoved: number;
    adjustmentsCount: number;
    adjustmentsNet: number;
    recordedMovements: number;
  };
}

function daysAgoStr(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

export default function StockHistory() {
  const [data, setData] = useState<MovementsResponse | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [from, setFrom] = useState(daysAgoStr(30));
  const [to, setTo] = useState(daysAgoStr(0));
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [selectedMovement, setSelectedMovement] = useState<StockMovement | null>(null);
  const [productHistoryTarget, setProductHistoryTarget] = useState<Product | null>(null);
  const [exporting, setExporting] = useState(false);

  const { toast } = useToast();

  const fetchProductsCatalog = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: Product[] }>('/api/products?limit=200');
      setProducts(res.items || []);
    } catch {
      // Non-blocking
    }
  }, []);

  const fetchMovements = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        filter,
        search,
        page: String(page),
        limit: '20',
      });
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);

      const res = await apiFetch<MovementsResponse>(`/api/stock-movements?${qs}`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load stock movement history.');
    } finally {
      setLoading(false);
    }
  }, [from, to, filter, search, page]);

  useEffect(() => {
    void fetchProductsCatalog();
  }, [fetchProductsCatalog]);

  useEffect(() => {
    const t = setTimeout(() => void fetchMovements(), 150);
    return () => clearTimeout(t);
  }, [fetchMovements]);

  const applyDatePreset = (days: number | null) => {
    if (days === null) {
      setFrom('');
      setTo('');
    } else {
      setFrom(daysAgoStr(days));
      setTo(daysAgoStr(0));
    }
    setPage(1);
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const qs = new URLSearchParams({
        filter,
        search,
        page: '1',
        limit: '500',
      });
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);

      const res = await apiFetch<MovementsResponse>(`/api/stock-movements?${qs}`);
      if (!res.items.length) {
        toast('No matching stock movements to export.', 'info');
        return;
      }

      exportToCSV(
        `dukaanos-stock-movements-${from || 'all'}-to-${to || 'now'}.csv`,
        [
          'Movement ID',
          'Date & Time',
          'Product Name',
          'SKU',
          'Type',
          'Quantity Change',
          'Previous Stock',
          'New Stock',
          'Reason',
          'Reference #',
          'Staff Member',
          'Notes',
        ],
        res.items.map((m) => [
          m.id,
          formatDateTime(m.created_at),
          m.product_name,
          m.product_sku,
          TYPE_META[m.movement_type]?.label || m.movement_type,
          m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change,
          m.previous_stock,
          m.new_stock,
          m.reason,
          m.reference_number || '',
          m.staff_name || '',
          m.notes || '',
        ])
      );
      toast(`Exported ${res.items.length} stock movement records to CSV.`, 'success');
    } catch (err: any) {
      toast(err.message || 'Failed to export CSV.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const openProductTimeline = (m: StockMovement) => {
    const found = products.find((p) => p.id === m.product_id);
    if (found) {
      setProductHistoryTarget(found);
      return;
    }
    if (m.product_id) {
      setProductHistoryTarget({
        id: m.product_id,
        shop_id: m.shop_id,
        name: m.product_name,
        sku: m.product_sku,
        barcode: '',
        hsn_code: '',
        category: '',
        unit: 'pcs',
        purchase_price: 0,
        selling_price: 0,
        gst_rate: 0,
        stock_quantity: m.new_stock,
        low_stock_threshold: 10,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Inventory Sub-Navigation + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-medium">
          <Link
            to="/inventory"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-slate-600 hover:text-slate-900 transition-colors"
          >
            <Package className="w-3.5 h-3.5" />
            <span>Products</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-white text-slate-900 shadow-xs">
            <History className="w-3.5 h-3.5 text-indigo-600" />
            <span>Stock Movement History</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'Exporting…' : 'Export CSV'}</span>
          </button>
          <button
            type="button"
            onClick={() => setAdjustOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Adjust Stock</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards (calculated from actual records in selected date range) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Stock Added"
          value={`+${data?.summary.totalAdded ?? 0}`}
          subtext="Units received, returned & added"
          icon={<ArrowUpCircle className="w-5 h-5" />}
          tone="emerald"
        />
        <StatCard
          label="Total Stock Removed"
          value={`-${data?.summary.totalRemoved ?? 0}`}
          subtext="Units sold, damaged, expired or lost"
          icon={<ArrowDownCircle className="w-5 h-5" />}
          tone="rose"
        />
        <StatCard
          label="Stock Adjustments"
          value={String(data?.summary.adjustmentsCount ?? 0)}
          subtext={`Net change: ${
            (data?.summary.adjustmentsNet ?? 0) > 0
              ? `+${data?.summary.adjustmentsNet}`
              : data?.summary.adjustmentsNet ?? 0
          } units`}
          icon={<SlidersHorizontal className="w-5 h-5" />}
          tone="amber"
        />
        <StatCard
          label="Recorded Movements"
          value={String(data?.summary.recordedMovements ?? 0)}
          subtext={from || to ? `${from || 'Start'} to ${to || 'Today'}` : 'All recorded dates'}
          icon={<Activity className="w-5 h-5" />}
          tone="indigo"
        />
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[210px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search product, SKU, invoice / ref #, staff…"
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>

            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              {MOVEMENT_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => applyDatePreset(7)}
                className="px-2 py-1 rounded-md hover:bg-white text-slate-700"
              >
                7D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(30)}
                className="px-2 py-1 rounded-md hover:bg-white text-slate-700"
              >
                30D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(null)}
                className="px-2 py-1 rounded-md hover:bg-white text-slate-700"
              >
                All
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchMovements} />}

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : !data?.items.length ? (
        <EmptyState
          icon={<History className="w-5 h-5" />}
          title="No stock movements found"
          description="No movements match your current date range or filter. Record a stock adjustment or broaden your filters."
          action={
            <button
              type="button"
              onClick={() => setAdjustOpen(true)}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
            >
              Adjust Stock
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Product &amp; SKU</th>
                  <th className="text-left py-3 px-4 font-semibold">Type</th>
                  <th className="text-right py-3 px-4 font-semibold">Qty Change</th>
                  <th className="text-right py-3 px-4 font-semibold">Stock (Prev → New)</th>
                  <th className="text-left py-3 px-4 font-semibold">Reason</th>
                  <th className="text-left py-3 px-4 font-semibold">Reference #</th>
                  <th className="text-left py-3 px-4 font-semibold">Date &amp; Time</th>
                  <th className="text-left py-3 px-4 font-semibold">Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((m) => {
                  const meta = TYPE_META[m.movement_type] || {
                    label: m.movement_type,
                    variant: 'neutral' as const,
                  };
                  const isAdd = m.quantity_change > 0;
                  return (
                    <tr
                      key={m.id}
                      onClick={() => setSelectedMovement(m)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openProductTimeline(m);
                          }}
                          className="text-left group"
                          title="View complete history for this product"
                        >
                          <div className="font-medium text-slate-900 group-hover:text-indigo-600 transition-colors">
                            {m.product_name}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">{m.product_sku}</div>
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span
                          className={`font-bold tabular-nums ${
                            isAdd ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {isAdd ? `+${m.quantity_change}` : m.quantity_change}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap text-slate-600">
                        {m.previous_stock} → <strong className="text-slate-900">{m.new_stock}</strong>
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-[180px] truncate">{m.reason}</td>
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {m.reference_number || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {formatDateTime(m.created_at)}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {m.staff_name || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            onChange={(p) => setPage(p)}
          />
        </div>
      )}

      {/* Movement Details Modal */}
      <Modal
        open={Boolean(selectedMovement)}
        onClose={() => setSelectedMovement(null)}
        title={`Stock Movement #${selectedMovement?.id || ''}`}
        subtitle={selectedMovement ? formatDateTime(selectedMovement.created_at) : ''}
        maxWidth="max-w-lg"
      >
        {selectedMovement && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {selectedMovement.product_name}
                </p>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  SKU: {selectedMovement.product_sku}
                </p>
              </div>
              <Badge
                variant={
                  TYPE_META[selectedMovement.movement_type]?.variant || 'neutral'
                }
              >
                {TYPE_META[selectedMovement.movement_type]?.label || selectedMovement.movement_type}
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-lg border border-slate-200 bg-white">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Previous
                </p>
                <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                  {selectedMovement.previous_stock}
                </p>
              </div>
              <div
                className={`p-3 rounded-lg border ${
                  selectedMovement.quantity_change > 0
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-rose-50 border-rose-200'
                }`}
              >
                <p
                  className={`text-[10px] uppercase tracking-wider font-semibold ${
                    selectedMovement.quantity_change > 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  Change
                </p>
                <p
                  className={`text-base font-bold tabular-nums mt-0.5 ${
                    selectedMovement.quantity_change > 0 ? 'text-emerald-800' : 'text-rose-800'
                  }`}
                >
                  {selectedMovement.quantity_change > 0
                    ? `+${selectedMovement.quantity_change}`
                    : selectedMovement.quantity_change}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/50">
                <p className="text-[10px] uppercase tracking-wider text-indigo-700 font-semibold">
                  New Stock
                </p>
                <p className="text-base font-bold text-indigo-950 tabular-nums mt-0.5">
                  {selectedMovement.new_stock}
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              <div className="px-3.5 py-2.5 flex justify-between gap-4">
                <span className="text-slate-500">Reason</span>
                <span className="font-medium text-slate-900 text-right">{selectedMovement.reason}</span>
              </div>
              <div className="px-3.5 py-2.5 flex justify-between gap-4">
                <span className="text-slate-500 inline-flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" /> Reference #
                </span>
                <span className="font-mono font-medium text-slate-900">
                  {selectedMovement.reference_number || '—'}
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex justify-between gap-4">
                <span className="text-slate-500 inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5" /> Recorded By
                </span>
                <span className="font-medium text-slate-900">
                  {selectedMovement.staff_name || 'System'}
                </span>
              </div>
              {selectedMovement.notes && (
                <div className="px-3.5 py-2.5 space-y-1">
                  <span className="text-slate-500 block">Notes</span>
                  <p className="text-slate-800 leading-relaxed">{selectedMovement.notes}</p>
                </div>
              )}
            </div>

            <div className="flex justify-between items-center pt-1">
              {selectedMovement.product_id ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedMovement;
                    setSelectedMovement(null);
                    openProductTimeline(target);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                >
                  <History className="w-3.5 h-3.5" /> View Product Full Timeline
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setSelectedMovement(null)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Adjust Stock Modal */}
      <AdjustStockModal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        products={products}
        onAdjusted={() => {
          void fetchProductsCatalog();
          void fetchMovements();
        }}
      />

      {/* Individual Product History Modal */}
      <ProductStockHistoryModal
        product={productHistoryTarget}
        onClose={() => setProductHistoryTarget(null)}
        onStockChanged={() => {
          void fetchProductsCatalog();
          void fetchMovements();
        }}
      />
    </div>
  );
}
