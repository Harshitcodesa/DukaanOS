import supabase from './db-client.js';
import { setCors, resolveShopContext } from './_auth.js';

function normalizeIndianPhone(raw) {
  if (!raw) return '';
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
  const { shopId } = ctx;

  try {
    if (req.method === 'GET') {
      if (req.query.id) {
        const custId = Number(req.query.id);
        const [custRes, ordersRes, paymentsRes] = await Promise.all([
          supabase.from('customers').select('*').eq('id', custId).eq('shop_id', shopId).single(),
          supabase.from('orders').select('*').eq('customer_id', custId).eq('shop_id', shopId).order('created_at', { ascending: false }),
          supabase.from('customer_payments').select('*').eq('customer_id', custId).eq('shop_id', shopId).order('payment_date', { ascending: false }),
        ]);
        if (custRes.error) throw custRes.error;
        return res.status(200).json({
          customer: custRes.data,
          orders: ordersRes.data || [],
          payments: paymentsRes.data || [],
        });
      }

      const search = (req.query.search || '').trim().toLowerCase();
      const filter = req.query.filter || 'all';

      const { data: allCustomers, error } = await supabase
        .from('customers')
        .select('*')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      let items = allCustomers || [];

      if (search) {
        items = items.filter(
          (c) =>
            (c.name || '').toLowerCase().includes(search) ||
            (c.phone || '').toLowerCase().includes(search) ||
            (c.address || '').toLowerCase().includes(search)
        );
      }
      if (filter === 'dues') {
        items = items.filter((c) => Number(c.outstanding_balance || 0) > 0);
      }

      const summary = {
        totalCustomers: (allCustomers || []).length,
        totalOutstanding: (allCustomers || []).reduce((s, c) => s + Math.max(0, Number(c.outstanding_balance || 0)), 0),
        totalSpent: (allCustomers || []).reduce((s, c) => s + Number(c.total_spent || 0), 0),
        customersWithDues: (allCustomers || []).filter((c) => Number(c.outstanding_balance || 0) > 0).length,
      };

      return res.status(200).json({ items, summary });
    }

    if (req.method === 'POST') {
      if (req.query.action === 'payment') {
        const { customer_id, amount, payment_method = 'UPI', reference_no = '', notes = '' } = req.body || {};
        if (!customer_id) return res.status(400).json({ error: 'Customer is required.' });
        const payAmt = Number(amount);
        if (!payAmt || payAmt <= 0) return res.status(400).json({ error: 'Payment amount must be greater than zero.' });

        const { data: cust, error: custErr } = await supabase
          .from('customers')
          .select('*')
          .eq('id', customer_id)
          .eq('shop_id', shopId)
          .single();

        if (custErr || !cust) return res.status(404).json({ error: 'Customer not found.' });

        const { data: payment, error: payErr } = await supabase
          .from('customer_payments')
          .insert({
            shop_id: shopId,
            customer_id: cust.id,
            amount: Math.round(payAmt * 100) / 100,
            payment_method,
            reference_no: reference_no.trim(),
            notes: notes.trim() || 'Account payment received',
            payment_date: new Date().toISOString(),
          })
          .select()
          .single();

        if (payErr) throw payErr;

        const newBalance = Math.max(0, Math.round((Number(cust.outstanding_balance || 0) - payAmt) * 100) / 100);
        await supabase.from('customers').update({ outstanding_balance: newBalance }).eq('id', cust.id);

        return res.status(201).json({ payment, outstanding_balance: newBalance });
      }

      const { name, phone, email = '', address = '', gstin = '', outstanding_balance = 0 } = req.body || {};
      if (!name?.trim()) return res.status(400).json({ error: 'Customer name is required.' });
      if (!phone?.trim()) return res.status(400).json({ error: 'Phone number is required.' });
      const normalizedPhone = normalizeIndianPhone(phone);
      if (!normalizedPhone) {
        return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).' });
      }

      const { data, error } = await supabase
        .from('customers')
        .insert({
          shop_id: shopId,
          name: name.trim(),
          phone: normalizedPhone,
          email: email.trim(),
          address: address.trim(),
          gstin: gstin.trim().toUpperCase(),
          outstanding_balance: Math.max(0, Number(outstanding_balance) || 0),
          total_spent: 0,
        })
        .select()
        .single();

      if (error) throw error;
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const { id, name, phone, email = '', address = '', gstin = '' } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Customer ID is required.' });
      if (!name?.trim()) return res.status(400).json({ error: 'Customer name is required.' });
      if (!phone?.trim()) return res.status(400).json({ error: 'Phone number is required.' });
      const normalizedPhone = normalizeIndianPhone(phone);
      if (!normalizedPhone) {
        return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).' });
      }

      const { data, error } = await supabase
        .from('customers')
        .update({
          name: name.trim(),
          phone: normalizedPhone,
          email: email.trim(),
          address: address.trim(),
          gstin: gstin.trim().toUpperCase(),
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
      if (!id) return res.status(400).json({ error: 'Customer ID is required.' });

      await supabase.from('customer_payments').delete().eq('customer_id', id).eq('shop_id', shopId);
      const { error } = await supabase.from('customers').delete().eq('id', id).eq('shop_id', shopId);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Customers API error:', err);
    return res.status(500).json({ error: err.message || 'Customer operation failed' });
  }
}
