import { useState, useEffect, FormEvent } from 'react';
import { Navigate, Link, useSearchParams } from 'react-router-dom';
import { Store, ShieldCheck, ArrowRight, ArrowLeft, CheckCircle2 } from 'lucide-react';
import supabase from '../lib/supabase';
import { signInWithGoogle } from '../lib/googleAuth';
import { useAuth } from '../contexts/AuthContext';

export default function Login() {
  const { user, loading: authLoading } = useAuth();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'signup'>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin'
  );
  const [shopName, setShopName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(searchParams.get('demo') === '1' ? 'demo@dukaanos.in' : '');
  const [password, setPassword] = useState(searchParams.get('demo') === '1' ? 'password123' : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState(
    searchParams.get('demo') === '1'
      ? 'Demo store credentials pre-filled — click "Sign In to DukaanOS" to explore.'
      : ''
  );

  useEffect(() => {
    if (searchParams.get('mode') === 'signup') setMode('signup');
    if (searchParams.get('demo') === '1') {
      setMode('signin');
      setEmail('demo@dukaanos.in');
      setPassword('password123');
    }
  }, [searchParams]);

  if (!authLoading && user) {
    return <Navigate to="/" replace />;
  }

  const fillDemoAccount = () => {
    setMode('signin');
    setEmail('demo@dukaanos.in');
    setPassword('password123');
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'signup' && !shopName.trim()) {
      setError('Please enter your shop name.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: {
              shop_name: shopName.trim(),
              full_name: fullName.trim() || shopName.trim(),
            },
          },
        });
        if (signUpErr) throw signUpErr;
        if (!data.session) {
          setInfoMsg('Account created! Please sign in with your new credentials.');
          setMode('signin');
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (signInErr) throw signInErr;
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[46%] bg-white border-r border-slate-200 p-12 flex-col justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-base">
              D
            </div>
            <div>
              <span className="font-bold text-slate-900 text-lg tracking-tight block leading-none">
                DukaanOS
              </span>
              <span className="text-xs text-slate-500">Indian Retail Management Suite</span>
            </div>
          </div>

          <div className="mt-14 max-w-md">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 text-xs font-medium border border-indigo-100">
              <Store className="w-3.5 h-3.5" /> Built for Indian SMB Retailers
            </span>
            <h2 className="mt-4 text-3xl font-semibold text-slate-900 tracking-tight leading-snug">
              Billing, GST invoices, inventory & Udhaar in one calm workspace.
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Run your store with speed and clarity. Track daily sales, automate stock deductions,
              manage customer balances and export GSTR-ready reports in seconds.
            </p>

            <div className="mt-8 space-y-3.5">
              {[
                'Fast POS billing with Cash, UPI, Card & Credit (Udhaar)',
                'Automatic CGST / SGST breakdown & downloadable PDF tax invoices',
                'Real-time inventory tracking with low-stock alerts',
                'Supplier purchase ledger, customer accounts & profit analytics',
              ].map((feat) => (
                <div key={feat} className="flex items-start gap-2.5 text-sm text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-slate-400" />
          <span>Isolated shop accounts with persistent cloud database storage</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-4 flex items-center justify-between">
            <Link
              to="/home"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to DukaanOS Home
            </Link>
          </div>
          {/* Mobile Brand */}
          <div className="lg:hidden flex items-center gap-2.5 mb-6 justify-center">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold">
              D
            </div>
            <span className="font-display font-bold text-slate-900 text-xl tracking-tight">DukaanOS</span>
          </div>

          <div className="saas-card rounded-2xl p-6 sm:p-8">
            <div className="flex rounded-lg bg-slate-100 p-1 mb-6">
              <button
                type="button"
                onClick={() => { setMode('signin'); setError(''); }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'signin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setMode('signup'); setError(''); }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Shop Account
              </button>
            </div>

            <h1 className="text-xl font-semibold text-slate-900">
              {mode === 'signin' ? 'Welcome back' : 'Register your retail store'}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {mode === 'signin'
                ? 'Sign in to access your store dashboard and POS.'
                : 'Set up an individual DukaanOS workspace for your shop.'}
            </p>

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}
            {infoMsg && (
              <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'signup' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Shop / Business Name *
                    </label>
                    <input
                      type="text"
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="e.g., Laxmi Super Mart"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Owner Full Name
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Rajesh Sharma"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@yourstore.in"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <span>{submitting ? 'Please wait…' : mode === 'signin' ? 'Sign In to DukaanOS' : 'Create Store Account'}</span>
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-2.5 text-slate-400">or continue with</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => signInWithGoogle('DukaanOS')}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              Sign in with Google
            </button>

            {/* Demo Store Quick Fill */}
            <div className="mt-5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-semibold text-slate-800">Try Demo Retail Store</p>
                <p className="text-slate-500 mt-0.5">demo@dukaanos.in • password123</p>
              </div>
              <button
                type="button"
                onClick={fillDemoAccount}
                className="px-3 py-1.5 rounded-md bg-white border border-slate-200 hover:border-indigo-300 hover:text-indigo-600 text-xs font-medium text-slate-700 shrink-0 transition-colors"
              >
                Use Demo
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
