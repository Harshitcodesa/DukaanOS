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
      const category = (req.query.category || '').trim();
      const stockStatus = (req.query.stockStatus || '').trim();
      const sortBy = req.query.sortBy || 'created_at';
      const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';
      const page = Math.max(1, parseInt(req.query.page || '1', 10));
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '50', 10)));

      const { data: allProducts, error } = await supabase
        .from('products')
        .select('*')
        .eq('shop_id', shopId)
        .order('id', { ascending: false });

      if (error) throw error;

      const products = allProducts || [];
      const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort();

      let filtered = products;
      if (search) {
        filtered = filtered.filter(
          (p) =>
            (p.name || '').toLowerCase().includes(search) ||
            (p.sku || '').toLowerCase().includes(search) ||
            (p.barcode || '').toLowerCase().includes(search) ||
            (p.category || '').toLowerCase().includes(search)
        );
      }
      if (category && category !== 'all') {
        filtered = filtered.filter((p) => p.category === category);
      }
      if (stockStatus === 'low') {
        filtered = filtered.filter(
          (p) => Number(p.stock_quantity) > 0 && Number(p.stock_quantity) <= Number(p.low_stock_threshold ?? 10)
        );
      } else if (stockStatus === 'out') {
        filtered = filtered.filter((p) => Number(p.stock_quantity) <= 0);
      } else if (stockStatus === 'in') {
        filtered = filtered.filter(
          (p) => Number(p.stock_quantity) > Number(p.low_stock_threshold ?? 10)
        );
      } else if (stockStatus === 'alert') {
        filtered = filtered.filter(
          (p) => Number(p.stock_quantity) <= Number(p.low_stock_threshold ?? 10)
        );
      }

      const validSorts = ['name', 'sku', 'category', 'purchase_price', 'selling_price', 'gst_rate', 'stock_quantity', 'created_at'];
      const field = validSorts.includes(sortBy) ? sortBy : 'created_at';
      filtered.sort((a, b) => {
        let va = a[field];
        let vb = b[field];
        if (['purchase_price', 'selling_price', 'gst_rate', 'stock_quantity'].includes(field)) {
          va = Number(va || 0);
          vb = Number(vb || 0);
        } else {
          va = String(va || '').toLowerCase();
          vb = String(vb || '').toLowerCase();
        }
        if (va < vb) return sortDir === 'asc' ? -1 : 1;
        if (va > vb) return sortDir === 'asc' ? 1 : -1;
        return 0;
      });

      const total = filtered.length;
      const start = (page - 1) * limit;
      const items = filtered.slice(start, start + limit);

      const summary = {
        totalProducts: products.length,
        lowStockCount: products.filter(
          (p) => Number(p.stock_quantity) > 0 && Number(p.stock_quantity) <= Number(p.low_stock_threshold ?? 10)
        ).length,
        outOfStockCount: products.filter((p) => Number(p.stock_quantity) <= 0).length,
        inventoryCostValue: products.reduce(
          (sum, p) => sum + Number(p.purchase_price || 0) * Math.max(0, Number(p.stock_quantity || 0)),
          0
        ),
      };

      return res.status(200).json({
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        categories,
        summary,
      });
    }

    if (req.method === 'POST') {
      const {
        name,
        sku,
        barcode = '',
        hsn_code = '',
        category,
        unit = 'pcs',
        purchase_price,
        selling_price,
        gst_rate = 0,
        stock_quantity = 0,
        low_stock_threshold = 10,
      } = req.body || {};

      if (!name?.trim()) return res.status(400).json({ error: 'Product name is required.' });
      if (!sku?.trim()) return res.status(400).json({ error: 'SKU code is required.' });
      if (!category?.trim()) return res.status(400).json({ error: 'Category is required.' });
      if (Number(purchase_price) < 0 || Number(selling_price) < 0) {
        return res.status(400).json({ error: 'Prices must be zero or positive.' });
      }
      if (Number(stock_quantity) < 0) {
        return res.status(400).json({ error: 'Stock quantity cannot be negative.' });
      }

      const { data: existingSku } = await supabase
        .from('products')
        .select('id')
        .eq('shop_id', shopId)
        .eq('sku', sku.trim().toUpperCase())
        .maybeSingle();

      if (existingSku) {
        return res.status(400).json({ error: `A product with SKU "${sku.trim().toUpperCase()}" already exists.` });
      }

      if (barcode && barcode.trim()) {
        const { data: existingBarcode } = await supabase
          .from('products')
          .select('id, name')
          .eq('shop_id', shopId)
          .eq('barcode', barcode.trim())
          .maybeSingle();

        if (existingBarcode) {
          return res.status(400).json({
            error: `Barcode "${barcode.trim()}" is already assigned to "${existingBarcode.name}".`,
          });
        }
      }

      const { data, error } = await supabase
        .from('products')
        .insert({
          shop_id: shopId,
          name: name.trim(),
          sku: sku.trim().toUpperCase(),
          barcode: barcode.trim(),
          hsn_code: hsn_code.trim(),
          category: category.trim(),
          unit: unit.trim() || 'pcs',
          purchase_price: Number(purchase_price) || 0,
          selling_price: Number(selling_price) || 0,
          gst_rate: Number(gst_rate) || 0,
          stock_quantity: Math.max(0, parseInt(stock_quantity, 10) || 0),
          low_stock_threshold: Math.max(0, parseInt(low_stock_threshold, 10) || 10),
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) throw error;

      if (Number(data.stock_quantity || 0) > 0) {
        await recordStockMovement({
          shopId,
          product: data,
          movementType: 'purchase',
          quantityChange: Number(data.stock_quantity),
          previousStock: 0,
          newStock: Number(data.stock_quantity),
          reason: 'New stock received',
          referenceType: 'initial',
          referenceId: data.id,
          referenceNumber: data.sku,
          notes: 'Opening stock recorded when product was created',
          user,
          idempotencyKey: `product-create-${data.id}`,
        });
      }

      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const {
        id,
        name,
        sku,
        barcode = '',
        hsn_code = '',
        category,
        unit = 'pcs',
        purchase_price,
        selling_price,
        gst_rate = 0,
        stock_quantity = 0,
        low_stock_threshold = 10,
      } = req.body || {};

      if (!id) return res.status(400).json({ error: 'Product ID is required.' });
      if (!name?.trim()) return res.status(400).json({ error: 'Product name is required.' });
      if (!sku?.trim()) return res.status(400).json({ error: 'SKU code is required.' });
      if (!category?.trim()) return res.status(400).json({ error: 'Category is required.' });
      if (Number(purchase_price) < 0 || Number(selling_price) < 0) {
        return res.status(400).json({ error: 'Prices must be zero or positive.' });
      }
      if (Number(stock_quantity) < 0) {
        return res.status(400).json({ error: 'Stock quantity cannot be negative.' });
      }

      const { data: existingSku } = await supabase
        .from('products')
        .select('id')
        .eq('shop_id', shopId)
        .eq('sku', sku.trim().toUpperCase())
        .neq('id', id)
        .maybeSingle();

      if (existingSku) {
        return res.status(400).json({ error: `Another product already uses SKU "${sku.trim().toUpperCase()}".` });
      }

      if (barcode && barcode.trim()) {
        const { data: existingBarcode } = await supabase
          .from('products')
          .select('id, name')
          .eq('shop_id', shopId)
          .eq('barcode', barcode.trim())
          .neq('id', id)
          .maybeSingle();

        if (existingBarcode) {
          return res.status(400).json({
            error: `Another product ("${existingBarcode.name}") already uses barcode "${barcode.trim()}".`,
          });
        }
      }

      const { data: prevProduct } = await supabase
        .from('products')
        .select('id, name, sku, stock_quantity')
        .eq('id', id)
        .eq('shop_id', shopId)
        .maybeSingle();

      const nextStockQty = Math.max(0, parseInt(stock_quantity, 10) || 0);

      const { data, error } = await supabase
        .from('products')
        .update({
          name: name.trim(),
          sku: sku.trim().toUpperCase(),
          barcode: barcode.trim(),
          hsn_code: hsn_code.trim(),
          category: category.trim(),
          unit: unit.trim() || 'pcs',
          purchase_price: Number(purchase_price) || 0,
          selling_price: Number(selling_price) || 0,
          gst_rate: Number(gst_rate) || 0,
          stock_quantity: nextStockQty,
          low_stock_threshold: Math.max(0, parseInt(low_stock_threshold, 10) || 10),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('shop_id', shopId)
        .select()
        .single();

      if (error) throw error;

      if (prevProduct && Number(prevProduct.stock_quantity || 0) !== nextStockQty) {
        const prevQty = Number(prevProduct.stock_quantity || 0);
        await recordStockMovement({
          shopId,
          product: data,
          movementType: 'manual_adjustment',
          quantityChange: nextStockQty - prevQty,
          previousStock: prevQty,
          newStock: nextStockQty,
          reason: 'Manual correction',
          referenceType: 'adjustment',
          referenceId: data.id,
          referenceNumber: data.sku,
          notes: 'Stock quantity updated via Edit Product form',
          user,
        });
      }

      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id || req.query.id;
      if (!id) return res.status(400).json({ error: 'Product ID is required.' });

      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', id)
        .eq('shop_id', shopId);

      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Products API error:', err);
    return res.status(500).json({ error: err.message || 'Inventory operation failed' });
  }
}
