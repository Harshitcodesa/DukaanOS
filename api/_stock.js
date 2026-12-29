import supabase from './db-client.js';

export async function resolveActorName(shopId, user) {
  if (!user) return 'System';
  const email = (user.email || '').toLowerCase();
  if (email) {
    try {
      const { data: staff } = await supabase
        .from('staff_members')
        .select('name')
        .eq('shop_id', shopId)
        .eq('email', email)
        .maybeSingle();
      if (staff?.name) return staff.name;
    } catch {
      // Fallback below
    }
  }
  return user.user_metadata?.full_name || email.split('@')[0] || 'Store Owner';
}

/**
 * Safely records a single immutable stock movement audit entry.
 * Uses idempotency_key (per shop) to prevent duplicate entries on retried requests.
 * Never throws out to break core billing/order/product flows when called as an audit hook.
 */
export async function recordStockMovement({
  shopId,
  product,
  movementType,
  quantityChange,
  previousStock,
  newStock,
  reason,
  referenceType = null,
  referenceId = null,
  referenceNumber = null,
  notes = '',
  user = null,
  staffName = null,
  idempotencyKey = null,
  strict = false,
}) {
  const delta = parseInt(quantityChange, 10) || 0;
  if (delta === 0) return null;

  try {
    if (idempotencyKey) {
      const { data: existing } = await supabase
        .from('stock_movements')
        .select('*')
        .eq('shop_id', shopId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();

      if (existing) {
        return existing;
      }
    }

    const actor = staffName || (await resolveActorName(shopId, user));

    const { data, error } = await supabase
      .from('stock_movements')
      .insert({
        shop_id: shopId,
        product_id: product?.id ?? null,
        product_name: String(product?.name || 'Unknown Product').trim(),
        product_sku: String(product?.sku || '').trim(),
        movement_type: movementType,
        quantity_change: delta,
        previous_stock: Math.max(0, parseInt(previousStock, 10) || 0),
        new_stock: Math.max(0, parseInt(newStock, 10) || 0),
        reason: String(reason || 'Stock update').trim(),
        reference_type: referenceType,
        reference_id: referenceId ?? null,
        reference_number: referenceNumber ? String(referenceNumber).trim() : null,
        notes: String(notes || '').trim(),
        staff_user_id: user?.id || null,
        staff_name: actor,
        idempotency_key: idempotencyKey || null,
        created_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  } catch (err) {
    console.error('Stock movement record error:', err);
    if (strict) throw err;
    return null;
  }
}
