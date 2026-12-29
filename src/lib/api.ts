import supabase from './supabase';

let cachedAccessToken: string | null = null;

export function setApiAccessToken(token: string | null) {
  cachedAccessToken = token;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { accessToken?: string } = {}
): Promise<T> {
  const { accessToken, ...fetchOptions } = options;
  let token = accessToken ?? cachedAccessToken;
  if (!token) {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token ?? null;
    if (token) cachedAccessToken = token;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(fetchOptions.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...fetchOptions,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      typeof payload === 'object' && payload?.error
        ? payload.error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return payload as T;
}
