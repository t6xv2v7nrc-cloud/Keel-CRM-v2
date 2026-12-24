import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Card, Empty, Help, Icon, useToast } from '../../components/ui';
import { copyFormatted, copyText } from '../../lib/clipboard';
import { clockTime, money, moneyExact, shortDate } from '../../lib/format';
import { todayIso } from '../../lib/calls';
import { saveFile } from '../../lib/files';
import { emailProblem } from '../../lib/email';
import { activeSettings } from '../../lib/settings';
import { missingBusiness } from '../../lib/business';
import { addressBox, focusRank, recordFor, whyNotSendable } from '../../lib/councils';
import type { MailingList, OfficerRecord, SendKind } from '../../lib/councils';
import { councilOfEmail, councilOfOfficer } from '../../lib/councilPlaces';
import { matchesForProperty } from '../../lib/matchRules';
import {
  alertRecipients, boroughHomes, digestBoroughs, digestPicks, digestRecipients, fullList, fullListCsv, londonOfficer, mailerReady, mailtoFor, nominationsFrom, oneHomeExtras,
} from '../../lib/mailer';
import type { Sendable } from '../../lib/mailer';
import { againstWords, areaFigures, mailAddress, mailDoc, mailHtml, mailMinWidth, mailRate, mailSubject, mailText, mailType, mailWhatsApp, signatureDetails } from '../../lib/mailerFormat';
import type { AreaFigures, MailOptions } from '../../lib/mailerFormat';
import type { InlineImage } from '../../lib/outlook';
import { OutlookSendButton } from '../outlook/Outlook';
import {
  useAddCouncilMailboxes, useApplicants, useMatchOptions, useOfficers, useOfficerSends, useOutlook, usePatchMySettings, usePeople, useProviders, useRecordMailerSend, useSaveSettings, useSettings,
} from '../../lib/hooks';
import { LONDON_BOROUGHS } from '../../lib/london';
import type { Unlisted } from '../../lib/councilActivity';
import type { CouncilData } from '../councils/useCouncilActivity';
import { BeforeYouSend, lower, Note, plural, small, tick, TONES, WhatsAppVersion } from './parts';
import { EmailPreview } from './EmailPreview';
import { LondonMap } from './LondonMap';
import type { Reach } from './LondonMap';
import { CheckFirst, FoundMailboxes, HeldBack, PastMailers } from './MailerCards';

const box = 'w-full min-w-0 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)]';
const link = 'text-[13px] font-medium text-[var(--link)] hover:underline';

type Mode = 'all' | 'borough' | 'home';
const KIND: Record<Mode, SendKind> = { all: 'bulk', borough: 'digest', home: 'alert' };
const LOGO: () => Promise<InlineImage[]> = async () => {
  const blob = await (await fetch('/email-logo.png')).blob();
  const base64 = await new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1]); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });
  return [{ cid: 'keel-logo', name: 'keel-lettings.png', type: 'image/png', base64 }];
};

/** The Mailer: one place to write any list of homes, in the Keel mailer layout, with the real email beside it as it is
 *  put together. What goes (all of it, one borough, or one home), who gets it (councils on the map, or a partner
 *  agent), your own words, then send from Outlook. */
export function MailerView({ list, data }: { list: Sendable[]; data: CouncilData }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab');
  const asked = params.get('mode') ?? (tab === 'alerts' ? 'home' : tab === 'digest' ? 'borough' : 'all');
  const mode: Mode = asked === 'borough' || asked === 'home' ? asked : 'all';
  const go = (next: Record<string, string>) => setParams({ tab: 'mailer', ...next }, { replace: true });

  const { settings } = useSettings();
  const { officers } = useOfficers();
  const sends = useOfficerSends();
  const { data: applicants = [] } = useApplicants();
  const { providers } = useProviders();
  const matchOptions = useMatchOptions();
  const { myName, myProfile, canEditTeam } = usePeople();
  const { account } = useOutlook();
  const record = useRecordMailerSend();
  const patchMine = usePatchMySettings();
  const { toast } = useToast();

  const gate = mailerReady();
  const missing = missingBusiness(activeSettings().business);
  const fromClients = useMemo(() => nominationsFrom(applicants), [applicants]);
  const ready = useMemo(() => list.filter((s) => s.blockers.length === 0), [list]);

  // ── What goes ──
  const [audience, setAudience] = useState<'councils' | 'partner'>('councils');
  const partner = audience === 'partner';
  // a partner agent gets everything with its LHA shown; councils only what is within the LHA in London, unless ticked
  const [wantOver, setWantOver] = useState<boolean | null>(null);
  const [wantOutside, setWantOutside] = useState<boolean | null>(null);
  const includeOver = wantOver ?? partner, includeOutside = wantOutside ?? partner;
  const boroughs = useMemo(() => {
    const s = activeSettings();
    const stocked = ready.flatMap((x) => x.borough ?? []);
    return [...new Set([...s.focusBoroughs, ...s.wishlistBoroughs, ...digestBoroughs(officers), ...stocked])].sort((a, b) => focusRank(a) - focusRank(b) || a.localeCompare(b));
  }, [officers, ready]);
  const borough = params.get('borough') || boroughs.find((b) => boroughHomes(b, ready).length > 0) || boroughs[0] || '';
  const homeId = params.get('home') && ready.some((s) => s.property.id === params.get('home')) ? params.get('home')! : ready[0]?.property.id ?? '';
  const home = ready.find((s) => s.property.id === homeId) ?? null;

  const all = useMemo(() => fullList(ready, { includeOver, includeOutside }), [ready, includeOver, includeOutside]);
  const pool = useMemo(() => (mode === 'all' ? all.items : mode === 'borough' ? boroughHomes(borough, ready, { includeOver, includeOutside }) : home ? [home] : []),
    [mode, all, borough, ready, includeOver, includeOutside, home]);
  const best = useMemo(() => new Set(mode === 'borough' ? digestPicks(borough, ready, { includeOver, includeOutside }).map((s) => s.property.id) : pool.map((s) => s.property.id)), [mode, borough, ready, includeOver, includeOutside, pool]);
  // ticks put in or taken out by hand, on top of the standard choice
  const [picked, setPicked] = useState<Map<string, boolean>>(new Map());
  const isIn = (s: Sendable) => picked.get(s.property.id) ?? best.has(s.property.id);
  const chosen = pool.filter(isIn);
  const pick = (items: Sendable[], on: boolean) => setPicked((m) => { const n = new Map(m); for (const s of items) n.set(s.property.id, on); return n; });
  const doc = useMemo(() => mailDoc(chosen, { noDepositProviders: settings.noDepositProviders }), [pool, picked, best, settings.noDepositProviders]); // eslint-disable-line react-hooks/exhaustive-deps
  const poolDoc = useMemo(() => mailDoc(pool), [pool]);

  // ── Who gets it ──
  const [includeLondon, setIncludeLondon] = useState(false);
  const alert = useMemo(() => (mode === 'home' && home && !partner
    ? alertRecipients(home, matchesForProperty(home.property, applicants, { ...matchOptions, showOutsideLondon: includeLondon }), officers, { includeLondon }) : null),
  [mode, home, partner, applicants, matchOptions, officers, includeLondon]);
  const bulk = useMemo(() => (mode === 'home' ? null : digestRecipients(mode === 'borough' ? borough : null, officers, sends, { nominatedFromClients: fromClients })), [mode, borough, officers, sends, fromClients]);
  const to: MailingList = alert?.list ?? bulk?.list ?? { to: [], addresses: [], left: [] };
  const recent = bulk?.recent;
  // anyone who had a list in the last 30 days starts unticked, also when the sends log arrives after the list; a tick
  // put back by hand stays
  const [off, setOff] = useState<Set<string>>(new Set());
  const flagged = useRef(new Set<string>());
  const recentKey = [...(recent ?? [])].sort().join();
  useEffect(() => {
    const fresh = [...(recent ?? [])].filter((id) => !flagged.current.has(id));
    if (!fresh.length) return;
    fresh.forEach((id) => flagged.current.add(id));
    setOff((d) => new Set([...d, ...fresh]));
  }, [recentKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const going = to.to.filter((t) => !off.has(String(t.officer.id)));
  const [agent, setAgent] = useState({ name: '', email: '' });
  const agentEmail = agent.email.trim().toLowerCase();
  const agentRefused = useMemo(() => {
    if (!agentEmail) return null;
    if (emailProblem(agentEmail)) return emailProblem(agentEmail);
    const rec = recordFor({ email: agentEmail, phone: null }, officers);
    if (rec) return whyNotSendable(rec, { nominatedFromClients: fromClients(rec) }) ? `On your officer list and not to be emailed: ${lower(whyNotSendable(rec, { nominatedFromClients: fromClients(rec) })!)}` : 'On your officer list: send to councils instead, so the rules and the record apply';
    if (councilOfEmail(agentEmail) || /\.gov\.uk$/.test(agentEmail)) return 'A council address: add them under Officers first, so opt-outs are kept to';
    return null;
  }, [agentEmail, officers, fromClients]);
  const addresses = partner ? (agentEmail && !agentRefused ? [agent.email.trim()] : []) : [...new Map(going.map((t) => [t.address.toLowerCase(), t.address])).values()];
  const person = !partner && going.length === 1 && !going[0].officer.send_to_mailbox?.trim() ? going[0].officer.name : null;

  // ── The words ──
  const [note, setNote] = useState('');
  const [typedSubject, setTypedSubject] = useState<string | null>(null);
  const words = { one: mode === 'home', borough: mode === 'borough' ? borough : null, note };
  const subject = typedSubject?.trim() || mailSubject(doc, words);
  const options: MailOptions = {
    ...words, greeting: partner ? agent.name : person, stop: !partner, extra: mode === 'home' && home ? oneHomeExtras(home.property) : [],
    signature: signatureDetails(myName, account?.email ?? myProfile?.email, settings),
  };
  const html = mailHtml(doc, { ...options, logo: '/email-logo.png' });
  const text = mailText(doc, options);
  const href = mailtoFor(addresses, { subject, body: text });
  const properties = chosen.map((s) => s.property);

  // ── Sending ──
  const blocked = !gate.ok || !chosen.length || !addresses.length;
  const which = JSON.stringify([mode, audience, borough, homeId, addresses, properties.map((p) => p.id)]);
  const [sent, setSent] = useState<{ which: string; at: string; n: number } | null>(null);
  const done = sent?.which === which ? sent : null;
  const audienceWords = partner ? (agent.name.trim() || agentEmail) : `${plural(addresses.length, 'address', 'addresses')} at ${plural(new Set(going.map((t) => councilOfOfficer(t.officer)?.name ?? t.address)).size, 'council')}`;
  const save = () => {
    if (done) return;
    // everyone just sent to is now "had a list lately": keep them as they are, so the screen still says what went
    going.forEach((t) => flagged.current.add(String(t.officer.id)));
    record.mutate({ to: partner ? [] : going, kind: KIND[mode], subject, properties, partner: partner ? { name: agent.name, email: agent.email.trim() } : null }, {
      onSuccess: () => { setSent({ which, at: new Date().toISOString(), n: addresses.length }); toast(`Recorded: ${plural(chosen.length, 'home')} to ${audienceWords}`, 'success'); },
      onError: (e) => toast((e as Error).message, 'danger'),
    });
    if (partner) patchMine.mutate((s) => ({ mailPartners: [{ name: agent.name.trim(), email: agent.email.trim() }, ...s.mailPartners.filter((x) => x.email.toLowerCase() !== agentEmail)].slice(0, 12) }));
  };
  const copyEmail = async () => {
    // Outlook adds your signature by itself, so the copy stops at "Kind regards,"
    const laidOut = await copyFormatted(mailHtml(doc, { ...options, signature: null, stop: options.stop }), mailText(doc, { ...options, signature: null }));
    toast(laidOut ? 'Copied with its layout: paste it into a new Outlook email, above your signature' : 'Could not copy the layout on this device. Send from Outlook instead.', laidOut ? 'success' : 'danger');
  };
  const copyBcc = async () => {
    const ok = await copyText(partner ? agent.email.trim() : addressBox({ to: going }));
    toast(ok ? (addresses.length > 1 ? 'Addresses copied: paste them into Bcc' : 'Address copied') : 'Could not copy. Press and hold to copy instead.', ok ? 'success' : 'danger');
  };
  const spreadsheet = () => { saveFile(`keel-homes-${todayIso()}.csv`, fullListCsv(chosen), 'text/csv;charset=utf-8'); toast('Spreadsheet saved', 'success'); };

  const [view, setView] = useState<'computer' | 'phone'>(() => (window.innerWidth < 640 ? 'phone' : 'computer'));
  const [whole, setWhole] = useState(false);
  const toLondon = !partner && going.some((t) => londonOfficer(t.officer));
  const outside = chosen.filter((s) => s.checks.london === false).length;
  const over = chosen.filter((s) => s.over).length;
  const guesses = chosen.filter((s) => s.lhaGuess);

  const MODES: Array<{ k: Mode; icon: 'list' | 'pin' | 'building'; title: string; sub: string }> = [
    { k: 'all', icon: 'list', title: 'Full list', sub: `${plural(all.items.length, 'home')}, every council` },
    { k: 'borough', icon: 'pin', title: 'One borough', sub: 'Theirs and next door' },
    { k: 'home', icon: 'building', title: 'One home', sub: 'Officers it suits' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <BeforeYouSend why={gate.ok ? null : gate.why} missing={missing} />
      <div role="group" aria-label="What to send" className="grid grid-cols-3 gap-2">
        {MODES.map((m) => (
          <button key={m.k} type="button" aria-pressed={mode === m.k} onClick={() => { setPicked(new Map()); setTypedSubject(null); go(m.k === 'all' ? {} : { mode: m.k }); }}
            className={`flex min-w-0 flex-col gap-1 rounded-lg border bg-[var(--surface)] p-3 text-left shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:gap-3 sm:p-4 ${mode === m.k ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]' : 'border-[var(--line)] hover:border-[var(--accent)]'}`}>
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md ${mode === m.k ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'}`}><Icon name={m.icon} size={17} /></span>
            <span className="min-w-0"><span className="block text-[14px] font-semibold text-[var(--ink)] sm:text-[15px]">{m.title}</span><span className="block text-[12px] text-[var(--ink-muted)] sm:text-[13px]">{m.sub}</span></span>
          </button>
        ))}
      </div>

      {ready.length === 0 ? (
        <Card><Empty icon="building" title="Nothing ready to send">Every available home can go once Keel knows what kind of home it is, its rent and its LHA area. See what each one needs under Held back.</Empty></Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Panel n={1} title="What goes">
              {mode === 'borough' && (
                <select value={borough} aria-label="Borough" onChange={(e) => { setPicked(new Map()); go({ mode: 'borough', borough: e.target.value }); }} className={`${box} h-11 px-2`}>
                  {boroughs.map((b) => <option key={b} value={b}>{focusRank(b) === 0 ? '★ ' : ''}{b}</option>)}
                </select>
              )}
              {mode === 'home' && (
                <select value={homeId} aria-label="Home" onChange={(e) => go({ mode: 'home', home: e.target.value })} className={`${box} h-11 px-2`}>
                  {ready.map((s) => <option key={s.property.id} value={s.property.id}>{mailAddress(s.property)}, {money(s.checks.lha?.rent ?? s.property.rent_pcm ?? 0)}</option>)}
                </select>
              )}
              {mode === 'home' && home ? <OneHome s={home} /> : (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <Figure n={doc.homes.length} label={doc.homes.length === 1 ? 'home' : 'homes'} />
                    <Figure n={doc.sections.length} label={doc.sections.length === 1 ? 'area' : 'areas'} />
                    <Figure n={doc.homes.length - over} label="within LHA" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Option checked={includeOver} onChange={setWantOver}>Include homes over the LHA{!includeOver && mode === 'all' && all.leftOver ? ` (${all.leftOver} left out)` : ''}</Option>
                    <Option checked={includeOutside} onChange={setWantOutside}>Include homes outside Greater London{!includeOutside && mode === 'all' && all.leftOutside ? ` (${all.leftOutside} left out)` : ''}</Option>
                  </div>
                  {pool.length > 0 ? <AreaPicker pool={pool} figures={areaFigures(poolDoc)} poolSections={poolDoc.sections.map((s) => ({ heading: s.heading, homes: s.rows.flatMap((r) => r.homes) }))} isIn={isIn} pick={pick} />
                    : <Note tone="note" icon="alert">Nothing ready to send{mode === 'borough' ? ` in or around ${borough}` : ''}. Tick a box above to include more.</Note>}
                </>
              )}
            </Panel>

            <Panel n={2} title="Who gets it">
              <div role="group" aria-label="Send to" className="grid grid-cols-2 gap-1 rounded-md border border-[var(--line)] bg-[var(--paper-2)] p-1">
                {([['councils', 'Councils'], ['partner', 'A partner agent']] as const).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={audience === k} onClick={() => setAudience(k)}
                    className={`rounded px-2 py-1.5 text-[13px] font-medium ${audience === k ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)]'}`}>{label}</button>
                ))}
              </div>
              {partner ? (
                <div className="flex flex-col gap-2">
                  <input value={agent.name} onChange={(e) => setAgent((a) => ({ ...a, name: e.target.value }))} placeholder="Their first name" aria-label="Agent's name" className={`${box} h-10`} />
                  <input type="email" value={agent.email} onChange={(e) => setAgent((a) => ({ ...a, email: e.target.value }))} placeholder="Their email" aria-label="Agent's email" className={`${box} h-10`} />
                  {agentRefused && <span className="text-[13px]" style={{ color: 'var(--note-fg)' }}>{agentRefused}</span>}
                  {settings.mailPartners.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {settings.mailPartners.map((p) => <button key={p.email} type="button" onClick={() => setAgent(p)} className="rounded-full border border-[var(--line-strong)] px-3 py-1.5 text-[13px] text-[var(--ink)] hover:border-[var(--accent)]">{p.name || p.email}</button>)}
                    </div>
                  )}
                  <span className="text-[12px] text-[var(--ink-muted)]">An agent gets every home, each rent beside its LHA rate. Remembered for next time once sent.</span>
                </div>
              ) : (
                <Councils to={to} off={off} setOff={setOff} recent={recent} sends={sends} going={going} addresses={addresses} chosen={chosen} mode={mode} alert={alert}
                  includeLondon={includeLondon} setIncludeLondon={setIncludeLondon} outsideHome={home?.checks.london === false} found={data.unlisted.filter((u) => u.mailbox)} borough={mode === 'borough' ? borough : null} />
              )}
            </Panel>

            <Panel n={3} title="Your words" aside={<Help topic="mailerLayout" />}>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">Subject</span>
                <input value={typedSubject ?? mailSubject(doc, words)} onChange={(e) => setTypedSubject(e.target.value)} onBlur={() => { if (!typedSubject?.trim()) setTypedSubject(null); }} className={`${box} h-10`} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">A line of your own (optional)</span>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Goes under the greeting" className={`${box} py-2`} />
              </label>
              <Deposit doc={doc} chosen={chosen} providers={providers} canEdit={canEditTeam} />
              <JobTitle value={settings.jobTitle} onSave={(jobTitle) => patchMine.mutate(() => ({ jobTitle }), { onSuccess: () => toast('Job title saved', 'success'), onError: (e) => toast((e as Error).message, 'danger') })} />
            </Panel>
          </div>

          <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[76px]">
            <Card className="overflow-hidden">
              <div className="flex flex-col gap-1 border-b border-[var(--line)] px-4 py-3 text-[13px]">
                <div className="flex items-start gap-2">
                  <span className="w-[52px] shrink-0 text-[var(--ink-muted)]">{addresses.length > 1 ? 'Bcc' : 'To'}</span>
                  <span className="min-w-0 flex-1 break-words text-[var(--ink)]">{addresses.length ? (addresses.length === 1 ? addresses[0] : audienceWords) : <span className="text-[var(--ink-muted)]">Nobody picked yet</span>}</span>
                  <span className="flex shrink-0 rounded-md border border-[var(--line)] bg-[var(--paper-2)] p-0.5" role="group" aria-label="Preview as">
                    {(['computer', 'phone'] as const).map((v) => (
                      <button key={v} type="button" aria-pressed={view === v} aria-label={v === 'phone' ? 'As on a phone' : 'As on a computer'} title={v === 'phone' ? 'As on a phone' : 'As on a computer'} onClick={() => setView(v)}
                        className={`grid h-8 w-9 place-items-center rounded ${view === v ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)]'}`}><Icon name={v === 'phone' ? 'smartphone' : 'monitor'} size={15} /></button>
                    ))}
                  </span>
                </div>
                <div className="flex gap-2"><span className="w-[52px] shrink-0 text-[var(--ink-muted)]">Subject</span><strong className="min-w-0 break-words font-semibold text-[var(--ink)]">{subject}</strong></div>
              </div>
              {chosen.length === 0 ? <Empty icon="mail" title="No homes picked">Tick some homes and the email writes itself here.</Empty> : (
                <>
                  <div className="relative" style={{ background: 'var(--paper-2)' }}>
                    <div className={`overflow-hidden ${whole ? '' : 'max-h-[min(54vh,600px)] lg:overflow-y-auto'}`}><EmailPreview html={html} view={view} min={mailMinWidth(doc.mixed)} /></div>
                    {!whole && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 lg:hidden" style={{ background: 'linear-gradient(to top, rgba(255,255,255,0.95), rgba(255,255,255,0))' }} />}
                  </div>
                  <button type="button" onClick={() => setWhole((v) => !v)} aria-expanded={whole} className="flex w-full items-center justify-center gap-1 border-t border-[var(--line)] px-4 py-2 text-[13px] font-medium text-[var(--link)] hover:bg-[var(--surface-2)]">
                    <Icon name="chevronDown" size={14} className={whole ? 'rotate-180' : ''} />{whole ? 'Show less' : 'Show the whole email'}
                  </button>
                </>
              )}
              <div className="flex flex-col gap-2.5 border-t border-[var(--line)] px-4 py-3">
                {over > 0 && !partner && <Note tone="danger" icon="x"><strong className="font-semibold">{plural(over, 'home')} over the LHA</strong>: the email shows each rate and how far over.</Note>}
                {outside > 0 && toLondon && <Note tone="note" icon="alert">{plural(outside, 'home')} outside Greater London going to London councils, by your choice.</Note>}
                {guesses.length > 0 && <Note tone="note" icon="alert">{guesses.length === 1 ? '1 home has' : `${guesses.length} homes have`} an LHA area marked TBC, so the rate printed is Keel's estimate: {guesses.slice(0, 3).map((s) => mailAddress(s.property).split(',')[0]).join('; ')}{guesses.length > 3 ? ` and ${guesses.length - 3} more` : ''}.</Note>}
                {done ? (
                  <p className="keel-rise m-0 flex items-center gap-2 rounded-md px-3 py-2 text-[14px] font-medium" style={TONES.good}><Icon name="check" size={16} strokeWidth={3} />Sent and recorded at {clockTime(done.at)}, to {plural(done.n, 'address', 'addresses')}. Replies show under Past mailers.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <OutlookSendButton to={addresses} subject={subject} body={text} html={mailHtml(doc, { ...options, logo: 'cid:keel-logo' })} images={LOGO} disabled={blocked} what={`${plural(chosen.length, 'home')} to ${audienceWords}`} onSent={save} />
                    <Button variant={account ? 'secondary' : 'primary'} className={small} disabled={!gate.ok || !chosen.length} onClick={copyEmail}><Icon name="file" size={14} />Copy the email</Button>
                    <Button className={small} disabled={blocked} onClick={copyBcc}><Icon name="users" size={14} />Copy {addresses.length > 1 ? 'addresses' : 'address'}</Button>
                    {href && !blocked && <a href={href} onClick={save} className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--accent)]"><Icon name="mail" size={14} />Open in my email</a>}
                    <Button variant="ghost" className={small} busy={record.isPending} disabled={blocked || record.isPending} onClick={save}><Icon name="check" size={14} />I've sent it</Button>
                    <Button variant="ghost" className={small} disabled={!chosen.length} onClick={spreadsheet}><Icon name="download" size={14} />Spreadsheet</Button>
                  </div>
                )}
                {!done && <p className="m-0 text-[12px] text-[var(--ink-muted)]">{account ? 'Send from Outlook asks first, then sends and records it. ' : <>Connect your Outlook in <Link to="/settings#myoutlook" className="text-[var(--link)] hover:underline">My settings</Link> to send from here in one go. </>}Copied and sent it yourself? Press I've sent it, so nobody gets it twice.</p>}
                {!partner && gate.ok && chosen.length > 0 && (
                  <WhatsAppVersion key={which} kind={KIND[mode]} to={to} off={off} subject={subject} properties={properties} disabled={!gate.ok}
                    text={(greeting, name) => mailWhatsApp(doc, { ...options, greeting, myName: name })} />
                )}
              </div>
            </Card>
          </div>
        </div>
      )}

      <FoundMailboxes found={data.unlisted} />
      <CheckFirst list={ready.filter((s) => s.lhaGuess)} />
      <HeldBack held={list.filter((s) => s.blockers.length > 0)} />
      <PastMailers results={data.results} officers={officers} />
    </div>
  );
}

// ── Pieces ─────────────────────────────────────────────────────────

function Panel({ n, title, aside, children }: { n: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[12px] font-semibold text-[var(--accent-ink)]">{n}</span>
        <h3 className="m-0 text-[15px] font-semibold text-[var(--ink)]">{title}</h3>
        {aside && <span className="ml-auto">{aside}</span>}
      </div>
      {children}
    </Card>
  );
}

const Figure = ({ n, label }: { n: number; label: string }) => (
  <div className="rounded-md bg-[var(--surface-2)] px-1 py-2"><div className="text-[22px] font-semibold leading-tight tabular-nums text-[var(--ink)]">{n}</div><div className="text-[12px] text-[var(--ink-muted)]">{label}</div></div>
);

function Option({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <label className="flex cursor-pointer items-start gap-2 text-[14px] text-[var(--ink)]"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className={tick} /><span>{children}</span></label>;
}

/** One home: its rent on a line with the LHA rate marked, so the gap can be seen at a glance. */
function OneHome({ s }: { s: Sendable }) {
  const r = mailRate(s.property, s.checks);
  const rent = s.checks.lha?.rent ?? s.property.rent_pcm ?? 0;
  if (!r) return null;
  const top = Math.max(rent, r.rate) * 1.12;
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[14px] text-[var(--ink)]"><strong className="font-semibold">{mailAddress(s.property)}</strong><span className="block text-[13px] text-[var(--ink-muted)]">{mailType(s.property, s.checks)}</span></div>
      <div role="img" aria-label={`Rent ${moneyExact(rent)}, LHA rate ${moneyExact(r.rate)}, ${againstWords(r)}`}>
        <div className="relative h-4 rounded-[4px] bg-[var(--surface-2)]">
          <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${(rent / top) * 100}%`, background: s.over ? 'var(--viz-late)' : 'var(--viz-in)' }} />
          <span className="absolute -bottom-1 -top-1 w-[2px]" style={{ left: `${(r.rate / top) * 100}%`, background: 'var(--ink)' }} />
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-[13px] text-[var(--ink)]"><span>Rent <strong className="font-semibold">{moneyExact(rent)}</strong></span><span>LHA <strong className="font-semibold">{moneyExact(r.rate)}</strong>, {againstWords(r)}</span></div>
      </div>
    </div>
  );
}

/** The areas in the email as bars: how many homes, how many within the LHA, and the rents. Each can be ticked out, or
 *  opened to pick its homes one by one. */
function AreaPicker({ pool, figures, poolSections, isIn, pick }: {
  pool: Sendable[]; figures: AreaFigures[]; poolSections: Array<{ heading: string; homes: Sendable[] }>; isIn: (s: Sendable) => boolean; pick: (items: Sendable[], on: boolean) => void;
}) {
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(...figures.map((f) => f.homes));
  const order = figures.map((f, i) => ({ f, homes: poolSections[i].homes })).sort((a, b) => b.f.homes - a.f.homes || a.f.heading.localeCompare(b.f.heading));
  const shown = more ? order : order.slice(0, 7);
  const anyOver = figures.some((f) => f.over > 0);
  const inAll = pool.filter(isIn).length;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--ink-muted)]">
        <span className="font-medium">Homes by area</span>
        {anyOver && <><Key colour="var(--viz-in)">Within LHA</Key><Key colour="var(--viz-late)">Over</Key></>}
        <button type="button" className={`ml-auto ${link}`} onClick={() => pick(pool, inAll < pool.length)}>{inAll < pool.length ? `Tick all ${pool.length}` : 'Untick all'}</button>
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map(({ f, homes }) => {
          const n = homes.filter(isIn).length;
          const isOpen = open === f.heading;
          return (
            <li key={f.heading} className="border-b border-[var(--line)] last:border-0">
              <div className={`flex items-center gap-2.5 py-1.5 ${n ? '' : 'opacity-55'}`}>
                <input type="checkbox" aria-label={`${f.heading}: ${plural(f.homes, 'home')}`} checked={n > 0} ref={(el) => { if (el) el.indeterminate = n > 0 && n < homes.length; }} onChange={() => pick(homes, n < homes.length)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" />
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : f.heading)} className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_96px_44px] items-center gap-2 text-left" title="Pick homes one by one">
                  <span className="min-w-0"><span className="block break-words text-[13px] font-medium text-[var(--ink)]">{f.heading}</span><span className="block text-[12px] tabular-nums text-[var(--ink-muted)]">{f.low === f.high ? money(f.low) : `${money(f.low)} to ${money(f.high)}`}</span></span>
                  <span aria-hidden className="flex h-3 gap-[2px]">
                    {f.within > 0 && <span className={f.over ? '' : 'rounded-r-[4px]'} style={{ width: `${(f.within / max) * 100}%`, background: 'var(--viz-in)' }} />}
                    {f.over > 0 && <span className="rounded-r-[4px]" style={{ width: `${(f.over / max) * 100}%`, background: 'var(--viz-late)' }} />}
                  </span>
                  <span className="flex items-center justify-end gap-1 text-[13px] font-semibold tabular-nums text-[var(--ink)]">{n < homes.length && n > 0 ? `${n}/` : ''}{f.homes}<Icon name="chevronDown" size={12} className={`text-[var(--ink-muted)] ${isOpen ? 'rotate-180' : ''}`} /></span>
                </button>
              </div>
              {isOpen && (
                <ul className="keel-rise m-0 mb-2 flex list-none flex-col gap-1 rounded-md bg-[var(--surface-2)] p-2">
                  {homes.map((s) => { const r = mailRate(s.property, s.checks); return (
                    <li key={s.property.id}><label className="flex cursor-pointer items-start gap-2 text-[13px] text-[var(--ink)]"><input type="checkbox" checked={isIn(s)} onChange={(e) => pick([s], e.target.checked)} className={tick} />
                      <span className="min-w-0 break-words">{mailAddress(s.property)}<span className="block text-[12px] text-[var(--ink-muted)]">{mailType(s.property, s.checks)}, {money(s.checks.lha?.rent ?? 0)}{r ? `, ${againstWords(r)}` : ''}</span></span></label></li>
                  ); })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {order.length > 7 && <button type="button" onClick={() => setMore((v) => !v)} className={`self-start ${link}`}>{more ? 'Show fewer areas' : `Show all ${order.length} areas`}</button>}
    </div>
  );
}

const Key = ({ colour, children }: { colour: string; children: ReactNode }) => <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: colour }} />{children}</span>;

/** Which councils get it: London on a small map to tap, the count, and everyone by name when opened. */
function Councils({ to, off, setOff, recent, sends, going, addresses, chosen, mode, alert, includeLondon, setIncludeLondon, outsideHome, found, borough }: {
  to: MailingList; off: Set<string>; setOff: React.Dispatch<React.SetStateAction<Set<string>>>; recent?: Set<string>; sends: ReturnType<typeof useOfficerSends>;
  going: MailingList['to']; addresses: string[]; chosen: Sendable[]; mode: Mode; alert: ReturnType<typeof alertRecipients> | null;
  includeLondon: boolean; setIncludeLondon: (v: boolean) => void; outsideHome: boolean; found: Unlisted[]; borough: string | null;
}) {
  const [show, setShow] = useState(false);
  const nameOf = (o: OfficerRecord) => councilOfOfficer(o)?.name ?? 'Elsewhere';
  const byCouncil = useMemo(() => {
    const m = new Map<string, MailingList['to']>();
    for (const t of to.to) m.set(nameOf(t.officer), [...(m.get(nameOf(t.officer)) ?? []), t]);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [to]);
  const members = new Map(byCouncil);
  const homes = new Map<string, number>();
  for (const s of chosen) if (s.borough) homes.set(s.borough, (homes.get(s.borough) ?? 0) + 1);
  const isOn = (t: MailingList['to'][number]) => !off.has(String(t.officer.id));
  const reach = (b: string): Reach => { const m = members.get(b); return m ? (m.some(isOn) ? 'gets' : 'off') : b === borough || (homes.has(b) && mode === 'all') ? 'nobody' : 'none'; };
  const toggle = (who: MailingList['to'], on: boolean) => setOff((d) => { const n = new Set(d); for (const t of who) { if (on) n.delete(String(t.officer.id)); else n.add(String(t.officer.id)); } return n; });
  const again = going.filter((t) => recent?.has(String(t.officer.id))).length;
  const recentOff = to.to.filter((t) => !isOn(t) && recent?.has(String(t.officer.id))).length;
  const councils = new Set(going.map((t) => nameOf(t.officer)));
  const outsideLondon = [...councils].filter((c) => !LONDON_BOROUGHS.has(c)).length;
  const gap = [...homes.keys()].filter((b) => !members.has(b)).length;
  const lastList = (o: OfficerRecord) => sends.filter((x) => x.officer_id === String(o.id) && x.kind !== 'alert').map((x) => x.sent_at).sort().pop();
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[14px] text-[var(--ink)]">
        <strong className="text-[22px] font-semibold tabular-nums">{councils.size}</strong> {councils.size === 1 ? 'council' : 'councils'}, {plural(addresses.length, 'address', 'addresses')}{outsideLondon ? `, ${outsideLondon} outside London` : ''}
        {recentOff > 0 && <span className="block text-[13px]" style={{ color: 'var(--note-fg)' }}>{recentOff} left out: they had a list in the last 30 days</span>}
        {again > 0 && <span className="block text-[13px]" style={{ color: 'var(--note-fg)' }}>{again} of these had a list in the last 30 days</span>}
        {mode === 'home' && alert && <span className="block text-[13px] text-[var(--ink-muted)]">It suits {plural(alert.clients, 'client')} referred by a housing officer.{alert.notListed.length > 0 ? ` Not on your officer list: ${alert.notListed.join(', ')}.` : ''}</span>}
      </p>
      {mode === 'home' && outsideHome && (
        <label className="flex items-start gap-2 rounded-md px-3 py-2 text-[13px]" style={TONES.note}><input type="checkbox" checked={includeLondon} onChange={(e) => setIncludeLondon(e.target.checked)} className={tick} />
          <span>Outside Greater London, so not sent to London officers as standard{alert?.londonHeld ? ` (${alert.londonHeld} held back)` : ''}. Include them</span></label>
      )}
      <LondonMap reach={reach} homes={homes} onToggle={(b) => { const m = members.get(b) ?? []; toggle(m, !m.some(isOn)); }} />
      {mode === 'all' && gap > 0 && (
        <p className="m-0 text-[13px] text-[var(--ink)]">{plural(gap, 'council')} with homes in this email {gap === 1 ? 'has' : 'have'} nobody you may send to.{' '}
          {found.length > 0 ? <a href="#mailboxes" className="font-medium text-[var(--link)] hover:underline">Add the {plural(found.length, 'team mailbox', 'team mailboxes')} from your Outlook</a> : <Link to="/councils?tab=officers" className="font-medium text-[var(--link)] hover:underline">Add a contact or mailbox</Link>}</p>
      )}
      {borough && !to.to.length && <NobodyThere borough={borough} found={found.filter((u) => u.council === borough)} />}
      {(to.to.length > 0 || to.left.length > 0) && <button type="button" aria-expanded={show} onClick={() => setShow((v) => !v)} className={`self-start ${link}`}>{show ? 'Hide the names' : 'Show who, by name'}</button>}
      {show && (
        <div className="flex max-h-[340px] flex-col gap-2.5 overflow-y-auto rounded-md border border-[var(--line)] p-3">
          {byCouncil.map(([name, people]) => (
            <div key={name}>
              <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-[var(--ink)]"><input type="checkbox" checked={people.some(isOn)} ref={(el) => { if (el) el.indeterminate = people.some(isOn) && !people.every(isOn); }} onChange={() => toggle(people, !people.some(isOn))} className="h-4 w-4 accent-[var(--accent)]" />{name}</label>
              {people.map((t) => (
                <label key={String(t.officer.id)} className="ml-6 mt-1 flex cursor-pointer items-start gap-2 text-[13px] text-[var(--ink)]">
                  <input type="checkbox" checked={isOn(t)} onChange={(e) => toggle([t], e.target.checked)} className={tick} />
                  <span className="min-w-0 break-words">{t.officer.name && !t.officer.send_to_mailbox?.trim() ? <>{t.officer.name}<span className="block break-all text-[12px] text-[var(--ink-muted)]">{t.address}</span></> : <span className="break-all">{t.address}</span>}
                    {recent?.has(String(t.officer.id)) && <span className="block text-[12px]" style={{ color: 'var(--note-fg)' }}>Had a list {lastList(t.officer) ? shortDate(lastList(t.officer)!) : 'in the last 30 days'}</span>}</span>
                </label>
              ))}
            </div>
          ))}
          {to.left.length > 0 && <p className="m-0 text-[12px] text-[var(--ink-muted)]">Left out by the rules: {countWhys(to.left.map((l) => l.why))}. <Link to="/councils?tab=officers" className="text-[var(--link)] hover:underline">See Officers</Link></p>}
        </div>
      )}
    </div>
  );
}

/** A borough with nobody the rules allow: add the mailbox you already write to there in one tap, or a contact. */
function NobodyThere({ borough, found }: { borough: string; found: Unlisted[] }) {
  const add = useAddCouncilMailboxes();
  const { toast } = useToast();
  return (
    <div className="flex flex-col items-start gap-2 rounded-md px-3 py-2.5 text-[13px]" style={TONES.note}>
      <span>Nobody at {borough} you may send a list to yet.{found.length ? ' You already write to:' : ''}</span>
      {found.map((u) => (
        <Button key={u.address} className={`${small} max-w-full`} busy={add.isPending} disabled={add.isPending} onClick={() => add.mutate([u], { onSuccess: () => toast(`Added ${u.address}`, 'success'), onError: (e) => toast((e as Error).message, 'danger') })}>
          <Icon name="plus" size={14} /><span className="min-w-0 break-all">Add {u.address}</span></Button>
      ))}
      {!found.length && <Link to="/councils?tab=officers" className="font-medium text-[var(--link)] hover:underline">Add a contact or mailbox</Link>}
    </div>
  );
}

const countWhys = (whys: string[]) => {
  const m = new Map<string, number>();
  for (const w of whys) { const k = w.startsWith('On leave') ? 'On leave' : w; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].map(([k, n]) => `${n} ${lower(k)}`).join(', ');
};

/** "No deposit or RIA" is only written once the owner has said it of every supplier in the email. */
function Deposit({ doc, chosen, providers, canEdit }: { doc: ReturnType<typeof mailDoc>; chosen: Sendable[]; providers: Array<{ id: string; name: string }>; canEdit: boolean }) {
  const { settings } = useSettings();
  const save = useSaveSettings();
  const { toast } = useToast();
  if (doc.mixed || !doc.homes.length) return null;
  const ids = [...new Set(chosen.map((s) => s.property.provider_id).filter((x): x is string => !!x))];
  const named = ids.map((id) => providers.find((p) => p.id === id)).filter((p): p is { id: string; name: string } => !!p).sort((a, b) => a.name.localeCompare(b.name));
  const none = chosen.filter((s) => !s.property.provider_id).length;
  const set = (id: string, on: boolean) => save.mutate({ scope: 'team', value: { ...settings, noDepositProviders: on ? [...new Set([...settings.noDepositProviders, id])] : settings.noDepositProviders.filter((x) => x !== id) } }, { onError: (e) => toast((e as Error).message, 'danger') });
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 rounded-md border border-[var(--line)] px-3 py-2.5">
      <legend className="px-1 text-[13px] font-medium text-[var(--ink-muted)]">No deposit or RIA</legend>
      <span className="text-[12px] text-[var(--ink-muted)]">{doc.noDeposit ? 'The email says it, as it is true of every home in it.' : 'The email says it only when it is true of every home. Tick the suppliers who never ask for one.'}</span>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {named.map((p) => <Tickable key={p.id} on={settings.noDepositProviders.includes(p.id)} disabled={!canEdit || save.isPending} onChange={(v) => set(p.id, v)}>{p.name}</Tickable>)}
      </div>
      {none > 0 && <span className="text-[12px] text-[var(--ink-muted)]">{none === 1 ? '1 home has' : `${none} homes have`} no supplier recorded, so it cannot be said of {none === 1 ? 'it' : 'them'}.</span>}
    </fieldset>
  );
}

const Tickable = ({ on, disabled, onChange, children }: { on: boolean; disabled: boolean; onChange: (v: boolean) => void; children: ReactNode }) => (
  <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--ink)]"><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />{children}</label>
);

/** The job title in this person's signature ("Director"), saved for them alone. */
function JobTitle({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[13px] font-medium text-[var(--ink-muted)]">Your job title, for the signature</span>
      <input value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== value && onSave(v.trim())} placeholder="e.g. Director" className={`${box} h-10`} />
    </label>
  );
}

