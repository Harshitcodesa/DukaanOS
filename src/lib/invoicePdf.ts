import { jsPDF } from 'jspdf';
import type { Order, Shop } from '../types';
import { amountInWordsINR, formatDateTime } from './format';

function fmtRs(val: number | string): string {
  const n = Number(val || 0);
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)}`;
}

export function downloadInvoicePDF(order: Order, shop: Shop | null) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let y = 42;

  // Header Banner
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y - 10, pageWidth - margin * 2, 78, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, y - 10, pageWidth - margin * 2, 78, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(shop?.name || 'DukaanOS Retail Store', margin + 14, y + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const addressLine = [shop?.address, shop?.city, shop?.state, shop?.pincode].filter(Boolean).join(', ');
  if (addressLine) doc.text(addressLine, margin + 14, y + 26);
  const contactLine = [
    shop?.phone ? `Ph: ${shop.phone}` : '',
    shop?.email ? `Email: ${shop.email}` : '',
  ].filter(Boolean).join('  |  ');
  if (contactLine) doc.text(contactLine, margin + 14, y + 40);
  if (shop?.gstin) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(67, 56, 202);
    doc.text(`GSTIN: ${shop.gstin}`, margin + 14, y + 54);
  }

  // Right side: TAX INVOICE label
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(79, 70, 229);
  doc.text('TAX INVOICE', pageWidth - margin - 14, y + 12, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Invoice #: ${order.invoice_number}`, pageWidth - margin - 14, y + 28, { align: 'right' });
  doc.setTextColor(71, 85, 105);
  doc.text(`Date: ${formatDateTime(order.created_at)}`, pageWidth - margin - 14, y + 42, { align: 'right' });
  doc.text(`Payment: ${order.payment_method} (${order.payment_status.toUpperCase()})`, pageWidth - margin - 14, y + 56, { align: 'right' });

  y += 90;

  // Bill To section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO', margin, y);
  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(order.customer_name || 'Walk-in Customer', margin, y);
  if (order.customer_phone) {
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Phone: ${order.customer_phone}`, margin, y);
  }

  y += 22;

  // Table Header
  const cols = {
    sno: margin + 6,
    item: margin + 32,
    hsn: margin + 218,
    qty: margin + 275,
    rate: margin + 325,
    gst: margin + 390,
    total: pageWidth - margin - 6,
  };

  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, pageWidth - margin * 2, 24, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageWidth - margin, y);
  doc.line(margin, y + 24, pageWidth - margin, y + 24);

  const items = order.items_json || [];
  const isMrpOrder =
    items[0]?.pricing_mode === 'mrp' ||
    (Math.abs(Number(order.subtotal) - Number(order.discount_amount) - Number(order.grand_total)) < 0.05 &&
      Number(order.tax_amount) > 0);
  const taxableValue = Math.max(0, Math.round((Number(order.grand_total) - Number(order.tax_amount)) * 100) / 100);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('#', cols.sno, y + 15);
  doc.text('ITEM / DESCRIPTION', cols.item, y + 15);
  doc.text('HSN/SKU', cols.hsn, y + 15);
  doc.text('QTY', cols.qty, y + 15, { align: 'right' });
  doc.text(isMrpOrder ? 'MRP' : 'RATE', cols.rate, y + 15, { align: 'right' });
  doc.text('GST', cols.gst, y + 15, { align: 'right' });
  doc.text('AMOUNT', cols.total, y + 15, { align: 'right' });

  y += 38;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  items.forEach((item, idx) => {
    if (y > 720) {
      doc.addPage();
      y = 50;
    }
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), cols.sno, y);
    const title = item.name.length > 34 ? item.name.slice(0, 33) + '…' : item.name;
    doc.text(title, cols.item, y);
    doc.setTextColor(100, 116, 139);
    doc.text(item.hsn_code || item.sku || '—', cols.hsn, y);
    doc.setTextColor(15, 23, 42);
    doc.text(`${item.qty} ${item.unit || ''}`.trim(), cols.qty, y, { align: 'right' });
    doc.text(fmtRs(item.unit_price), cols.rate, y, { align: 'right' });
    doc.text(`${item.gst_rate}%`, cols.gst, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(fmtRs(item.line_total), cols.total, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');

    doc.setDrawColor(241, 245, 249);
    doc.line(margin, y + 8, pageWidth - margin, y + 8);
    y += 22;
  });

  y += 10;

  // Totals block (right aligned)
  const totalsX = pageWidth - margin - 210;
  const valX = pageWidth - margin - 6;

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(isMrpOrder ? 'MRP Subtotal:' : 'Subtotal:', totalsX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(fmtRs(order.subtotal), valX, y, { align: 'right' });
  y += 16;

  if (Number(order.discount_amount) > 0) {
    doc.setTextColor(71, 85, 105);
    doc.text('Discount:', totalsX, y);
    doc.setTextColor(16, 185, 129);
    doc.text(`- ${fmtRs(order.discount_amount)}`, valX, y, { align: 'right' });
    y += 16;
  }

  if (isMrpOrder) {
    doc.setTextColor(71, 85, 105);
    doc.text('Taxable Value:', totalsX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(fmtRs(taxableValue), valX, y, { align: 'right' });
    y += 16;
  }

  const showSplit = shop?.show_gst_breakdown !== false;
  if (showSplit) {
    const halfTax = Number(order.tax_amount || 0) / 2;
    doc.setTextColor(71, 85, 105);
    doc.text(isMrpOrder ? 'Incl. CGST:' : 'CGST:', totalsX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(fmtRs(halfTax), valX, y, { align: 'right' });
    y += 16;

    doc.setTextColor(71, 85, 105);
    doc.text(isMrpOrder ? 'Incl. SGST:' : 'SGST:', totalsX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(fmtRs(halfTax), valX, y, { align: 'right' });
    y += 16;
  } else {
    doc.setTextColor(71, 85, 105);
    doc.text(isMrpOrder ? 'Incl. GST:' : 'Total GST:', totalsX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(fmtRs(order.tax_amount), valX, y, { align: 'right' });
    y += 16;
  }

  // Grand total box
  doc.setFillColor(238, 242, 255);
  doc.rect(totalsX - 8, y - 6, 224, 26, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(67, 56, 202);
  doc.text('Grand Total:', totalsX, y + 11);
  doc.text(fmtRs(order.grand_total), valX, y + 11, { align: 'right' });
  y += 32;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Amount Paid:', totalsX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(fmtRs(order.amount_paid), valX, y, { align: 'right' });

  const balanceDue = Math.max(0, Number(order.grand_total) - Number(order.amount_paid));
  if (balanceDue > 0.01) {
    y += 15;
    doc.setTextColor(225, 29, 72);
    doc.setFont('helvetica', 'bold');
    doc.text('Balance Due:', totalsX, y);
    doc.text(fmtRs(balanceDue), valX, y, { align: 'right' });
  }

  // Amount in words
  y += 28;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Amount in Words: ${amountInWordsINR(Number(order.grand_total))}`, margin, y);

  if (shop?.upi_id) {
    y += 16;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`UPI Payment ID: ${shop.upi_id}`, margin, y);
  }

  // Terms & Footer
  y += 26;
  if (shop?.terms_and_conditions) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Terms & Conditions:', margin, y);
    y += 12;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const lines = doc.splitTextToSize(shop.terms_and_conditions, pageWidth - margin * 2);
    doc.text(lines, margin, y);
    y += lines.length * 11 + 10;
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(shop?.invoice_footer || 'Thank you for your business! Powered by DukaanOS.', pageWidth / 2, y, {
    align: 'center',
  });

  doc.save(`${order.invoice_number}.pdf`);
}
