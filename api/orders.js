import supabase from './db-client.js';
import { setCors, resolveShopContext } from './_auth.js';
import { recordStockMovement } from './_stock.js';

function normalizeIndianPhone(raw) {
  if (!raw || !String(raw).trim()) return '';
  let digits = String(raw).replace(/\D/g, '');
  while (digits.length >= 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const ctx = await resolveShopContext(req, res);
  if (!ctx) return;
  const { shopId, shop, user } = ctx;

  try {
    if (req.method === 'GET') {
      if (req.query.id) {
        const { data, error } = await supabase
          .from('orders')
          .select('*')
          .eq('id', req.query.id)
          .eq('shop_id', shopId)
          .single();
        if (error) throw error;
        return res.status(200).json(data);
      }

      const status = (req.query.status || 'all').trim();
      const paymentStatus = (req.query.paymentStatus || 'all').trim();
      const search = (req.query.search || '').trim().toLowerCase();

      const { data: allOrders, error } = await supabase
        .from('orders')
        .select('*')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      let filtered = allOrders || [];

      if (status && status !== 'all') {
        filtered = filtered.filter((o) => o.status === status);
      }
      if (paymentStatus && paymentStatus !== 'all') {
        filtered = filtered.filter((o) => o.payment_status === paymentStatus);
      }
      if (search) {
        filtered = filtered.filter(
          (o) =>
            (o.invoice_number || '').toLowerCase().includes(search) ||
            (o.customer_name || '').toLowerCase().includes(search) ||
            (o.customer_phone || '').toLowerCase().includes(search)
        );
      }

      const counts = {
        all: (allOrders || []).length,
        completed: (allOrders || []).filter((o) => o.status === 'completed').length,
        pending: (allOrders || []).filter((o) => o.status === 'pending').length,
        cancelled: (allOrders || []).filter((o) => o.status === 'cancelled').length,
        returned: (allOrders || []).filter((o) => o.status === 'returned').length,
      };

      return res.status(200).json({ items: filtered, counts });
    }

    if (req.method === 'POST') {
      const {
        customer_id = null,
        customer_name = 'Walk-in Customer',
        customer_phone = '',
        items = [],
        bill_discount = 0,
        pricing_mode = 'mrp',
        payment_method = 'Cash',
        amount_paid,
        status = 'completed',
        notes = '',
      } = req.body || {};

      const isMrpMode = pricing_mode !== 'exclusive';

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Order must contain at least one product.' });
      }

      // Fetch real product records to verify stock & prices
      const productIds = items.map((it) => it.product_id).filter(Boolean);
      const { data: dbProducts, error: prodErr } = await supabase
        .from('products')
        .select('*')
        .eq('shop_id', shopId)
        .in('id', productIds);

      if (prodErr) throw prodErr;
      const productMap = new Map((dbProducts || []).map((p) => [p.id, p]));

      const computedItems = [];
      let rawSubtotal = 0;
      let itemDiscountsTotal = 0;

      for (const line of items) {
        const prod = productMap.get(Number(line.product_id));
        if (!prod) {
          return res.status(400).json({ error: `Product ID ${line.product_id} not found in inventory.` });
        }
        const qty = Math.max(1, parseInt(line.qty, 10) || 1);
        if (status !== 'cancelled' && Number(prod.stock_quantity) < qty) {
          return res.status(400).json({
            error: `Insufficient stock for "${prod.name}". Available: ${prod.stock_quantity} ${prod.unit || 'pcs'}.`,
          });
        }

        const unitPrice = Number(line.unit_price ?? prod.selling_price);
        const discountPct = Math.min(100, Math.max(0, Number(line.discount_pct || 0)));
        const gstRate = Number(line.gst_rate ?? prod.gst_rate ?? 0);

        const grossLine = unitPrice * qty;
        const lineDiscount = (grossLine * discountPct) / 100;
        const afterLineDiscount = grossLine - lineDiscount;

        rawSubtotal += grossLine;
        itemDiscountsTotal += lineDiscount;

        computedItems.push({
          product_id: prod.id,
          name: prod.name,
          sku: prod.sku,
          hsn_code: prod.hsn_code || '',
          unit: prod.unit || 'pcs',
          qty,
          unit_price: Math.round(unitPrice * 100) / 100,
          purchase_price: Number(prod.purchase_price || 0),
          discount_pct: discountPct,
          gst_rate: gstRate,
          after_line_discount: afterLineDiscount,
        });
      }

      const subtotalAfterItemDisc = rawSubtotal - itemDiscountsTotal;
      const safeBillDiscount = Math.min(subtotalAfterItemDisc, Math.max(0, Number(bill_discount || 0)));
      const totalDiscount = Math.round((itemDiscountsTotal + safeBillDiscount) * 100) / 100;

      // Distribute bill discount proportionally to compute accurate GST per item
      let totalTax = 0;
      let totalLineTotals = 0;
      const finalItems = computedItems.map((ci) => {
        const share = subtotalAfterItemDisc > 0 ? ci.after_line_discount / subtotalAfterItemDisc : 0;
        const allocatedBillDisc = safeBillDiscount * share;
        const netAfterBillDisc = Math.max(0, ci.after_line_discount - allocatedBillDisc);

        let taxableAmount = 0;
        let taxAmount = 0;
        let lineTotal = 0;

        if (isMrpMode) {
          // MRP is GST-inclusive: back-calculate taxable base & GST from net MRP
          lineTotal = Math.round(netAfterBillDisc * 100) / 100;
          taxableAmount = Math.round((netAfterBillDisc / (1 + ci.gst_rate / 100)) * 100) / 100;
          taxAmount = Math.round((lineTotal - taxableAmount) * 100) / 100;
        } else {
          // Legacy GST-exclusive mode: add GST on top of taxable base
          taxableAmount = Math.round(netAfterBillDisc * 100) / 100;
          taxAmount = Math.round(((netAfterBillDisc * ci.gst_rate) / 100) * 100) / 100;
          lineTotal = Math.round((taxableAmount + taxAmount) * 100) / 100;
        }

        totalTax += taxAmount;
        totalLineTotals += lineTotal;
        return {
          product_id: ci.product_id,
          name: ci.name,
          sku: ci.sku,
          hsn_code: ci.hsn_code,
          unit: ci.unit,
          qty: ci.qty,
          unit_price: ci.unit_price,
          mrp: isMrpMode ? ci.unit_price : Math.round(ci.unit_price * (1 + ci.gst_rate / 100) * 100) / 100,
          pricing_mode: isMrpMode ? 'mrp' : 'exclusive',
          purchase_price: ci.purchase_price,
          discount_pct: ci.discount_pct,
          gst_rate: ci.gst_rate,
          taxable_amount: taxableAmount,
          tax_amount: taxAmount,
          line_total: lineTotal,
        };
      });

      const subtotal = Math.round(rawSubtotal * 100) / 100;
      const taxAmount = Math.round(totalTax * 100) / 100;
      const grandTotal = isMrpMode
        ? Math.round(totalLineTotals * 100) / 100
        : Math.round((subtotal - totalDiscount + taxAmount) * 100) / 100;

      let paid = amount_paid !== undefined && amount_paid !== null ? Number(amount_paid) : grandTotal;
      if (payment_method === 'Credit' && (amount_paid === undefined || amount_paid === null)) {
        paid = 0;
      }
      paid = Math.min(grandTotal, Math.max(0, Math.round(paid * 100) / 100));

      let paymentStatus = 'paid';
      if (paid <= 0) paymentStatus = 'unpaid';
      else if (paid < grandTotal - 0.01) paymentStatus = 'partial';

      // Generate invoice number
      const { count } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('shop_id', shopId);

      const prefix = (shop.invoice_prefix || 'INV').toUpperCase();
      const year = new Date().getFullYear();
      const seq = String((count || 0) + 1).padStart(4, '0');
      const invoiceNumber = `${prefix}-${year}-${seq}`;

      let resolvedCustName = customer_name.trim() || 'Walk-in Customer';
      let resolvedCustPhone = '';

      if (customer_id) {
        const { data: cust } = await supabase
          .from('customers')
          .select('*')
          .eq('id', customer_id)
          .eq('shop_id', shopId)
          .maybeSingle();
        if (cust) {
          resolvedCustName = cust.name;
          const normalizedSaved = normalizeIndianPhone(cust.phone);
          resolvedCustPhone = normalizedSaved || (cust.phone || '').trim();
        }
      } else if (customer_phone && String(customer_phone).trim()) {
        const normalizedWalkIn = normalizeIndianPhone(customer_phone);
        if (!normalizedWalkIn) {
          return res.status(400).json({
            error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).',
          });
        }
        resolvedCustPhone = normalizedWalkIn;
      }

      const { data: order, error: insertErr } = await supabase
        .from('orders')
        .insert({
          shop_id: shopId,
          invoice_number: invoiceNumber,
          customer_id: customer_id ? Number(customer_id) : null,
          customer_name: resolvedCustName,
          customer_phone: resolvedCustPhone,
          status,
          payment_status: paymentStatus,
          payment_method,
          subtotal,
          discount_amount: totalDiscount,
          tax_amount: taxAmount,
          grand_total: grandTotal,
          amount_paid: paid,
          notes: notes.trim(),
          items_json: finalItems,
          created_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (insertErr) throw insertErr;

      // Automatic stock deduction for completed / pending orders
      if (status === 'completed' || status === 'pending') {
        for (const item of finalItems) {
          const prod = productMap.get(item.product_id);
          if (prod) {
            const prevQty = Number(prod.stock_quantity || 0);
            const newQty = Math.max(0, prevQty - item.qty);
            await supabase
              .from('products')
              .update({ stock_quantity: newQty, updated_at: new Date().toISOString() })
              .eq('id', prod.id)
              .eq('shop_id', shopId);

            if (newQty !== prevQty) {
              await recordStockMovement({
                shopId,
                product: prod,
                movementType: 'sale',
                quantityChange: newQty - prevQty,
                previousStock: prevQty,
                newStock: newQty,
                reason: status === 'completed' ? 'Completed sale' : 'Order reserved (pending)',
                referenceType: 'invoice',
                referenceId: order.id,
                referenceNumber: order.invoice_number,
                notes: `${order.payment_method} (${order.payment_status}) — ${order.customer_name}`,
                user,
                idempotencyKey: `order-sale-${order.id}-${prod.id}`,
              });
            }
          }
        }
      }

      // Update customer ledger if customer linked
      if (customer_id) {
        const { data: cust } = await supabase
          .from('customers')
          .select('*')
          .eq('id', customer_id)
          .eq('shop_id', shopId)
          .maybeSingle();

        if (cust) {
          const due = Math.max(0, Math.round((grandTotal - paid) * 100) / 100);
          await supabase
            .from('customers')
            .update({
              total_spent: Math.round((Number(cust.total_spent || 0) + grandTotal) * 100) / 100,
              outstanding_balance: Math.round((Number(cust.outstanding_balance || 0) + due) * 100) / 100,
            })
            .eq('id', cust.id);

          if (paid > 0) {
            await supabase.from('customer_payments').insert({
              shop_id: shopId,
              customer_id: cust.id,
              order_id: order.id,
              amount: paid,
              payment_method,
              reference_no: invoiceNumber,
              notes: `Payment for ${invoiceNumber}`,
              payment_date: new Date().toISOString(),
            });
          }
        }
      }

      return res.status(201).json(order);
    }

    if (req.method === 'PUT') {
      const { id, status, record_payment, payment_method, reference_no, notes } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Order ID is required.' });

      const { data: existing, error: findErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', id)
        .eq('shop_id', shopId)
        .single();

      if (findErr || !existing) return res.status(404).json({ error: 'Order not found.' });

      const updates = {};
      if (notes !== undefined) updates.notes = notes;

      // Handle status transition + automatic stock restock / deduction
      if (status && status !== existing.status) {
        const validStatuses = ['pending', 'completed', 'cancelled', 'returned'];
        if (!validStatuses.includes(status)) {
          return res.status(400).json({ error: 'Invalid order status.' });
        }

        const wasActive = existing.status === 'completed' || existing.status === 'pending';
        const nowInactive = status === 'cancelled' || status === 'returned';
        const items = Array.isArray(existing.items_json) ? existing.items_json : [];

        if (wasActive && nowInactive) {
          // Restore stock back to inventory
          for (const item of items) {
            const { data: prod } = await supabase
              .from('products')
              .select('id, name, sku, stock_quantity')
              .eq('id', item.product_id)
              .eq('shop_id', shopId)
              .maybeSingle();
            if (prod) {
              const prevQty = Number(prod.stock_quantity || 0);
              const restoreQty = Number(item.qty || 0);
              const nextQty = prevQty + restoreQty;
              await supabase
                .from('products')
                .update({ stock_quantity: nextQty, updated_at: new Date().toISOString() })
                .eq('id', prod.id);

              if (restoreQty > 0) {
                await recordStockMovement({
                  shopId,
                  product: prod,
                  movementType: status === 'returned' ? 'customer_return' : 'cancellation_reversal',
                  quantityChange: restoreQty,
                  previousStock: prevQty,
                  newStock: nextQty,
                  reason:
                    status === 'returned'
                      ? 'Customer return'
                      : 'Order cancelled — stock restored',
                  referenceType: status === 'returned' ? 'return' : 'cancellation',
                  referenceId: existing.id,
                  referenceNumber: existing.invoice_number,
                  notes: `Stock reversal for ${existing.invoice_number} (${existing.customer_name})`,
                  user,
                  idempotencyKey: `order-${status}-${existing.id}-${prod.id}`,
                });
              }
            }
          }
          // Adjust customer balance if linked
          if (existing.customer_id) {
            const { data: cust } = await supabase
              .from('customers')
              .select('*')
              .eq('id', existing.customer_id)
              .maybeSingle();
            if (cust) {
              const unpaidPortion = Math.max(0, Number(existing.grand_total) - Number(existing.amount_paid));
              await supabase
                .from('customers')
                .update({
                  total_spent: Math.max(0, Math.round((Number(cust.total_spent || 0) - Number(existing.grand_total)) * 100) / 100),
                  outstanding_balance: Math.max(0, Math.round((Number(cust.outstanding_balance || 0) - unpaidPortion) * 100) / 100),
                })
                .eq('id', cust.id);
            }
          }
          if (Number(existing.amount_paid) > 0) {
            updates.payment_status = 'refunded';
          }
        }
        updates.status = status;
      }

      // Handle recording additional payment on an unpaid/partial order
      if (record_payment && Number(record_payment) > 0) {
        const payAmt = Number(record_payment);
        const remaining = Math.max(0, Number(existing.grand_total) - Number(existing.amount_paid));
        const applied = Math.min(remaining, Math.round(payAmt * 100) / 100);
        const newPaid = Math.round((Number(existing.amount_paid) + applied) * 100) / 100;

        updates.amount_paid = newPaid;
        updates.payment_status = newPaid >= Number(existing.grand_total) - 0.01 ? 'paid' : 'partial';

        if (existing.customer_id && applied > 0) {
          const { data: cust } = await supabase
            .from('customers')
            .select('*')
            .eq('id', existing.customer_id)
            .maybeSingle();
          if (cust) {
            await supabase
              .from('customers')
              .update({
                outstanding_balance: Math.max(0, Math.round((Number(cust.outstanding_balance || 0) - applied) * 100) / 100),
              })
              .eq('id', cust.id);

            await supabase.from('customer_payments').insert({
              shop_id: shopId,
              customer_id: cust.id,
              order_id: existing.id,
              amount: applied,
              payment_method: payment_method || 'UPI',
              reference_no: reference_no || existing.invoice_number,
              notes: `Balance payment for ${existing.invoice_number}`,
              payment_date: new Date().toISOString(),
            });
          }
        }
      }

      const { data: updated, error: updErr } = await supabase
        .from('orders')
        .update(updates)
        .eq('id', id)
        .eq('shop_id', shopId)
        .select()
        .single();

      if (updErr) throw updErr;
      return res.status(200).json(updated);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id || req.query.id;
      if (!id) return res.status(400).json({ error: 'Order ID is required.' });

      const { error } = await supabase.from('orders').delete().eq('id', id).eq('shop_id', shopId);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Orders API error:', err);
    return res.status(500).json({ error: err.message || 'Order operation failed' });
  }
}
