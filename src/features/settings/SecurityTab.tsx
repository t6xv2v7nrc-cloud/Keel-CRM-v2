import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Field, Icon, UpdateNote, useToast } from '../../components/ui';
import { useApplicants, usePeople, useSaveSettings, useSettings } from '../../lib/hooks';
import { useAudit, useEraseClient, usePersonRecord, useSignUpsOpen } from '../../lib/securityHooks';
import { auditLines, KEEP_CHOICES, lastTouched, pastKeeping, personPage, PROCESSOR_WORDS } from '../../lib/privacy';
import { SIGN_OUT_CHOICES, signOutWords } from '../../lib/security';
import { supabase } from '../../lib/supabase';
import { saveFile } from '../../lib/files';
import { copyText } from '../../lib/clipboard';
import { clockTime, fullDate, shortDay } from '../../lib/format';
import type { Applicant } from '../../lib/types';
import type { AppSettings } from '../../lib/settings';
import { CodeSetup } from '../security/CodeSetup';
import { Row, Switch, WhoNote } from './pieces';

const small = 'min-h-0 px-3 py-1.5 text-[13px]';
const pick = 'h-10 max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]';

/** Settings, Security: signing in safely, who did what, and one person's details. */
export function SecurityTab() {
  const people = usePeople();
  const [codes, setCodes] = useState<Array<{ id: string; name: string; since: string }> | null>(null);
  const readCodes = () => { void supabase.auth.mfa.listFactors().then(({ data }) => setCodes((data?.totp ?? []).map((f) => ({ id: f.id, name: f.friendly_name || 'Phone', since: f.created_at })))); };
  useEffect(readCodes, []);
  return (
    <>
      <CodeCard codes={codes} onChange={readCodes} />
      <DevicesCard isOwner={people.isOwner} iHaveCode={!!codes?.length} />
      {people.isOwner ? (
        <>
          <SignUpsCard />
          <LogCard />
          <PersonCard />
          <KeepCard />
          <NoticeCard />
        </>
      ) : (
        <WhoNote icon="key">Only {people.ownerName ?? 'the owner'} can see who did what, and take out or erase a client&apos;s details.</WhoNote>
      )}
    </>
  );
}

// ── Signing in ─────────────────────────────────────────────────────

function CodeCard({ codes, onChange }: { codes: Array<{ id: string; name: string; since: string }> | null; onChange: () => void }) {
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const on = !!codes?.length;
  const remove = async (id: string, name: string) => {
    if (!window.confirm(codes!.length === 1 ? 'Turn off your sign-in code? Keel will open with a password alone.' : `Stop ${name} from giving codes?`)) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (error) { toast(error.message, 'danger'); return; }
    // the sign-in now rests on the password again
    await supabase.auth.refreshSession();
    toast('Removed', 'success'); onChange();
  };
  return (
    <Card id="code" fold="settings.code" className="scroll-mt-[var(--land)]">
      <CardHeader icon="smartphone" title="Your sign-in code" sub={codes === null ? 'Checking…' : on ? 'On' : 'Off'} help="signInCode"
        badge={codes !== null && !on ? { count: 1, late: true, what: 'thing to do: turn on your sign-in code' } : undefined} />
      <div className="flex flex-col gap-4 p-5">
        <p className="m-0 text-[15px] text-[var(--ink)]">
          {on ? 'Signing in takes your password and a code from your phone, so a stolen password opens nothing.'
            : 'Keel holds benefit and health details. With a code, someone who learns your password still cannot get in. It takes about two minutes.'}
        </p>
        {on && (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {codes.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-md bg-[var(--surface-2)] px-3 py-2">
                <Icon name="smartphone" size={17} className="text-[var(--accent)]" />
                <span className="min-w-0 flex-1 text-[15px] text-[var(--ink)]">{c.name} <span className="text-[13px] text-[var(--ink-muted)]">since {fullDate(c.since)}</span></span>
                <Button variant="ghost" className={small} onClick={() => void remove(c.id, c.name)}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
        {adding ? (
          <div className="keel-rise rounded-lg border border-[var(--line)] p-4 sm:p-5">
            <CodeSetup onCancel={() => setAdding(false)} onDone={() => { setAdding(false); onChange(); toast('Your sign-in code is on', 'success'); }} />
          </div>
        ) : codes !== null && (
          <div className="flex flex-wrap items-center gap-3">
            <Button variant={on ? 'secondary' : 'primary'} onClick={() => setAdding(true)}><Icon name="plus" size={16} />{on ? 'Add a second phone' : 'Turn on my sign-in code'}</Button>
            {on && codes.length === 1 && <span className="min-w-0 flex-1 basis-[220px] text-[13px] text-[var(--ink-muted)]">A second phone or tablet means losing one does not lock you out.</span>}
          </div>
        )}
        <details className="text-[14px] text-[var(--ink-muted)]">
          <summary className="cursor-pointer">If you ever lose your phone</summary>
          <p className="m-0 mt-2">Sign in at supabase.com, open the Keel project, then Authentication, Users, your name, and remove the factor. Your password then opens Keel by itself, and you can set up a new code here.</p>
        </details>
      </div>
    </Card>
  );
}

function DevicesCard({ isOwner, iHaveCode }: { isOwner: boolean; iHaveCode: boolean }) {
  const { toast } = useToast();
  const { settings, ready } = useSettings();
  const save = useSaveSettings();
  const [busy, setBusy] = useState(false);
  const change = (security: Partial<AppSettings['security']>, said: string) => save.mutate({ scope: 'team', value: { ...settings, security: { ...settings.security, ...security } } },
    { onSuccess: () => toast(said, 'success'), onError: (e) => toast((e as Error).message, 'danger') });
  const others = async () => {
    setBusy(true);
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    setBusy(false);
    toast(error ? error.message : 'Signed out everywhere else. Other devices ask for your password within the hour.', error ? 'danger' : 'success');
  };
  return (
    <Card id="devices" fold="settings.devices" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader icon="clock" title="Signing out" sub={`After ${signOutWords(settings.security.signOutHours)} with nobody there`} />
      <div className="flex flex-col gap-5 p-5">
        <Row icon="clock" title="Sign out after" text="When nobody has used Keel on a device for this long, it signs out and forgets what it kept there, your Outlook sign-in included.">
          <select value={settings.security.signOutHours} disabled={!isOwner || !ready || save.isPending} aria-label="Sign out after"
            onChange={(e) => change({ signOutHours: Number(e.target.value) }, `Keel signs out after ${signOutWords(Number(e.target.value))} with nobody there`)} className={pick}>
            {SIGN_OUT_CHOICES.map(([h, w]) => <option key={h} value={h}>{w}</option>)}
          </select>
        </Row>
        {isOwner && (
          <Row icon="users" title="Everyone needs a sign-in code" text={iHaveCode || settings.security.requireCode ? 'Anyone without one sets it up the next time they open Keel, before they see anything.' : 'Turn on your own code first, then ask it of everyone.'}>
            <span className={!iHaveCode && !settings.security.requireCode ? 'pointer-events-none opacity-40' : ''} aria-disabled={!iHaveCode && !settings.security.requireCode}>
              <Switch on={settings.security.requireCode} label="Everyone needs a sign-in code" onChange={(v) => { if (iHaveCode || !v) change({ requireCode: v }, v ? 'Everyone now needs a sign-in code' : 'A sign-in code is now up to each person'); }} />
            </span>
          </Row>
        )}
        <Row icon="logout" title="Signed in somewhere you should not be?" text="Signs you out on every phone and computer except this one.">
          <Button className={small} busy={busy} onClick={() => void others()}>Sign out everywhere else</Button>
        </Row>
      </div>
    </Card>
  );
}

function SignUpsCard() {
  const open = useSignUpsOpen(true);
  if (open !== true) return null;
  return (
    <Card id="signups" className="scroll-mt-[var(--land)]">
      <CardHeader icon="alert" title="Strangers can still make an account" sub="They open nothing, but turn it off" />
      <div className="flex flex-col gap-3 p-5 text-[15px] text-[var(--ink)]">
        <p className="m-0">Only people on your team can see anything in Keel. Supabase still lets anyone make an account though, and only you can turn that off:</p>
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5">
          <li>Sign in at <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">supabase.com</a> and open <strong>Keel CRM</strong>.</li>
          <li>Choose <strong>Authentication</strong> on the left, then <strong>Sign In / Providers</strong>.</li>
          <li>Turn off <strong>Allow new users to sign up</strong>, and save.</li>
        </ol>
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">This card goes once it is off. Inviting people from Team still works.</p>
      </div>
    </Card>
  );
}

// ── Who did what ───────────────────────────────────────────────────

function LogCard() {
  const people = usePeople();
  const { data: applicants = [] } = useApplicants();
  const [who, setWho] = useState('people');
  const [limit, setLimit] = useState(150);
  const { rows, ready, isLoading } = useAudit(true, who || null, limit);
  const names = useMemo(() => new Map(applicants.map((a) => [a.id, a.full_name])), [applicants]);
  const lines = useMemo(() => auditLines(rows, (id) => names.get(id) ?? null), [rows, names]);
  let day = '';
  return (
    <Card id="log" fold="settings.log" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader icon="list" title="Who did what" sub="Opened, changed, deleted" help="auditLog">
        <select value={who} onChange={(e) => { setWho(e.target.value); setLimit(150); }} aria-label="Whose actions to show" className={pick}>
          <option value="people">Everyone</option>
          {people.members.map((m) => <option key={m.id} value={m.id}>{m.id === people.meId ? 'Me' : people.nameOf(m.id)}</option>)}
          <option value="serious">Deleted, erased or taken out</option>
          <option value="">Everyone, and Keel itself</option>
        </select>
      </CardHeader>
      {!ready ? <div className="p-5"><UpdateNote file="0048_audit_log.sql" title="The log needs a one-off database update." /></div>
        : isLoading ? <div className="flex flex-col gap-2 p-5">{[1, 2, 3].map((i) => <div key={i} className="keel-skeleton h-9 rounded-md" />)}</div>
          : lines.length === 0 ? <p className="m-0 p-5 text-[15px] text-[var(--ink-muted)]">Nothing yet. From now on every client opened, and everything changed or deleted, is noted here.</p> : (
            <>
              <ol className="m-0 list-none p-0">
                {lines.map((l) => {
                  const d = shortDay(new Date(l.at)), head = d !== day;
                  day = d;
                  return (
                    <li key={l.key}>
                      {head && <div className="bg-[var(--surface-2)] px-5 py-1.5 text-[13px] font-semibold text-[var(--ink-muted)]">{d}</div>}
                      <div className="flex gap-3 border-b border-[var(--line)] px-5 py-2.5 text-[15px]">
                        <span className="w-[62px] shrink-0 tabular-nums text-[13px] leading-[22px] text-[var(--ink-muted)]">{clockTime(new Date(l.at))}</span>
                        <span className="min-w-0 flex-1 text-[var(--ink)] [overflow-wrap:anywhere]">
                          <strong className="font-semibold">{l.actor ? (l.actor === people.meId ? 'You' : people.nameOf(l.actor) ?? 'Someone who has left') : 'Keel'}</strong>{' '}
                          {l.client_id && names.has(l.client_id) ? <Link to={`/applicants/${l.client_id}`} className="text-[var(--ink)] underline decoration-[var(--line-strong)] underline-offset-4 hover:decoration-[var(--accent)]">{l.words}</Link> : l.words}
                          {l.serious && <Icon name="alert" size={14} className="ml-1.5 inline align-[-2px] text-[var(--note-fg)]" />}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {rows.length === limit && <div className="p-4 text-center"><Button className={small} onClick={() => setLimit((n) => n + 300)}>Show earlier</Button></div>}
            </>
          )}
    </Card>
  );
}

// ── One person's details ───────────────────────────────────────────

function PersonCard() {
  const { data: applicants = [] } = useApplicants();
  const { settings } = useSettings();
  const { toast } = useToast();
  const take = usePersonRecord();
  const [find, setFind] = useState('');
  const [chosen, setChosen] = useState<Applicant | null>(null);
  const [erasing, setErasing] = useState(false);
  const q = find.trim().toLowerCase(), digits = q.replace(/\D/g, '');
  const hits = q.length < 2 ? [] : applicants.filter((a) => a.full_name.toLowerCase().includes(q) || (a.email ?? '').toLowerCase().includes(q) || (digits.length > 4 && (a.phone ?? '').replace(/\D/g, '').includes(digits.replace(/^0/, '')))).slice(0, 6);
  const download = async () => {
    if (!chosen) return;
    try {
      const r = await take.mutateAsync(chosen.id);
      saveFile(`${chosen.full_name.replace(/[^\w ]/g, '').trim().replace(/\s+/g, '-')}-details.html`, personPage(r, settings.invoice.businessName?.trim() || 'Keel Lettings', new Date()), 'text/html');
      toast('Saved. Read it through before you send it on.', 'success');
    } catch (e) { toast((e as Error).message, 'danger'); }
  };
  return (
    <Card id="person" fold="settings.person" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader icon="user" title="One person's details" sub="A copy, or erase them" help="personData" />
      <div className="flex flex-col gap-4 p-5">
        <p className="m-0 text-[15px] text-[var(--ink)]">Clients can ask for a copy of what you hold about them, or ask you to delete it. You have a month to answer.</p>
        {!chosen ? (
          <>
            <Field label="Find them" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name, phone or email" autoComplete="off" />
            {q.length >= 2 && (hits.length ? (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {hits.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => { setChosen(a); setErasing(false); }} className="flex min-h-[44px] w-full items-center gap-3 rounded-md border border-[var(--line)] px-3 py-2 text-left hover:border-[var(--accent)]">
                      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--ink)]">{a.full_name}</span>
                      <span className="text-[13px] text-[var(--ink-muted)]">{[a.council ?? a.referring_borough, a.stage].filter(Boolean).join(', ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="m-0 text-[14px] text-[var(--ink-muted)]">Nobody by that name, number or email.</p>)}
          </>
        ) : (
          <div className="keel-rise flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3 rounded-md bg-[var(--surface-2)] px-4 py-3">
              <span className="min-w-0 flex-1 text-[16px] font-semibold text-[var(--ink)]">{chosen.full_name}</span>
              <Button variant="ghost" className={small} onClick={() => { setChosen(null); setErasing(false); }}>Choose someone else</Button>
            </div>
            {erasing ? <Erase client={chosen} onDone={() => { setChosen(null); setErasing(false); setFind(''); }} onCancel={() => setErasing(false)} /> : (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" busy={take.isPending} onClick={() => void download()}><Icon name="download" size={16} />Save a copy of everything</Button>
                  <Button variant="danger" onClick={() => setErasing(true)}><Icon name="trash" size={15} />Erase them</Button>
                </div>
                <p className="m-0 text-[13px] text-[var(--ink-muted)]">The copy opens in any browser. Check it for other people&apos;s names or numbers before you send it. Fees and incentives are Keel&apos;s own records, so they are left out.</p>
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function Erase({ client, onDone, onCancel }: { client: Applicant; onDone: () => void; onCancel: () => void }) {
  const { toast } = useToast();
  const erase = useEraseClient();
  const [typed, setTyped] = useState('');
  const [why, setWhy] = useState('They asked');
  const sure = typed.trim().toLowerCase() === client.full_name.trim().toLowerCase();
  const go = async () => {
    try {
      const r = await erase.mutateAsync({ client, why });
      toast(`Erased.${r.keptMoney ? ' The money and move-in stay, under "Erased client".' : ''}${r.picturesLeft ? ' Their screenshots go the next time you open the Bin.' : ''}`, 'success');
      onDone();
    } catch (e) { toast(`Nothing was erased: ${(e as Error).message}`, 'danger'); }
  };
  return (
    <div className="keel-rise flex flex-col gap-4 rounded-lg border border-[var(--danger)] p-4">
      <p className="m-0 text-[15px] text-[var(--ink)]">
        This removes <strong>{client.full_name}</strong> everywhere in Keel: their record, notes, timeline, messages, screenshots and old copies. <strong>It cannot be undone.</strong> If they moved in or a fee is recorded, the money stays under &quot;Erased client&quot; for your accounts.
      </p>
      <p className="m-0 text-[14px] text-[var(--ink-muted)]">It does not reach emails in Outlook, WhatsApp chats or Supabase&apos;s own backups, which clear by themselves. Delete the first two yourself.</p>
      <label className="flex flex-col gap-1">
        <span className="text-[13px] font-medium text-[var(--ink-muted)]">Why</span>
        <select value={why} onChange={(e) => setWhy(e.target.value)} className={pick}>
          <option>They asked</option><option>Kept longer than needed</option><option>Added by mistake</option>
        </select>
      </label>
      <Field label={`Type ${client.full_name} to be sure`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onCancel}>Keep them</Button>
        <Button variant="danger" busy={erase.isPending} disabled={!sure} onClick={() => void go()}><Icon name="trash" size={15} />Erase for good</Button>
      </div>
    </div>
  );
}

function KeepCard() {
  const { data: applicants = [] } = useApplicants();
  const { settings, ready } = useSettings();
  const save = useSaveSettings();
  const { toast } = useToast();
  const [erasing, setErasing] = useState<string | null>(null);
  const [shown, setShown] = useState(10);
  const months = settings.privacy.keepMonths;
  const past = useMemo(() => pastKeeping(applicants, months, new Date()), [applicants, months]);
  return (
    <Card id="keep" fold="settings.keep" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader icon="calendar" title="How long details are kept" sub={KEEP_CHOICES.find(([m]) => m === months)?.[1] ?? `${months} months`} badge={{ count: past.length, what: 'clients kept longer than that' }} />
      <div className="flex flex-col gap-4 p-5">
        <Row icon="calendar" title="Keep closed clients for" text="Lost clients with nothing happening for this long are listed here for you to erase. Keel never erases anyone by itself.">
          <select value={months} disabled={!ready || save.isPending} aria-label="Keep closed clients for" className={pick}
            onChange={(e) => save.mutate({ scope: 'team', value: { ...settings, privacy: { ...settings.privacy, keepMonths: Number(e.target.value) } } }, { onSuccess: () => toast('Saved', 'success'), onError: (err) => toast((err as Error).message, 'danger') })}>
            {KEEP_CHOICES.map(([m, w]) => <option key={m} value={m}>{w}</option>)}
          </select>
        </Row>
        {months > 0 && (past.length ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {past.slice(0, shown).map((a) => (
              <li key={a.id} className="rounded-md bg-[var(--surface-2)] px-3 py-2">
                {erasing === a.id ? <Erase client={a} onDone={() => setErasing(null)} onCancel={() => setErasing(null)} /> : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Link to={`/applicants/${a.id}`} className="min-w-0 flex-1 basis-[180px] text-[15px] font-medium text-[var(--ink)]">{a.full_name}</Link>
                    <span className="text-[13px] text-[var(--ink-muted)]">nothing since {fullDate(lastTouched(a))}</span>
                    <Button variant="danger" className={small} onClick={() => setErasing(a.id)}>Erase</Button>
                  </div>
                )}
              </li>
            ))}
            {past.length > shown && <li><Button className={small} onClick={() => setShown((n) => n + 20)}>Show {Math.min(20, past.length - shown)} more of {past.length}</Button></li>}
          </ul>
        ) : <p className="m-0 text-[15px] text-[var(--ink-muted)]">Nobody has been kept that long.</p>)}
      </div>
    </Card>
  );
}

function NoticeCard() {
  const { toast } = useToast();
  const words = PROCESSOR_WORDS(true);
  return (
    <Card id="notice" fold="settings.notice" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader icon="file" title="Words for your privacy notice" sub="Who handles details for you" />
      <div className="flex flex-col gap-3 p-5">
        <p className="m-0 text-[15px] text-[var(--ink)]">keellettings.com/privacy names Netlify and Supabase. Keel also uses Microsoft for email, and Anthropic when Claude reads your screenshots. Here is wording that covers all four, to check and paste in. It is not legal advice.</p>
        <p className="m-0 whitespace-pre-wrap rounded-md bg-[var(--surface-2)] p-4 text-[14px] text-[var(--ink)]">{words}</p>
        <div><Button className={small} onClick={async () => toast(await copyText(words) ? 'Copied' : 'Could not copy it', 'success')}><Icon name="share" size={14} />Copy the words</Button></div>
      </div>
    </Card>
  );
}
