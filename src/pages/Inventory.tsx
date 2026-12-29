import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Package,
  AlertTriangle,
  ArrowUpDown,
  IndianRupee,
  ScanBarcode,
  AlertCircle,
  CheckCircle2,
  History,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatINR } from '../lib/format';
import { normalizeBarcodeString } from '../lib/openFoodFacts';
import {
  Badge,
  Modal,
  StatCard,
  ErrorBanner,
  EmptyState,
  LoadingSkeleton,
  Pagination,
  useToast,
} from '../components/ui';
import ProductFormModal from '../components/ProductFormModal';
import BarcodeScannerModal, { type ScanMatchResult } from '../components/BarcodeScannerModal';
import ProductStockHistoryModal from '../components/ProductStockHistoryModal';
import type { Product } from '../types';

interface ProductsResponse {
  items: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  categories: string[];
  summary: {
    totalProducts: number;
    lowStockCount: number;
    outOfStockCount: number;
    inventoryCostValue: number;
  };
}

export default function Inventory() {
  const [data, setData] = useState<ProductsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [stockStatus, setStockStatus] = useState('all');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prefillBarcode, setPrefillBarcode] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);

  // Barcode scanning states (camera + USB/Bluetooth HID keyboard)
  const [scannerOpen, setScannerOpen] = useState(false);
  const [matchedBarcodeProduct, setMatchedBarcodeProduct] = useState<Product | null>(null);
  const [unknownScannedBarcode, setUnknownScannedBarcode] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const hidBufferRef = useRef<{ value: string; lastKeyAt: number }>({ value: '', lastKeyAt: 0 });
  const searchKeyTimingRef = useRef<{ lastKeyAt: number; fastChars: number }>({
    lastKeyAt: 0,
    fastChars: 0,
  });

  const { toast } = useToast();

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        search,
        category,
        stockStatus,
        sortBy,
        sortDir,
        page: String(page),
        limit: '12',
      });
      const res = await apiFetch<ProductsResponse>(`/api/products?${qs}`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [search, category, stockStatus, sortBy, sortDir, page]);

  useEffect(() => {
    const t = setTimeout(fetchProducts, 150);
    return () => clearTimeout(t);
  }, [fetchProducts]);

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const openAdd = (barcode = '') => {
    setEditingProduct(null);
    setPrefillBarcode(barcode);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingProduct(p);
    setPrefillBarcode('');
    setModalOpen(true);
  };

  // Exact barcode lookup across the entire shop catalog (pagination-safe)
  const handleInventoryBarcodeLookup = useCallback(
    async (rawCode: string, source: 'camera' | 'hardware' = 'camera'): Promise<ScanMatchResult> => {
      const code = rawCode.trim();
      if (!code) return { matched: false, code: '' };

      try {
        const res = await apiFetch<ProductsResponse>(
          `/api/products?search=${encodeURIComponent(code)}&limit=50`
        );
        const exact = (res.items || []).find(
          (p) => (p.barcode || '').trim().toLowerCase() === code.toLowerCase()
        );

        if (exact) {
          setUnknownScannedBarcode(null);
          setMatchedBarcodeProduct(exact);
          setCategory('all');
          setStockStatus('all');
          setPage(1);
          setSearch(exact.barcode || code);
          toast(`Found "${exact.name}" in inventory`, 'success');
          return { matched: true, product: exact, code };
        }

        setMatchedBarcodeProduct(null);
        if (source === 'hardware') {
          setUnknownScannedBarcode(null);
          openAdd(code);
        }
        return { matched: false, code };
      } catch (err: any) {
        toast(err.message || 'Failed to look up scanned barcode.', 'error');
        return { matched: false, code };
      }
    },
    [toast]
  );

  // USB & Bluetooth HID keyboard barcode scanner support on Inventory page
  useEffect(() => {
    const anyModalOpen = scannerOpen || modalOpen || Boolean(deleteTarget) || Boolean(historyProduct);
    if (anyModalOpen) {
      hidBufferRef.current = { value: '', lastKeyAt: 0 };
      return;
    }

    const onWindowKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      const isEditable =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);

      if (isEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      const elapsed = now - hidBufferRef.current.lastKeyAt;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const scanned = hidBufferRef.current.value.trim();
        hidBufferRef.current = { value: '', lastKeyAt: 0 };
        if (scanned.length >= 4 && elapsed < 120) {
          e.preventDefault();
          void handleInventoryBarcodeLookup(scanned, 'hardware');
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
  }, [scannerOpen, modalOpen, deleteTarget, historyProduct, handleInventoryBarcodeLookup]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch('/api/products', { method: 'DELETE', body: JSON.stringify({ id: deleteTarget.id }) });
      toast(`Deleted "${deleteTarget.name}".`, 'success');
      if (matchedBarcodeProduct?.id === deleteTarget.id) {
        setMatchedBarcodeProduct(null);
      }
      setDeleteTarget(null);
      fetchProducts();
    } catch (err: any) {
      toast(err.message || 'Failed to delete product.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Inventory Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-medium">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-white text-slate-900 shadow-xs">
            <Package className="w-3.5 h-3.5 text-indigo-600" />
            <span>Products</span>
          </span>
          <Link
            to="/inventory/stock-history"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-slate-600 hover:text-slate-900 transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            <span>Stock Movement History</span>
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total SKUs"
          value={String(data?.summary.totalProducts ?? 0)}
          icon={<Package className="w-5 h-5" />}
          tone="indigo"
        />
        <StatCard
          label="Low Stock"
          value={String(data?.summary.lowStockCount ?? 0)}
          subtext="Below reorder level"
          icon={<AlertTriangle className="w-5 h-5" />}
          tone="amber"
        />
        <StatCard
          label="Out of Stock"
          value={String(data?.summary.outOfStockCount ?? 0)}
          subtext="Immediate restock needed"
          icon={<AlertTriangle className="w-5 h-5" />}
          tone="rose"
        />
        <StatCard
          label="Inventory Cost Value"
          value={formatINR(data?.summary.inventoryCostValue ?? 0, false)}
          subtext="At purchase price"
          icon={<IndianRupee className="w-5 h-5" />}
          tone="emerald"
        />
      </div>

      {/* Filters & Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="flex items-stretch gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  enterKeyHint="search"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={search}
                  onChange={(e) => {
                    const now = Date.now();
                    const prev = searchKeyTimingRef.current;
                    searchKeyTimingRef.current = {
                      lastKeyAt: now,
                      fastChars: now - prev.lastKeyAt < 75 ? prev.fastChars + 1 : 1,
                    };
                    setSearch(e.target.value);
                    setPage(1);
                    if (matchedBarcodeProduct) setMatchedBarcodeProduct(null);
                    if (unknownScannedBarcode) setUnknownScannedBarcode(null);
                  }}
                  onKeyDown={(e) => {
                    const isEnterLike =
                      e.key === 'Enter' ||
                      e.key === 'Go' ||
                      e.key === 'Search' ||
                      e.keyCode === 13 ||
                      e.which === 13;
                    if (!isEnterLike && e.key !== 'Tab') return;
                    const trimmed = normalizeBarcodeString(e.currentTarget.value);
                    if (!trimmed) return;

                    const isLikelyHardwareScan =
                      searchKeyTimingRef.current.fastChars >= 4 &&
                      Date.now() - searchKeyTimingRef.current.lastKeyAt < 150;

                    if (e.key === 'Tab' && !isLikelyHardwareScan) return;

                    if (isLikelyHardwareScan || (isEnterLike && /^[0-9A-Za-z-]{6,}$/.test(trimmed))) {
                      e.preventDefault();
                      searchKeyTimingRef.current = { lastKeyAt: 0, fastChars: 0 };
                      void handleInventoryBarcodeLookup(trimmed, 'hardware');
                    }
                  }}
                  placeholder="Search name, SKU, or scan barcode…"
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setUnknownScannedBarcode(null);
                  setScannerOpen(true);
                }}
                aria-label="Scan barcode with camera"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs sm:text-sm font-semibold shrink-0 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                <ScanBarcode className="w-4 h-4 shrink-0" />
                <span>Scan Barcode</span>
              </button>
            </div>

            <select
              value={category}
              onChange={(e) => { setCategory(e.target.value); setPage(1); }}
              className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Categories</option>
              {(data?.categories || []).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={stockStatus}
              onChange={(e) => { setStockStatus(e.target.value); setPage(1); }}
              className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Stock Levels</option>
              <option value="in">In Stock</option>
              <option value="low">Low Stock</option>
              <option value="out">Out of Stock</option>
            </select>
          </div>

          <button
            onClick={() => openAdd()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium shrink-0"
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>

        {/* Exact Barcode Match Banner */}
        {matchedBarcodeProduct && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2 text-emerald-900 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">
                Exact barcode match: <strong>{matchedBarcodeProduct.name}</strong>{' '}
                <span className="font-mono text-emerald-800">({matchedBarcodeProduct.barcode})</span> •{' '}
                {matchedBarcodeProduct.stock_quantity} {matchedBarcodeProduct.unit || 'pcs'} in stock
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openEdit(matchedBarcodeProduct)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-medium"
              >
                <Pencil className="w-3 h-3" /> Edit Product
              </button>
              <button
                type="button"
                onClick={() => {
                  setMatchedBarcodeProduct(null);
                  setSearch('');
                }}
                aria-label="Clear barcode filter"
                className="p-1 rounded-md text-emerald-700 hover:bg-emerald-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Unknown Barcode Banner */}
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
                  const code = unknownScannedBarcode;
                  setUnknownScannedBarcode(null);
                  openAdd(code);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Add Product with Barcode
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
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchProducts} />}

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : !data?.items.length ? (
        <EmptyState
          icon={<Package className="w-5 h-5" />}
          title="No products found"
          description="Add products to your inventory catalog or clear your search filters."
          action={
            <button
              onClick={() => openAdd()}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
            >
              + Add First Product
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">
                    <button onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Product <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left py-3 px-4 font-semibold">SKU / Barcode</th>
                  <th className="text-left py-3 px-4 font-semibold">Category</th>
                  <th className="text-right py-3 px-4 font-semibold">
                    <button onClick={() => toggleSort('purchase_price')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Purchase <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-right py-3 px-4 font-semibold">
                    <button onClick={() => toggleSort('selling_price')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      MRP (Incl. GST) <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-right py-3 px-4 font-semibold">GST</th>
                  <th className="text-right py-3 px-4 font-semibold">
                    <button onClick={() => toggleSort('stock_quantity')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Stock <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-right py-3 px-4 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((p) => {
                  const isOut = p.stock_quantity <= 0;
                  const isLow = !isOut && p.stock_quantity <= (p.low_stock_threshold ?? 10);
                  const isHighlighted = matchedBarcodeProduct?.id === p.id;
                  return (
                    <tr
                      key={p.id}
                      className={isHighlighted ? 'bg-indigo-50/60 hover:bg-indigo-50' : 'hover:bg-slate-50/70'}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        {p.hsn_code && <div className="text-[11px] text-slate-400">HSN: {p.hsn_code}</div>}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-slate-700">{p.sku}</div>
                        {p.barcode && <div className="text-[11px] text-slate-400 font-mono">{p.barcode}</div>}
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="neutral">{p.category}</Badge>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                        {formatINR(p.purchase_price)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <div className="font-semibold text-slate-900">{formatINR(p.selling_price)}</div>
                        <div className="text-[10px] text-slate-400">
                          Base {formatINR(Number(p.selling_price) / (1 + Number(p.gst_rate || 0) / 100))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">{p.gst_rate}%</td>
                      <td className="py-3 px-4 text-right">
                        <Badge variant={isOut ? 'rose' : isLow ? 'amber' : 'emerald'}>
                          {p.stock_quantity} {p.unit || 'pcs'}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setHistoryProduct(p)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                            title="View stock movement history"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openEdit(p)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                            title="Edit product"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(p)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                            title="Delete product"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            onChange={(p) => setPage(p)}
          />
        </div>
      )}

      {/* Shared Camera Barcode Scanner Modal for Inventory Search */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        mode="lookup"
        title="Scan Inventory Barcode"
        matchActionLabel="Found in inventory"
        showContinuousToggle={false}
        autoOpenAddOnUnknown
        tipText="Tip: USB and Bluetooth barcode scanners also work directly on the Inventory screen without opening the camera."
        onScanCode={(code) => handleInventoryBarcodeLookup(code, 'camera')}
        onAddProductWithBarcode={(barcode) => {
          setUnknownScannedBarcode(null);
          openAdd(barcode);
        }}
      />

      {/* Shared Add / Edit Product Modal */}
      <ProductFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setPrefillBarcode('');
        }}
        product={editingProduct}
        initialBarcode={prefillBarcode}
        categories={data?.categories || []}
        onSaved={(saved) => {
          setUnknownScannedBarcode(null);
          if (saved.barcode && prefillBarcode) {
            setMatchedBarcodeProduct(saved);
            setSearch(saved.barcode);
          }
          fetchProducts();
          searchInputRef.current?.focus();
        }}
      />

      {/* Individual Product Stock Movement History Modal */}
      <ProductStockHistoryModal
        product={historyProduct}
        onClose={() => setHistoryProduct(null)}
        onStockChanged={() => fetchProducts()}
      />

      {/* Delete Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Product"
        maxWidth="max-w-sm"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete <strong className="text-slate-900">{deleteTarget?.name}</strong>? This action cannot be undone.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={() => setDeleteTarget(null)}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700"
          >
            Cancel
          </button>
          <button
            onClick={handleDelete}
            className="px-3.5 py-2 text-xs font-medium rounded-lg bg-rose-600 text-white hover:bg-rose-700"
          >
            Delete Product
          </button>
        </div>
      </Modal>
    </div>
  );
}
