import { createClient } from '@supabase/supabase-js';
import { isWrite, LOOK_ONLY } from './security';

// Fallbacks keep CI/Netlify builds alive when env vars are missing;
// the auth gate surfaces a configuration warning instead of crashing.
const url = import.meta.env.VITE_SUPABASE_URL ?? 'https://placeholder.supabase.co';
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY ?? 'placeholder';

export const isSupabaseConfigured = url !== 'https://placeholder.supabase.co';

// A viewer's changes are refused by the database (0047), but an update it refuses looks like one that changed nothing,
// so Keel says so here instead of "Saved".
let lookOnly = false;
export const setLookOnly = (on: boolean) => { lookOnly = on; };
const guarded: typeof fetch = (input, init) => {
  const to = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (lookOnly && isWrite(to, init?.method ?? (input instanceof Request ? input.method : 'GET'))) {
    return Promise.resolve(new Response(JSON.stringify({ message: LOOK_ONLY, code: 'KEEL1' }), { status: 403, headers: { 'content-type': 'application/json' } }));
  }
  return fetch(input, init);
};

export const supabase = createClient(url, anon, { global: { fetch: guarded } });
