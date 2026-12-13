import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { Button, Card, Field } from '../../components/ui';
import { Spinner } from '../../components/ui';
import logoWhite from '../../assets/brand/keel-lettings-white.webp';

/** Sign-in gate (password or email link). Invite only: the email link never
 *  creates an account, so only people invited from Supabase can get in.
 *  RLS enforces the rest server-side. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--bar)] text-[#B9C9E0]" aria-busy="true">
        <span className="flex flex-col items-center gap-4 text-[15px]">
          <img src={logoWhite} alt="Keel Lettings" width={160} height={90} className="block h-auto w-[160px]" />
          <span className="flex items-center gap-2"><Spinner size={16} />Opening Keel…</span>
        </span>
      </div>
    );
  }

  if (!session) return <Login />;
  return <>{children}</>;
}

function Login() {
  const [mode, setMode] = useState<'password' | 'link'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const signInPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) setError(err.message);
    // success → onAuthStateChange in AuthGate swaps to the app
  };

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: false },
    });
    setBusy(false);
    if (err) setError(/signups? not allowed|not allowed for otp|user not found/i.test(err.message)
      ? 'This email has not been invited to Keel yet. Ask whoever runs your Keel account to invite you.'
      : err.message);
    else setSent(true);
  };

  return (
    <div className="grid min-h-screen place-items-center bg-[var(--bar)] p-4">
      <div className="flex w-[min(420px,94vw)] flex-col items-center gap-6">
      <img src={logoWhite} alt="Keel Lettings" width={220} height={124} className="keel-rise block h-auto w-[190px] sm:w-[220px]" />
      <Card className="keel-panel w-full p-8">
        <div className="mb-5">
          <div className="font-[var(--font-display)] text-[22px] font-bold leading-none text-[var(--ink)]">Sign in to Keel</div>
          <div className="mt-1.5 text-[13px] text-[var(--ink-muted)]">The Keel Lettings CRM. Invite only.</div>
        </div>

        {!isSupabaseConfigured && (
          <p className="mb-4 rounded border border-[var(--danger)] px-3 py-2 text-[13px] text-[var(--danger)]">
            Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
          </p>
        )}

        {sent ? (
          <p className="text-[15px] text-[var(--ink)]">
            Check your email. We sent a sign-in link to <strong>{email}</strong>.
          </p>
        ) : mode === 'password' ? (
          <form onSubmit={signInPassword} className="flex flex-col gap-4">
            <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@keellettings.com" autoComplete="email" />
            <Field label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
            {error && <p className="m-0 text-[13px] text-[var(--danger)]">{error}</p>}
            <Button type="submit" variant="primary" disabled={busy || !email || !password}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
            <button type="button" onClick={() => { setMode('link'); setError(''); }} className="text-[13px] text-[var(--link)] hover:underline">
              Email me a sign-in link instead
            </button>
          </form>
        ) : (
          <form onSubmit={sendLink} className="flex flex-col gap-4">
            <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@keellettings.com" autoComplete="email" />
            {error && <p className="m-0 text-[13px] text-[var(--danger)]">{error}</p>}
            <Button type="submit" variant="primary" disabled={busy || !email}>
              {busy ? 'Sending…' : 'Email me a sign-in link'}
            </Button>
            <button type="button" onClick={() => { setMode('password'); setError(''); }} className="text-[13px] text-[var(--link)] hover:underline">
              Use a password instead
            </button>
          </form>
        )}
      </Card>
      </div>
    </div>
  );
}
