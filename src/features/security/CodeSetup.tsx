import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Spinner } from '../../components/ui/Button';
import { supabase } from '../../lib/supabase';
import { readCode } from '../../lib/security';

/** Six boxes' worth of digits in one field: phones offer the number pad and fill it in from the app. */
export function CodeField({ value, onChange, label = 'The 6 figures from your app' }: { value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[13px] font-medium text-[var(--ink-muted)]">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d ]/g, '').slice(0, 7))} inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder="123 456"
        className="min-h-[52px] w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-center font-mono text-[24px] tracking-[0.3em] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
    </label>
  );
}

/** The square comes as a drawing inside an address; written out in full, any browser will show it. */
const drawable = (src: string) => { const at = src.indexOf('<svg'); return at < 0 ? src : `data:image/svg+xml;utf-8,${encodeURIComponent(src.slice(at))}`; };

/** Setting up a sign-in code: scan the square with an authenticator app, then type what it shows. */
export function CodeSetup({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [made, setMade] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      // one left half set up earlier is replaced, not added to
      const { data: have } = await supabase.auth.mfa.listFactors();
      for (const f of have?.all ?? []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      const taken = new Set((have?.all ?? []).filter((f) => f.status === 'verified').map((f) => f.friendly_name));
      let name = 'Phone';
      for (let i = 2; taken.has(name); i++) name = `Phone ${i}`;
      const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: name, issuer: 'Keel CRM' });
      if (err || !data) { setError(err?.message ?? 'Keel could not start it. Try again.'); return; }
      setMade({ id: data.id, qr: drawable(data.totp.qr_code), secret: data.totp.secret });
    })();
  }, []);

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    const six = readCode(code);
    if (!made || !six) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: made.id, code: six });
    setBusy(false);
    if (err) { setError('That code did not match. Wait for the next one and try again.'); setCode(''); return; }
    onDone();
  };

  return (
    <form onSubmit={verify} className="flex flex-col gap-4 text-[15px]">
      <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[var(--ink)]">
        <li>On your phone, open an authenticator app. On an iPhone, <strong>Passwords</strong> does it. Google or Microsoft Authenticator work too.</li>
        <li>Add a code by scanning this square.</li>
        <li>Type the 6 figures it shows.</li>
      </ol>
      <div className="flex flex-col items-center gap-2">
        {made ? <img src={made.qr} alt="The square to scan with your authenticator app" width={184} height={184} className="rounded-lg bg-white p-2" />
          : !error && <span className="grid h-[184px] w-[184px] place-items-center text-[var(--ink-muted)]"><Spinner size={22} /></span>}
        {made && (
          <details className="w-full text-[13px] text-[var(--ink-muted)]">
            <summary className="cursor-pointer text-center">Setting it up on this phone, or it will not scan?</summary>
            <p className="m-0 mt-2 text-center">Type this key into the app instead:</p>
            <p className="m-0 mt-1 select-all break-all rounded-md bg-[var(--surface-2)] p-2 text-center font-mono text-[14px] text-[var(--ink)]">{made.secret}</p>
          </details>
        )}
      </div>
      <CodeField value={code} onChange={setCode} />
      {error && <p role="alert" className="m-0 text-[14px] text-[var(--danger)]">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && <Button type="button" onClick={onCancel}>Not now</Button>}
        <Button type="submit" variant="primary" busy={busy} disabled={!made || !readCode(code)}>Turn it on</Button>
      </div>
    </form>
  );
}
