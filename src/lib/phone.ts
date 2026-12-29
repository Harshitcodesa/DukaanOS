import type { Order, Shop } from '../types';
import { formatDate, formatINR } from './format';

/**
 * Extracts up to 10 local Indian mobile digits from any stored or pasted format.
 * Handles "+91 98451 67210", "+919845167210", "919845167210", "09845167210",
 * and accidentally duplicated country codes like "+91 +91 9845167210".
 */
export function extractIndianMobileDigits(raw: string | null | undefined): string {
  if (!raw) return '';
  let digits = String(raw).replace(/\D/g, '');

  // Strip country code 91 (including accidental duplicates) only when 12+ digits are present
  while (digits.length >= 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }

  // Strip trunk leading 0 (e.g. 09845167210 -> 9845167210)
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  return digits.slice(0, 10);
}

/**
 * Validates a 10-digit Indian mobile number (must start with 6, 7, 8, or 9).
 */
export function isValidIndianMobileDigits(digits: string): boolean {
  return /^[6-9]\d{9}$/.test(digits);
}

/**
 * Returns validation error message for a 10-digit input string, or empty string if valid.
 */
export function getIndianPhoneError(digits: string, required = false): string {
  if (!digits) {
    return required ? 'Please enter a 10-digit Indian mobile number.' : '';
  }
  if (digits.length < 10) {
    return 'Mobile number must be exactly 10 digits.';
  }
  if (!isValidIndianMobileDigits(digits)) {
    return 'Enter a valid Indian mobile number starting with 6, 7, 8, or 9.';
  }
  return '';
}

/**
 * Normalizes a valid Indian mobile number to international E.164 format (+91XXXXXXXXXX).
 * Returns empty string if input is empty, or null if invalid.
 */
export function toInternationalIndianPhone(raw: string | null | undefined): string | null {
  const digits = extractIndianMobileDigits(raw);
  if (!digits) return '';
  if (!isValidIndianMobileDigits(digits)) return null;
  return `+91${digits}`;
}

/**
 * Returns wa.me-compatible digits ("91XXXXXXXXXX") if valid, otherwise null.
 */
export function getWhatsAppNumber(raw: string | null | undefined): string | null {
  const digits = extractIndianMobileDigits(raw);
  if (!isValidIndianMobileDigits(digits)) return null;
  return `91${digits}`;
}

export function formatPaymentStatusLabel(status: Order['payment_status']): string {
  switch (status) {
    case 'paid':
      return 'Paid';
    case 'partial':
      return 'Partially Paid';
    case 'unpaid':
      return 'Unpaid';
    case 'refunded':
      return 'Refunded';
    default:
      return 'Unpaid';
  }
}

/**
 * Builds an official wa.me click-to-chat URL with a personalised, URL-encoded invoice summary.
 * Returns null if the order does not have a valid Indian customer mobile number.
 */
export function buildWhatsAppInvoiceUrl(order: Order, shop: Shop | null): string | null {
  const waNumber = getWhatsAppNumber(order.customer_phone);
  if (!waNumber) return null;

  const customerName = (order.customer_name || 'Customer').trim();
  const shopName = (shop?.name || 'our store').trim();
  const invoiceDate = formatDate(order.created_at);
  const totalFormatted = formatINR(order.grand_total);
  const statusLabel = formatPaymentStatusLabel(order.payment_status);

  const lines = [
    `Hello ${customerName},`,
    '',
    `Thank you for shopping at *${shopName}*! Here are your invoice details:`,
    '',
    `Invoice No: ${order.invoice_number}`,
    `Date: ${invoiceDate}`,
    `Total Amount: ${totalFormatted}`,
    `Payment Status: ${statusLabel}`,
    '',
    `Thank you for your business!`,
  ];

  const encodedMessage = encodeURIComponent(lines.join('\n'));
  return `https://wa.me/${waNumber}?text=${encodedMessage}`;
}
