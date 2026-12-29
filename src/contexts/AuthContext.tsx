import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import supabase from '../lib/supabase';
import { apiFetch, setApiAccessToken } from '../lib/api';
import type { Shop } from '../types';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  shop: Shop | null;
  loading: boolean;
  refreshShop: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  session: null,
  shop: null,
  loading: true,
  refreshShop: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);

  const loadShop = useCallback(async (accessToken: string | null) => {
    if (!accessToken) {
      setShop(null);
      return;
    }
    try {
      const data = await apiFetch<{ shop: Shop }>('/api/settings', { accessToken });
      setShop(data.shop);
    } catch (err) {
      console.error('Failed to load shop profile:', err);
    }
  }, []);

  const refreshShop = useCallback(async () => {
    const token = session?.access_token ?? (await supabase.auth.getSession()).data.session?.access_token ?? null;
    await loadShop(token);
  }, [loadShop, session?.access_token]);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session: s } }) => {
      if (!mounted) return;
      setApiAccessToken(s?.access_token ?? null);
      setSession(s);
      setUser(s?.user ?? null);
      setLoading(false);
    });

    // Keep onAuthStateChange synchronous — never call supabase.auth.* inside it
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!mounted) return;
      setApiAccessToken(s?.access_token ?? null);
      setSession(s);
      setUser(s?.user ?? null);
      if (!s) setShop(null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session?.access_token) {
      void loadShop(session.access_token);
    } else {
      setShop(null);
    }
  }, [session?.access_token, loadShop]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setApiAccessToken(null);
    setShop(null);
    setUser(null);
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, session, shop, loading, refreshShop, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
