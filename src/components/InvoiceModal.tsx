import { Download, Printer, CheckCircle2, Clock, Info } from 'lucide-react';
import { Modal, Badge } from './ui';
import type { Order, Shop } from '../types';
import { amountInWordsINR, formatDateTime, formatINR } from '../lib/format';
import { downloadInvoicePDF } from '../lib/invoicePdf';
import { buildWhatsAppInvoiceUrl } from '../lib/phone';

export default function InvoiceModal({
  order,
  shop,
  onClose,
}: {
  order: Order | null;
  shop: Shop | null;
  onClose: () => void;
}) {
  if (!order) return null;

  const balanceDue = Math.max(0, Number(order.grand_total) - Number(order.amount_paid));
  const halfTax = Number(order.tax_amount || 0) / 2;
  const showSplit = shop?.show_gst_breakdown !== false;
  const isMrpOrder =
    order.items_json?.[0]?.pricing_mode === 'mrp' ||
    (Math.abs(Number(order.subtotal) - Number(order.discount_amount) - Number(order.grand_total)) < 0.05 &&
      Number(order.tax_amount) > 0);
  const taxableValue = Math.max(0, Math.round((Number(order.grand_total) - Number(order.tax_amount)) * 100) / 100);
  const whatsappUrl = buildWhatsAppInvoiceUrl(order, shop);

  const handlePrint = () => {
    window.print();
  };

  const handleShareWhatsApp = () => {
    if (!whatsappUrl) return;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={`Tax Invoice ${order.invoice_number}`}
      subtitle="GST-compliant retail invoice"
      maxWidth="max-w-3xl"
    >
      {/* Action Bar */}
      <div className="pb-4 mb-4 border-b border-slate-200 space-y-2.5 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Badge variant={order.payment_status === 'paid' ? 'emerald' : order.payment_status === 'partial' ? 'amber' : 'rose'}>
              {order.payment_status === 'paid' ? (
                <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Paid</span>
              ) : (
                <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {order.payment_status.toUpperCase()}</span>
              )}
            </Badge>
            <Badge variant="neutral">{order.payment_method}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleShareWhatsApp}
              disabled={!whatsappUrl}
              title={
                whatsappUrl
                  ? `Open WhatsApp chat for ${order.customer_phone}`
                  : 'Add a valid 10-digit Indian customer mobile number to share on WhatsApp'
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                whatsappUrl
                  ? 'bg-[#16a34a] hover:bg-[#15803d] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
              }`}
            >
              <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12.031 2C6.51 2 2.02 6.49 2.02 12.01c0 1.766.462 3.49 1.339 5.008L2 22l5.12-1.342a9.97 9.97 0 0 0 4.911 1.292h.004c5.52 0 10.01-4.49 10.01-10.01A9.946 9.946 0 0 0 19.11 4.93 9.946 9.946 0 0 0 12.031 2zm5.822 14.178c-.246.693-1.43 1.326-1.99 1.409-.513.076-1.163.109-1.878-.118-.434-.138-.99-.322-1.703-.63-2.996-1.294-4.953-4.316-5.103-4.516-.15-.2-1.22-1.622-1.22-3.095s.772-2.196 1.046-2.495c.274-.3.598-.374.798-.374.2 0 .399.002.573.01.184.01.43-.07.673.514.249.6.847 2.072.922 2.222.075.15.125.324.025.524-.1.2-.15.324-.3.499-.15.175-.315.39-.45.524-.15.15-.306.312-.131.612.174.3.776 1.281 1.667 2.075 1.146 1.022 2.112 1.339 2.411 1.489.3.15.474.125.649-.075.175-.2.748-.874.948-1.174.2-.3.399-.25.673-.15.274.1 1.746.824 2.045.974.3.15.499.225.574.35.075.124.075.723-.171 1.416z" />
              </svg>
              <span>Share on WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" /> Print Invoice
            </button>
            <button
              type="button"
              onClick={() => downloadInvoicePDF(order, shop)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
          </div>
        </div>

        {!whatsappUrl && (
          <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200/90 rounded-lg px-3 py-2">
            <Info className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              WhatsApp sharing is disabled because this invoice does not have a valid 10-digit Indian customer mobile number.
            </span>
          </div>
        )}
      </div>

      {/* Printable Invoice Sheet */}
      <div id="printable-invoice" className="bg-white border border-slate-200 rounded-xl p-6 text-slate-900">
        {/* Top Store & Invoice Header */}
        <div className="flex flex-col sm:flex-row justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{shop?.name || 'DukaanOS Retail Store'}</h2>
            {shop?.tagline && <p className="text-xs text-slate-500">{shop.tagline}</p>}
            <p className="text-xs text-slate-600 mt-1.5">
              {[shop?.address, shop?.city, shop?.state, shop?.pincode].filter(Boolean).join(', ')}
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              {[shop?.phone ? `Ph: ${shop.phone}` : '', shop?.email || ''].filter(Boolean).join(' • ')}
            </p>
            {shop?.gstin && (
              <p className="text-xs font-semibold text-indigo-700 mt-1">GSTIN: {shop.gstin}</p>
            )}
          </div>
          <div className="sm:text-right">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Tax Invoice</p>
            <p className="text-sm font-semibold text-slate-900 mt-1 tabular-nums">{order.invoice_number}</p>
            <p className="text-xs text-slate-500 mt-0.5">{formatDateTime(order.created_at)}</p>
            <p className="text-xs text-slate-600 mt-1">
              Mode: <span className="font-medium text-slate-800">{order.payment_method}</span>
            </p>
          </div>
        </div>

        {/* Customer Info */}
        <div className="py-4 border-b border-slate-200 flex flex-wrap justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Billed To</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5">{order.customer_name}</p>
            {order.customer_phone && <p className="text-xs text-slate-600">{order.customer_phone}</p>}
          </div>
          {shop?.upi_id && (
            <div className="sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Shop UPI ID</p>
              <p className="text-xs font-medium text-slate-800 mt-0.5">{shop.upi_id}</p>
            </div>
          )}
        </div>

        {/* Line Items */}
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                <th className="text-left py-2 px-2 font-semibold">#</th>
                <th className="text-left py-2 px-2 font-semibold">Item</th>
                <th className="text-left py-2 px-2 font-semibold">HSN/SKU</th>
                <th className="text-right py-2 px-2 font-semibold">Qty</th>
                <th className="text-right py-2 px-2 font-semibold">{isMrpOrder ? 'MRP' : 'Rate'}</th>
                <th className="text-right py-2 px-2 font-semibold">GST</th>
                <th className="text-right py-2 px-2 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(order.items_json || []).map((item, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 px-2 text-slate-500">{idx + 1}</td>
                  <td className="py-2.5 px-2">
                    <div className="font-medium text-slate-900">{item.name}</div>
                    {item.discount_pct > 0 && (
                      <div className="text-[11px] text-emerald-600">Discount {item.discount_pct}% applied</div>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-slate-500 font-mono text-[11px]">{item.hsn_code || item.sku}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {item.qty} {item.unit || ''}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{formatINR(item.unit_price)}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-slate-600">
                    {item.gst_rate}%
                    <div className="text-[10px] text-slate-400">{formatINR(item.tax_amount)}</div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold tabular-nums">{formatINR(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Summary & Words */}
        <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between gap-4">
          <div className="sm:max-w-xs space-y-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Amount in Words</p>
              <p className="text-xs text-slate-700 italic mt-0.5">{amountInWordsINR(Number(order.grand_total))}</p>
            </div>
            {shop?.terms_and_conditions && (
              <div>
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Terms & Conditions</p>
                <p className="text-[11px] text-slate-500 whitespace-pre-line mt-0.5">{shop.terms_and_conditions}</p>
              </div>
            )}
          </div>

          <div className="w-full sm:w-64 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>{isMrpOrder ? 'MRP Subtotal' : 'Subtotal'}</span>
              <span className="tabular-nums font-medium text-slate-900">{formatINR(order.subtotal)}</span>
            </div>
            {Number(order.discount_amount) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span className="tabular-nums font-medium">- {formatINR(order.discount_amount)}</span>
              </div>
            )}
            {isMrpOrder && (
              <div className="flex justify-between text-slate-500">
                <span>Taxable Value</span>
                <span className="tabular-nums">{formatINR(taxableValue)}</span>
              </div>
            )}
            {showSplit ? (
              <>
                <div className="flex justify-between text-slate-600">
                  <span>{isMrpOrder ? 'Incl. CGST' : 'CGST'}</span>
                  <span className="tabular-nums">{formatINR(halfTax)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{isMrpOrder ? 'Incl. SGST' : 'SGST'}</span>
                  <span className="tabular-nums">{formatINR(halfTax)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-slate-600">
                <span>{isMrpOrder ? 'Incl. GST' : 'Total GST'}</span>
                <span className="tabular-nums">{formatINR(order.tax_amount)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2 mt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
              <span>{isMrpOrder ? 'Grand Total (Incl. GST)' : 'Grand Total'}</span>
              <span className="tabular-nums text-indigo-700">{formatINR(order.grand_total)}</span>
            </div>
            <div className="flex justify-between text-slate-600 pt-1">
              <span>Amount Paid</span>
              <span className="tabular-nums font-medium text-slate-900">{formatINR(order.amount_paid)}</span>
            </div>
            {balanceDue > 0.01 && (
              <div className="flex justify-between text-rose-600 font-semibold">
                <span>Balance Due</span>
                <span className="tabular-nums">{formatINR(balanceDue)}</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 pt-3 border-t border-slate-100 text-center text-[11px] text-slate-400">
          {shop?.invoice_footer || 'Thank you for shopping with us! Powered by DukaanOS.'}
        </div>
      </div>
    </Modal>
  );
}
