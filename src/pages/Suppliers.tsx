import { useState, useEffect, useCallback, FormEvent } from 'react';
import {
  Truck,
  Plus,
  Search,
  Wallet,
  IndianRupee,
  Receipt,
  Pencil,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import {
  StatCard,
  Badge,
  Modal,
  ErrorBanner,
  EmptyState,
  LoadingSkeleton,
  useToast,
} from '../components/ui';
import type { Product, Supplier, SupplierPayment, SupplierPurchase } from '../types';

interface SuppliersResponse {
  suppliers: Supplier[];
  purchases: SupplierPurchase[];
  payments: SupplierPayment[];
  summary: {
    totalSuppliers: number;
    totalPayable: number;
    totalPurchased: number;
    purchasesCount: number;
  };
}

const EMPTY_SUPP = {
  id: 0,
  name: '',
  contact_person: '',
  phone: '',
  email: '',
  address: '',
  gstin: '',
  category: 'Wholesale Distributors',
  outstanding_payable: '0',
};

export default function Suppliers() {
  const [data, setData] = useState<SuppliersResponse | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'suppliers' | 'purchases' | 'payments'>('suppliers');
  const [search, setSearch] = useState('');

  // Supplier modal
  const [suppModal, setSuppModal] = useState(false);
  const [suppForm, setSuppForm] = useState(EMPTY_SUPP);

  // Purchase modal
  const [purchModal, setPurchModal] = useState(false);
  const [purchForm, setPurchForm] = useState({
    supplier_id: '',
    bill_number: '',
    items_summary: '',
    total_amount: '',
    amount_paid: '',
    notes: '',
    restock_product_id: '',
    restock_qty: '',
  });

  // Payment modal
  const [payModal, setPayModal] = useState(false);
  const [payForm, setPayForm] = useState({
    supplier_id: '',
    amount: '',
    payment_method: 'NEFT/RTGS',
    reference_no: '',
    notes: '',
  });

  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sRes, pRes] = await Promise.all([
        apiFetch<SuppliersResponse>(`/api/suppliers?search=${encodeURIComponent(search)}`),
        apiFetch<{ items: Product[] }>('/api/products?limit=200'),
      ]);
      setData(sRes);
      setProducts(pRes.items || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(fetchAll, 150);
    return () => clearTimeout(t);
  }, [fetchAll]);

  const handleSaveSupplier = async (e: FormEvent) => {
    e.preventDefault();
    if (!suppForm.name.trim() || !suppForm.phone.trim()) {
      toast('Supplier name and phone are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (suppForm.id) {
        await apiFetch('/api/suppliers', { method: 'PUT', body: JSON.stringify(suppForm) });
        toast('Supplier updated.', 'success');
      } else {
        await apiFetch('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify({ ...suppForm, outstanding_payable: Number(suppForm.outstanding_payable) || 0 }),
        });
        toast('Supplier added.', 'success');
      }
      setSuppModal(false);
      fetchAll();
    } catch (err: any) {
      toast(err.message || 'Failed to save supplier.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSupplier = async (s: Supplier) => {
    if (!window.confirm(`Delete supplier "${s.name}" and their history?`)) return;
    try {
      await apiFetch('/api/suppliers', { method: 'DELETE', body: JSON.stringify({ id: s.id }) });
      toast('Supplier deleted.', 'success');
      fetchAll();
    } catch (err: any) {
      toast(err.message || 'Failed to delete supplier.', 'error');
    }
  };

  const handleRecordPurchase = async (e: FormEvent) => {
    e.preventDefault();
    if (!purchForm.supplier_id || !purchForm.bill_number.trim() || !purchForm.total_amount) {
      toast('Please fill supplier, bill number, and total amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/suppliers?action=purchase', {
        method: 'POST',
        body: JSON.stringify({
          ...purchForm,
          supplier_id: Number(purchForm.supplier_id),
          total_amount: Number(purchForm.total_amount),
          amount_paid: Number(purchForm.amount_paid) || 0,
          restock_product_id: purchForm.restock_product_id ? Number(purchForm.restock_product_id) : null,
          restock_qty: Number(purchForm.restock_qty) || 0,
        }),
      });
      toast('Purchase bill recorded!', 'success');
      setPurchModal(false);
      setPurchForm({
        supplier_id: '',
        bill_number: '',
        items_summary: '',
        total_amount: '',
        amount_paid: '',
        notes: '',
        restock_product_id: '',
        restock_qty: '',
      });
      fetchAll();
    } catch (err: any) {
      toast(err.message || 'Failed to record purchase.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payForm.supplier_id || !payForm.amount) {
      toast('Select supplier and enter payment amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/suppliers?action=payment', {
        method: 'POST',
        body: JSON.stringify({
          ...payForm,
          supplier_id: Number(payForm.supplier_id),
          amount: Number(payForm.amount),
        }),
      });
      toast('Supplier payment recorded.', 'success');
      setPayModal(false);
      setPayForm({ supplier_id: '', amount: '', payment_method: 'NEFT/RTGS', reference_no: '', notes: '' });
      fetchAll();
    } catch (err: any) {
      toast(err.message || 'Failed to record payment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Active Suppliers"
          value={String(data?.summary.totalSuppliers ?? 0)}
          icon={<Truck className="w-5 h-5" />}
          tone="indigo"
        />
        <StatCard
          label="Total Payables"
          value={formatINR(data?.summary.totalPayable ?? 0)}
          subtext="Pending to vendors"
          icon={<Wallet className="w-5 h-5" />}
          tone={(data?.summary.totalPayable ?? 0) > 0 ? 'amber' : 'default'}
        />
        <StatCard
          label="Total Stock Purchased"
          value={formatINR(data?.summary.totalPurchased ?? 0, false)}
          subtext={`${data?.summary.purchasesCount ?? 0} purchase bills`}
          icon={<IndianRupee className="w-5 h-5" />}
          tone="emerald"
        />
      </div>

      {/* Tabs + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-medium">
          {[
            { id: 'suppliers' as const, label: `Suppliers (${data?.suppliers.length ?? 0})` },
            { id: 'purchases' as const, label: `Purchases (${data?.purchases.length ?? 0})` },
            { id: 'payments' as const, label: `Payments (${data?.payments.length ?? 0})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                activeTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setPayModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-medium"
          >
            <IndianRupee className="w-3.5 h-3.5" /> Pay Supplier
          </button>
          <button
            onClick={() => setPurchModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium"
          >
            <Receipt className="w-3.5 h-3.5" /> Record Purchase
          </button>
          <button
            onClick={() => { setSuppForm(EMPTY_SUPP); setSuppModal(true); }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" /> Add Supplier
          </button>
        </div>
      </div>

      {activeTab === 'suppliers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplier name, contact, category…"
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={fetchAll} />}

      {loading && !data ? (
        <LoadingSkeleton rows={5} />
      ) : activeTab === 'suppliers' ? (
        !data?.suppliers.length ? (
          <EmptyState
            icon={<Truck className="w-5 h-5" />}
            title="No suppliers yet"
            description="Add your wholesalers and distributors to track purchase bills and payables."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="text-left py-3 px-4 font-semibold">Supplier</th>
                    <th className="text-left py-3 px-4 font-semibold">Contact</th>
                    <th className="text-left py-3 px-4 font-semibold">Category</th>
                    <th className="text-right py-3 px-4 font-semibold">Total Purchased</th>
                    <th className="text-right py-3 px-4 font-semibold">Payable Balance</th>
                    <th className="text-right py-3 px-4 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{s.name}</div>
                        {s.gstin && <div className="text-[11px] text-slate-400 font-mono">GSTIN: {s.gstin}</div>}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{s.contact_person || '—'}</div>
                        <div className="text-[11px] text-slate-400">{s.phone}</div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="neutral">{s.category || 'Wholesale'}</Badge>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-slate-900">
                        {formatINR(s.total_purchased)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {Number(s.outstanding_payable) > 0 ? (
                          <Badge variant="amber">{formatINR(s.outstanding_payable)}</Badge>
                        ) : (
                          <Badge variant="emerald">Clear</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => {
                            setPayForm({
                              supplier_id: String(s.id),
                              amount: s.outstanding_payable > 0 ? String(s.outstanding_payable) : '',
                              payment_method: 'NEFT/RTGS',
                              reference_no: '',
                              notes: '',
                            });
                            setPayModal(true);
                          }}
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 mr-1"
                        >
                          Pay
                        </button>
                        <button
                          onClick={() => {
                            setSuppForm({
                              id: s.id,
                              name: s.name,
                              contact_person: s.contact_person || '',
                              phone: s.phone,
                              email: s.email || '',
                              address: s.address || '',
                              gstin: s.gstin || '',
                              category: s.category || '',
                              outstanding_payable: String(s.outstanding_payable),
                            });
                            setSuppModal(true);
                          }}
                          className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteSupplier(s)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : activeTab === 'purchases' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Bill #</th>
                  <th className="text-left py-3 px-4 font-semibold">Supplier</th>
                  <th className="text-left py-3 px-4 font-semibold">Items Summary</th>
                  <th className="text-left py-3 px-4 font-semibold">Status</th>
                  <th className="text-right py-3 px-4 font-semibold">Total</th>
                  <th className="text-right py-3 px-4 font-semibold">Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.purchases || []).map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-mono font-medium text-indigo-600">{p.bill_number}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{p.supplier_name}</div>
                      <div className="text-[11px] text-slate-400">{formatDateTime(p.purchase_date)}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{p.items_summary}</td>
                    <td className="py-3 px-4">
                      <Badge variant={p.payment_status === 'paid' ? 'emerald' : p.payment_status === 'partial' ? 'amber' : 'rose'}>
                        {p.payment_status}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">{formatINR(p.total_amount)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-emerald-700">{formatINR(p.amount_paid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Date</th>
                  <th className="text-left py-3 px-4 font-semibold">Supplier</th>
                  <th className="text-left py-3 px-4 font-semibold">Method & Reference</th>
                  <th className="text-left py-3 px-4 font-semibold">Notes</th>
                  <th className="text-right py-3 px-4 font-semibold">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.payments || []).map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 text-slate-600">{formatDateTime(p.payment_date)}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{p.supplier_name}</td>
                    <td className="py-3 px-4">
                      <Badge variant="neutral">{p.payment_method}</Badge>{' '}
                      <span className="text-slate-500 font-mono">{p.reference_no}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-500">{p.notes || '—'}</td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                      {formatINR(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Supplier Modal */}
      <Modal
        open={suppModal}
        onClose={() => setSuppModal(false)}
        title={suppForm.id ? 'Edit Supplier' : 'Add New Supplier'}
      >
        <form onSubmit={handleSaveSupplier} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Business / Supplier Name *</label>
            <input
              type="text"
              required
              value={suppForm.name}
              onChange={(e) => setSuppForm({ ...suppForm, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person</label>
              <input
                type="text"
                value={suppForm.contact_person}
                onChange={(e) => setSuppForm({ ...suppForm, contact_person: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone *</label>
              <input
                type="text"
                required
                value={suppForm.phone}
                onChange={(e) => setSuppForm({ ...suppForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                type="text"
                value={suppForm.gstin}
                onChange={(e) => setSuppForm({ ...suppForm, gstin: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input
                type="text"
                value={suppForm.category}
                onChange={(e) => setSuppForm({ ...suppForm, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={suppForm.address}
              onChange={(e) => setSuppForm({ ...suppForm, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSuppModal(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Purchase Modal */}
      <Modal
        open={purchModal}
        onClose={() => setPurchModal(false)}
        title="Record Supplier Purchase"
        subtitle="Log stock inward bill and optionally increment inventory"
      >
        <form onSubmit={handleRecordPurchase} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Supplier *</label>
            <select
              required
              value={purchForm.supplier_id}
              onChange={(e) => setPurchForm({ ...purchForm, supplier_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Select supplier…</option>
              {(data?.suppliers || []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bill / Invoice # *</label>
              <input
                type="text"
                required
                value={purchForm.bill_number}
                onChange={(e) => setPurchForm({ ...purchForm, bill_number: e.target.value })}
                placeholder="e.g., PO-2026-108"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Total Amount (₹) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={purchForm.total_amount}
                onChange={(e) => setPurchForm({ ...purchForm, total_amount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Items Summary *</label>
            <input
              type="text"
              required
              value={purchForm.items_summary}
              onChange={(e) => setPurchForm({ ...purchForm, items_summary: e.target.value })}
              placeholder="e.g., 50x Basmati Rice 5kg, 30x Sunflower Oil 1L"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid Immediately (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={purchForm.amount_paid}
              onChange={(e) => setPurchForm({ ...purchForm, amount_paid: e.target.value })}
              placeholder="0 for credit purchase"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
            />
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <p className="text-xs font-medium text-slate-700">Optional: Auto-restock an inventory item</p>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={purchForm.restock_product_id}
                onChange={(e) => setPurchForm({ ...purchForm, restock_product_id: e.target.value })}
                className="col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="">None</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} (Current: {p.stock_quantity})</option>
                ))}
              </select>
              <input
                type="number"
                min="1"
                placeholder="+ Qty"
                value={purchForm.restock_qty}
                onChange={(e) => setPurchForm({ ...purchForm, restock_qty: e.target.value })}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPurchModal(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Recording…' : 'Save Purchase'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Supplier Payment Modal */}
      <Modal
        open={payModal}
        onClose={() => setPayModal(false)}
        title="Record Supplier Payment"
      >
        <form onSubmit={handleRecordPayment} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Supplier *</label>
            <select
              required
              value={payForm.supplier_id}
              onChange={(e) => setPayForm({ ...payForm, supplier_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Select supplier…</option>
              {(data?.suppliers || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (Payable: {formatINR(s.outstanding_payable, false)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (₹) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mode</label>
              <select
                value={payForm.payment_method}
                onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="NEFT/RTGS">NEFT / RTGS</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">UTR / Reference No.</label>
            <input
              type="text"
              value={payForm.reference_no}
              onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={payForm.notes}
              onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayModal(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Recording…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
