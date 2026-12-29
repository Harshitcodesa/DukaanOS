export interface Shop {
  id: number;
  owner_user_id: string;
  owner_email: string;
  name: string;
  tagline: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email: string;
  gstin: string;
  invoice_prefix: string;
  invoice_footer: string;
  terms_and_conditions: string;
  show_gst_breakdown: boolean;
  upi_id: string;
  created_at?: string;
}

export interface Product {
  id: number;
  shop_id: number;
  name: string;
  sku: string;
  barcode: string;
  hsn_code: string;
  category: string;
  unit: string;
  purchase_price: number;
  selling_price: number;
  gst_rate: number;
  stock_quantity: number;
  low_stock_threshold: number;
  created_at?: string;
  updated_at?: string;
}

export interface OrderItem {
  product_id: number;
  name: string;
  sku: string;
  hsn_code?: string;
  unit?: string;
  qty: number;
  unit_price: number;
  mrp?: number;
  pricing_mode?: 'mrp' | 'exclusive';
  purchase_price: number;
  discount_pct: number;
  gst_rate: number;
  taxable_amount: number;
  tax_amount: number;
  line_total: number;
}

export interface Order {
  id: number;
  shop_id: number;
  invoice_number: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  status: 'pending' | 'completed' | 'cancelled' | 'returned';
  payment_status: 'paid' | 'partial' | 'unpaid' | 'refunded';
  payment_method: 'Cash' | 'UPI' | 'Card' | 'Credit';
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  grand_total: number;
  amount_paid: number;
  notes: string;
  items_json: OrderItem[];
  created_at: string;
}

export interface Customer {
  id: number;
  shop_id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  outstanding_balance: number;
  total_spent: number;
  created_at: string;
}

export interface CustomerPayment {
  id: number;
  shop_id: number;
  customer_id: number;
  order_id?: number | null;
  amount: number;
  payment_method: string;
  reference_no: string;
  notes: string;
  payment_date: string;
}

export interface Supplier {
  id: number;
  shop_id: number;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  category: string;
  outstanding_payable: number;
  total_purchased: number;
  created_at: string;
}

export interface SupplierPurchase {
  id: number;
  shop_id: number;
  supplier_id: number;
  supplier_name: string;
  bill_number: string;
  items_summary: string;
  total_amount: number;
  amount_paid: number;
  payment_status: 'paid' | 'partial' | 'unpaid';
  purchase_date: string;
  notes: string;
}

export interface SupplierPayment {
  id: number;
  shop_id: number;
  supplier_id: number;
  supplier_name: string;
  amount: number;
  payment_method: string;
  reference_no: string;
  notes: string;
  payment_date: string;
}

export interface StaffMember {
  id: number;
  shop_id: number;
  name: string;
  email: string;
  phone: string;
  role: 'Owner' | 'Manager' | 'Cashier' | 'Inventory Clerk';
  status: 'active' | 'inactive';
  created_at?: string;
}

export interface StockMovement {
  id: number;
  shop_id: number;
  product_id: number | null;
  product_name: string;
  product_sku: string;
  movement_type:
    | 'sale'
    | 'purchase'
    | 'customer_return'
    | 'cancellation_reversal'
    | 'damaged'
    | 'expired'
    | 'lost'
    | 'manual_adjustment';
  quantity_change: number;
  previous_stock: number;
  new_stock: number;
  reason: string;
  reference_type?: string | null;
  reference_id?: number | null;
  reference_number?: string | null;
  notes?: string | null;
  staff_user_id?: string | null;
  staff_name?: string | null;
  created_at: string;
}
