import supabase from './db-client.js';
import { setCors, resolveShopContext } from './_auth.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const ctx = await resolveShopContext(req, res);
  if (!ctx) return;
  const { shopId, shop } = ctx;

  try {
    if (req.method === 'GET') {
      const { data: staff, error } = await supabase
        .from('staff_members')
        .select('*')
        .eq('shop_id', shopId)
        .order('id', { ascending: true });

      if (error) throw error;
      return res.status(200).json({ shop, staff: staff || [] });
    }

    if (req.method === 'PUT') {
      const {
        name,
        tagline = '',
        address = '',
        city = '',
        state = '',
        pincode = '',
        phone = '',
        email = '',
        gstin = '',
        invoice_prefix = 'INV',
        invoice_footer = '',
        terms_and_conditions = '',
        show_gst_breakdown = true,
        upi_id = '',
      } = req.body || {};

      if (!name?.trim()) return res.status(400).json({ error: 'Shop name is required.' });
      const cleanGstin = gstin.trim().toUpperCase();
      if (cleanGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)) {
        return res.status(400).json({ error: 'Invalid GSTIN format (e.g., 29AABCG8421K1Z4).' });
      }

      const { data: updated, error } = await supabase
        .from('shops')
        .update({
          name: name.trim(),
          tagline: tagline.trim(),
          address: address.trim(),
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
          phone: phone.trim(),
          email: email.trim(),
          gstin: cleanGstin,
          invoice_prefix: (invoice_prefix.trim() || 'INV').toUpperCase().slice(0, 8),
          invoice_footer: invoice_footer.trim(),
          terms_and_conditions: terms_and_conditions.trim(),
          show_gst_breakdown: Boolean(show_gst_breakdown),
          upi_id: upi_id.trim(),
        })
        .eq('id', shopId)
        .select()
        .single();

      if (error) throw error;
      return res.status(200).json({ shop: updated });
    }

    if (req.method === 'POST') {
      const { name, email, phone = '', role = 'Cashier' } = req.body || {};
      if (!name?.trim()) return res.status(400).json({ error: 'Staff name is required.' });
      if (!email?.trim()) return res.status(400).json({ error: 'Staff email is required.' });

      const { data, error } = await supabase
        .from('staff_members')
        .insert({
          shop_id: shopId,
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          role,
          status: 'active',
        })
        .select()
        .single();

      if (error) throw error;
      return res.status(201).json(data);
    }

    if (req.method === 'PATCH') {
      const { id, role, status, name, phone } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Staff member ID is required.' });

      const updates = {};
      if (role !== undefined) updates.role = role;
      if (status !== undefined) updates.status = status;
      if (name !== undefined) updates.name = name.trim();
      if (phone !== undefined) updates.phone = phone.trim();

      const { data, error } = await supabase
        .from('staff_members')
        .update(updates)
        .eq('id', id)
        .eq('shop_id', shopId)
        .select()
        .single();

      if (error) throw error;
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id || req.query.id;
      if (!id) return res.status(400).json({ error: 'Staff member ID is required.' });

      const { error } = await supabase
        .from('staff_members')
        .delete()
        .eq('id', id)
        .eq('shop_id', shopId);

      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Settings API error:', err);
    return res.status(500).json({ error: err.message || 'Settings operation failed' });
  }
}
