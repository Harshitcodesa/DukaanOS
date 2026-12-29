import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  ReceiptIndianRupee,
  Package,
  Users,
  BarChart3,
  Truck,
  ClipboardList,
  ShieldCheck,
  CheckCircle2,
  FileDown,
  Smartphone,
  Sparkles,
  Store,
  AlertTriangle,
  TrendingUp,
  Layers,
  IndianRupee,
  Printer,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

gsap.registerPlugin(ScrollTrigger);

const WORKFLOW_STEPS = [
  {
    id: 'pos',
    step: '01',
    tag: 'Billing & POS',
    title: 'Checkout in seconds with automatic CGST & SGST splits.',
    description:
      'Search by product name, SKU, or barcode scan. Apply line-item or bill discounts, collect Cash, UPI, Card, or Udhaar, and print or download GST-ready PDF tax invoices instantly.',
    highlights: [
      'Instant barcode & keyboard-first billing flow',
      'Auto-calculated 0%, 5%, 12%, 18% & 28% GST slabs',
      'One-click A4/thermal print & downloadable PDF with amount in words',
    ],
  },
  {
    id: 'inventory',
    step: '02',
    tag: 'Live Inventory',
    title: 'Every completed sale syncs stock across your entire catalog.',
    description:
      'Eliminate manual end-of-day stock counting. Completed bills deduct inventory automatically, cancelled or returned orders restore quantities, and reorder thresholds alert you before shelves go empty.',
    highlights: [
      'Real-time automatic deduction & return restocking',
      'SKU, HSN code, barcode & unit management',
      'Live margin calculator & low-stock reorder badges',
    ],
  },
  {
    id: 'ledger',
    step: '03',
    tag: 'Udhaar & Suppliers',
    title: 'Crystal-clear customer receivables and vendor payables.',
    description:
      'Keep every B2B client, regular walk-in customer, and wholesale distributor reconciled. Record partial UPI or NEFT settlements, view full bill-by-bill history, and auto-restock from purchase bills.',
    highlights: [
      'Per-customer purchase & payment history ledger',
      'Partial payment tracking with UTR/reference numbers',
      'Supplier inward purchase bills with optional 1-click restock',
    ],
  },
  {
    id: 'reports',
    step: '04',
    tag: 'Reports & GSTR-1',
    title: 'Know your exact gross profit and tax liability every evening.',
    description:
      'Filter performance across any date range. Review payment-mode splits, top-earning SKUs, inventory cost vs. retail valuation, and GSTR-1 slab summaries — all exportable to CSV/Excel.',
    highlights: [
      'Estimated gross profit & margin % on taxable sales',
      'GSTR-1 ready CGST / SGST slab summary table',
      'Excel-compatible UTF-8 CSV exports in one click',
    ],
  },
];

const HORIZONTAL_MODULES = [
  {
    icon: ReceiptIndianRupee,
    label: 'GST Tax Invoices',
    metric: 'PDF + Print Ready',
    title: 'Compliant invoices with your GSTIN, HSN & UPI ID',
    desc: 'Generate clean tax invoices showing split CGST/SGST, customer GSTIN for B2B buyers, and Indian Rupee amount in words.',
    preview: {
      header: 'SGM-2026-0042',
      status: 'PAID • UPI',
      rows: [
        ['Basmati Rice 5kg ×2', '₹1,722'],
        ['Prestige Kettle ×1', '₹938'],
        ['CGST + SGST', '₹225'],
      ],
      total: '₹2,660.10',
    },
  },
  {
    icon: Package,
    label: 'Inventory Control',
    metric: 'Auto Stock Sync',
    title: 'Track purchase cost, selling price & reorder alerts',
    desc: 'Filter by category or stock health, sort across columns, and catch low-stock SKUs before peak weekend traffic.',
    preview: {
      header: 'Catalog Health',
      status: '4 Alerts',
      rows: [
        ['Fortune Sunflower Oil 1L', '8 ltr left'],
        ['Amul Pure Ghee 1L', '5 ltr left'],
        ['boAt 20W Charger', 'Out of stock'],
      ],
      total: '18 Active SKUs',
    },
  },
  {
    icon: ClipboardList,
    label: 'Order Lifecycle',
    metric: 'Auto Restock',
    title: 'Manage pending, completed, cancelled & returned orders',
    desc: 'Transition order states cleanly. Returns and cancellations automatically restore product stock and rebalance customer dues.',
    preview: {
      header: 'Order Queue',
      status: 'Live Sync',
      rows: [
        ['SGM-2026-0012', 'Completed'],
        ['SGM-2026-0008', 'Pending • Due'],
        ['SGM-2026-0006', 'Partial UPI'],
      ],
      total: '100% Reconciled',
    },
  },
  {
    icon: Users,
    label: 'Customer Udhaar',
    metric: 'Zero Missed Dues',
    title: 'Digital khata linked directly to every retail invoice',
    desc: 'See lifetime spend, pending credit balance, and timestamped payment receipts with UTR references for every customer.',
    preview: {
      header: 'Receivables Ledger',
      status: '₹8,450 Pending',
      rows: [
        ['Malgudi Filter Cafe', '₹4,820 due'],
        ['Kavitha Rao', '₹2,450 due'],
        ['Meera Iyer', '₹1,180 due'],
      ],
      total: '3 Open Accounts',
    },
  },
  {
    icon: Truck,
    label: 'Supplier Purchases',
    metric: 'Vendor Payables',
    title: 'Log wholesale bills and settle NEFT/UPI payouts',
    desc: 'Track inward purchase invoices across distributors, record partial settlements, and top up inventory directly from the bill.',
    preview: {
      header: 'Vendor Payables',
      status: '4 Distributors',
      rows: [
        ['Sri Balaji FMCG', '₹18,500'],
        ['Deccan Appliances', '₹12,400'],
        ['Nandini Agencies', '₹6,200'],
      ],
      total: '₹37,100 Payable',
    },
  },
  {
    icon: BarChart3,
    label: 'Profit & GSTR-1',
    metric: 'CSV / Excel Export',
    title: 'Real margin intelligence & accountant-ready exports',
    desc: 'Inspect cost valuation, retail valuation, product-level gross profit, and slab-wise tax totals ready for monthly filing.',
    preview: {
      header: '30-Day Performance',
      status: '+21.4% Margin',
      rows: [
        ['Gross Revenue', '₹44,691'],
        ['GST Collected', '₹5,468'],
        ['Est. Gross Profit', '₹8,420'],
      ],
      total: '3 CSV Exports',
    },
  },
];

function WorkflowMockupStage({ activeIndex }: { activeIndex: number }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.12)] overflow-hidden">
      {/* Window Chrome */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
        </div>
        <div className="px-3 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-medium text-slate-500 font-mono">
          dukaanos.app / {WORKFLOW_STEPS[activeIndex].id}
        </div>
        <span className="text-[11px] font-semibold text-indigo-600">
          {WORKFLOW_STEPS[activeIndex].step} / 04
        </span>
      </div>

      {/* Morphing Product Stage */}
      <div className="p-5 sm:p-6 min-h-[380px] sm:min-h-[410px] flex flex-col justify-between bg-slate-50/40">
        <AnimatePresence mode="wait">
          {activeIndex === 0 && (
            <motion.div
              key="stage-pos"
              initial={{ opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.985 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-900">Counter POS — Live Cart</p>
                  <p className="text-[11px] text-slate-500">Shree Ganesh Retail Mart • GSTIN 29AABCG8421K1Z4</p>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 text-[11px] font-semibold border border-indigo-100">
                  UPI Instant
                </span>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                {[
                  { name: 'India Gate Basmati Rice 5kg', meta: 'SKU GRO-RIC-001 • 5% GST', qty: '2', amt: '₹1,722.00' },
                  { name: 'Prestige 1.5L Electric Kettle', meta: 'SKU APP-KET-013 • 18% GST', qty: '1', amt: '₹938.10' },
                  { name: 'Amul Pure Ghee 1L Tin', meta: 'SKU DAI-GHE-005 • 12% GST', qty: '1', amt: '₹711.20' },
                ].map((item) => (
                  <div key={item.name} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{item.name}</p>
                      <p className="text-[10px] text-slate-400 font-mono">{item.meta}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold tabular-nums">
                        ×{item.qty}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums w-20 text-right">
                        {item.amt}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Taxable Subtotal</span>
                  <span className="tabular-nums text-slate-800">₹3,070.00</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>CGST (Half) + SGST (Half)</span>
                  <span className="tabular-nums text-slate-800">₹175.90 + ₹175.90</span>
                </div>
                <div className="pt-2 mt-1 border-t border-slate-100 flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Grand Total</span>
                  <span className="text-base font-bold text-indigo-600 tabular-nums">₹3,421.80</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium flex items-center justify-center gap-1.5">
                  <FileDown className="w-3.5 h-3.5" /> Download GST PDF
                </div>
                <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" /> Print Thermal / A4
                </div>
              </div>
            </motion.div>
          )}

          {activeIndex === 1 && (
            <motion.div
              key="stage-inventory"
              initial={{ opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.985 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-white border border-slate-200 rounded-xl p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Active SKUs</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">18</p>
                </div>
                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
                  <p className="text-[10px] uppercase tracking-wider text-amber-700 font-semibold">Low Stock</p>
                  <p className="text-lg font-bold text-amber-800 tabular-nums mt-0.5">4</p>
                </div>
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                  <p className="text-[10px] uppercase tracking-wider text-emerald-700 font-semibold">Valuation</p>
                  <p className="text-lg font-bold text-emerald-800 tabular-nums mt-0.5">₹1.84L</p>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <span>Product / HSN</span>
                  <span>Margin • Stock</span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {[
                    { name: 'Tata Sampann Toor Dal 1kg', hsn: 'HSN 0713 • 5% GST', margin: '18.9%', stock: '48 pack', tone: 'emerald' },
                    { name: 'Fortune Sunflower Oil 1L', hsn: 'HSN 1512 • 5% GST', margin: '16.9%', stock: '8 ltr left', tone: 'amber' },
                    { name: 'Bajaj Rex 500W Mixer Grinder', hsn: 'HSN 8509 • 18% GST', margin: '21.3%', stock: '3 pcs left', tone: 'amber' },
                    { name: 'boAt 20W Type-C Fast Charger', hsn: 'HSN 8504 • 18% GST', margin: '26.9%', stock: 'Out of stock', tone: 'rose' },
                  ].map((row) => (
                    <div key={row.name} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{row.name}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{row.hsn}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-slate-500 tabular-nums hidden sm:inline">{row.margin}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                            row.tone === 'emerald'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : row.tone === 'amber'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {row.stock}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Stock auto-deducted 2 units on invoice <strong className="text-slate-900">SGM-2026-0012</strong></span>
              </div>
            </motion.div>
          )}

          {activeIndex === 2 && (
            <motion.div
              key="stage-ledger"
              initial={{ opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.985 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">B2B Customer Ledger</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">Malgudi Filter Cafe (B2B)</p>
                  <p className="text-[11px] text-slate-400 font-mono">GSTIN: 29ABCFM9921L1Z2</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wider text-amber-700 font-semibold">Pending Udhaar</p>
                  <p className="text-lg font-bold text-amber-800 tabular-nums">₹4,820.00</p>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                {[
                  { label: 'Invoice SGM-2026-0010', sub: '26 Dec • Credit (Partial Paid)', val: '₹4,820.00', badge: 'Partial' },
                  { label: 'UPI Payment Received', sub: 'UTR63601872341 • 26 Dec', val: '+ ₹1,500.00', badge: 'Settled' },
                  { label: 'Invoice SGM-2026-0003', sub: '22 Nov • Monthly Coffee & Tea', val: '₹7,450.00', badge: 'Paid' },
                ].map((r) => (
                  <div key={r.label} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{r.label}</p>
                      <p className="text-[10px] text-slate-400">{r.sub}</p>
                    </div>
                    <div className="text-right">
                      <p className={`font-semibold tabular-nums ${r.val.startsWith('+') ? 'text-emerald-700' : 'text-slate-900'}`}>
                        {r.val}
                      </p>
                      <span className="text-[10px] text-slate-500">{r.badge}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-indigo-900">
                  <Smartphone className="w-4 h-4 text-indigo-600" />
                  <span className="font-medium">Record UPI / Cash / NEFT Settlement</span>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-semibold">
                  1-Click Sync
                </span>
              </div>
            </motion.div>
          )}

          {activeIndex === 3 && (
            <motion.div
              key="stage-reports"
              initial={{ opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.985 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Gross Sales (30D)</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">₹44,691.40</p>
                  <p className="text-[11px] text-emerald-600 font-medium mt-0.5 inline-flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" /> 21.4% est. gross margin
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">GST Collected</p>
                  <p className="text-lg font-bold text-indigo-700 tabular-nums mt-0.5">₹5,468.30</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">CGST ₹2,734 + SGST ₹2,734</p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-slate-900">GSTR-1 Slab Summary</p>
                {[
                  { slab: '5% GST Slab', taxable: '₹9,860', tax: '₹493.00', pct: 32 },
                  { slab: '12% GST Slab', taxable: '₹1,963', tax: '₹235.20', pct: 18 },
                  { slab: '18% GST Slab', taxable: '₹21,040', tax: '₹3,787.20', pct: 78 },
                  { slab: '28% GST Slab', taxable: '₹5,580', tax: '₹1,562.40', pct: 46 },
                ].map((s) => (
                  <div key={s.slab} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-medium text-slate-700">{s.slab}</span>
                      <span className="tabular-nums text-slate-500">
                        Taxable {s.taxable} • <strong className="text-indigo-700">{s.tax}</strong>
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${s.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-[11px] bg-white border border-slate-200 rounded-lg px-3.5 py-2">
                <span className="text-slate-600 font-medium">Ready for CA / Tally Import</span>
                <span className="text-indigo-600 font-semibold">Sales • Products • Inventory CSV</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  const horizontalSectionRef = useRef<HTMLDivElement>(null);
  const horizontalTrackRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const [activeStep, setActiveStep] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const ctx = gsap.context(() => {
      // 1. Hero staggered entrance
      gsap.from('.hero-stagger', {
        y: 26,
        opacity: 0,
        duration: 0.8,
        stagger: 0.1,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      // 2. Hero parallax layers driven by scroll
      gsap.utils.toArray<HTMLElement>('.hero-parallax').forEach((el) => {
        const speed = Number(el.dataset.speed || '-40');
        gsap.to(el, {
          y: speed,
          ease: 'none',
          scrollTrigger: {
            trigger: '.hero-section',
            start: 'top top',
            end: 'bottom top',
            scrub: 0.8,
          },
        });
      });

      // 3. Sticky workflow chapters -> activate product UI stage on scroll
      gsap.utils.toArray<HTMLElement>('.workflow-step-card').forEach((stepEl, idx) => {
        ScrollTrigger.create({
          trigger: stepEl,
          start: 'top center+=60',
          end: 'bottom center+=60',
          onEnter: () => setActiveStep(idx),
          onEnterBack: () => setActiveStep(idx),
        });
      });

      // 4. Desktop pinned horizontal scroll showcase (graceful swipe on mobile/tablet)
      const mm = gsap.matchMedia();
      mm.add('(min-width: 1024px)', () => {
        const section = horizontalSectionRef.current;
        const track = horizontalTrackRef.current;
        if (!section || !track) return;

        const getScrollAmount = () => Math.max(0, track.scrollWidth - section.clientWidth + 64);

        gsap.to(track, {
          x: () => -getScrollAmount(),
          ease: 'none',
          scrollTrigger: {
            trigger: section,
            start: 'top top+=64',
            end: () => `+=${getScrollAmount()}`,
            pin: true,
            scrub: 0.9,
            invalidateOnRefresh: true,
            anticipatePin: 1,
            onUpdate: (self) => {
              if (progressBarRef.current) {
                progressBarRef.current.style.transform = `scaleX(${Math.max(0.06, self.progress)})`;
              }
            },
          },
        });
      });

      // 5. Staggered reveal for bento capability cards
      gsap.from('.bento-card', {
        y: 30,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.bento-grid',
          start: 'top 82%',
          once: true,
        },
      });

      // 6. Closing CTA subtle rise
      gsap.from('.cta-banner', {
        y: 32,
        opacity: 0,
        duration: 0.75,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.cta-banner',
          start: 'top 85%',
          once: true,
        },
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={rootRef} className="min-h-screen bg-[#f8fafc] text-slate-900 overflow-x-clip">
      {/* Sticky Glass Navigation */}
      <header className="sticky top-0 z-40 h-16 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-xs">
              D
            </div>
            <div>
              <span className="font-display font-bold text-slate-900 tracking-tight text-base block leading-none">
                DukaanOS
              </span>
              <span className="text-[10px] text-slate-500 font-medium">Retail Operating System</span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-slate-600">
            <a href="#workflows" className="hover:text-slate-900 transition-colors">Workflows</a>
            <a href="#modules" className="hover:text-slate-900 transition-colors">Modules</a>
            <a href="#india-ready" className="hover:text-slate-900 transition-colors">Built for India</a>
          </nav>

          <div className="hidden sm:flex items-center gap-2.5">
            {user ? (
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors shadow-xs"
              >
                Open Dashboard <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/login?demo=1"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-all shadow-xs hover:shadow-md"
                >
                  Try Live Demo <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>

          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="sm:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Dropdown */}
        {mobileMenuOpen && (
          <div className="sm:hidden bg-white border-b border-slate-200 px-4 py-4 space-y-3 shadow-lg">
            <div className="flex flex-col gap-2 text-sm font-medium text-slate-700">
              <a href="#workflows" onClick={() => setMobileMenuOpen(false)} className="py-1.5">Workflows</a>
              <a href="#modules" onClick={() => setMobileMenuOpen(false)} className="py-1.5">Modules</a>
              <a href="#india-ready" onClick={() => setMobileMenuOpen(false)} className="py-1.5">Built for India</a>
            </div>
            <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
              <Link
                to="/login"
                className="w-full py-2.5 text-center rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Sign In
              </Link>
              <Link
                to="/login?demo=1"
                className="w-full py-2.5 text-center rounded-lg bg-indigo-600 text-xs font-semibold text-white"
              >
                Try Live Demo Store
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* HERO SECTION WITH PARALLAX PRODUCT PREVIEW */}
      <section className="hero-section relative pt-14 pb-20 sm:pt-20 sm:pb-28 hero-grid-bg border-b border-slate-200/80">
        {/* Subtle top ambient wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-indigo-50/60 via-white/40 to-transparent"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <div className="hero-stagger inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-slate-200 shadow-2xs text-xs font-medium text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Designed for Indian Supermarkets, Electronics & SMB Retailers</span>
            </div>

            <h1 className="hero-stagger mt-6 font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold text-slate-950 tracking-tight leading-[1.08]">
              The operating system for{' '}
              <span className="text-indigo-600">modern Indian retail.</span>
            </h1>

            <p className="hero-stagger mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl mx-auto">
              Run fast GST billing, live stock control, customer Udhaar, vendor purchases, and
              accountant-ready GSTR-1 reports from one calm, cloud-synced workspace.
            </p>

            <div className="hero-stagger mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                to={user ? '/' : '/login?demo=1'}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-[0_8px_20px_-6px_rgba(79,70,229,0.55)] hover:shadow-[0_12px_24px_-6px_rgba(79,70,229,0.65)] transition-all"
              >
                <span>{user ? 'Go to Store Dashboard' : 'Explore Live Demo Store'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={user ? '/pos' : '/login?mode=signup'}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold shadow-xs transition-all"
              >
                <span>{user ? 'Open Billing / POS' : 'Create Shop Account'}</span>
              </Link>
            </div>

            <div className="hero-stagger mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" /> Split CGST & SGST PDF Invoices
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" /> Automatic Stock Deduction
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" /> Isolated Multi-Shop Accounts
              </span>
            </div>
          </div>

          {/* Parallax Product Showcase Canvas */}
          <div className="hero-stagger relative mt-14 sm:mt-16 max-w-5xl mx-auto">
            {/* Main Dashboard Preview Frame */}
            <div
              data-speed="-18"
              className="hero-parallax bg-white rounded-2xl border border-slate-200/90 shadow-[0_30px_70px_-20px_rgba(15,23,42,0.16)] overflow-hidden"
            >
              {/* Top Bar */}
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  </div>
                  <div className="h-4 w-px bg-slate-200" />
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <Store className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Shree Ganesh Retail & Home Mart</span>
                    <span className="hidden sm:inline text-[11px] font-mono font-normal text-slate-400">
                      • Indiranagar, Bengaluru
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                  Live Store Workspace
                </span>
              </div>

              {/* Dashboard Body Preview */}
              <div className="p-5 sm:p-6 bg-slate-50/40 grid grid-cols-1 md:grid-cols-12 gap-4">
                {/* KPI Row */}
                <div className="md:col-span-12 grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: "Today's Sales", value: '₹6,194.80', sub: '2 bills today', tone: 'text-indigo-600' },
                    { label: 'Total Orders', value: '12', sub: '11 completed • 1 pending', tone: 'text-emerald-600' },
                    { label: 'Udhaar Receivable', value: '₹8,450.00', sub: 'Across 3 customers', tone: 'text-amber-600' },
                    { label: 'Low Stock Alerts', value: '4 SKUs', sub: 'Reorder threshold reached', tone: 'text-rose-600' },
                  ].map((kpi) => (
                    <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-3.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{kpi.label}</p>
                      <p className="text-lg font-bold text-slate-900 tabular-nums mt-1">{kpi.value}</p>
                      <p className={`text-[11px] font-medium mt-0.5 ${kpi.tone}`}>{kpi.sub}</p>
                    </div>
                  ))}
                </div>

                {/* Mini Sales Chart */}
                <div className="md:col-span-8 bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">Revenue Trend</p>
                      <p className="text-[11px] text-slate-400">Daily • Weekly • Monthly</p>
                    </div>
                    <span className="text-xs font-semibold text-indigo-600 tabular-nums">₹44,691 total</span>
                  </div>
                  <div className="h-32 flex items-end gap-2 pt-2">
                    {[28, 45, 34, 62, 52, 74, 48, 86, 68, 92, 60, 100].map((h, i) => (
                      <div key={i} className="flex-1 h-full flex items-end">
                        <div
                          style={{ height: `${h}%` }}
                          className={`w-full rounded-t-md ${
                            i === 11 ? 'bg-indigo-600' : 'bg-indigo-500/25'
                          }`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mini Recent Bills */}
                <div className="md:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-900">Recent Invoices</p>
                  {[
                    { inv: 'SGM-2026-0012', cust: 'Arjun Menon', amt: '₹3,421.80', mode: 'UPI' },
                    { inv: 'SGM-2026-0011', cust: 'Sanjay Kulkarni', amt: '₹2,773.00', mode: 'Card' },
                    { inv: 'SGM-2026-0010', cust: 'Malgudi Cafe', amt: '₹4,820.00', mode: 'Credit' },
                  ].map((r) => (
                    <div key={r.inv} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 truncate">{r.cust}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{r.inv} • {r.mode}</p>
                      </div>
                      <span className="font-semibold text-slate-900 tabular-nums shrink-0">{r.amt}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Floating Parallax Card Left — Live GST Receipt */}
            <div
              data-speed="-65"
              className="hero-parallax hidden lg:block absolute -left-8 -bottom-7 w-64 bg-white border border-slate-200 rounded-xl p-3.5 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.18)]"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">GST Invoice Generated</p>
                  <p className="text-[11px] text-slate-500 truncate">SGM-2026-0012 • ₹3,421.80</p>
                </div>
              </div>
            </div>

            {/* Floating Parallax Card Right — Low Stock Watch */}
            <div
              data-speed="-85"
              className="hero-parallax hidden lg:block absolute -right-7 top-10 w-60 bg-white border border-amber-200 rounded-xl p-3.5 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.16)]"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">Reorder Alert</p>
                  <p className="text-[11px] text-slate-500 truncate">Amul Pure Ghee 1L • 5 left</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* STICKY SCROLL-DRIVEN PRODUCT TRANSFORMATION SECTION */}
      <section id="workflows" className="py-20 sm:py-28 bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
              <Layers className="w-3.5 h-3.5" /> Connected Retail Workflows
            </span>
            <h2 className="mt-2.5 font-display text-3xl sm:text-4xl font-bold text-slate-950 tracking-tight">
              Every counter action updates your entire store automatically.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
              Scroll through the core store lifecycle to see how DukaanOS connects POS billing,
              inventory, Udhaar accounts, and GST compliance into one live ledger.
            </p>
          </div>

          {/* Mobile / Tablet Quick Selector */}
          <div className="mt-8 flex lg:hidden items-center gap-2 overflow-x-auto pb-2">
            {WORKFLOW_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveStep(idx)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0 transition-colors border ${
                  activeStep === idx
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {s.step}. {s.tag}
              </button>
            ))}
          </div>

          <div className="mt-8 lg:mt-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Left Scrolling Chapters */}
            <div className="lg:col-span-5 space-y-6 lg:space-y-24 lg:pb-24">
              {WORKFLOW_STEPS.map((s, idx) => {
                const isActive = activeStep === idx;
                return (
                  <div
                    key={s.id}
                    onClick={() => setActiveStep(idx)}
                    className={`workflow-step-card cursor-pointer rounded-2xl p-5 sm:p-6 border transition-all duration-300 ${
                      isActive
                        ? 'bg-white border-indigo-200 shadow-[0_12px_30px_-10px_rgba(79,70,229,0.14)]'
                        : 'bg-slate-50/70 border-slate-200/70 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center tabular-nums transition-colors ${
                          isActive ? 'bg-indigo-600 text-white' : 'bg-slate-200/80 text-slate-600'
                        }`}
                      >
                        {s.step}
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                        {s.tag}
                      </span>
                    </div>

                    <h3 className="mt-3 font-display text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                      {s.title}
                    </h3>
                    <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {s.description}
                    </p>

                    <ul className="mt-4 space-y-2">
                      {s.highlights.map((h) => (
                        <li key={h} className="flex items-start gap-2 text-xs text-slate-700">
                          <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            {/* Right Sticky Transforming UI Stage */}
            <div className="lg:col-span-7 lg:sticky lg:top-24">
              <WorkflowMockupStage activeIndex={activeStep} />
            </div>
          </div>
        </div>
      </section>

      {/* HORIZONTAL SCROLL-DRIVEN MODULES SHOWCASE (PINNED ON DESKTOP) */}
      <section
        id="modules"
        ref={horizontalSectionRef}
        className="py-16 lg:py-20 bg-[#f8fafc] border-b border-slate-200/80 overflow-hidden"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-8 sm:mb-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
              <Sparkles className="w-3.5 h-3.5" /> Complete Retail Suite
            </span>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-slate-950 tracking-tight">
              Eight modules. One unified ledger.
            </h2>
          </div>
          <div className="hidden lg:flex flex-col items-end gap-2">
            <span className="text-xs text-slate-500">Scroll to explore modules</span>
            <div className="w-44 h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                ref={progressBarRef}
                className="h-full w-full bg-indigo-600 origin-left scale-x-[0.06] rounded-full"
              />
            </div>
          </div>
        </div>

        {/* Horizontal Track */}
        <div
          ref={horizontalTrackRef}
          className="flex gap-5 px-4 sm:px-6 lg:px-[max(2rem,calc((100vw-80rem)/2+2rem))] overflow-x-auto lg:overflow-visible snap-x snap-mandatory pb-4 lg:pb-0"
        >
          {HORIZONTAL_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.label}
                className="snap-start shrink-0 w-[85vw] sm:w-[370px] lg:w-[390px] bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-[0_10px_30px_-14px_rgba(15,23,42,0.08)] hover:border-indigo-200 hover:shadow-[0_16px_36px_-14px_rgba(79,70,229,0.14)] transition-all flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                      {mod.metric}
                    </span>
                  </div>
                  <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                    {mod.label}
                  </p>
                  <h3 className="mt-1 font-display text-lg font-bold text-slate-900 leading-snug">
                    {mod.title}
                  </h3>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">{mod.desc}</p>
                </div>

                {/* Micro UI Preview */}
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/80">
                    <span className="font-semibold text-slate-800">{mod.preview.header}</span>
                    <span className="text-[10px] font-semibold text-indigo-600">{mod.preview.status}</span>
                  </div>
                  <div className="space-y-1.5">
                    {mod.preview.rows.map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-600 truncate pr-2">{k}</span>
                        <span className="font-medium text-slate-900 tabular-nums shrink-0">{v}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between font-semibold text-[11px]">
                    <span className="text-slate-500">Summary</span>
                    <span className="text-slate-900 tabular-nums">{mod.preview.total}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* STAGGERED BENTO GRID — BUILT FOR INDIAN RETAIL */}
      <section id="india-ready" className="py-20 sm:py-28 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
              <IndianRupee className="w-3.5 h-3.5" /> Engineered for India
            </span>
            <h2 className="mt-2.5 font-display text-3xl sm:text-4xl font-bold text-slate-950 tracking-tight">
              Not a generic template. Crafted for real Indian shop floors.
            </h2>
          </div>

          <div className="bento-grid mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: ReceiptIndianRupee,
                title: 'All 5 Indian GST Slabs',
                desc: 'Native 0%, 5%, 12%, 18%, and 28% calculations with proportional discount allocation and automatic CGST/SGST splits.',
              },
              {
                icon: IndianRupee,
                title: 'INR Lakh / Crore Formatting',
                desc: 'Every currency metric uses Indian numbering (₹1,24,500.00) with legal Rupee amount-in-words printed directly on PDF invoices.',
              },
              {
                icon: ShieldCheck,
                title: '15-Digit GSTIN Validation',
                desc: 'Validate store and B2B buyer GSTIN codes, configure custom invoice prefixes, and maintain isolated cloud shop accounts.',
              },
              {
                icon: FileDown,
                title: 'Instant PDF & Excel Exports',
                desc: 'Download A4 PDF tax invoices for WhatsApp sharing or export UTF-8 CSV sales, product, and valuation sheets for Tally/CA.',
              },
              {
                icon: Users,
                title: 'Role-Based Store Staff',
                desc: 'Add Managers, Cashiers, and Inventory Clerks with active/inactive controls so your team can run the counter securely.',
              },
              {
                icon: Smartphone,
                title: 'Desktop-First, Mobile-Ready',
                desc: 'Full persistent desktop sidebar for counter billing plus responsive touch drawers to check today’s sales on your phone.',
              },
            ].map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="bento-card saas-card saas-card-interactive rounded-2xl p-6 flex flex-col gap-3"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-indigo-600 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-slate-900">{title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CLOSING HIGH-CONTRAST CTA BANNER */}
      <section className="pb-20 sm:pb-24 px-4 sm:px-6 lg:px-8 bg-white">
        <div className="cta-banner max-w-7xl mx-auto rounded-3xl bg-slate-950 text-white p-8 sm:p-14 relative overflow-hidden border border-slate-800 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-indigo-600/25 blur-3xl"
          />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 text-indigo-200 text-xs font-medium border border-white/10">
                Ready in 30 seconds • Persistent Cloud Database
              </span>
              <h2 className="mt-4 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                Experience DukaanOS with live store data right now.
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
                Test the full POS counter, generate a GST PDF invoice, edit inventory, or register
                your own retail store account — every change persists cleanly.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
              <Link
                to={user ? '/' : '/login?demo=1'}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
              >
                <span>{user ? 'Open Dashboard' : 'Launch Demo Store'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={user ? '/pos' : '/login?mode=signup'}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold transition-colors"
              >
                <span>{user ? 'New POS Bill' : 'Create Free Shop Account'}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Minimal Footer */}
      <footer className="bg-[#f8fafc] border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-indigo-600 flex items-center justify-center text-white font-bold text-[11px]">
              D
            </div>
            <span className="font-semibold text-slate-800">DukaanOS</span>
            <span>• Modern Retail Management for India</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#workflows" className="hover:text-slate-900">Workflows</a>
            <a href="#modules" className="hover:text-slate-900">Modules</a>
            <Link to="/login" className="hover:text-slate-900 font-medium text-indigo-600">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
