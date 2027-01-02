import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured, setLookOnly } from '../../lib/supabase';
import { doorStep, passwordProblem, readCode, signOutWords } from '../../lib/security';
import type { Door } from '../../lib/security';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { CodeField, CodeSetup } from '../security/CodeSetup';
import { AccessContext, awayHere, leaveKeel, markActive, signedOutAfter } from './session';
import { Logo } from '../../components/Logo';
import { FlowLines } from '../../components/ui/FlowLines';
import { PenBoat, PenScene } from '../../components/ui/Pen';

/** Where the person at the door stands, from the database (0047). No answer, or a database without 0047, lets them
 *  through: every table asks the same question again and answers with nothing. */
async function askDoor(): Promise<Door | null> {
  const ask = supabase.rpc('keel_door').then(({ data, error }) => (error ? null : (data as Door | null)), () => null);
  return Promise.race([ask, new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
}

/** The way in (password or email link, then the code from their phone when they have one). Invite only: the email link
 *  never makes an account, and an account that is not on the team opens nothing. The database enforces all of it. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [door, setDoor] = useState<{ for: string; answer: Door | null } | null>(null);
  const [joining, setJoining] = useState(readJoin);
  const [choosePassword, setChoosePassword] = useState(false);

  useEffect(() => {
    // nobody here for too long: out before anything is shown
    if (awayHere()) { void leaveKeel('away'); return; }
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const me = session?.user.id ?? null;
  const recheck = useCallback(async () => {
    if (!me) return;
    const answer = await askDoor();
    setLookOnly(answer?.access === 'viewer' || answer?.access === 'limited');
    setDoor({ for: me, answer });
  }, [me]);
  useEffect(() => { void recheck(); }, [recheck]);

  // the owner may open more to them, or shut them out, while Keel is on their screen: start afresh when that happens
  const said = door?.answer ?? null;
  useEffect(() => {
    if (!said) return;
    let last = Date.now();
    const again = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60_000) return;
      last = Date.now();
      const now = await askDoor();
      if (now && (now.access !== said.access || now.allowed !== said.allowed)) window.location.reload();
    };
    const t = setInterval(() => void again(), 120_000);
    const seen = () => void again();
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); };
  }, [said]);

  if (joining) return <Join join={joining} onIn={() => { setChoosePassword(joining.kind === 'invite'); setJoining(null); }} onLeave={() => setJoining(null)} />;
  if (loading) return <Opening />;
  if (!session) return <Login />;
  if (door?.for !== session.user.id) return <Opening />;

  const step = doorStep(door.answer);
  if (step === 'not_on_team') return <NotOnTeam email={session.user.email ?? null} onAgain={recheck} />;
  if (step === 'code') return <CodeStep onIn={recheck} />;
  if (step === 'set_up_code') {
    return (
      <Doorway title="Add a sign-in code" sub="Your team asks everyone for a code from their phone as well as a password.">
        <CodeSetup onDone={recheck} />
        <SignOutLink />
      </Doorway>
    );
  }
  if (choosePassword) return <ChoosePassword onDone={() => setChoosePassword(false)} />;
  return (
    <AccessContext.Provider value={door.answer}>
      <WatchForAway />
      {children}
    </AccessContext.Provider>
  );
}

/** Signs this device out when nobody has used Keel on it for as long as the team allows. Every tab shares the clock. */
function WatchForAway() {
  useEffect(() => {
    let last = 0;
    const here = () => {
      if (Date.now() - last < 20_000) return;
      if (awayHere()) { void leaveKeel('away'); return; }
      last = Date.now();
      markActive();
    };
    const check = () => { if (awayHere()) void leaveKeel('away'); };
    const seen = () => { if (document.visibilityState === 'visible') { last = 0; here(); } };
    here();
    window.addEventListener('pointerdown', here, { passive: true });
    window.addEventListener('keydown', here);
    window.addEventListener('scroll', here, { passive: true, capture: true });
    document.addEventListener('visibilitychange', seen);
    const t = setInterval(check, 60_000);
    return () => {
      window.removeEventListener('pointerdown', here); window.removeEventListener('keydown', here);
      window.removeEventListener('scroll', here, { capture: true }); document.removeEventListener('visibilitychange', seen);
      clearInterval(t);
    };
  }, []);
  return null;
}

export function Opening() {
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden" aria-busy="true">
      <FlowLines from={21} className="left-1/2 top-[calc(50%-32px)] w-[820px] max-w-none -translate-x-1/2 -translate-y-1/2" />
      <div className="relative flex w-[240px] flex-col items-center gap-5 pb-16">
        <PenBoat name="opening" className="h-[170px]" />
        <span className="text-[16px] font-medium text-[var(--text)]">Opening Keel</span>
      </div>
    </div>
  );
}

/** Every page before Keel itself: the pen drawing, what this step is, and where to read how details are looked after. On a
 *  phone the drawing is above the form, on a computer beside it. */
function Doorway({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[1208px] content-start gap-x-16 gap-y-5 px-4 pb-8 pt-5 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:content-center">
      <div className="lg:hidden"><Logo height={48} /></div>
      <PenScene className="h-[210px] sm:h-[280px] lg:h-[460px]" />
      <div className="flex w-full max-w-[430px] flex-col gap-5 lg:self-center">
        <div className="hidden lg:block"><Logo height={66} /></div>
        <div>
          <h1 className="m-0 text-[28px] font-bold leading-tight text-[var(--text)]">{title}</h1>
          {sub && <p className="m-0 mt-1.5 text-[15px] text-[var(--quiet)]">{sub}</p>}
        </div>
        <div>{children}</div>
        <a href="https://keellettings.com/privacy" target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center text-[14px] text-[var(--action)] hover:underline">
          Privacy: how Keel Lettings looks after personal details
        </a>
      </div>
    </main>
  );
}

const SignOutLink = () => (
  <button type="button" onClick={() => void leaveKeel('asked')} className="mt-4 block min-h-[40px] w-full text-center text-[14px] text-[var(--action)] hover:underline">Sign out</button>
);

function CodeStep({ onIn }: { onIn: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    const six = readCode(code);
    if (!six) return;
    setBusy(true); setError('');
    const { data, error: listError } = await supabase.auth.mfa.listFactors();
    // any phone they have set up will do
    let ok = false;
    for (const f of data?.totp ?? []) {
      const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code: six });
      if (!err) { ok = true; break; }
    }
    setBusy(false);
    if (ok) { markActive(); onIn(); return; }
    setCode('');
    setError(listError ? 'Keel could not check it. Look at your signal and try again.' : 'That code did not match. Wait for the next one and try again.');
  };
  return (
    <Doorway title="Your sign-in code" sub="Open the authenticator app on your phone and type the figures it shows for Keel CRM.">
      <form onSubmit={go} className="flex flex-col gap-4">
        <CodeField value={code} onChange={setCode} />
        {error && <p role="alert" className="m-0 text-[14px] text-[var(--danger)]">{error}</p>}
        <Button type="submit" variant="primary" busy={busy} disabled={!readCode(code)}>Open Keel</Button>
      </form>
      <SignOutLink />
    </Doorway>
  );
}

function NotOnTeam({ email, onAgain }: { email: string | null; onAgain: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Doorway title="You are not on the team yet" sub={`You are signed in${email ? ` as ${email}` : ''}, but nobody has let you into Keel.`}>
      <p className="m-0 text-[15px] text-[var(--text)]">Ask the owner to let you in under Settings, Team. Then press the button.</p>
      <Button variant="primary" className="mt-4 w-full" busy={busy} onClick={async () => { setBusy(true); await onAgain(); setBusy(false); }}>I have been let in</Button>
      <SignOutLink />
    </Doorway>
  );
}

// ── An invite link: keelcrm.netlify.app/#join=...&kind=invite ──────
// The link opens this page and nothing more, so WhatsApp fetching a preview of it cannot use it up; the button does.

interface JoinLink { token: string; kind: 'invite' | 'magiclink' }
function readJoin(): JoinLink | null {
  const p = new URLSearchParams(window.location.hash.slice(1));
  const token = p.get('join');
  return token ? { token, kind: p.get('kind') === 'magiclink' ? 'magiclink' : 'invite' } : null;
}

function Join({ join, onIn, onLeave }: { join: JoinLink; onIn: () => void; onLeave: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clear = () => window.history.replaceState(null, '', window.location.pathname);
  const go = async () => {
    setBusy(true); setError('');
    const { error: err } = await supabase.auth.verifyOtp({ token_hash: join.token, type: join.kind });
    setBusy(false);
    if (err) { setError('This link has been used or has run out. Ask the owner to send you a new one.'); return; }
    clear(); markActive(); onIn();
  };
  return (
    <Doorway title="Join Keel" sub="You have been invited to the Keel Lettings CRM.">
      {error ? <p role="alert" className="m-0 mb-4 text-[15px] text-[var(--danger)]">{error}</p> : null}
      {!error && <Button variant="primary" className="w-full" busy={busy} onClick={go}>Open Keel</Button>}
      <button type="button" onClick={() => { clear(); onLeave(); }} className="mt-3 block min-h-[40px] w-full text-center text-[14px] text-[var(--action)] hover:underline">I already have a password</button>
    </Doorway>
  );
}

function ChoosePassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const wrong = passwordProblem(pw);
    if (wrong) { setError(wrong); return; }
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (err) setError(err.message); else onDone();
  };
  return (
    <Doorway title="Choose a password" sub="You will use it with your email from now on.">
      <form onSubmit={save} className="flex flex-col gap-4">
        <Field label="New password" type="password" value={pw} onChange={(e) => { setPw(e.target.value); setError(''); }} autoComplete="new-password" hint="At least 10 characters. Three or four words together work well." />
        {error && <p role="alert" className="m-0 text-[14px] text-[var(--danger)]">{error}</p>}
        <Button type="submit" variant="primary" busy={busy} disabled={!pw}>Save it and open Keel</Button>
      </form>
    </Doorway>
  );
}

function Login() {
  const [mode, setMode] = useState<'password' | 'link'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [away] = useState(signedOutAfter);

  const signInPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) setError(/invalid login/i.test(err.message) ? 'That email and password do not match. Try again, or have a sign-in link emailed to you.' : err.message);
    else markActive();
    // success → onAuthStateChange in AuthGate moves on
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
    <Doorway title="Sign in to Keel" sub="The Keel Lettings CRM. Invite only.">
      {away && (
        <p className="keel-note m-0 mb-4 text-[14px]">
          You were signed out because nobody had used Keel here for {signOutWords(away)}. Nothing was lost.
        </p>
      )}
      {!isSupabaseConfigured && (
        <p className="mb-4 rounded border border-[var(--danger)] px-3 py-2 text-[13px] text-[var(--danger)]">
          Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
        </p>
      )}

      {sent ? (
        <p className="m-0 text-[15px] text-[var(--text)]">
          Check your email. We sent a sign-in link to <strong>{email}</strong>.
        </p>
      ) : mode === 'password' ? (
        <form onSubmit={signInPassword} className="flex flex-col gap-4">
          <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@keellettings.com" autoComplete="email" />
          <Field label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
          {error && <p role="alert" className="m-0 text-[14px] text-[var(--danger)]">{error}</p>}
          <Button type="submit" variant="primary" busy={busy} disabled={!email || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <button type="button" onClick={() => { setMode('link'); setError(''); }} className="min-h-[40px] text-[14px] text-[var(--action)] hover:underline">
            Email me a sign-in link instead
          </button>
        </form>
      ) : (
        <form onSubmit={sendLink} className="flex flex-col gap-4">
          <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@keellettings.com" autoComplete="email" />
          {error && <p role="alert" className="m-0 text-[14px] text-[var(--danger)]">{error}</p>}
          <Button type="submit" variant="primary" busy={busy} disabled={!email}>
            {busy ? 'Sending…' : 'Email me a sign-in link'}
          </Button>
          <button type="button" onClick={() => { setMode('password'); setError(''); }} className="min-h-[40px] text-[14px] text-[var(--action)] hover:underline">
            Use a password instead
          </button>
        </form>
      )}
    </Doorway>
  );
}
