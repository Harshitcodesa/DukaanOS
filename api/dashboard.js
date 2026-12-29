import supabase from './db-client.js';
import { setCors, resolveShopContext } from './_auth.js';

function toISTDateKey(dateInput) {
  const d = new Date(dateInput);
  // Shift to IST (+5:30)
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const ctx = await resolveShopContext(req, res);
  if (!ctx) return;

  try {
    const period = req.query.period || 'daily'; // daily | weekly | monthly
    const { shopId } = ctx;

    const [ordersRes, productsRes, customersRes, custPayRes, suppPayRes] = await Promise.all([
      supabase.from('orders').select('*').eq('shop_id', shopId).order('created_at', { ascending: false }),
      supabase.from('products').select('*').eq('shop_id', shopId).order('stock_quantity', { ascending: true }),
      supabase.from('customers').select('id, name, phone, outstanding_balance').eq('shop_id', shopId),
      supabase.from('customer_payments').select('*').eq('shop_id', shopId).order('payment_date', { ascending: false }).limit(8),
      supabase.from('supplier_payments').select('*').eq('shop_id', shopId).order('payment_date', { ascending: false }).limit(8),
    ]);

    if (ordersRes.error) throw ordersRes.error;
    if (productsRes.error) throw productsRes.error;
    if (customersRes.error) throw customersRes.error;

    const orders = ordersRes.data || [];
    const products = productsRes.data || [];
    const customers = customersRes.data || [];
    const custPayments = custPayRes.data || [];
    const suppPayments = suppPayRes.data || [];

    const todayKey = toISTDateKey(new Date());
    const activeOrders = orders.filter((o) => o.status !== 'cancelled' && o.status !== 'returned');

    const todaysOrders = activeOrders.filter((o) => toISTDateKey(o.created_at) === todayKey);
    const todaysSales = todaysOrders.reduce((sum, o) => sum + Number(o.grand_total || 0), 0);
    const totalSales = activeOrders.reduce((sum, o) => sum + Number(o.grand_total || 0), 0);
    const totalOrders = orders.length;
    const completedOrdersCount = orders.filter((o) => o.status === 'completed').length;
    const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;

    const outstandingPayments = customers.reduce((sum, c) => sum + Math.max(0, Number(c.outstanding_balance || 0)), 0);
    const customersWithDues = customers.filter((c) => Number(c.outstanding_balance || 0) > 0).length;

    const lowStockProducts = products.filter(
      (p) => Number(p.stock_quantity) <= Number(p.low_stock_threshold ?? 10)
    );

    // Build sales chart series
    const chartData = [];
    const now = new Date();

    if (period === 'daily') {
      const map = new Map();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 86400000);
        const key = toISTDateKey(d);
        const label = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(d);
        map.set(key, { key, label, sales: 0, orders: 0 });
      }
      for (const o of activeOrders) {
        const key = toISTDateKey(o.created_at);
        if (map.has(key)) {
          const entry = map.get(key);
          entry.sales += Number(o.grand_total || 0);
          entry.orders += 1;
        }
      }
      chartData.push(...map.values());
    } else if (period === 'weekly') {
      for (let w = 7; w >= 0; w--) {
        const end = new Date(now.getTime() - w * 7 * 86400000);
        const start = new Date(end.getTime() - 6 * 86400000);
        const startKey = toISTDateKey(start);
        const endKey = toISTDateKey(end);
        const label = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(start);
        let sales = 0;
        let count = 0;
        for (const o of activeOrders) {
          const k = toISTDateKey(o.created_at);
          if (k >= startKey && k <= endKey) {
            sales += Number(o.grand_total || 0);
            count += 1;
          }
        }
        chartData.push({ key: startKey, label: `Wk ${label}`, sales: Math.round(sales * 100) / 100, orders: count });
      }
    } else {
      // monthly - last 6 months
      for (let m = 5; m >= 0; m--) {
        const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(d);
        let sales = 0;
        let count = 0;
        for (const o of activeOrders) {
          const k = toISTDateKey(o.created_at).slice(0, 7);
          if (k === ym) {
            sales += Number(o.grand_total || 0);
            count += 1;
          }
        }
        chartData.push({ key: ym, label, sales: Math.round(sales * 100) / 100, orders: count });
      }
    }

    // Build unified activity feed
    const activities = [];
    for (const o of orders.slice(0, 8)) {
      activities.push({
        id: `ord-${o.id}`,
        type: 'order',
        title: `Invoice ${o.invoice_number} — ${o.customer_name}`,
        subtitle: `${o.payment_method} • ${o.status.toUpperCase()}`,
        amount: Number(o.grand_total || 0),
        timestamp: o.created_at,
      });
    }
    const custMap = new Map(customers.map((c) => [c.id, c.name]));
    for (const p of custPayments) {
      activities.push({
        id: `cpay-${p.id}`,
        type: 'customer_payment',
        title: `Payment received from ${custMap.get(p.customer_id) || 'Customer'}`,
        subtitle: `${p.payment_method}${p.reference_no ? ` • Ref: ${p.reference_no}` : ''}`,
        amount: Number(p.amount || 0),
        timestamp: p.payment_date,
      });
    }
    for (const sp of suppPayments) {
      activities.push({
        id: `spay-${sp.id}`,
        type: 'supplier_payment',
        title: `Paid supplier ${sp.supplier_name || 'Supplier'}`,
        subtitle: `${sp.payment_method}${sp.reference_no ? ` • Ref: ${sp.reference_no}` : ''}`,
        amount: -Number(sp.amount || 0),
        timestamp: sp.payment_date,
      });
    }

    activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return res.status(200).json({
      kpis: {
        todaysSales: Math.round(todaysSales * 100) / 100,
        todaysOrdersCount: todaysOrders.length,
        totalSales: Math.round(totalSales * 100) / 100,
        totalOrders,
        completedOrdersCount,
        pendingOrdersCount,
        outstandingPayments: Math.round(outstandingPayments * 100) / 100,
        customersWithDues,
        lowStockCount: lowStockProducts.length,
        totalProducts: products.length,
      },
      chartData,
      lowStockProducts: lowStockProducts.slice(0, 8),
      recentTransactions: orders.slice(0, 8),
      recentActivity: activities.slice(0, 10),
    });
  } catch (err) {
    console.error('Dashboard API error:', err);
    return res.status(500).json({ error: err.message || 'Failed to load dashboard data' });
  }
}
