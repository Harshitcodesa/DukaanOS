import { useState, useEffect, useCallback, useRef, FormEvent } from 'react';
import { ScanBarcode, Search, Loader2, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatINR } from '../lib/format';
import {
  generateUniqueSequentialSku,
  lookupOpenFoodFacts,
  normalizeBarcodeString,
} from '../lib/openFoodFacts';
import { Modal, useToast } from './ui';
import BarcodeScannerModal from './BarcodeScannerModal';
import type { Product } from '../types';

const GST_RATES = [0, 5, 12, 18, 28];
const UNITS = ['pcs', 'kg', 'ltr', 'pack', 'box', 'dozen', 'mtr'];

const EMPTY_FORM = {
  id: 0,
  name: '',
  sku: '',
  barcode: '',
  hsn_code: '',
  category: '',
  unit: 'pcs',
  purchase_price: '',
  selling_price: '',
  gst_rate: '18',
  stock_quantity: '',
  low_stock_threshold: '10',
};

interface AutofillNotice {
  tone: 'success' | 'info' | 'warning' | 'error';
  message: string;
}

interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  product?: Product | null;
  initialBarcode?: string;
  categories?: string[];
  onSaved: (saved: Product) => void;
}

export default function ProductFormModal({
  open,
  onClose,
  product = null,
  initialBarcode = '',
  categories = [],
  onSaved,
}: ProductFormModalProps) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [priceInputMode, setPriceInputMode] = useState<'mrp' | 'exclusive'>('mrp');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Independent scanner & Open Food Facts autofill state for Add Product
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [duplicateBarcodeProduct, setDuplicateBarcodeProduct] = useState<Product | null>(null);
  const [lookingUpBarcode, setLookingUpBarcode] = useState(false);
  const [autofillNotice, setAutofillNotice] = useState<AutofillNotice | null>(null);
  const lookupSeqRef = useRef(0);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const inFlightLookupRef = useRef<{ code: string; startedAt: number; active: boolean }>({
    code: '',
    startedAt: 0,
    active: false,
  });
  const formRef = useRef(form);
  formRef.current = form;

  const { toast } = useToast();
  const isEditing = Boolean(product || form.id);

  const checkDuplicateBarcode = useCallback(
    async (rawBarcode: string, currentId: number): Promise<Product | null> => {
      const trimmed = normalizeBarcodeString(rawBarcode);
      if (!trimmed) {
        setDuplicateBarcodeProduct(null);
        return null;
      }
      try {
        const res = await apiFetch<{ items: Product[] }>(
          `/api/products?search=${encodeURIComponent(trimmed)}&limit=50`
        );
        const match = (res.items || []).find(
          (p) =>
            p.id !== currentId &&
            (p.barcode || '').trim().toLowerCase() === trimmed.toLowerCase()
        );
        setDuplicateBarcodeProduct(match || null);
        if (match) {
          setFormErrors((prev) => ({
            ...prev,
            barcode: `Barcode "${trimmed}" is already assigned to "${match.name}". Duplicate products are not allowed.`,
          }));
        } else {
          setFormErrors((prev) => {
            if (!prev.barcode) return prev;
            const next = { ...prev };
            delete next.barcode;
            return next;
          });
        }
        return match || null;
      } catch {
        return null;
      }
    },
    []
  );

  // Fetch all existing shop SKUs and generate the next unique sequential SKU (DUK-00001)
  const fetchNextUniqueSku = useCallback(async (): Promise<string> => {
    try {
      const res = await apiFetch<{ items: Product[] }>('/api/products?limit=200');
      return generateUniqueSequentialSku(res.items || []);
    } catch {
      return `DUK-${String(Math.floor(10000 + Math.random() * 89999))}`;
    }
  }, []);

  // Exclusively for Add Product workflow: duplicate check + Open Food Facts autofill + unique SKU
  const runAddProductBarcodeAutofill = useCallback(
    async (rawBarcode: string) => {
      const code = normalizeBarcodeString(rawBarcode);
      if (!code) return;

      // Prevent duplicate concurrent or rapid-fire requests (e.g., mobile Go/Search + Lookup tap)
      const now = Date.now();
      const prevLookup = inFlightLookupRef.current;
      if (
        prevLookup.code === code &&
        (prevLookup.active || now - prevLookup.startedAt < 800)
      ) {
        return;
      }
      inFlightLookupRef.current = { code, startedAt: now, active: true };

      const reqId = ++lookupSeqRef.current;
      setLookingUpBarcode(true);
      setAutofillNotice(null);

      // 1. Always set exact normalized barcode string (leading zeros preserved)
      setForm((prev) => ({ ...prev, barcode: code }));

      try {
        // 2. Check for existing product with the same barcode BEFORE autofilling
        const duplicate = await checkDuplicateBarcode(code, 0);
        if (reqId !== lookupSeqRef.current) return;

        if (duplicate) {
          setLookingUpBarcode(false);
          setAutofillNotice({
            tone: 'error',
            message: `Barcode "${code}" already belongs to "${duplicate.name}" (SKU: ${duplicate.sku}). Existing product data was not overwritten.`,
          });
          toast(`Barcode already exists for "${duplicate.name}".`, 'error');
          return;
        }

        // 3. Query Open Facts universal API & prepare unique sequential SKU in parallel
        const needsSku = !formRef.current.sku.trim();
        const [offResult, generatedSku] = await Promise.all([
          lookupOpenFoodFacts(code),
          needsSku ? fetchNextUniqueSku() : Promise.resolve(''),
        ]);

        if (reqId !== lookupSeqRef.current) return;
        setLookingUpBarcode(false);

        if (offResult.status === 'found') {
          // Autofill ONLY name, category (when available), barcode, and unique SKU (if empty).
          // Never autofill purchase_price, selling_price, stock_quantity, or gst_rate.
          setForm((prev) => ({
            ...prev,
            barcode: code,
            name: offResult.name || prev.name,
            category: offResult.category || prev.category,
            sku: prev.sku.trim() ? prev.sku : generatedSku,
          }));

          const filledParts = [
            offResult.name ? 'product name' : '',
            offResult.category ? 'category' : '',
            needsSku && generatedSku ? `SKU (${generatedSku})` : '',
          ].filter(Boolean);

          setAutofillNotice({
            tone: 'success',
            message: `Product details retrieved from Open Food Facts (${filledParts.join(', ')}). All fields remain editable — please enter purchase price, MRP and stock quantity.`,
          });
        } else if (offResult.status === 'not_found') {
          // Retain barcode, leave product name & category empty/editable, generate unique SKU if missing
          setForm((prev) => ({
            ...prev,
            barcode: code,
            sku: prev.sku.trim() ? prev.sku : generatedSku,
          }));
          setAutofillNotice({
            tone: 'info',
            message: `Barcode ${code} was not found in Open Food Facts. Barcode retained${
              needsSku && generatedSku ? ` and SKU ${generatedSku} generated` : ''
            } — please enter product name, category, prices and stock manually.`,
          });
        } else {
          // Graceful network/API failure fallback: never block manual product creation
          setForm((prev) => ({
            ...prev,
            barcode: code,
            sku: prev.sku.trim() ? prev.sku : generatedSku,
          }));
          setAutofillNotice({
            tone: 'warning',
            message:
              offResult.message ||
              'Could not connect to Open Food Facts. Barcode retained — you can still enter product details manually.',
          });
        }
      } finally {
        if (inFlightLookupRef.current.code === code) {
          inFlightLookupRef.current.active = false;
        }
      }
    },
    [checkDuplicateBarcode, fetchNextUniqueSku, toast]
  );

  // Unified handler for manual lookup button & mobile/desktop Enter/Go/Search key
  const triggerManualBarcodeLookup = useCallback(
    (explicitRaw?: string) => {
      const liveValue =
        explicitRaw !== undefined
          ? explicitRaw
          : barcodeInputRef.current?.value ?? formRef.current.barcode;
      const normalized = normalizeBarcodeString(liveValue);
      if (!normalized) {
        setFormErrors((prev) => ({
          ...prev,
          barcode: 'Enter a barcode number before looking up.',
        }));
        return;
      }
      if (!isEditing) {
        void runAddProductBarcodeAutofill(normalized);
      } else {
        setForm((prev) => ({ ...prev, barcode: normalized }));
        void checkDuplicateBarcode(normalized, formRef.current.id);
      }
    },
    [isEditing, runAddProductBarcodeAutofill, checkDuplicateBarcode]
  );

  useEffect(() => {
    if (!open) {
      lookupSeqRef.current += 1;
      inFlightLookupRef.current = { code: '', startedAt: 0, active: false };
      setLookingUpBarcode(false);
      setBarcodeScannerOpen(false);
      return;
    }

    if (product) {
      setForm({
        id: product.id,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode || '',
        hsn_code: product.hsn_code || '',
        category: product.category,
        unit: product.unit || 'pcs',
        purchase_price: String(product.purchase_price),
        selling_price: String(product.selling_price),
        gst_rate: String(product.gst_rate),
        stock_quantity: String(product.stock_quantity),
        low_stock_threshold: String(product.low_stock_threshold ?? 10),
      });
      setAutofillNotice(null);
      setDuplicateBarcodeProduct(null);
      setLookingUpBarcode(false);
    } else {
      const prefill = initialBarcode.trim();
      setForm({
        ...EMPTY_FORM,
        barcode: prefill,
      });
      setAutofillNotice(null);
      setDuplicateBarcodeProduct(null);
      setLookingUpBarcode(false);
      if (prefill) {
        void runAddProductBarcodeAutofill(prefill);
      }
    }
    setPriceInputMode('mrp');
    setFormErrors({});
    setBarcodeScannerOpen(false);
  }, [open, product, initialBarcode, runAddProductBarcodeAutofill]);

  const handlePriceModeToggle = (nextMode: 'mrp' | 'exclusive') => {
    if (nextMode === priceInputMode) return;
    const current = Number(form.selling_price);
    const gst = Number(form.gst_rate || 0);
    if (!Number.isNaN(current) && form.selling_price !== '') {
      const converted =
        nextMode === 'exclusive'
          ? Math.round((current / (1 + gst / 100)) * 100) / 100
          : Math.round(current * (1 + gst / 100) * 100) / 100;
      setForm((prev) => ({ ...prev, selling_price: String(converted) }));
    }
    setPriceInputMode(nextMode);
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Product name is required';
    if (!form.sku.trim()) errs.sku = 'SKU code is required';
    if (!form.category.trim()) errs.category = 'Category is required';
    if (form.purchase_price === '' || Number(form.purchase_price) < 0) {
      errs.purchase_price = 'Enter valid cost price';
    }
    if (form.selling_price === '' || Number(form.selling_price) < 0) {
      errs.selling_price = priceInputMode === 'mrp' ? 'Enter valid MRP' : 'Enter valid base price';
    }
    if (form.stock_quantity === '' || Number(form.stock_quantity) < 0) {
      errs.stock_quantity = 'Enter valid quantity';
    }
    if (duplicateBarcodeProduct) {
      errs.barcode = `Barcode "${form.barcode.trim()}" is already assigned to "${duplicateBarcodeProduct.name}". Duplicate products are not allowed.`;
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    if (form.barcode.trim()) {
      const dup = await checkDuplicateBarcode(form.barcode, form.id);
      if (dup) {
        setAutofillNotice({
          tone: 'error',
          message: `Barcode "${form.barcode.trim()}" already belongs to "${dup.name}" (SKU: ${dup.sku}). Duplicate products cannot be saved.`,
        });
        toast(`Barcode "${form.barcode.trim()}" is already used by "${dup.name}".`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const gstNum = Number(form.gst_rate) || 0;
      const enteredPrice = Number(form.selling_price) || 0;
      const resolvedMrp =
        priceInputMode === 'mrp'
          ? Math.round(enteredPrice * 100) / 100
          : Math.round(enteredPrice * (1 + gstNum / 100) * 100) / 100;

      const payload = {
        ...form,
        barcode: normalizeBarcodeString(form.barcode),
        purchase_price: Number(form.purchase_price),
        selling_price: resolvedMrp,
        gst_rate: gstNum,
        stock_quantity: parseInt(form.stock_quantity, 10) || 0,
        low_stock_threshold: parseInt(form.low_stock_threshold, 10) || 10,
      };

      const saved = form.id
        ? await apiFetch<Product>('/api/products', { method: 'PUT', body: JSON.stringify(payload) })
        : await apiFetch<Product>('/api/products', { method: 'POST', body: JSON.stringify(payload) });

      toast(form.id ? 'Product updated successfully.' : 'Product added to inventory.', 'success');
      onSaved(saved);
      onClose();
    } catch (err: any) {
      toast(err.message || 'Failed to save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const costNum = Number(form.purchase_price || 0);
  const gstNum = Number(form.gst_rate || 0);
  const enteredNum = Number(form.selling_price || 0);
  const mrpNum = priceInputMode === 'mrp' ? enteredNum : enteredNum * (1 + gstNum / 100);
  const baseExclGst = priceInputMode === 'mrp' ? enteredNum / (1 + gstNum / 100) : enteredNum;
  const gstIncluded = Math.max(0, mrpNum - baseExclGst);
  const marginPct = baseExclGst > 0 ? (((baseExclGst - costNum) / baseExclGst) * 100).toFixed(1) : '0.0';

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        disableEscapeClose={barcodeScannerOpen}
        title={isEditing ? 'Edit Product' : 'Add New Product'}
        subtitle={
          !isEditing && initialBarcode
            ? `Prefilled from scanned barcode ${initialBarcode}`
            : 'Set pricing, GST slab and reorder alert level'
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {/* Dedicated Barcode Autofill Banner — exclusively in Add Product workflow */}
          {!isEditing && (
            <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-indigo-950">
                  Quick Autofill via Barcode
                </p>
                <p className="text-[11px] text-indigo-800/80 mt-0.5 leading-snug">
                  Scan a product barcode to fetch its name, category &amp; generate a unique SKU from Open Food Facts.
                </p>
              </div>
              <button
                type="button"
                disabled={lookingUpBarcode}
                onClick={() => setBarcodeScannerOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0 transition-colors disabled:opacity-60"
              >
                {lookingUpBarcode ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ScanBarcode className="w-4 h-4 shrink-0" />
                )}
                <span>{lookingUpBarcode ? 'Looking up…' : 'Scan Barcode to Autofill'}</span>
              </button>
            </div>
          )}

          {/* Live Lookup Loading Indicator */}
          {lookingUpBarcode && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
              <span>
                Looking up barcode <strong className="font-mono">{form.barcode}</strong> on Open Food Facts…
              </span>
            </div>
          )}

          {/* Lookup Result / Duplicate Notice */}
          {!lookingUpBarcode && autofillNotice && (
            <div
              className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs leading-snug ${
                autofillNotice.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : autofillNotice.tone === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : autofillNotice.tone === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {autofillNotice.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : autofillNotice.tone === 'error' || autofillNotice.tone === 'warning' ? (
                <AlertCircle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    autofillNotice.tone === 'error' ? 'text-rose-600' : 'text-amber-600'
                  }`}
                />
              ) : (
                <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              )}
              <span>{autofillNotice.message}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Product Name *</label>
              <input
                type="text"
                autoFocus={Boolean(initialBarcode && !isEditing)}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Tata Sampann Toor Dal 1kg"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              {formErrors.name && <p className="text-xs text-rose-600 mt-1">{formErrors.name}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU Code *</label>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="e.g., DUK-00001"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
              {formErrors.sku && <p className="text-xs text-rose-600 mt-1">{formErrors.sku}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Barcode (EAN/UPC)</label>
              <div className="flex items-stretch gap-1.5">
                <input
                  ref={barcodeInputRef}
                  type="text"
                  inputMode="text"
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={form.barcode}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((prev) => ({ ...prev, barcode: val }));
                    setDuplicateBarcodeProduct(null);
                    if (formErrors.barcode) {
                      setFormErrors((prev) => {
                        const next = { ...prev };
                        delete next.barcode;
                        return next;
                      });
                    }
                  }}
                  onBlur={(e) => {
                    const nextFocus = e.relatedTarget as HTMLElement | null;
                    if (
                      nextFocus?.dataset?.barcodeLookupBtn === 'true' ||
                      inFlightLookupRef.current.active ||
                      lookingUpBarcode
                    ) {
                      return;
                    }
                    const cleaned = normalizeBarcodeString(e.currentTarget.value);
                    if (cleaned) {
                      if (cleaned !== e.currentTarget.value) {
                        setForm((prev) => ({ ...prev, barcode: cleaned }));
                      }
                      void checkDuplicateBarcode(cleaned, form.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    // Handle desktop Enter AND mobile virtual keyboard Go / Search / Done (keyCode 13)
                    const isSubmitKey =
                      e.key === 'Enter' ||
                      e.key === 'Go' ||
                      e.key === 'Search' ||
                      e.keyCode === 13 ||
                      e.which === 13;
                    if (isSubmitKey) {
                      e.preventDefault();
                      triggerManualBarcodeLookup(e.currentTarget.value);
                    }
                  }}
                  placeholder="Scan or enter barcode"
                  className={`w-full min-w-0 px-3 py-2 text-sm border rounded-lg font-mono ${
                    formErrors.barcode ? 'border-rose-400' : 'border-slate-200'
                  }`}
                />
                {!isEditing && (
                  <button
                    type="button"
                    data-barcode-lookup-btn="true"
                    disabled={lookingUpBarcode}
                    onClick={() => triggerManualBarcodeLookup()}
                    aria-label="Lookup product details for entered barcode"
                    title="Lookup product details for entered barcode"
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shrink-0 transition-colors disabled:opacity-60"
                  >
                    {lookingUpBarcode ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Search className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>Lookup</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={lookingUpBarcode}
                  onClick={() => setBarcodeScannerOpen(true)}
                  aria-label={isEditing ? 'Scan barcode with camera' : 'Scan barcode to autofill product'}
                  title={isEditing ? 'Scan barcode with camera' : 'Scan barcode to autofill product'}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold shrink-0 transition-colors disabled:opacity-60"
                >
                  <ScanBarcode className="w-4 h-4 shrink-0" />
                  <span>Scan</span>
                </button>
              </div>
              {formErrors.barcode && <p className="text-xs text-rose-600 mt-1">{formErrors.barcode}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category *</label>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="e.g., Groceries, Electronics, Personal Care"
                list="shared-category-suggestions"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <datalist id="shared-category-suggestions">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              {formErrors.category && <p className="text-xs text-rose-600 mt-1">{formErrors.category}</p>}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">HSN Code</label>
                <input
                  type="text"
                  value={form.hsn_code}
                  onChange={(e) => setForm({ ...form, hsn_code: e.target.value })}
                  placeholder="e.g., 0713"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Purchase Price (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.purchase_price}
                onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
              {formErrors.purchase_price && <p className="text-xs text-rose-600 mt-1">{formErrors.purchase_price}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  {priceInputMode === 'mrp' ? 'MRP (₹, Incl. GST) *' : 'Base Price (₹, Excl. GST) *'}
                </label>
                <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => handlePriceModeToggle('mrp')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      priceInputMode === 'mrp'
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    MRP
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePriceModeToggle('exclusive')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      priceInputMode === 'exclusive'
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Excl. GST
                  </button>
                </div>
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.selling_price}
                onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                placeholder={priceInputMode === 'mrp' ? 'Enter printed MRP incl. GST' : 'Enter GST-exclusive rate'}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
              {formErrors.selling_price && <p className="text-xs text-rose-600 mt-1">{formErrors.selling_price}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GST Slab</label>
              <select
                value={form.gst_rate}
                onChange={(e) => setForm({ ...form, gst_rate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>
                    {r}% GST ({r / 2}% CGST + {r / 2}% SGST)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Stock Qty *</label>
                <input
                  type="number"
                  min="0"
                  value={form.stock_quantity}
                  onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
                {formErrors.stock_quantity && <p className="text-xs text-rose-600 mt-1">{formErrors.stock_quantity}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Low Stock Alert</label>
                <input
                  type="number"
                  min="0"
                  value={form.low_stock_threshold}
                  onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Live Margin & GST Breakdown Preview */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              Est. Gross Margin (Excl. GST):{' '}
              <strong className={baseExclGst >= costNum ? 'text-emerald-700' : 'text-rose-600'}>
                {formatINR(baseExclGst - costNum)} ({marginPct}%)
              </strong>
            </span>
            <span className="text-slate-600">
              {priceInputMode === 'mrp' ? (
                <>
                  Taxable Base: <strong className="text-slate-900 tabular-nums">{formatINR(baseExclGst)}</strong>
                  {' • '}Incl. {form.gst_rate}% GST:{' '}
                  <strong className="text-indigo-700 tabular-nums">{formatINR(gstIncluded)}</strong>
                </>
              ) : (
                <>
                  Saved MRP (Incl. {form.gst_rate}% GST):{' '}
                  <strong className="text-slate-900 tabular-nums">{formatINR(mrpNum)}</strong>
                </>
              )}
            </span>
          </div>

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
              disabled={saving || lookingUpBarcode || Boolean(duplicateBarcodeProduct)}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : isEditing ? 'Update Product' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>

      <BarcodeScannerModal
        open={barcodeScannerOpen}
        onClose={() => setBarcodeScannerOpen(false)}
        mode="capture"
        zIndexClass="z-[60]"
        title={isEditing ? 'Scan Barcode for Product' : 'Scan Barcode to Autofill Product'}
        tipText={
          isEditing
            ? 'Tip: You can also focus the Barcode field and scan with a USB or Bluetooth scanner.'
            : 'Tip: Scanned barcodes are looked up via Open Food Facts to autofill product name, category & unique SKU.'
        }
        onCapture={(code) => {
          if (!isEditing) {
            void runAddProductBarcodeAutofill(code);
          } else {
            setForm((prev) => ({ ...prev, barcode: code }));
            void checkDuplicateBarcode(code, form.id).then((dup) => {
              if (dup) {
                toast(`Barcode ${code} already belongs to "${dup.name}".`, 'error');
              } else {
                toast(`Barcode ${code} captured.`, 'success');
              }
            });
          }
        }}
      />
    </>
  );
}
