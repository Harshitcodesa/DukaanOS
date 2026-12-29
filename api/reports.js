import supabase from './db-client.js';
import { setCors, resolveShopContext } from './_auth.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const ctx = await resolveShopContext(req, res);
  if (!ctx) return;
  const { shopId } = ctx;

  try {
    const fromDate = req.query.from ? new Date(`${req.query.from}T00:00:00.000Z`) : null;
    const toDate = req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : null;

    const [ordersRes, productsRes] = await Promise.all([
      supabase.from('orders').select('*').eq('shop_id', shopId).order('created_at', { ascending: false }),
      supabase.from('products').select('*').eq('shop_id', shopId).order('name', { ascending: true }),
    ]);

    if (ordersRes.error) throw ordersRes.error;
    if (productsRes.error) throw productsRes.error;

    const allOrders = ordersRes.data || [];
    const products = productsRes.data || [];

    const filteredOrders = allOrders.filter((o) => {
      if (o.status === 'cancelled' || o.status === 'returned') return false;
      const d = new Date(o.created_at);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });

    let grossRevenue = 0;
    let netTaxableSales = 0;
    let totalTaxCollected = 0;
    let totalDiscounts = 0;
    let totalCOGS = 0;

    const paymentBreakdown = {};
    const productStatsMap = new Map();
    const gstSlabsMap = new Map();

    for (const order of filteredOrders) {
      grossRevenue += Number(order.grand_total || 0);
      totalTaxCollected += Number(order.tax_amount || 0);
      totalDiscounts += Number(order.discount_amount || 0);

      const pm = order.payment_method || 'Cash';
      if (!paymentBreakdown[pm]) paymentBreakdown[pm] = { method: pm, count: 0, amount: 0 };
      paymentBreakdown[pm].count += 1;
      paymentBreakdown[pm].amount += Number(order.grand_total || 0);

      const items = Array.isArray(order.items_json) ? order.items_json : [];
      for (const item of items) {
        const qty = Number(item.qty || 0);
        const taxable = Number(item.taxable_amount || 0);
        const tax = Number(item.tax_amount || 0);
        const lineTotal = Number(item.line_total || taxable + tax);
        const cost = Number(item.purchase_price || 0) * qty;

        netTaxableSales += taxable;
        totalCOGS += cost;

        // Product performance aggregation
        const key = item.sku || String(item.product_id);
        if (!productStatsMap.has(key)) {
          productStatsMap.set(key, {
            product_id: item.product_id,
            name: item.name,
            sku: item.sku,
            units_sold: 0,
            taxable_revenue: 0,
            total_revenue: 0,
            estimated_cost: 0,
            estimated_profit: 0,
          });
        }
        const ps = productStatsMap.get(key);
        ps.units_sold += qty;
        ps.taxable_revenue += taxable;
        ps.total_revenue += lineTotal;
        ps.estimated_cost += cost;
        ps.estimated_profit += taxable - cost;

        // GST Slab summary
        const rate = Number(item.gst_rate || 0);
        if (!gstSlabsMap.has(rate)) {
          gstSlabsMap.set(rate, { rate, taxable_value: 0, cgst: 0, sgst: 0, total_tax: 0 });
        }
        const slab = gstSlabsMap.get(rate);
        slab.taxable_value += taxable;
        slab.cgst += tax / 2;
        slab.sgst += tax / 2;
        slab.total_tax += tax;
      }
    }

    const estimatedGrossProfit = netTaxableSales - totalCOGS;
    const grossMarginPct = netTaxableSales > 0 ? (estimatedGrossProfit / netTaxableSales) * 100 : 0;
    const averageOrderValue = filteredOrders.length > 0 ? grossRevenue / filteredOrders.length : 0;

    // Inventory valuation (selling_price stores MRP incl. GST; potential profit uses taxable base excl. GST)
    const inventoryItems = products.map((p) => {
      const qty = Math.max(0, Number(p.stock_quantity || 0));
      const gstRate = Number(p.gst_rate || 0);
      const mrp = Number(p.selling_price || 0);
      const baseExclGst = mrp / (1 + gstRate / 100);
      const costVal = qty * Number(p.purchase_price || 0);
      const retailVal = qty * mrp;
      const taxableRetailVal = qty * baseExclGst;
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        category: p.category,
        stock_quantity: qty,
        unit: p.unit || 'pcs',
        purchase_price: Number(p.purchase_price || 0),
        selling_price: mrp,
        gst_rate: gstRate,
        cost_value: Math.round(costVal * 100) / 100,
        retail_value: Math.round(retailVal * 100) / 100,
        potential_profit: Math.round((taxableRetailVal - costVal) * 100) / 100,
      };
    });

    const inventorySummary = {
      totalSkus: products.length,
      totalUnits: inventoryItems.reduce((s, i) => s + i.stock_quantity, 0),
      totalCostValue: Math.round(inventoryItems.reduce((s, i) => s + i.cost_value, 0) * 100) / 100,
      totalRetailValue: Math.round(inventoryItems.reduce((s, i) => s + i.retail_value, 0) * 100) / 100,
      potentialProfit: Math.round(inventoryItems.reduce((s, i) => s + i.potential_profit, 0) * 100) / 100,
      lowStockCount: products.filter((p) => Number(p.stock_quantity) <= Number(p.low_stock_threshold ?? 10)).length,
    };

    const productPerformance = [...productStatsMap.values()]
      .map((p) => ({
        ...p,
        taxable_revenue: Math.round(p.taxable_revenue * 100) / 100,
        total_revenue: Math.round(p.total_revenue * 100) / 100,
        estimated_cost: Math.round(p.estimated_cost * 100) / 100,
        estimated_profit: Math.round(p.estimated_profit * 100) / 100,
      }))
      .sort((a, b) => b.total_revenue - a.total_revenue);

    const gstSummary = [...gstSlabsMap.values()]
      .map((g) => ({
        rate: g.rate,
        taxable_value: Math.round(g.taxable_value * 100) / 100,
        cgst: Math.round(g.cgst * 100) / 100,
        sgst: Math.round(g.sgst * 100) / 100,
        total_tax: Math.round(g.total_tax * 100) / 100,
      }))
      .sort((a, b) => a.rate - b.rate);

    const salesLedger = filteredOrders.map((o) => ({
      id: o.id,
      invoice_number: o.invoice_number,
      date: o.created_at,
      customer_name: o.customer_name,
      payment_method: o.payment_method,
      payment_status: o.payment_status,
      subtotal: Number(o.subtotal || 0),
      discount_amount: Number(o.discount_amount || 0),
      tax_amount: Number(o.tax_amount || 0),
      grand_total: Number(o.grand_total || 0),
    }));

    return res.status(200).json({
      summary: {
        grossRevenue: Math.round(grossRevenue * 100) / 100,
        netTaxableSales: Math.round(netTaxableSales * 100) / 100,
        totalTaxCollected: Math.round(totalTaxCollected * 100) / 100,
        totalDiscounts: Math.round(totalDiscounts * 100) / 100,
        totalCOGS: Math.round(totalCOGS * 100) / 100,
        estimatedGrossProfit: Math.round(estimatedGrossProfit * 100) / 100,
        grossMarginPct: Math.round(grossMarginPct * 10) / 10,
        ordersCount: filteredOrders.length,
        averageOrderValue: Math.round(averageOrderValue * 100) / 100,
      },
      paymentBreakdown: Object.values(paymentBreakdown).sort((a, b) => b.amount - a.amount),
      productPerformance,
      gstSummary,
      inventorySummary,
      inventoryItems,
      salesLedger,
    });
  } catch (err) {
    console.error('Reports API error:', err);
    return res.status(500).json({ error: err.message || 'Failed to generate reports' });
  }
}
