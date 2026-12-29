import { useState, useEffect, useMemo, useCallback, useRef, FormEvent } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  UserPlus,
  CreditCard,
  Banknote,
  Smartphone,
  BookOpen,
  ReceiptIndianRupee,
  ScanBarcode,
  AlertCircle,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatINR } from '../lib/format';
import { Badge, Modal, ErrorBanner, useToast } from '../components/ui';
import InvoiceModal from '../components/InvoiceModal';
import IndianPhoneInput from '../components/IndianPhoneInput';
import BarcodeScannerModal, { type ScanMatchResult } from '../components/BarcodeScannerModal';
import ProductFormModal from '../components/ProductFormModal';
import { getIndianPhoneError, toInternationalIndianPhone } from '../lib/phone';
import { useAuth } from '../contexts/AuthContext';
import type { Customer, Order, Product } from '../types';

interface CartLine {
  product: Product;
  qty: number;
  discount_pct: number;
}

export default function POS() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [pricingMode, setPricingMode] = useState<'mrp' | 'exclusive'>('mrp');

  // Checkout state
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInPhoneError, setWalkInPhoneError] = useState('');
  const [billDiscount, setBillDiscount] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI' | 'Card' | 'Credit'>('UPI');
  const [customPaid, setCustomPaid] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Invoice modal after sale
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);

  // Quick Add Customer modal
  const [showAddCust, setShowAddCust] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustPhoneError, setNewCustPhoneError] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [savingCust, setSavingCust] = useState(false);

  // Barcode scanner & add-product-from-barcode state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [unknownScannedBarcode, setUnknownScannedBarcode] = useState<string | null>(null);
  const [addProductBarcode, setAddProductBarcode] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const hidBufferRef = useRef<{ value: string; lastKeyAt: number }>({ value: '', lastKeyAt: 0 });
  const searchKeyTimingRef = useRef<{ lastKeyAt: number; fastChars: number }>({
    lastKeyAt: 0,
    fastChars: 0,
  });

  const { shop } = useAuth();
  const { toast } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodRes, custRes] = await Promise.all([
        apiFetch<{ items: Product[]; categories: string[] }>('/api/products?limit=200'),
        apiFetch<{ items: Customer[] }>('/api/customers'),
      ]);
      setProducts(prodRes.items || []);
      setCategories(prodRes.categories || []);
      setCustomers(custRes.items || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load POS catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = selectedCategory === 'all' || p.category === selectedCategory;
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, search, selectedCategory]);

  const addToCart = useCallback(
    (product: Product, notifySuccess = false): boolean => {
      if (product.stock_quantity <= 0) {
        toast(`${product.name} is out of stock.`, 'error');
        return false;
      }
      let added = true;
      setCart((prev) => {
        const existing = prev.find((c) => c.product.id === product.id);
        if (existing) {
          if (existing.qty >= product.stock_quantity) {
            toast(`Only ${product.stock_quantity} ${product.unit || 'pcs'} in stock.`, 'info');
            added = false;
            return prev;
          }
          if (notifySuccess) {
            toast(`Added "${product.name}" (Qty ${existing.qty + 1})`, 'success');
          }
          return prev.map((c) => (c.product.id === product.id ? { ...c, qty: c.qty + 1 } : c));
        }
        if (notifySuccess) {
          toast(`Added "${product.name}" to cart`, 'success');
        }
        return [...prev, { product, qty: 1, discount_pct: 0 }];
      });
      return added;
    },
    [toast]
  );

  // Exact barcode match against existing product catalog
  const handleBarcodeMatch = useCallback(
    (rawCode: string, source: 'camera' | 'hardware' = 'camera'): ScanMatchResult => {
      const code = rawCode.trim();
      if (!code) return { matched: false, code: '' };

      const normalized = code.toLowerCase();
      const matchedProduct = products.find(
        (p) => (p.barcode || '').trim().toLowerCase() === normalized
      );

      if (matchedProduct) {
        setUnknownScannedBarcode(null);
        addToCart(matchedProduct, true);
        return {
          matched: true,
          product: matchedProduct,
          code,
          outOfStock: matchedProduct.stock_quantity <= 0,
        };
      }

      if (source === 'hardware') {
        setUnknownScannedBarcode(code);
        toast(`Product not found for barcode ${code}`, 'error');
      }
      return { matched: false, code };
    },
    [products, addToCart, toast]
  );

  // USB & Bluetooth HID keyboard barcode scanner listener (works without opening camera)
  useEffect(() => {
    const anyModalOpen =
      scannerOpen || showAddCust || Boolean(completedOrder) || Boolean(addProductBarcode);
    if (anyModalOpen) {
      hidBufferRef.current = { value: '', lastKeyAt: 0 };
      return;
    }

    const onWindowKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      const isEditable =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);

      // Let the search input's own onKeyDown handle scans typed while focused in search
      if (isEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      const elapsed = now - hidBufferRef.current.lastKeyAt;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const scanned = hidBufferRef.current.value.trim();
        hidBufferRef.current = { value: '', lastKeyAt: 0 };
        if (scanned.length >= 4 && elapsed < 120) {
          e.preventDefault();
          handleBarcodeMatch(scanned, 'hardware');
        }
        return;
      }

      if (e.key.length === 1) {
        if (elapsed > 85) {
          hidBufferRef.current = { value: e.key, lastKeyAt: now };
        } else {
          hidBufferRef.current = {
            value: hidBufferRef.current.value + e.key,
            lastKeyAt: now,
          };
        }
      }
    };

    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [scannerOpen, showAddCust, completedOrder, addProductBarcode, handleBarcodeMatch]);

  const updateQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.product.id !== productId) return line;
          const nextQty = line.qty + delta;
          if (nextQty > line.product.stock_quantity) {
            toast(`Max available stock is ${line.product.stock_quantity}.`, 'info');
            return line;
          }
          return { ...line, qty: nextQty };
        })
        .filter((line) => line.qty > 0)
    );
  };

  const updateLineDiscount = (productId: number, pct: number) => {
    const clamped = Math.min(100, Math.max(0, Number(pct) || 0));
    setCart((prev) => prev.map((l) => (l.product.id === productId ? { ...l, discount_pct: clamped } : l)));
  };

  const removeLine = (productId: number) => {
    setCart((prev) => prev.filter((l) => l.product.id !== productId));
  };

  // Accurate GST & totals calculation matching backend (supports MRP Incl. GST & Excl. GST)
  const totals = useMemo(() => {
    let rawSubtotal = 0;
    let itemDiscount = 0;

    const intermediate = cart.map((line) => {
      const gross = Number(line.product.selling_price) * line.qty;
      const disc = (gross * line.discount_pct) / 100;
      const netAfterLine = gross - disc;
      rawSubtotal += gross;
      itemDiscount += disc;
      return { line, netAfterLine };
    });

    const afterItemDisc = rawSubtotal - itemDiscount;
    const extraDisc = Math.min(afterItemDisc, Math.max(0, Number(billDiscount) || 0));

    let totalTax = 0;
    let totalTaxable = 0;
    let totalLineTotals = 0;

    for (const entry of intermediate) {
      const share = afterItemDisc > 0 ? entry.netAfterLine / afterItemDisc : 0;
      const netAfterBill = Math.max(0, entry.netAfterLine - extraDisc * share);
      const rate = Number(entry.line.product.gst_rate || 0);

      if (pricingMode === 'mrp') {
        const lineTotal = Math.round(netAfterBill * 100) / 100;
        const taxable = Math.round((netAfterBill / (1 + rate / 100)) * 100) / 100;
        const tax = Math.round((lineTotal - taxable) * 100) / 100;
        totalTaxable += taxable;
        totalTax += tax;
        totalLineTotals += lineTotal;
      } else {
        const taxable = Math.round(netAfterBill * 100) / 100;
        const tax = Math.round(((netAfterBill * rate) / 100) * 100) / 100;
        totalTaxable += taxable;
        totalTax += tax;
        totalLineTotals += Math.round((taxable + tax) * 100) / 100;
      }
    }

    const totalDiscount = Math.round((itemDiscount + extraDisc) * 100) / 100;
    const grandTotal =
      pricingMode === 'mrp'
        ? Math.round(totalLineTotals * 100) / 100
        : Math.round((rawSubtotal - totalDiscount + totalTax) * 100) / 100;

    return {
      subtotal: Math.round(rawSubtotal * 100) / 100,
      taxableValue: Math.round(totalTaxable * 100) / 100,
      totalDiscount,
      totalTax: Math.round(totalTax * 100) / 100,
      grandTotal,
    };
  }, [cart, billDiscount, pricingMode]);

  const handleCheckout = async () => {
    if (cart.length === 0) {
      toast('Add at least one item to generate a bill.', 'error');
      return;
    }
    if (paymentMethod === 'Credit' && !selectedCustomerId) {
      toast('Please select a saved customer for Credit (Udhaar) billing.', 'error');
      return;
    }

    let formattedWalkInPhone = '';
    if (!selectedCustomerId && walkInPhone) {
      const phoneErr = getIndianPhoneError(walkInPhone, false);
      if (phoneErr) {
        setWalkInPhoneError(phoneErr);
        toast(phoneErr, 'error');
        return;
      }
      formattedWalkInPhone = toInternationalIndianPhone(walkInPhone) || '';
    }
    setWalkInPhoneError('');

    let amountPaid = totals.grandTotal;
    if (paymentMethod === 'Credit') {
      amountPaid = customPaid !== '' ? Math.min(totals.grandTotal, Math.max(0, Number(customPaid) || 0)) : 0;
    }

    setSubmitting(true);
    try {
      const order = await apiFetch<Order>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
          customer_name: selectedCustomerId ? '' : walkInName.trim() || 'Walk-in Customer',
          customer_phone: selectedCustomerId ? '' : formattedWalkInPhone,
          items: cart.map((c) => ({
            product_id: c.product.id,
            qty: c.qty,
            unit_price: c.product.selling_price,
            discount_pct: c.discount_pct,
            gst_rate: c.product.gst_rate,
          })),
          bill_discount: Math.max(0, Number(billDiscount) || 0),
          pricing_mode: pricingMode,
          payment_method: paymentMethod,
          amount_paid: amountPaid,
          status: 'completed',
          notes,
        }),
      });

      toast(`Invoice ${order.invoice_number} created! Stock updated.`, 'success');
      setCompletedOrder(order);
      setCart([]);
      setBillDiscount('0');
      setCustomPaid('');
      setNotes('');
      setWalkInName('');
      setWalkInPhone('');
      await loadData();
    } catch (err: any) {
      toast(err.message || 'Failed to complete sale.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickCreateCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) {
      toast('Customer name is required.', 'error');
      return;
    }
    const phoneErr = getIndianPhoneError(newCustPhone, true);
    if (phoneErr) {
      setNewCustPhoneError(phoneErr);
      toast(phoneErr, 'error');
      return;
    }
    setNewCustPhoneError('');
    const formattedPhone = toInternationalIndianPhone(newCustPhone);
    if (!formattedPhone) {
      setNewCustPhoneError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    setSavingCust(true);
    try {
      const created = await apiFetch<Customer>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: newCustName,
          phone: formattedPhone,
          address: newCustAddress,
        }),
      });
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomerId(String(created.id));
      setShowAddCust(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustPhoneError('');
      setNewCustAddress('');
      toast('Customer added & selected.', 'success');
    } catch (err: any) {
      toast(err.message || 'Failed to add customer.', 'error');
    } finally {
      setSavingCust(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Product Catalog */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-stretch gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => {
                    const now = Date.now();
                    const prev = searchKeyTimingRef.current;
                    searchKeyTimingRef.current = {
                      lastKeyAt: now,
                      fastChars: now - prev.lastKeyAt < 75 ? prev.fastChars + 1 : 1,
                    };
                    setSearch(e.target.value);
                    if (unknownScannedBarcode) setUnknownScannedBarcode(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== 'Tab') return;
                    const trimmed = search.trim();
                    if (!trimmed) return;

                    // 1. Check exact barcode match first (USB/Bluetooth scanner or manual barcode entry)
                    const exactBarcode = products.find(
                      (p) => (p.barcode || '').trim().toLowerCase() === trimmed.toLowerCase()
                    );
                    if (exactBarcode) {
                      e.preventDefault();
                      addToCart(exactBarcode, true);
                      setSearch('');
                      setUnknownScannedBarcode(null);
                      searchKeyTimingRef.current = { lastKeyAt: 0, fastChars: 0 };
                      return;
                    }

                    // 2. Hardware scanner burst (rapid typing + Enter/Tab) with no match -> unknown barcode prompt
                    const isLikelyHardwareScan =
                      searchKeyTimingRef.current.fastChars >= 4 &&
                      Date.now() - searchKeyTimingRef.current.lastKeyAt < 150;

                    if (e.key === 'Tab') {
                      if (isLikelyHardwareScan && trimmed.length >= 4) {
                        e.preventDefault();
                        setUnknownScannedBarcode(trimmed);
                        setSearch('');
                        toast(`Product not found for barcode ${trimmed}`, 'error');
                        searchKeyTimingRef.current = { lastKeyAt: 0, fastChars: 0 };
                      }
                      return;
                    }

                    // 3. Enter key: single filtered product adds immediately; otherwise if barcode-like, show not-found prompt
                    if (filteredProducts.length === 1) {
                      e.preventDefault();
                      addToCart(filteredProducts[0], true);
                      setSearch('');
                      setUnknownScannedBarcode(null);
                    } else if (
                      filteredProducts.length === 0 &&
                      (isLikelyHardwareScan || /^[0-9A-Za-z-]{6,}$/.test(trimmed))
                    ) {
                      e.preventDefault();
                      setUnknownScannedBarcode(trimmed);
                      toast(`Product not found for barcode ${trimmed}`, 'error');
                    }
                    searchKeyTimingRef.current = { lastKeyAt: 0, fastChars: 0 };
                  }}
                  placeholder="Search product, SKU, or scan barcode with USB / camera…"
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setUnknownScannedBarcode(null);
                  setScannerOpen(true);
                }}
                aria-label="Open camera barcode scanner"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs sm:text-sm font-semibold shrink-0 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                <ScanBarcode className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Scan Barcode</span>
              </button>
            </div>

            {unknownScannedBarcode && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div className="flex items-center gap-2 text-amber-900 min-w-0">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="truncate">
                    <strong>Product not found:</strong>{' '}
                    <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-amber-200">
                      {unknownScannedBarcode}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAddProductBarcode(unknownScannedBarcode);
                      setUnknownScannedBarcode(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Product
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnknownScannedBarcode(null)}
                    aria-label="Dismiss unknown barcode notice"
                    className="p-1 rounded-md text-amber-700 hover:bg-amber-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setSelectedCategory('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors ${
                  selectedCategory === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                All Items ({products.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors ${
                    selectedCategory === cat
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No matching products found in inventory.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredProducts.map((p) => {
                const inCart = cart.find((c) => c.product.id === p.id);
                const out = p.stock_quantity <= 0;
                const low = !out && p.stock_quantity <= (p.low_stock_threshold ?? 10);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={out}
                    onClick={() => addToCart(p)}
                    className={`text-left bg-white border rounded-xl p-3.5 transition-all flex flex-col justify-between gap-2.5 ${
                      out
                        ? 'border-slate-200 opacity-55 cursor-not-allowed'
                        : inCart
                        ? 'border-indigo-500 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 hover:border-indigo-300 hover:shadow-xs'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2">
                          {p.name}
                        </p>
                        {inCart && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold shrink-0">
                            ×{inCart.qty}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 font-mono">
                        {p.sku} • {pricingMode === 'mrp' ? `Incl. ${p.gst_rate}% GST` : `+ ${p.gst_rate}% GST`}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {pricingMode === 'mrp' ? <span className="text-[10px] font-semibold text-slate-400 mr-1">MRP</span> : null}
                        {formatINR(p.selling_price)}
                      </span>
                      <Badge variant={out ? 'rose' : low ? 'amber' : 'emerald'}>
                        {out ? 'Out' : `${p.stock_quantity} ${p.unit || 'pcs'}`}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Active Bill / Cart */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col lg:sticky lg:top-20">
          <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">Current Bill</h2>
              <Badge variant="indigo">{cart.reduce((s, l) => s + l.qty, 0)} items</Badge>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => setPricingMode('mrp')}
                  className={`px-2 py-1 rounded transition-colors ${
                    pricingMode === 'mrp' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  MRP
                </button>
                <button
                  type="button"
                  onClick={() => setPricingMode('exclusive')}
                  className={`px-2 py-1 rounded transition-colors ${
                    pricingMode === 'exclusive' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Excl. GST
                </button>
              </div>
              {cart.length > 0 && (
                <button
                  onClick={() => setCart([])}
                  className="text-xs text-rose-600 hover:underline font-medium"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Customer Selector */}
          <div className="p-4 border-b border-slate-200 space-y-2.5 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">Customer</label>
              <button
                type="button"
                onClick={() => setShowAddCust(true)}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
              >
                <UserPlus className="w-3.5 h-3.5" /> New Customer
              </button>
            </div>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
            >
              <option value="">Walk-in Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone}){Number(c.outstanding_balance) > 0 ? ` — Due ${formatINR(c.outstanding_balance, false)}` : ''}
                </option>
              ))}
            </select>

            {!selectedCustomerId && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder="Customer name (optional)"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
                <IndianPhoneInput
                  compact
                  value={walkInPhone}
                  onChange={(digits) => {
                    setWalkInPhone(digits);
                    if (walkInPhoneError) setWalkInPhoneError(getIndianPhoneError(digits, false));
                  }}
                  error={walkInPhoneError}
                  placeholder="10-digit mobile (for WhatsApp)"
                />
              </div>
            )}
          </div>

          {/* Cart Items */}
          <div className="max-h-[280px] overflow-y-auto divide-y divide-slate-100 px-4">
            {cart.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Select products from the left catalog to build an invoice.
              </div>
            ) : (
              cart.map((line) => {
                const lineGross = Number(line.product.selling_price) * line.qty;
                const lineNet = lineGross * (1 - line.discount_pct / 100);
                const lineDisplayTotal =
                  pricingMode === 'mrp'
                    ? lineNet
                    : lineNet * (1 + Number(line.product.gst_rate || 0) / 100);
                return (
                  <div key={line.product.id} className="py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">{line.product.name}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {pricingMode === 'mrp'
                            ? `MRP ${formatINR(line.product.selling_price)} (Incl. ${line.product.gst_rate}% GST)`
                            : `${formatINR(line.product.selling_price)} + ${line.product.gst_rate}% GST`}
                        </p>
                      </div>
                      <button
                        onClick={() => removeLine(line.product.id)}
                        className="text-slate-400 hover:text-rose-600 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden">
                        <button
                          onClick={() => updateQty(line.product.id, -1)}
                          className="p-1.5 hover:bg-slate-100 text-slate-600"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2.5 text-xs font-semibold tabular-nums">{line.qty}</span>
                        <button
                          onClick={() => updateQty(line.product.id, 1)}
                          className="p-1.5 hover:bg-slate-100 text-slate-600"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-400">Disc%</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={line.discount_pct}
                          onChange={(e) => updateLineDiscount(line.product.id, Number(e.target.value))}
                          className="w-12 px-1.5 py-1 text-xs text-right border border-slate-200 rounded-md tabular-nums"
                        />
                      </div>

                      <span className="text-xs font-semibold text-slate-900 tabular-nums">
                        {formatINR(lineDisplayTotal)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Totals & Payment */}
          <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50/40 rounded-b-xl">
            <div className="flex items-center justify-between gap-3">
              <label className="text-xs text-slate-600">Extra Bill Discount (₹)</label>
              <input
                type="number"
                min={0}
                value={billDiscount}
                onChange={(e) => setBillDiscount(e.target.value)}
                className="w-24 px-2.5 py-1 text-xs text-right bg-white border border-slate-200 rounded-lg tabular-nums"
              />
            </div>

            <div className="space-y-1.5 text-xs pt-2 border-t border-slate-200">
              <div className="flex justify-between text-slate-600">
                <span>{pricingMode === 'mrp' ? 'MRP Subtotal' : 'Subtotal'}</span>
                <span className="tabular-nums">{formatINR(totals.subtotal)}</span>
              </div>
              {totals.totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Total Discount</span>
                  <span className="tabular-nums">- {formatINR(totals.totalDiscount)}</span>
                </div>
              )}
              {pricingMode === 'mrp' && (
                <div className="flex justify-between text-slate-500">
                  <span>Taxable Value</span>
                  <span className="tabular-nums">{formatINR(totals.taxableValue)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>{pricingMode === 'mrp' ? 'Incl. CGST + SGST' : 'CGST + SGST'}</span>
                <span className="tabular-nums">{formatINR(totals.totalTax)}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>{pricingMode === 'mrp' ? 'Grand Total (Incl. GST)' : 'Grand Total'}</span>
                <span className="text-indigo-700 text-base tabular-nums">{formatINR(totals.grandTotal)}</span>
              </div>
            </div>

            {/* Payment Modes */}
            <div>
              <p className="text-xs font-medium text-slate-700 mb-1.5">Payment Method</p>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: 'UPI' as const, label: 'UPI', icon: Smartphone },
                  { id: 'Cash' as const, label: 'Cash', icon: Banknote },
                  { id: 'Card' as const, label: 'Card', icon: CreditCard },
                  { id: 'Credit' as const, label: 'Udhaar', icon: BookOpen },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPaymentMethod(id)}
                    className={`py-2 px-1 rounded-lg border text-xs font-medium flex flex-col items-center gap-1 transition-colors ${
                      paymentMethod === id
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod === 'Credit' && (
              <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                <span className="text-xs text-amber-800 font-medium">Partial Paid Now (₹)</span>
                <input
                  type="number"
                  min={0}
                  max={totals.grandTotal}
                  placeholder="0"
                  value={customPaid}
                  onChange={(e) => setCustomPaid(e.target.value)}
                  className="w-24 px-2 py-1 text-xs text-right bg-white border border-amber-300 rounded-md tabular-nums"
                />
              </div>
            )}

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handleCheckout}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <ReceiptIndianRupee className="w-4 h-4" />
              <span>{submitting ? 'Generating Invoice…' : `Complete Sale • ${formatINR(totals.grandTotal)}`}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Add Customer Modal */}
      <Modal open={showAddCust} onClose={() => setShowAddCust(false)} title="Quick Add Customer">
        <form onSubmit={handleQuickCreateCustomer} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              placeholder="e.g., Suresh Nair"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number *</label>
            <IndianPhoneInput
              required
              value={newCustPhone}
              onChange={(digits) => {
                setNewCustPhone(digits);
                if (newCustPhoneError) setNewCustPhoneError(getIndianPhoneError(digits, true));
              }}
              error={newCustPhoneError}
              placeholder="9876543210"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={newCustAddress}
              onChange={(e) => setNewCustAddress(e.target.value)}
              placeholder="Area, City"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddCust(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCust}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingCust ? 'Saving…' : 'Save & Select'}
            </button>
          </div>
        </form>
      </Modal>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanCode={(code) => handleBarcodeMatch(code, 'camera')}
        onAddProductWithBarcode={(barcode) => setAddProductBarcode(barcode)}
      />

      <ProductFormModal
        open={Boolean(addProductBarcode)}
        onClose={() => setAddProductBarcode(null)}
        initialBarcode={addProductBarcode || ''}
        categories={categories}
        onSaved={async (savedProduct) => {
          setAddProductBarcode(null);
          setUnknownScannedBarcode(null);
          setSearch('');
          await loadData();
          if (savedProduct.stock_quantity > 0) {
            addToCart(savedProduct, true);
          }
          searchInputRef.current?.focus();
        }}
      />

      <InvoiceModal order={completedOrder} shop={shop} onClose={() => setCompletedOrder(null)} />
    </div>
  );
}
