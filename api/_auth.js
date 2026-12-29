import supabase from './db-client.js';

export function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

export async function resolveShopContext(req, res) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return null;
  }

  const user = userData.user;
  const email = (user.email || '').toLowerCase();

  // 1. Check if user owns a shop by owner_user_id
  let { data: shop } = await supabase
    .from('shops')
    .select('*')
    .eq('owner_user_id', user.id)
    .maybeSingle();

  // 2. Check if shop was pre-seeded for this email (e.g., demo@dukaanos.in)
  if (!shop && email) {
    const { data: emailShop } = await supabase
      .from('shops')
      .select('*')
      .eq('owner_email', email)
      .maybeSingle();

    if (emailShop) {
      const { data: updated } = await supabase
        .from('shops')
        .update({ owner_user_id: user.id })
        .eq('id', emailShop.id)
        .select()
        .single();
      shop = updated || emailShop;
    }
  }

  // 3. Check if user is an active staff member of an existing shop
  if (!shop && email) {
    const { data: staffRow } = await supabase
      .from('staff_members')
      .select('shop_id, role')
      .eq('email', email)
      .eq('status', 'active')
      .maybeSingle();

    if (staffRow?.shop_id) {
      const { data: staffShop } = await supabase
        .from('shops')
        .select('*')
        .eq('id', staffRow.shop_id)
        .maybeSingle();
      if (staffShop) shop = staffShop;
    }
  }

  // 4. First-time user: provision a dedicated shop account
  if (!shop) {
    const defaultName =
      user.user_metadata?.shop_name ||
      (user.user_metadata?.full_name ? `${user.user_metadata.full_name}'s Store` : 'My Retail Store');

    const { data: newShop, error: createErr } = await supabase
      .from('shops')
      .insert({
        owner_user_id: user.id,
        owner_email: email,
        name: defaultName,
        tagline: 'Quality Retail & Essentials',
        address: '',
        city: '',
        state: 'Karnataka',
        pincode: '',
        phone: user.user_metadata?.phone || '',
        email,
        gstin: '',
        invoice_prefix: 'INV',
        invoice_footer: 'Thank you for shopping with us! Visit again.',
        terms_and_conditions: '1. Goods once sold will not be taken back or exchanged without original invoice.\n2. Subject to local jurisdiction.',
        show_gst_breakdown: true,
        upi_id: '',
      })
      .select()
      .single();

    if (createErr) {
      res.status(500).json({ error: `Failed to initialize shop account: ${createErr.message}` });
      return null;
    }

    await supabase.from('staff_members').insert({
      shop_id: newShop.id,
      name: user.user_metadata?.full_name || email.split('@')[0] || 'Store Owner',
      email,
      phone: user.user_metadata?.phone || '',
      role: 'Owner',
      status: 'active',
    });

    shop = newShop;
  }

  return { user, shop, shopId: shop.id };
}
