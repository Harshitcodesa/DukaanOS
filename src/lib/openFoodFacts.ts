import type { Product } from '../types';

export interface OpenFoodFactsLookupResult {
  status: 'found' | 'not_found' | 'error';
  name?: string;
  category?: string;
  message?: string;
}

const REQUEST_FIELDS =
  'product_name,product_name_en,brands,quantity,categories,categories_hierarchy,categories_tags,product_type';

/**
 * Normalizes a barcode as an exact string: removes leading/trailing/internal whitespace
 * and invisible mobile IME characters while preserving leading zeros intact.
 */
export function normalizeBarcodeString(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw).replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g, '');
}

function cleanCategoryLabel(raw: string): string {
  const withoutLang = raw.replace(/^[a-z]{2,3}:/i, '').replace(/-/g, ' ').trim();
  if (!withoutLang) return '';
  return withoutLang
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function pickBestCategory(product: Record<string, any>): string {
  const hierarchy: unknown = product.categories_hierarchy || product.categories_tags;
  if (Array.isArray(hierarchy) && hierarchy.length > 0) {
    const enTags = hierarchy
      .filter((t): t is string => typeof t === 'string' && t.startsWith('en:'))
      .map(cleanCategoryLabel)
      .filter((label) => label.length >= 2 && label.length <= 42);

    if (enTags.length > 0) {
      return enTags[Math.min(1, enTags.length - 1)] || enTags[0];
    }
  }

  if (typeof product.categories === 'string' && product.categories.trim()) {
    const parts = product.categories
      .split(',')
      .map((s) => cleanCategoryLabel(s))
      .filter((s) => s.length >= 2 && s.length <= 42);
    if (parts.length > 0) return parts[0];
  }

  return '';
}

function buildProductName(product: Record<string, any>): string {
  const baseName = String(product.product_name_en || product.product_name || '').trim();
  if (!baseName) return '';

  const brand =
    typeof product.brands === 'string'
      ? product.brands.split(',')[0]?.trim() || ''
      : '';
  const quantity = typeof product.quantity === 'string' ? product.quantity.trim() : '';

  let fullName = baseName;
  if (brand && !fullName.toLowerCase().includes(brand.toLowerCase())) {
    fullName = `${brand} ${fullName}`;
  }
  if (quantity && !fullName.toLowerCase().includes(quantity.toLowerCase())) {
    fullName = `${fullName} ${quantity}`;
  }

  return fullName.slice(0, 120).trim();
}

function parseProductPayload(data: any): OpenFoodFactsLookupResult {
  const isSuccess =
    data?.status === 1 ||
    (typeof data?.status === 'string' && data.status.startsWith('success'));

  if (!data || !isSuccess || !data.product) {
    return {
      status: 'not_found',
      message: 'Product not found in Open Facts databases. Enter details manually.',
    };
  }

  const name = buildProductName(data.product);
  const category = pickBestCategory(data.product);

  if (!name && !category) {
    return {
      status: 'not_found',
      message: 'Barcode matched an entry without product name or category. Enter details manually.',
    };
  }

  return {
    status: 'found',
    name,
    category,
  };
}

async function fetchProductJson(url: string, signal: AbortSignal): Promise<{ ok: boolean; status: number; data?: any }> {
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (res.status === 404) {
    return { ok: false, status: 404 };
  }

  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const data = await res.json();
  return { ok: true, status: res.status, data };
}

/**
 * Queries the universal Open Food Facts v3 endpoint with `product_type=all`,
 * which transparently redirects across Open Food Facts, Open Beauty Facts,
 * Open Pet Food Facts and Open Products Facts.
 * Falls back gracefully to the v2 Open Food Facts endpoint only if the universal
 * request fails due to a technical/network/redirect error.
 * Returns only product name and category when available; never throws.
 */
export async function lookupOpenFoodFacts(barcode: string): Promise<OpenFoodFactsLookupResult> {
  const cleanCode = normalizeBarcodeString(barcode);
  if (!cleanCode) {
    return { status: 'not_found', message: 'Empty barcode.' };
  }

  const encoded = encodeURIComponent(cleanCode);
  const universalUrl = `https://world.openfoodfacts.org/api/v3/product/${encoded}?product_type=all&fields=${REQUEST_FIELDS}`;
  const fallbackV2Url = `https://world.openfoodfacts.org/api/v2/product/${encoded}.json?fields=${REQUEST_FIELDS}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    try {
      const primary = await fetchProductJson(universalUrl, controller.signal);
      if (primary.status === 404) {
        return {
          status: 'not_found',
          message: 'Product not found in Open Facts databases. Enter details manually.',
        };
      }
      if (primary.ok) {
        return parseProductPayload(primary.data);
      }
      // Non-404 HTTP error on universal endpoint -> fall through to v2 fallback
    } catch (primaryErr: any) {
      if (primaryErr?.name === 'AbortError') {
        throw primaryErr;
      }
      // Network/CORS redirect failure on universal endpoint -> fall through to v2 fallback
    }

    // Graceful fallback to existing v2 Open Food Facts endpoint
    const fallback = await fetchProductJson(fallbackV2Url, controller.signal);
    if (fallback.status === 404) {
      return {
        status: 'not_found',
        message: 'Product not found in Open Food Facts. Enter details manually.',
      };
    }
    if (!fallback.ok) {
      return {
        status: 'error',
        message: `Lookup service returned HTTP ${fallback.status}. You can enter details manually.`,
      };
    }
    return parseProductPayload(fallback.data);
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      status: 'error',
      message: isAbort
        ? 'Product lookup timed out. You can continue entering details manually.'
        : 'Unable to connect to Open Food Facts. You can continue entering details manually.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates the next unique sequential internal SKU in the format DUK-00001, DUK-00002, ...
 */
export function generateUniqueSequentialSku(existingProducts: Pick<Product, 'sku'>[]): string {
  const existingSet = new Set(
    existingProducts.map((p) => (p.sku || '').trim().toUpperCase()).filter(Boolean)
  );

  let maxSeq = 0;
  for (const sku of existingSet) {
    const match = /^DUK-(\d+)$/.exec(sku);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }

  let candidateNum = Math.max(maxSeq + 1, existingProducts.length + 1);
  let candidate = `DUK-${String(candidateNum).padStart(5, '0')}`;
  while (existingSet.has(candidate)) {
    candidateNum += 1;
    candidate = `DUK-${String(candidateNum).padStart(5, '0')}`;
  }

  return candidate;
}
