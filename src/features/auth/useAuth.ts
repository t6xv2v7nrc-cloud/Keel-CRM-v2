import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { leaveKeel } from './session';

/** Current auth session + sign-out. Safe to call from multiple components. */
export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // this device only, and what Keel kept on it goes too
  const signOut = () => leaveKeel('asked');

  const email = session?.user?.email ?? null;
  const displayName = email ? email.split('@')[0] : null;

  return { session, email, displayName, signOut };
}
