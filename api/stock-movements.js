import supabase from './db-client.js';
import { setCors, resolveShopContext } from './_auth.js';
import { recordStockMovement, resolveActorName } from './_stock.js';

const REASON_CONFIG = {
  new_stock_received: { label: 'New stock received', type: 'purchase', allowedDirections: ['add'] },
  damaged_goods: { label: 'Damaged goods', type: 'damaged', allowedDirections: ['remove'] },
  expired_goods: { label: 'Expired goods', type: 'expired', allowedDirections: ['remove'] },
  lost_missing: { label: 'Lost or missing stock', type: 'lost', allowedDirections: ['remove'] },
  personal_use: { label: 'Personal use', type: 'manual_adjustment', allowedDirections: ['remove'] },
  manual_correction: { label: 'Manual correction', type: 'manual_adjustment', allowedDirections: ['add', 'remove'] },
  other: { label: 'Other', type: 'manual_adjustment', allowedDirections: ['add', 'remove'] },
};

const ADJUSTMENT_TYPES = new Set(['manual_adjustment', 'damaged', 'expired', 'lost']);

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const ctx = await resolveShopContext(req, res);
  if (!ctx) return;
  const { shopId, user } = ctx;

  try {
    // Immutable audit trail: only GET (read) and POST (record adjustment) are permitted.
    if (req.method === 'GET') {
      const productId = req.query.productId ? Number(req.query.productId) : null;
      const fromStr = (req.query.from || '').trim();
      const toStr = (req.query.to || '').trim();
      const filter = (req.query.filter || 'all').trim();
      const search = (req.query.search || '').trim().toLowerCase();
      const page = Math.max(1, parseInt(req.query.page || '1', 10));
      const limit = Math.min(500, Math.max(1, parseInt(req.query.limit || '25', 10)));

      let query = supabase
        .from('stock_movements')
        .select('*')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });

      if (productId) {
        query = query.eq('product_id', productId);
      }

      const { data: allRows, error } = await query;
      if (error) throw error;

      const fromDate = fromStr ? new Date(`${fromStr}T00:00:00.000Z`) : null;
      const toDate = toStr ? new Date(`${toStr}T23:59:59.999Z`) : null;

      // Filter by date range first (KPI cards reflect actual records in selected date range)
      const inRange = (allRows || []).filter((row) => {
        const dt = new Date(row.created_at);
        if (fromDate && dt < fromDate) return false;
        if (toDate && dt > toDate) return false;
        return true;
      });

      const summary = {
        totalAdded: 0,
        totalRemoved: 0,
        adjustmentsCount: 0,
        adjustmentsNet: 0,
        recordedMovements: inRange.length,
        totalReceived: 0,
        totalSold: 0,
      };

      for (const m of inRange) {
        const qty = Number(m.quantity_change || 0);
        if (qty > 0) summary.totalAdded += qty;
        if (qty < 0) summary.totalRemoved += Math.abs(qty);
        if (ADJUSTMENT_TYPES.has(m.movement_type)) {
          summary.adjustmentsCount += 1;
          summary.adjustmentsNet += qty;
        }
        if (m.movement_type === 'purchase' && qty > 0) {
          summary.totalReceived += qty;
        }
        if (m.movement_type === 'sale' && qty < 0) {
          summary.totalSold += Math.abs(qty);
        }
      }

      // Apply category/type & search filters for table & CSV export
      let filtered = inRange;
      switch (filter) {
        case 'added':
          filtered = filtered.filter((m) => Number(m.quantity_change) > 0);
          break;
        case 'removed':
          filtered = filtered.filter((m) => Number(m.quantity_change) < 0);
          break;
        case 'sale':
          filtered = filtered.filter((m) => m.movement_type === 'sale');
          break;
        case 'purchase':
          filtered = filtered.filter((m) => m.movement_type === 'purchase');
          break;
        case 'customer_return':
          filtered = filtered.filter(
            (m) => m.movement_type === 'customer_return' || m.movement_type === 'cancellation_reversal'
          );
          break;
        case 'damaged':
          filtered = filtered.filter((m) => m.movement_type === 'damaged');
          break;
        case 'expired':
          filtered = filtered.filter((m) => m.movement_type === 'expired');
          break;
        case 'lost':
          filtered = filtered.filter((m) => m.movement_type === 'lost');
          break;
        case 'manual_adjustment':
          filtered = filtered.filter((m) => m.movement_type === 'manual_adjustment');
          break;
        default:
          break;
      }

      if (search) {
        filtered = filtered.filter(
          (m) =>
            (m.product_name || '').toLowerCase().includes(search) ||
            (m.product_sku || '').toLowerCase().includes(search) ||
            (m.reference_number || '').toLowerCase().includes(search) ||
            (m.reason || '').toLowerCase().includes(search) ||
            (m.staff_name || '').toLowerCase().includes(search)
        );
      }

      const total = filtered.length;
      const start = (page - 1) * limit;
      const items = filtered.slice(start, start + limit);

      let product = null;
      if (productId) {
        const { data: prodRow } = await supabase
          .from('products')
          .select('*')
          .eq('id', productId)
          .eq('shop_id', shopId)
          .maybeSingle();
        product = prodRow || null;
      }

      return res.status(200).json({
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        summary,
        product,
      });
    }

    if (req.method === 'POST') {
      const {
        product_id,
        direction,
        quantity,
        reason_code,
        notes = '',
        request_id = '',
      } = req.body || {};

      if (!product_id) {
        return res.status(400).json({ error: 'Please select a product.' });
      }
      if (direction !== 'add' && direction !== 'remove') {
        return res.status(400).json({ error: 'Adjustment direction must be "add" or "remove".' });
      }
      const qtyInt = parseInt(quantity, 10);
      if (!Number.isFinite(qtyInt) || qtyInt <= 0 || String(qtyInt) !== String(quantity).trim()) {
        return res.status(400).json({ error: 'Quantity must be a positive whole number.' });
      }

      const reasonMeta = REASON_CONFIG[reason_code];
      if (!reasonMeta) {
        return res.status(400).json({ error: 'Please select a valid adjustment reason.' });
      }
      if (!reasonMeta.allowedDirections.includes(direction)) {
        return res.status(400).json({
          error: `"${reasonMeta.label}" can only be used when ${
            reasonMeta.allowedDirections[0] === 'add' ? 'adding' : 'removing'
          } stock.`,
        });
      }

      const idempotencyKey = request_id ? `adj-${String(request_id).trim()}` : null;
      if (idempotencyKey) {
        const { data: existingMovement } = await supabase
          .from('stock_movements')
          .select('*')
          .eq('shop_id', shopId)
          .eq('idempotency_key', idempotencyKey)
          .maybeSingle();

        if (existingMovement) {
          const { data: existingProd } = await supabase
            .from('products')
            .select('*')
            .eq('id', existingMovement.product_id)
            .eq('shop_id', shopId)
            .maybeSingle();
          return res.status(200).json({ movement: existingMovement, product: existingProd });
        }
      }

      const { data: product, error: prodErr } = await supabase
        .from('products')
        .select('*')
        .eq('id', Number(product_id))
        .eq('shop_id', shopId)
        .single();

      if (prodErr || !product) {
        return res.status(404).json({ error: 'Product not found in your store inventory.' });
      }

      const prevStock = Number(product.stock_quantity || 0);
      const signedChange = direction === 'add' ? qtyInt : -qtyInt;
      const nextStock = prevStock + signedChange;

      if (nextStock < 0) {
        return res.status(400).json({
          error: `Cannot remove ${qtyInt} ${product.unit || 'pcs'}. Only ${prevStock} ${
            product.unit || 'pcs'
          } currently in stock.`,
        });
      }

      const { data: updatedProduct, error: updErr } = await supabase
        .from('products')
        .update({
          stock_quantity: nextStock,
          updated_at: new Date().toISOString(),
        })
        .eq('id', product.id)
        .eq('shop_id', shopId)
        .select()
        .single();

      if (updErr) throw updErr;

      // Sequential adjustment reference number
      const { count } = await supabase
        .from('stock_movements')
        .select('id', { count: 'exact', head: true })
        .eq('shop_id', shopId)
        .eq('reference_type', 'adjustment');

      const refNumber = `ADJ-${new Date().getFullYear()}-${String((count || 0) + 1).padStart(4, '0')}`;
      const actorName = await resolveActorName(shopId, user);

      const movement = await recordStockMovement({
        shopId,
        product: updatedProduct,
        movementType: reasonMeta.type,
        quantityChange: signedChange,
        previousStock: prevStock,
        newStock: nextStock,
        reason: reasonMeta.label,
        referenceType: 'adjustment',
        referenceId: null,
        referenceNumber: refNumber,
        notes: String(notes || '').trim(),
        user,
        staffName: actorName,
        idempotencyKey,
        strict: true,
      });

      return res.status(201).json({ movement, product: updatedProduct });
    }

    return res.status(405).json({ error: 'Stock movement history is read-only; edits and deletions are not allowed.' });
  } catch (err) {
    console.error('Stock Movements API error:', err);
    return res.status(500).json({ error: err.message || 'Stock movement operation failed.' });
  }
}
