import supabase from './db-client.js';
import { setCors, resolveShopContext } from './_auth.js';
import { recordStockMovement } from './_stock.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const ctx = await resolveShopContext(req, res);
  if (!ctx) return;
  const { shopId, user } = ctx;

  try {
    if (req.method === 'GET') {
      const search = (req.query.search || '').trim().toLowerCase();

      const [suppliersRes, purchasesRes, paymentsRes] = await Promise.all([
        supabase.from('suppliers').select('*').eq('shop_id', shopId).order('created_at', { ascending: false }),
        supabase.from('supplier_purchases').select('*').eq('shop_id', shopId).order('purchase_date', { ascending: false }),
        supabase.from('supplier_payments').select('*').eq('shop_id', shopId).order('payment_date', { ascending: false }),
      ]);

      if (suppliersRes.error) throw suppliersRes.error;
      if (purchasesRes.error) throw purchasesRes.error;
      if (paymentsRes.error) throw paymentsRes.error;

      let suppliers = suppliersRes.data || [];
      if (search) {
        suppliers = suppliers.filter(
          (s) =>
            (s.name || '').toLowerCase().includes(search) ||
            (s.contact_person || '').toLowerCase().includes(search) ||
            (s.phone || '').toLowerCase().includes(search) ||
            (s.category || '').toLowerCase().includes(search)
        );
      }

      const allSuppliers = suppliersRes.data || [];
      const summary = {
        totalSuppliers: allSuppliers.length,
        totalPayable: allSuppliers.reduce((s, x) => s + Math.max(0, Number(x.outstanding_payable || 0)), 0),
        totalPurchased: allSuppliers.reduce((s, x) => s + Number(x.total_purchased || 0), 0),
        purchasesCount: (purchasesRes.data || []).length,
      };

      return res.status(200).json({
        suppliers,
        purchases: purchasesRes.data || [],
        payments: paymentsRes.data || [],
        summary,
      });
    }

    if (req.method === 'POST') {
      const action = req.query.action || 'supplier';

      if (action === 'purchase') {
        const {
          supplier_id,
          bill_number,
          items_summary,
          total_amount,
          amount_paid = 0,
          notes = '',
          restock_product_id = null,
          restock_qty = 0,
        } = req.body || {};

        if (!supplier_id) return res.status(400).json({ error: 'Supplier is required.' });
        if (!bill_number?.trim()) return res.status(400).json({ error: 'Supplier bill number is required.' });
        if (!items_summary?.trim()) return res.status(400).json({ error: 'Items summary is required.' });
        const totalAmt = Number(total_amount);
        if (!totalAmt || totalAmt <= 0) return res.status(400).json({ error: 'Total amount must be greater than zero.' });

        const paidAmt = Math.min(totalAmt, Math.max(0, Number(amount_paid) || 0));
        const payStatus = paidAmt >= totalAmt - 0.01 ? 'paid' : paidAmt > 0 ? 'partial' : 'unpaid';

        const { data: supplier, error: suppErr } = await supabase
          .from('suppliers')
          .select('*')
          .eq('id', supplier_id)
          .eq('shop_id', shopId)
          .single();

        if (suppErr || !supplier) return res.status(404).json({ error: 'Supplier not found.' });

        const { data: purchase, error: pErr } = await supabase
          .from('supplier_purchases')
          .insert({
            shop_id: shopId,
            supplier_id: supplier.id,
            supplier_name: supplier.name,
            bill_number: bill_number.trim().toUpperCase(),
            items_summary: items_summary.trim(),
            total_amount: Math.round(totalAmt * 100) / 100,
            amount_paid: Math.round(paidAmt * 100) / 100,
            payment_status: payStatus,
            purchase_date: new Date().toISOString(),
            notes: notes.trim(),
          })
          .select()
          .single();

        if (pErr) throw pErr;

        const due = Math.max(0, totalAmt - paidAmt);
        await supabase
          .from('suppliers')
          .update({
            total_purchased: Math.round((Number(supplier.total_purchased || 0) + totalAmt) * 100) / 100,
            outstanding_payable: Math.round((Number(supplier.outstanding_payable || 0) + due) * 100) / 100,
          })
          .eq('id', supplier.id);

        if (paidAmt > 0) {
          await supabase.from('supplier_payments').insert({
            shop_id: shopId,
            supplier_id: supplier.id,
            supplier_name: supplier.name,
            amount: Math.round(paidAmt * 100) / 100,
            payment_method: 'NEFT/RTGS',
            reference_no: bill_number.trim().toUpperCase(),
            notes: `Initial payment for bill ${bill_number.trim().toUpperCase()}`,
            payment_date: new Date().toISOString(),
          });
        }

        // Optional instant inventory restock
        if (restock_product_id && Number(restock_qty) > 0) {
          const { data: prod } = await supabase
            .from('products')
            .select('id, name, sku, stock_quantity')
            .eq('id', restock_product_id)
            .eq('shop_id', shopId)
            .maybeSingle();
          if (prod) {
            const addQty = parseInt(restock_qty, 10) || 0;
            const prevQty = Number(prod.stock_quantity || 0);
            const nextQty = prevQty + addQty;
            await supabase
              .from('products')
              .update({
                stock_quantity: nextQty,
                updated_at: new Date().toISOString(),
              })
              .eq('id', prod.id);

            if (addQty > 0) {
              await recordStockMovement({
                shopId,
                product: prod,
                movementType: 'purchase',
                quantityChange: addQty,
                previousStock: prevQty,
                newStock: nextQty,
                reason: 'Supplier purchase restock',
                referenceType: 'purchase',
                referenceId: purchase.id,
                referenceNumber: purchase.bill_number,
                notes: `Restocked from ${supplier.name}`,
                user,
                idempotencyKey: `supplier-purchase-${purchase.id}-${prod.id}`,
              });
            }
          }
        }

        return res.status(201).json(purchase);
      }

      if (action === 'payment') {
        const { supplier_id, amount, payment_method = 'NEFT/RTGS', reference_no = '', notes = '' } = req.body || {};
        if (!supplier_id) return res.status(400).json({ error: 'Supplier is required.' });
        const payAmt = Number(amount);
        if (!payAmt || payAmt <= 0) return res.status(400).json({ error: 'Payment amount must be greater than zero.' });

        const { data: supplier, error: suppErr } = await supabase
          .from('suppliers')
          .select('*')
          .eq('id', supplier_id)
          .eq('shop_id', shopId)
          .single();

        if (suppErr || !supplier) return res.status(404).json({ error: 'Supplier not found.' });

        const { data: payment, error: payErr } = await supabase
          .from('supplier_payments')
          .insert({
            shop_id: shopId,
            supplier_id: supplier.id,
            supplier_name: supplier.name,
            amount: Math.round(payAmt * 100) / 100,
            payment_method,
            reference_no: reference_no.trim(),
            notes: notes.trim() || 'Supplier settlement payment',
            payment_date: new Date().toISOString(),
          })
          .select()
          .single();

        if (payErr) throw payErr;

        const newPayable = Math.max(0, Math.round((Number(supplier.outstanding_payable || 0) - payAmt) * 100) / 100);
        await supabase.from('suppliers').update({ outstanding_payable: newPayable }).eq('id', supplier.id);

        return res.status(201).json({ payment, outstanding_payable: newPayable });
      }

      // Create new supplier
      const {
        name,
        contact_person = '',
        phone,
        email = '',
        address = '',
        gstin = '',
        category = 'General Wholesale',
        outstanding_payable = 0,
      } = req.body || {};

      if (!name?.trim()) return res.status(400).json({ error: 'Supplier name is required.' });
      if (!phone?.trim()) return res.status(400).json({ error: 'Phone number is required.' });

      const { data, error } = await supabase
        .from('suppliers')
        .insert({
          shop_id: shopId,
          name: name.trim(),
          contact_person: contact_person.trim(),
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          gstin: gstin.trim().toUpperCase(),
          category: category.trim(),
          outstanding_payable: Math.max(0, Number(outstanding_payable) || 0),
          total_purchased: 0,
        })
        .select()
        .single();

      if (error) throw error;
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const { id, name, contact_person = '', phone, email = '', address = '', gstin = '', category = '' } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Supplier ID is required.' });
      if (!name?.trim()) return res.status(400).json({ error: 'Supplier name is required.' });
      if (!phone?.trim()) return res.status(400).json({ error: 'Phone number is required.' });

      const { data, error } = await supabase
        .from('suppliers')
        .update({
          name: name.trim(),
          contact_person: contact_person.trim(),
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          gstin: gstin.trim().toUpperCase(),
          category: category.trim(),
        })
        .eq('id', id)
        .eq('shop_id', shopId)
        .select()
        .single();

      if (error) throw error;
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id || req.query.id;
      if (!id) return res.status(400).json({ error: 'Supplier ID is required.' });

      await supabase.from('supplier_payments').delete().eq('supplier_id', id).eq('shop_id', shopId);
      await supabase.from('supplier_purchases').delete().eq('supplier_id', id).eq('shop_id', shopId);
      const { error } = await supabase.from('suppliers').delete().eq('id', id).eq('shop_id', shopId);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Suppliers API error:', err);
    return res.status(500).json({ error: err.message || 'Supplier operation failed' });
  }
}
