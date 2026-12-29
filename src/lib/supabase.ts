import { createClient } from '@supabase/supabase-js';

// In-process sequential lock avoids browser Web Locks API `steal` errors
// ("Lock broken by another request with the 'steal' option.") in iframes and React StrictMode.
const lockChains = new Map<string, Promise<unknown>>();

const inProcessLock = async <R>(
  name: string,
  _acquireTimeout: number,
  fn: () => Promise<R>
): Promise<R> => {
  const previous = lockChains.get(name) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(() => fn());
  const cleanup = run.finally(() => {
    if (lockChains.get(name) === cleanup) {
      lockChains.delete(name);
    }
  });
  lockChains.set(name, cleanup);
  return run;
};

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      lock: inProcessLock,
    },
  }
);

export default supabase;
