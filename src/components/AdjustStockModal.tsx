import { useState, useEffect, useMemo, FormEvent } from 'react';
import { ArrowDownCircle, ArrowUpCircle, AlertCircle, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Modal, Badge, useToast } from './ui';
import type { Product, StockMovement } from '../types';

const ADJUSTMENT_REASONS = [
  { code: 'new_stock_received', label: 'New stock received', directions: ['add'] },
  { code: 'damaged_goods', label: 'Damaged goods', directions: ['remove'] },
  { code: 'expired_goods', label: 'Expired goods', directions: ['remove'] },
  { code: 'lost_missing', label: 'Lost or missing stock', directions: ['remove'] },
  { code: 'personal_use', label: 'Personal use', directions: ['remove'] },
  { code: 'manual_correction', label: 'Manual correction', directions: ['add', 'remove'] },
  { code: 'other', label: 'Other', directions: ['add', 'remove'] },
] as const;

interface AdjustStockModalProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  preselectedProduct?: Product | null;
  onAdjusted: (result: { movement: StockMovement; product: Product }) => void;
}

function makeRequestId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function AdjustStockModal({
  open,
  onClose,
  products,
  preselectedProduct = null,
  onAdjusted,
}: AdjustStockModalProps) {
  const [productId, setProductId] = useState('');
  const [direction, setDirection] = useState<'add' | 'remove'>('add');
  const [quantity, setQuantity] = useState('');
  const [reasonCode, setReasonCode] = useState('new_stock_received');
  const [notes, setNotes] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [requestId, setRequestId] = useState(makeRequestId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return;
    setProductId(preselectedProduct ? String(preselectedProduct.id) : '');
    setDirection('add');
    setQuantity('');
    setReasonCode('new_stock_received');
    setNotes('');
    setConfirmed(false);
    setRequestId(makeRequestId());
    setError('');
  }, [open, preselectedProduct]);

  const availableReasons = useMemo(
    () => ADJUSTMENT_REASONS.filter((r) => (r.directions as readonly string[]).includes(direction)),
    [direction]
  );

  // Keep selected reason valid when switching Add / Remove
  useEffect(() => {
    if (!availableReasons.some((r) => r.code === reasonCode)) {
      setReasonCode(availableReasons[0]?.code || 'manual_correction');
    }
    setConfirmed(false);
  }, [direction, availableReasons, reasonCode]);

  const selectedProduct = useMemo(() => {
    if (preselectedProduct && String(preselectedProduct.id) === productId) return preselectedProduct;
    return products.find((p) => String(p.id) === productId) || null;
  }, [products, productId, preselectedProduct]);

  const currentStock = selectedProduct ? Number(selectedProduct.stock_quantity || 0) : 0;
  const qtyNum = /^\d+$/.test(quantity.trim()) ? parseInt(quantity.trim(), 10) : 0;
  const signedDelta = direction === 'add' ? qtyNum : -qtyNum;
  const resultingStock = currentStock + signedDelta;
  const wouldBeNegative = Boolean(selectedProduct && qtyNum > 0 && resultingStock < 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!selectedProduct) {
      setError('Please select a product to adjust.');
      return;
    }
    if (!/^\d+$/.test(quantity.trim()) || qtyNum <= 0) {
      setError('Please enter a valid positive whole number quantity.');
      return;
    }
    if (wouldBeNegative) {
      setError(
        `Cannot remove ${qtyNum} ${selectedProduct.unit || 'pcs'}. Only ${currentStock} ${
          selectedProduct.unit || 'pcs'
        } currently in stock.`
      );
      return;
    }
    if (!confirmed) {
      setError('Please tick the confirmation checkbox before applying this stock adjustment.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ movement: StockMovement; product: Product }>(
        '/api/stock-movements',
        {
          method: 'POST',
          body: JSON.stringify({
            product_id: selectedProduct.id,
            direction,
            quantity: qtyNum,
            reason_code: reasonCode,
            notes: notes.trim(),
            request_id: requestId,
          }),
        }
      );
      toast(
        `Stock updated for "${res.product.name}": ${currentStock} → ${res.product.stock_quantity} ${
          res.product.unit || 'pcs'
        }.`,
        'success'
      );
      onAdjusted(res);
      onClose();
    } catch (err: any) {
      const msg = err.message || 'Failed to adjust stock.';
      setError(msg);
      toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adjust Stock"
      subtitle="Record an audited stock addition or removal"
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Product Selection */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Product *</label>
          <select
            required
            disabled={Boolean(preselectedProduct)}
            value={productId}
            onChange={(e) => {
              setProductId(e.target.value);
              setConfirmed(false);
              setError('');
            }}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-700"
          >
            <option value="">Select a product…</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku}) — Stock: {p.stock_quantity} {p.unit || 'pcs'}
              </option>
            ))}
          </select>
        </div>

        {/* Current Stock Strip */}
        {selectedProduct && (
          <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-500">Current Stock</span>
              <span className="ml-2 font-mono text-[11px] text-slate-400">{selectedProduct.sku}</span>
            </div>
            <Badge
              variant={
                currentStock <= 0
                  ? 'rose'
                  : currentStock <= (selectedProduct.low_stock_threshold ?? 10)
                  ? 'amber'
                  : 'emerald'
              }
            >
              {currentStock} {selectedProduct.unit || 'pcs'}
            </Badge>
          </div>
        )}

        {/* Direction Toggle (Add / Remove) */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">Adjustment Type *</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDirection('add');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                direction === 'add'
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ArrowUpCircle className="w-4 h-4" />
              <span>Add Stock (+)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDirection('remove');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                direction === 'remove'
                  ? 'bg-rose-50 border-rose-500 text-rose-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ArrowDownCircle className="w-4 h-4" />
              <span>Remove Stock (-)</span>
            </button>
          </div>
        </div>

        {/* Quantity & Reason */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Quantity {selectedProduct ? `(${selectedProduct.unit || 'pcs'})` : ''} *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                setConfirmed(false);
                setError('');
              }}
              placeholder="Enter whole units"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason *</label>
            <select
              value={reasonCode}
              onChange={(e) => {
                setReasonCode(e.target.value);
                setConfirmed(false);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {availableReasons.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Optional Notes */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Notes (Optional)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add batch number, damage details, or audit reference…"
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>

        {/* Resulting Stock Preview */}
        {selectedProduct && qtyNum > 0 && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              wouldBeNegative
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
            }`}
          >
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider opacity-75">
                Resulting Stock Preview
              </p>
              <p className="mt-1 tabular-nums text-sm font-bold">
                {currentStock}{' '}
                <span className={signedDelta > 0 ? 'text-emerald-700' : 'text-rose-600'}>
                  {signedDelta > 0 ? `+ ${qtyNum}` : `- ${qtyNum}`}
                </span>{' '}
                ={' '}
                <span className={wouldBeNegative ? 'text-rose-700' : 'text-indigo-700'}>
                  {resultingStock} {selectedProduct.unit || 'pcs'}
                </span>
              </p>
            </div>
            {wouldBeNegative ? (
              <Badge variant="rose">Exceeds stock</Badge>
            ) : (
              <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0" />
            )}
          </div>
        )}

        {/* Confirmation Checkbox */}
        <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => {
              setConfirmed(e.target.checked);
              setError('');
            }}
            className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span className="text-xs text-slate-700 leading-snug">
            I confirm this stock adjustment is accurate. Stock movements are recorded permanently in the audit log and cannot be deleted.
          </span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !selectedProduct || qtyNum <= 0 || wouldBeNegative || !confirmed}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? 'Applying Adjustment…' : 'Confirm Stock Adjustment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
