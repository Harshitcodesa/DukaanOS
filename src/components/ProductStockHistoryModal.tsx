import { useState, useEffect, useCallback } from 'react';
import { SlidersHorizontal, Clock, Package } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Modal, Badge, LoadingSkeleton, ErrorBanner } from './ui';
import AdjustStockModal from './AdjustStockModal';
import type { Product, StockMovement } from '../types';

const MOVEMENT_META: Record<
  string,
  { label: string; variant: 'neutral' | 'indigo' | 'emerald' | 'amber' | 'rose' }
> = {
  sale: { label: 'Sale', variant: 'indigo' },
  purchase: { label: 'Purchase / Restock', variant: 'emerald' },
  customer_return: { label: 'Customer Return', variant: 'emerald' },
  cancellation_reversal: { label: 'Order Cancelled', variant: 'amber' },
  damaged: { label: 'Damaged Goods', variant: 'rose' },
  expired: { label: 'Expired Goods', variant: 'rose' },
  lost: { label: 'Lost / Missing', variant: 'rose' },
  manual_adjustment: { label: 'Manual Adjustment', variant: 'neutral' },
};

interface ProductHistoryResponse {
  items: StockMovement[];
  product: Product | null;
  summary: {
    totalAdded: number;
    totalRemoved: number;
    adjustmentsCount: number;
    adjustmentsNet: number;
    recordedMovements: number;
    totalReceived: number;
    totalSold: number;
  };
}

interface ProductStockHistoryModalProps {
  product: Product | null;
  onClose: () => void;
  onStockChanged?: () => void;
}

export default function ProductStockHistoryModal({
  product,
  onClose,
  onStockChanged,
}: ProductStockHistoryModalProps) {
  const [data, setData] = useState<ProductHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [adjustOpen, setAdjustOpen] = useState(false);

  const fetchHistory = useCallback(async (prodId: number) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<ProductHistoryResponse>(
        `/api/stock-movements?productId=${prodId}&limit=200`
      );
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load product stock history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (product?.id) {
      void fetchHistory(product.id);
    } else {
      setData(null);
    }
  }, [product?.id, fetchHistory]);

  const liveProduct = data?.product || product;
  const unit = liveProduct?.unit || 'pcs';

  return (
    <>
      <Modal
        open={Boolean(product)}
        onClose={onClose}
        disableEscapeClose={adjustOpen}
        title={liveProduct ? `${liveProduct.name}` : 'Product Stock History'}
        subtitle={liveProduct ? `SKU: ${liveProduct.sku} • Complete chronological stock timeline` : ''}
        maxWidth="max-w-3xl"
      >
        {loading && !data ? (
          <LoadingSkeleton rows={4} />
        ) : error ? (
          <ErrorBanner message={error} onRetry={() => product && fetchHistory(product.id)} />
        ) : (
          <div className="space-y-5">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700">
                  Current Stock
                </p>
                <p className="mt-1 text-lg font-bold text-indigo-950 tabular-nums">
                  {liveProduct?.stock_quantity ?? 0}{' '}
                  <span className="text-xs font-medium text-indigo-700">{unit}</span>
                </p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                  Total Received
                </p>
                <p className="mt-1 text-lg font-bold text-emerald-900 tabular-nums">
                  +{data?.summary.totalReceived ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Sold
                </p>
                <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                  -{data?.summary.totalSold ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-800">
                  Total Adjusted
                </p>
                <p className="mt-1 text-lg font-bold text-amber-950 tabular-nums">
                  {(data?.summary.adjustmentsNet ?? 0) > 0
                    ? `+${data?.summary.adjustmentsNet}`
                    : data?.summary.adjustmentsNet ?? 0}
                </p>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800">
                Movement Timeline ({data?.items.length ?? 0} records)
              </p>
              {liveProduct && (
                <button
                  type="button"
                  onClick={() => setAdjustOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Adjust Stock
                </button>
              )}
            </div>

            {/* Chronological Timeline */}
            {!data?.items.length ? (
              <div className="py-10 text-center border border-slate-200 rounded-xl bg-slate-50/50">
                <Package className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">No stock movements recorded yet</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Sales, restocks, returns and adjustments for this product will appear here chronologically.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {data.items.map((m) => {
                  const meta = MOVEMENT_META[m.movement_type] || {
                    label: m.movement_type,
                    variant: 'neutral' as const,
                  };
                  const isAdd = m.quantity_change > 0;
                  return (
                    <div key={m.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                          <span className="font-medium text-slate-900">{m.reason}</span>
                          {m.reference_number && (
                            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {m.reference_number}
                            </span>
                          )}
                        </div>
                        {m.notes && <p className="text-[11px] text-slate-600">{m.notes}</p>}
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {formatDateTime(m.created_at)}
                          </span>
                          {m.staff_name && <span>By {m.staff_name}</span>}
                        </div>
                      </div>

                      <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-1">
                        <span
                          className={`text-sm font-bold tabular-nums ${
                            isAdd ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {isAdd ? `+${m.quantity_change}` : m.quantity_change} {unit}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {m.previous_stock} → <strong className="text-slate-800">{m.new_stock}</strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      {liveProduct && (
        <AdjustStockModal
          open={adjustOpen}
          onClose={() => setAdjustOpen(false)}
          products={[liveProduct]}
          preselectedProduct={liveProduct}
          onAdjusted={() => {
            if (product?.id) void fetchHistory(product.id);
            onStockChanged?.();
          }}
        />
      )}
    </>
  );
}
