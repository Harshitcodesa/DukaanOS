import { useState, useEffect, useCallback, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  FileText,
  ClipboardList,
  IndianRupee,
  Eye,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import {
  Badge,
  Modal,
  ErrorBanner,
  EmptyState,
  LoadingSkeleton,
  useToast,
} from '../components/ui';
import InvoiceModal from '../components/InvoiceModal';
import { useAuth } from '../contexts/AuthContext';
import type { Order } from '../types';

interface OrdersResponse {
  items: Order[];
  counts: { all: number; completed: number; pending: number; cancelled: number; returned: number };
}

export default function Orders() {
  const [data, setData] = useState<OrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusTab, setStatusTab] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Payment recording
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('UPI');
  const [payRef, setPayRef] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);

  const { shop } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        status: statusTab,
        paymentStatus: paymentFilter,
        search,
      });
      const res = await apiFetch<OrdersResponse>(`/api/orders?${qs}`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  }, [statusTab, paymentFilter, search]);

  useEffect(() => {
    const t = setTimeout(fetchOrders, 150);
    return () => clearTimeout(t);
  }, [fetchOrders]);

  const handleStatusChange = async (order: Order, nextStatus: Order['status']) => {
    setUpdatingStatus(true);
    try {
      const updated = await apiFetch<Order>('/api/orders', {
        method: 'PUT',
        body: JSON.stringify({ id: order.id, status: nextStatus }),
      });
      setSelectedOrder(updated);
      toast(
        nextStatus === 'cancelled' || nextStatus === 'returned'
          ? `Order marked ${nextStatus}. Product stock restored.`
          : `Order status updated to ${nextStatus}.`,
        'success'
      );
      fetchOrders();
    } catch (err: any) {
      toast(err.message || 'Failed to update status.', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) {
      toast('Enter a valid payment amount.', 'error');
      return;
    }
    setRecordingPay(true);
    try {
      const updated = await apiFetch<Order>('/api/orders', {
        method: 'PUT',
        body: JSON.stringify({
          id: selectedOrder.id,
          record_payment: amt,
          payment_method: payMethod,
          reference_no: payRef,
        }),
      });
      setSelectedOrder(updated);
      setPayAmount('');
      setPayRef('');
      toast('Payment recorded against invoice.', 'success');
      fetchOrders();
    } catch (err: any) {
      toast(err.message || 'Failed to record payment.', 'error');
    } finally {
      setRecordingPay(false);
    }
  };

  const statusBadge = (s: Order['status']) => {
    const v = s === 'completed' ? 'emerald' : s === 'pending' ? 'amber' : 'rose';
    return <Badge variant={v}>{s}</Badge>;
  };

  const payBadge = (s: Order['payment_status']) => {
    const v = s === 'paid' ? 'emerald' : s === 'partial' ? 'amber' : s === 'refunded' ? 'neutral' : 'rose';
    return <Badge variant={v}>{s}</Badge>;
  };

  return (
    <div className="space-y-5">
      {/* Tabs & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1 text-xs font-medium">
          {[
            { key: 'all', label: 'All' },
            { key: 'completed', label: 'Completed' },
            { key: 'pending', label: 'Pending' },
            { key: 'cancelled', label: 'Cancelled' },
            { key: 'returned', label: 'Returned' },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setStatusTab(tab.key)}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                statusTab === tab.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}{' '}
              <span className="text-slate-400 ml-0.5">
                ({data?.counts?.[tab.key as keyof OrdersResponse['counts']] ?? 0})
              </span>
            </button>
          ))}
        </div>

        <button
          onClick={() => navigate('/pos')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium"
        >
          <Plus className="w-4 h-4" /> Create Order / Bill
        </button>
      </div>

      {/* Search & Payment Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by invoice #, customer name, or phone…"
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">All Payment Statuses</option>
          <option value="paid">Paid</option>
          <option value="partial">Partial</option>
          <option value="unpaid">Unpaid</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchOrders} />}

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : !data?.items.length ? (
        <EmptyState
          icon={<ClipboardList className="w-5 h-5" />}
          title="No orders match your filter"
          description="Create a new order from the POS counter or adjust your filter criteria."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Invoice #</th>
                  <th className="text-left py-3 px-4 font-semibold">Date & Time</th>
                  <th className="text-left py-3 px-4 font-semibold">Customer</th>
                  <th className="text-left py-3 px-4 font-semibold">Order Status</th>
                  <th className="text-left py-3 px-4 font-semibold">Payment</th>
                  <th className="text-right py-3 px-4 font-semibold">Total</th>
                  <th className="text-right py-3 px-4 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((o) => {
                  const due = Math.max(0, Number(o.grand_total) - Number(o.amount_paid));
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-indigo-600 tabular-nums">
                        {o.invoice_number}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {formatDateTime(o.created_at)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{o.customer_name}</div>
                        {o.customer_phone && <div className="text-[11px] text-slate-400">{o.customer_phone}</div>}
                      </td>
                      <td className="py-3 px-4">{statusBadge(o.status)}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          {payBadge(o.payment_status)}
                          <span className="text-slate-500">{o.payment_method}</span>
                        </div>
                        {due > 0.01 && o.status !== 'cancelled' && o.status !== 'returned' && (
                          <div className="text-[11px] text-rose-600 mt-0.5 tabular-nums">
                            Due: {formatINR(due)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                        {formatINR(o.grand_total)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => { setSelectedOrder(o); setPayAmount(String(due > 0 ? due.toFixed(2) : '')); }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 mr-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" /> Details
                        </button>
                        <button
                          onClick={() => setInvoiceOrder(o)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                        >
                          <FileText className="w-3.5 h-3.5" /> Invoice
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Order Detail & Management Modal */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={`Order ${selectedOrder?.invoice_number || ''}`}
        subtitle={selectedOrder ? `Created on ${formatDateTime(selectedOrder.created_at)}` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedOrder && (
          <div className="space-y-5 text-xs">
            {/* Status Controls */}
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Order Status
                </p>
                <div className="mt-1 flex items-center gap-2">
                  {statusBadge(selectedOrder.status)}
                  {payBadge(selectedOrder.payment_status)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['pending', 'completed', 'cancelled', 'returned'] as const).map((st) => (
                  <button
                    key={st}
                    disabled={updatingStatus || selectedOrder.status === st}
                    onClick={() => handleStatusChange(selectedOrder, st)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize border transition-colors ${
                      selectedOrder.status === st
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 disabled:opacity-40'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Line Items */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-left py-2 px-3">Item</th>
                    <th className="text-right py-2 px-3">Qty</th>
                    <th className="text-right py-2 px-3">Rate</th>
                    <th className="text-right py-2 px-3">GST</th>
                    <th className="text-right py-2 px-3">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(selectedOrder.items_json || []).map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-medium text-slate-900">{it.name}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{it.qty}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{formatINR(it.unit_price)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{it.gst_rate}%</td>
                      <td className="py-2 px-3 text-right font-semibold tabular-nums">{formatINR(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Payment Summary */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Grand Total</p>
                <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatINR(selectedOrder.grand_total)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
                <p className="text-[11px] text-emerald-700">Paid</p>
                <p className="text-sm font-bold text-emerald-800 tabular-nums mt-0.5">
                  {formatINR(selectedOrder.amount_paid)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200">
                <p className="text-[11px] text-rose-700">Balance Due</p>
                <p className="text-sm font-bold text-rose-800 tabular-nums mt-0.5">
                  {formatINR(Math.max(0, Number(selectedOrder.grand_total) - Number(selectedOrder.amount_paid)))}
                </p>
              </div>
            </div>

            {/* Collect Balance Payment */}
            {Number(selectedOrder.grand_total) - Number(selectedOrder.amount_paid) > 0.01 &&
              selectedOrder.status !== 'cancelled' &&
              selectedOrder.status !== 'returned' && (
                <form
                  onSubmit={handleRecordPayment}
                  className="p-3.5 rounded-lg border border-indigo-200 bg-indigo-50/40 space-y-3"
                >
                  <p className="font-semibold text-indigo-900 flex items-center gap-1.5">
                    <IndianRupee className="w-3.5 h-3.5" /> Record Balance Payment
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="Amount (₹)"
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg tabular-nums"
                    />
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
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
                      placeholder="UTR / Ref (optional)"
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={recordingPay}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {recordingPay ? 'Recording…' : 'Record Payment'}
                  </button>
                </form>
              )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                onClick={() => { setInvoiceOrder(selectedOrder); setSelectedOrder(null); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700"
              >
                <FileText className="w-3.5 h-3.5" /> View / Download GST Invoice
              </button>
            </div>
          </div>
        )}
      </Modal>

      <InvoiceModal order={invoiceOrder} shop={shop} onClose={() => setInvoiceOrder(null)} />
    </div>
  );
}
