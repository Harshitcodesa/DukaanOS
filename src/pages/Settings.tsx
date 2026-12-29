import { useState, useEffect, useCallback, FormEvent } from 'react';
import { Store, FileText, Users, Plus, Trash2, Save } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Badge, Modal, ErrorBanner, LoadingSkeleton, useToast } from '../components/ui';
import type { Shop, StaffMember } from '../types';

const INDIAN_STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

export default function Settings() {
  const [tab, setTab] = useState<'shop' | 'invoice' | 'staff'>('shop');
  const [shopForm, setShopForm] = useState<Partial<Shop>>({});
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Add staff modal
  const [staffModal, setStaffModal] = useState(false);
  const [newStaff, setNewStaff] = useState({ name: '', email: '', phone: '', role: 'Cashier' });

  const { refreshShop } = useAuth();
  const { toast } = useToast();

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ shop: Shop; staff: StaffMember[] }>('/api/settings');
      setShopForm(res.shop || {});
      setStaff(res.staff || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSaveShop = async (e: FormEvent) => {
    e.preventDefault();
    if (!shopForm.name?.trim()) {
      toast('Shop name is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(shopForm),
      });
      await refreshShop();
      toast('Shop settings saved successfully.', 'success');
    } catch (err: any) {
      toast(err.message || 'Failed to update settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!newStaff.name.trim() || !newStaff.email.trim()) {
      toast('Staff name and email are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/settings', {
        method: 'POST',
        body: JSON.stringify(newStaff),
      });
      toast('Staff member added.', 'success');
      setStaffModal(false);
      setNewStaff({ name: '', email: '', phone: '', role: 'Cashier' });
      fetchSettings();
    } catch (err: any) {
      toast(err.message || 'Failed to add staff.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStaffStatus = async (m: StaffMember) => {
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ id: m.id, status: m.status === 'active' ? 'inactive' : 'active' }),
      });
      toast(`${m.name} marked ${m.status === 'active' ? 'inactive' : 'active'}.`, 'success');
      fetchSettings();
    } catch (err: any) {
      toast(err.message || 'Failed to update staff.', 'error');
    }
  };

  const handleRemoveStaff = async (m: StaffMember) => {
    if (m.role === 'Owner') {
      toast('Store Owner account cannot be removed.', 'error');
      return;
    }
    if (!window.confirm(`Remove ${m.name} from staff?`)) return;
    try {
      await apiFetch('/api/settings', { method: 'DELETE', body: JSON.stringify({ id: m.id }) });
      toast('Staff member removed.', 'success');
      fetchSettings();
    } catch (err: any) {
      toast(err.message || 'Failed to remove staff.', 'error');
    }
  };

  if (loading) return <LoadingSkeleton rows={6} />;

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onRetry={fetchSettings} />}

      {/* Settings Tabs */}
      <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-medium">
        {[
          { id: 'shop' as const, label: 'Shop Details & GSTIN', icon: Store },
          { id: 'invoice' as const, label: 'Invoice Customisation', icon: FileText },
          { id: 'staff' as const, label: 'Users & Staff', icon: Users },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md transition-colors ${
              tab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'shop' && (
        <form onSubmit={handleSaveShop} className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Store Profile & Tax Registration</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              These details appear on all printed and downloaded GST Tax Invoices.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Shop / Legal Business Name *</label>
              <input
                type="text"
                required
                value={shopForm.name || ''}
                onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tagline / Subtitle</label>
              <input
                type="text"
                value={shopForm.tagline || ''}
                onChange={(e) => setShopForm({ ...shopForm, tagline: e.target.value })}
                placeholder="e.g., Authorised Retail & Supermarket"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN (15-character)</label>
              <input
                type="text"
                maxLength={15}
                value={shopForm.gstin || ''}
                onChange={(e) => setShopForm({ ...shopForm, gstin: e.target.value.toUpperCase() })}
                placeholder="29AABCG8421K1Z4"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Store UPI ID (for invoices)</label>
              <input
                type="text"
                value={shopForm.upi_id || ''}
                onChange={(e) => setShopForm({ ...shopForm, upi_id: e.target.value })}
                placeholder="yourstore@upi"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
              <input
                type="text"
                value={shopForm.phone || ''}
                onChange={(e) => setShopForm({ ...shopForm, phone: e.target.value })}
                placeholder="+91 98450 11223"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business Email</label>
              <input
                type="email"
                value={shopForm.email || ''}
                onChange={(e) => setShopForm({ ...shopForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Street Address</label>
              <input
                type="text"
                value={shopForm.address || ''}
                onChange={(e) => setShopForm({ ...shopForm, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={shopForm.city || ''}
                onChange={(e) => setShopForm({ ...shopForm, city: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                <select
                  value={shopForm.state || 'Karnataka'}
                  onChange={(e) => setShopForm({ ...shopForm, state: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
                <input
                  type="text"
                  maxLength={6}
                  value={shopForm.pincode || ''}
                  onChange={(e) => setShopForm({ ...shopForm, pincode: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium disabled:opacity-50"
            >
              <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Store Profile'}
            </button>
          </div>
        </form>
      )}

      {tab === 'invoice' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveShop} className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Invoice Formatting & GST Display</h2>
              <p className="text-xs text-slate-500 mt-0.5">Customise invoice numbering, tax display and footer terms.</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Invoice Number Prefix</label>
              <input
                type="text"
                maxLength={8}
                value={shopForm.invoice_prefix || 'INV'}
                onChange={(e) => setShopForm({ ...shopForm, invoice_prefix: e.target.value.toUpperCase() })}
                className="w-44 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Preview: {(shopForm.invoice_prefix || 'INV').toUpperCase()}-{new Date().getFullYear()}-0001
              </p>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={shopForm.show_gst_breakdown !== false}
                onChange={(e) => setShopForm({ ...shopForm, show_gst_breakdown: e.target.checked })}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span className="text-xs font-medium text-slate-700">
                Show split CGST & SGST breakdown on tax invoices
              </span>
            </label>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Terms & Conditions</label>
              <textarea
                rows={3}
                value={shopForm.terms_and_conditions || ''}
                onChange={(e) => setShopForm({ ...shopForm, terms_and_conditions: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Invoice Footer Message</label>
              <input
                type="text"
                value={shopForm.invoice_footer || ''}
                onChange={(e) => setShopForm({ ...shopForm, invoice_footer: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium"
              >
                <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Invoice Settings'}
              </button>
            </div>
          </form>

          {/* Mini Invoice Header Preview */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Live Invoice Preview
            </p>
            <div className="border border-slate-200 rounded-lg p-4 text-xs space-y-3 bg-slate-50/40">
              <div className="flex justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <p className="font-bold text-slate-900">{shopForm.name || 'Your Store Name'}</p>
                  <p className="text-[11px] text-slate-500">{shopForm.city || 'City'}, {shopForm.state || 'State'}</p>
                  {shopForm.gstin && <p className="text-[11px] font-mono text-indigo-700 mt-0.5">GSTIN: {shopForm.gstin}</p>}
                </div>
                <div className="text-right">
                  <p className="font-bold text-indigo-600 text-[11px]">TAX INVOICE</p>
                  <p className="font-mono text-[11px] text-slate-700">
                    {(shopForm.invoice_prefix || 'INV').toUpperCase()}-2026-0024
                  </p>
                </div>
              </div>
              <div className="text-[11px] text-slate-600 space-y-1">
                {shopForm.show_gst_breakdown !== false ? (
                  <>
                    <div className="flex justify-between"><span>CGST (9%)</span><span>₹90.00</span></div>
                    <div className="flex justify-between"><span>SGST (9%)</span><span>₹90.00</span></div>
                  </>
                ) : (
                  <div className="flex justify-between"><span>Total GST (18%)</span><span>₹180.00</span></div>
                )}
              </div>
              {shopForm.terms_and_conditions && (
                <p className="text-[10px] text-slate-500 whitespace-pre-line pt-2 border-t border-slate-200">
                  {shopForm.terms_and_conditions}
                </p>
              )}
              <p className="text-[10px] text-center text-slate-400 pt-2 border-t border-slate-100">
                {shopForm.invoice_footer || 'Thank you for shopping with us!'}
              </p>
            </div>
          </div>
        </div>
      )}

      {tab === 'staff' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-4xl">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Store Team & Staff Roles</h2>
              <p className="text-xs text-slate-500 mt-0.5">Manage cashiers, managers and inventory clerks for your shop.</p>
            </div>
            <button
              onClick={() => setStaffModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add Staff
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Name</th>
                  <th className="text-left py-3 px-4 font-semibold">Email & Phone</th>
                  <th className="text-left py-3 px-4 font-semibold">Role</th>
                  <th className="text-left py-3 px-4 font-semibold">Status</th>
                  <th className="text-right py-3 px-4 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">{m.name}</td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{m.email}</div>
                      {m.phone && <div className="text-[11px] text-slate-400">{m.phone}</div>}
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant={m.role === 'Owner' ? 'indigo' : 'neutral'}>{m.role}</Badge>
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant={m.status === 'active' ? 'emerald' : 'rose'}>{m.status}</Badge>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {m.role !== 'Owner' && (
                        <>
                          <button
                            onClick={() => handleToggleStaffStatus(m)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 mr-1.5"
                          >
                            {m.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            onClick={() => handleRemoveStaff(m)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Staff Modal */}
      <Modal open={staffModal} onClose={() => setStaffModal(false)} title="Add Team Member">
        <form onSubmit={handleAddStaff} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={newStaff.name}
              onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })}
              placeholder="e.g., Priya Verma"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
            <input
              type="email"
              required
              value={newStaff.email}
              onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
              placeholder="priya@store.in"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={newStaff.phone}
                onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select
                value={newStaff.role}
                onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Manager">Manager</option>
                <option value="Cashier">Cashier</option>
                <option value="Inventory Clerk">Inventory Clerk</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStaffModal(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Adding…' : 'Add Staff Member'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
