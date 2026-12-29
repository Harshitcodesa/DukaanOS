import { useState, useEffect, useCallback, FormEvent } from 'react';
import {
  Users,
  Plus,
  Search,
  Wallet,
  IndianRupee,
  Pencil,
  Trash2,
  Eye,
  Phone,
  MapPin,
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
import InvoiceModal from '../components/InvoiceModal';
import IndianPhoneInput from '../components/IndianPhoneInput';
import { extractIndianMobileDigits, getIndianPhoneError, toInternationalIndianPhone } from '../lib/phone';
import { useAuth } from '../contexts/AuthContext';
import type { Customer, CustomerPayment, Order } from '../types';

interface CustomersResponse {
  items: Customer[];
  summary: {
    totalCustomers: number;
    totalOutstanding: number;
    totalSpent: number;
    customersWithDues: number;
  };
}

interface CustomerDetailResponse {
  customer: Customer;
  orders: Order[];
  payments: CustomerPayment[];
}

const EMPTY_CUST = { id: 0, name: '', phone: '', email: '', address: '', gstin: '', outstanding_balance: '0' };

export default function Customers() {
  const [data, setData] = useState<CustomersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'dues'>('all');

  // Add/Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_CUST);
  const [phoneError, setPhoneError] = useState('');
  const [saving, setSaving] = useState(false);

  // Detail modal
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  // Payment form inside detail
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);

  const { shop } = useAuth();
  const { toast } = useToast();

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ search, filter });
      const res = await apiFetch<CustomersResponse>(`/api/customers?${qs}`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [search, filter]);

  useEffect(() => {
    const t = setTimeout(fetchCustomers, 150);
    return () => clearTimeout(t);
  }, [fetchCustomers]);

  const openDetail = async (id: number) => {
    setLoadingDetail(true);
    try {
      const res = await apiFetch<CustomerDetailResponse>(`/api/customers?id=${id}`);
      setDetail(res);
      setPayAmount(res.customer.outstanding_balance > 0 ? String(res.customer.outstanding_balance) : '');
    } catch (err: any) {
      toast(err.message || 'Failed to load customer ledger.', 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast('Customer name is required.', 'error');
      return;
    }
    const err = getIndianPhoneError(form.phone, true);
    if (err) {
      setPhoneError(err);
      toast(err, 'error');
      return;
    }
    const normalizedPhone = toInternationalIndianPhone(form.phone);
    if (!normalizedPhone) {
      setPhoneError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setPhoneError('');
    setSaving(true);
    try {
      const payload = { ...form, phone: normalizedPhone };
      if (form.id) {
        await apiFetch('/api/customers', { method: 'PUT', body: JSON.stringify(payload) });
        toast('Customer profile updated.', 'success');
      } else {
        await apiFetch('/api/customers', {
          method: 'POST',
          body: JSON.stringify({ ...payload, outstanding_balance: Number(form.outstanding_balance) || 0 }),
        });
        toast('Customer added.', 'success');
      }
      setModalOpen(false);
      fetchCustomers();
    } catch (err: any) {
      toast(err.message || 'Failed to save customer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    if (!window.confirm(`Delete customer "${c.name}"?`)) return;
    try {
      await apiFetch('/api/customers', { method: 'DELETE', body: JSON.stringify({ id: c.id }) });
      toast('Customer deleted.', 'success');
      fetchCustomers();
    } catch (err: any) {
      toast(err.message || 'Failed to delete customer.', 'error');
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) {
      toast('Enter a valid amount.', 'error');
      return;
    }
    setRecordingPay(true);
    try {
      await apiFetch('/api/customers?action=payment', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: detail.customer.id,
          amount: amt,
          payment_method: payMethod,
          reference_no: payRef,
          notes: payNotes,
        }),
      });
      toast('Customer payment recorded.', 'success');
      setPayRef('');
      setPayNotes('');
      await openDetail(detail.customer.id);
      fetchCustomers();
    } catch (err: any) {
      toast(err.message || 'Failed to record payment.', 'error');
    } finally {
      setRecordingPay(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Customers"
          value={String(data?.summary.totalCustomers ?? 0)}
          icon={<Users className="w-5 h-5" />}
          tone="indigo"
        />
        <StatCard
          label="Outstanding Udhaar"
          value={formatINR(data?.summary.totalOutstanding ?? 0)}
          subtext={`${data?.summary.customersWithDues ?? 0} accounts with pending balance`}
          icon={<Wallet className="w-5 h-5" />}
          tone={(data?.summary.totalOutstanding ?? 0) > 0 ? 'amber' : 'default'}
        />
        <StatCard
          label="Total Customer Sales"
          value={formatINR(data?.summary.totalSpent ?? 0, false)}
          icon={<IndianRupee className="w-5 h-5" />}
          tone="emerald"
        />
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer by name, phone, or address…"
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-md ${filter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              All
            </button>
            <button
              onClick={() => setFilter('dues')}
              className={`px-3 py-1.5 rounded-md ${filter === 'dues' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              Pending Dues
            </button>
          </div>
        </div>

        <button
          onClick={() => { setForm(EMPTY_CUST); setPhoneError(''); setModalOpen(true); }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Customer
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchCustomers} />}

      {loading && !data ? (
        <LoadingSkeleton rows={5} />
      ) : !data?.items.length ? (
        <EmptyState
          icon={<Users className="w-5 h-5" />}
          title="No customers found"
          description="Add customer profiles to track repeat purchases and Udhaar credit balances."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Customer</th>
                  <th className="text-left py-3 px-4 font-semibold">Contact & Address</th>
                  <th className="text-right py-3 px-4 font-semibold">Total Spent</th>
                  <th className="text-right py-3 px-4 font-semibold">Outstanding Balance</th>
                  <th className="text-right py-3 px-4 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      {c.gstin && <div className="text-[11px] text-slate-400 font-mono">GSTIN: {c.gstin}</div>}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div className="flex items-center gap-1.5"><Phone className="w-3 h-3 text-slate-400" /> {c.phone}</div>
                      {c.address && (
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                          <MapPin className="w-3 h-3" /> {c.address}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-medium text-slate-900 tabular-nums">
                      {formatINR(c.total_spent)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      {Number(c.outstanding_balance) > 0 ? (
                        <Badge variant="amber">{formatINR(c.outstanding_balance)} Due</Badge>
                      ) : (
                        <Badge variant="emerald">Settled</Badge>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => openDetail(c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 mr-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> Ledger
                      </button>
                      <button
                        onClick={() => {
                          setForm({
                            id: c.id,
                            name: c.name,
                            phone: extractIndianMobileDigits(c.phone),
                            email: c.email || '',
                            address: c.address || '',
                            gstin: c.gstin || '',
                            outstanding_balance: String(c.outstanding_balance),
                          });
                          setPhoneError('');
                          setModalOpen(true);
                        }}
                        className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(c)}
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
      )}

      {/* Add / Edit Customer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Customer' : 'Add Customer'}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone *</label>
              <IndianPhoneInput
                required
                value={form.phone}
                onChange={(digits) => {
                  setForm({ ...form, phone: digits });
                  if (phoneError) setPhoneError(getIndianPhoneError(digits, true));
                }}
                error={phoneError}
                placeholder="9876543210"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer GSTIN (B2B)</label>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            {!form.id && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Opening Udhaar Balance (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.outstanding_balance}
                  onChange={(e) => setForm({ ...form, outstanding_balance: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : form.id ? 'Update Customer' : 'Save Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Ledger Detail Modal */}
      <Modal
        open={Boolean(detail) || loadingDetail}
        onClose={() => setDetail(null)}
        title={detail?.customer.name || 'Customer Ledger'}
        subtitle={detail ? `${detail.customer.phone}${detail.customer.address ? ` • ${detail.customer.address}` : ''}` : ''}
        maxWidth="max-w-3xl"
      >
        {loadingDetail ? (
          <LoadingSkeleton rows={4} />
        ) : detail ? (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Total Purchases</p>
                <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatINR(detail.customer.total_spent)}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200">
                <p className="text-amber-800">Outstanding Balance</p>
                <p className="text-base font-bold text-amber-900 tabular-nums mt-0.5">
                  {formatINR(detail.customer.outstanding_balance)}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Total Invoices</p>
                <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                  {detail.orders.length}
                </p>
              </div>
            </div>

            {/* Record Udhaar Payment */}
            <form onSubmit={handleRecordPayment} className="p-4 rounded-lg border border-indigo-200 bg-indigo-50/40 space-y-3">
              <p className="font-semibold text-indigo-900">Record Customer Payment</p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  className="px-2.5 py-2 bg-white border border-slate-200 rounded-lg tabular-nums"
                />
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Ref / UTR No."
                  className="px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={recordingPay}
                  className="px-3 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {recordingPay ? 'Saving…' : 'Receive Payment'}
                </button>
              </div>
            </form>

            {/* Purchase History */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">Purchase History</h4>
              {detail.orders.length === 0 ? (
                <p className="text-slate-400 py-3">No purchases recorded yet.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="text-left py-2 px-3">Invoice</th>
                        <th className="text-left py-2 px-3">Date</th>
                        <th className="text-left py-2 px-3">Status</th>
                        <th className="text-right py-2 px-3">Total</th>
                        <th className="text-right py-2 px-3">Paid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.orders.map((o) => (
                        <tr
                          key={o.id}
                          onClick={() => setInvoiceOrder(o)}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="py-2 px-3 font-medium text-indigo-600">{o.invoice_number}</td>
                          <td className="py-2 px-3 text-slate-500">{formatDateTime(o.created_at)}</td>
                          <td className="py-2 px-3">
                            <Badge variant={o.payment_status === 'paid' ? 'emerald' : 'amber'}>
                              {o.payment_status}
                            </Badge>
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums font-medium">{formatINR(o.grand_total)}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-emerald-700">{formatINR(o.amount_paid)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Payment History */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">Payment History</h4>
              {detail.payments.length === 0 ? (
                <p className="text-slate-400 py-3">No payments logged yet.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {detail.payments.map((p) => (
                    <div key={p.id} className="p-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-800">
                          {p.payment_method} {p.reference_no ? `• ${p.reference_no}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatDateTime(p.payment_date)} {p.notes ? `— ${p.notes}` : ''}
                        </p>
                      </div>
                      <span className="font-semibold text-emerald-700 tabular-nums">
                        + {formatINR(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <InvoiceModal order={invoiceOrder} shop={shop} onClose={() => setInvoiceOrder(null)} />
    </div>
  );
}
