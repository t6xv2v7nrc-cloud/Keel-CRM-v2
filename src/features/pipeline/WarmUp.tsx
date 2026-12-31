// Warm up (31 December 2026, his brief): one client who has cooled off at a time, where they stand, what is still needed, a
// drafted message to send, and the ways it can end: spoken to, replied, a next step, on ice, or closed. The rules are
// lib/warmUp.ts. Nothing is sent by itself, never to more than one person, and there is no closing in bulk. Their notes and
// health are never shown here.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Help, Icon, PageSkeleton } from '../../components/ui';
import { askForInfo } from '../applicants/AskInfo';
import { ClientMessage } from '../applicants/ClientMessage';
import type { SentBy } from '../applicants/ClientMessage';
import { ClosePanel } from '../applicants/CloseReferral';
import { IcePanel } from '../applicants/IceClient';
import { PhoneFix, SpokenFix, StepFix } from '../health/ClientFixes';
import { Line as Row } from '../health/pieces';
import { box, small, useSaid } from '../health/styles';
import { OutlookSendButton } from '../outlook/Outlook';
import type { useTriageInputs } from '../triage/useTriage';
import { ASK_SUBJECT } from '../../lib/askInfo';
import { BUCKET_LABEL } from '../../lib/buckets';
import type { Placed } from '../../lib/buckets';
import { todayIso } from '../../lib/calls';
import { copyText } from '../../lib/clipboard';
import { CHANNELS } from '../../lib/contacts';
import type { Channel } from '../../lib/contacts';
import { useTheyReplied } from '../../lib/healthHooks';
import { useActivities, useAddDeals, useAddNote, useDeals, useLogWhatsApp, useOfficers, usePeople, useProperties, useSetOutreach } from '../../lib/hooks';
import { rentShown } from '../../lib/lha';
import { askTheFloor, lhaFitOf } from '../../lib/matchRules';
import { shortAddress, wasSent } from '../../lib/progress';
import { councilOf, effectiveTier } from '../../lib/search';
import { activeSettings } from '../../lib/settings';
import { tierLabel } from '../../lib/tiering';
import type { Applicant, Call, Property } from '../../lib/types';
import { caseworkAddress, mailtoLink } from '../../lib/viewings';
import { closeCheck, DRAFTS, officerQuietEmail, officerTold, STANDINGS, stockFor, sureAbout, tryNote, tryWhat, warmUp, warmUpText } from '../../lib/warmUp';
import type { DraftKind, Line, Stock, WarmStep, WarmUp as Warm } from '../../lib/warmUp';
import { propertiesText, waNumber } from '../../lib/whatsapp';
import { tierMark } from './tierMark';

export interface WarmUpProps {
  /** everyone to go through, in the order of the list; kept as it was when this opened, so "3 of 66" stays true */
  order: string[];
  at: string;
  onAt: (id: string) => void;
  onBack: () => void;
  find: (id: string) => Applicant | undefined;
  placedOf: (id: string) => Placed | undefined;
  lines: { rows: Line[]; calls: Call[]; isLoading: boolean };
  tx: ReturnType<typeof useTriageInputs>;
}

export function WarmUp({ order, at, onAt, onBack, find, placedOf, lines, tx }: WarmUpProps) {
  const deals = useDeals(), homes = useProperties();
  // until the homes, the deals and the timeline are here, nobody can be said to have been answered, tried or matched
  if (lines.isLoading || deals.isLoading || homes.isLoading) return <PageSkeleton />;
  return <Queue order={order} at={at} onAt={onAt} onBack={onBack} find={find} placedOf={placedOf} lines={lines} tx={tx} />;
}

function Queue({ order, at, onAt, onBack, find, placedOf, lines, tx }: WarmUpProps) {
  const [queue] = useState(() => (order.includes(at) ? order : [at, ...order]));
  const i = Math.max(0, queue.indexOf(at));
  const cooled = (id: string) => placedOf(id)?.bucket === 'cooled';
  const next = queue.slice(i + 1).find(cooled) ?? null;
  const before = queue.slice(0, i).reverse().find((id) => !!find(id)) ?? null;
  const a = find(at);
  const top = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = top.current;
    if (el && (el.getBoundingClientRect().top < 0 || el.getBoundingClientRect().top > 220)) el.scrollIntoView({ block: 'start' });
  }, [at]);
  return (
    <Card className="keel-rise scroll-mt-[var(--land)]" id="warm-up">
      <div ref={top} className="flex scroll-mt-[var(--land)] flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--line)] px-4 py-2 sm:px-5">
        <Button variant="ghost" className="-ml-3 min-h-[44px] px-3 text-[14px]" onClick={onBack}><Icon name="chevronLeft" size={16} />Back to the list</Button>
        <span className="ml-auto text-[14px] tabular-nums text-[var(--ink-muted)]" aria-live="polite">Warm up: <strong className="font-semibold text-[var(--ink)]">{i + 1} of {queue.length}</strong></span>
        <Help topic="warmUp" />
        {before && <button type="button" onClick={() => onAt(before)} className="min-h-[44px] px-1 text-[14px] font-medium text-[var(--link)] hover:underline">Previous</button>}
      </div>
      {a ? <One key={a.id} a={a} placed={placedOf(a.id) ?? null} lines={lines} tx={tx} next={next} onNext={() => (next ? onAt(next) : onBack())} />
        : <div className="flex flex-wrap items-center gap-3 p-5 text-[15px] text-[var(--ink)]">This client is no longer in Keel.<Button onClick={() => (next ? onAt(next) : onBack())}>{next ? 'Next client' : 'Back to the list'}</Button></div>}
    </Card>
  );
}

type Panel = 'spoken' | 'replied' | 'step' | 'ice' | 'close';
const PANELS: Array<[Panel, string]> = [['spoken', "We've already spoken"], ['replied', 'They replied'], ['step', 'Book a next step'], ['ice', 'Put on ice'], ['close', 'Close']];

function One({ a, placed, lines, tx, next, onNext }: { a: Applicant; placed: Placed | null; lines: WarmUpProps['lines']; tx: WarmUpProps['tx']; next: string | null; onNext: () => void }) {
  const first = a.full_name.trim().split(/\s+/)[0] || 'them';
  const { data: timeline } = useActivities('applicant', a.id);
  const mine = useMemo(() => timeline ?? lines.rows.filter((l) => l.entity_id === a.id), [timeline, lines.rows, a.id]);
  const deals = useMemo(() => tx.deals.filter((d) => d.applicant_id === a.id), [tx.deals, a.id]);
  // the matching runs for the one person on screen
  const stock = useMemo(() => stockFor<Property>(a, tx.properties, tx.opts), [a, tx.properties, tx.opts]);
  const w = useMemo(() => warmUp(a, { deals, lines: mine, calls: lines.calls, stock }), [a, deals, mine, lines.calls, stock]);
  const [kind, setKind] = useState<DraftKind>(w.draft);
  const [sent, setSent] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const message = useRef<HTMLElement | null>(null);
  const write = (k: DraftKind) => { setKind(k); message.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const council = councilOf(a), tier = effectiveTier(a);
  const closed = a.stage === 'lost';
  const moved = closed ? `${first} is closed` : placed && placed.bucket !== 'cooled' ? `${first} is now in ${BUCKET_LABEL[placed.bucket]}` : !placed ? `${first} is housed` : null;
  const under = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (panel) under.current?.scrollIntoView({ block: 'nearest' }); }, [panel]);

  return (
    <>
      <div className="flex flex-col gap-5 p-4 sm:p-5">
        <div>
          <h2 className="m-0 text-[20px] font-semibold leading-tight text-[var(--ink)]"><Link to={`/applicants/${a.id}`} className="text-[var(--ink)] hover:underline pointer-coarse:inline-block pointer-coarse:py-2.5">{a.full_name}</Link></h2>
          <p className="m-0 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5" style={{ background: tierMark(tier) }} />{tierLabel(tier)}</span>
            {council && <span>{council}</span>}
            <span>{w.quiet.words}</span>
          </p>
          <p className="m-0 mt-3 text-[16px] text-[var(--ink)]"><strong className="font-semibold">{STANDINGS[w.standing].label}.</strong> {w.why.replace(/([^.])$/, '$1.')}</p>
        </div>

        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
          <section aria-label="What's needed" className="min-w-0">
            <h3 className="m-0 text-[15px] font-semibold text-[var(--ink)]">What's needed</h3>
            <ul className="m-0 mt-1 list-none p-0">
              {w.steps.map((s) => <Step key={s.key} s={s}><StepDo s={s} a={a} w={w} stock={stock} sentTo={deals.filter(wasSent).map((d) => d.property_id)} onWrite={() => write('home')} /></Step>)}
            </ul>
          </section>
          {!closed && (
            <section ref={message} aria-label="Message" className="min-w-0 scroll-mt-[var(--land)]">
              <h3 className="m-0 text-[15px] font-semibold text-[var(--ink)]">Send a warm-up message</h3>
              <Message a={a} w={w} stock={stock} sentTo={deals.filter(wasSent).map((d) => d.property_id)} kind={kind} onKind={setKind} onSent={() => setSent(true)} />
            </section>
          )}
        </div>

        <section aria-label="Or" className="border-t border-[var(--line)] pt-4">
          {!closed && (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {PANELS.map(([k, label]) => (
                <Button key={k} aria-expanded={panel === k} className="px-3 text-[14px]" style={panel === k ? { borderColor: 'var(--accent)', color: 'var(--accent-ink)', boxShadow: 'inset 0 0 0 1px var(--accent)' } : undefined} onClick={() => setPanel(panel === k ? null : k)}>{label}</Button>
              ))}
            </div>
          )}
          {panel && (
            <div ref={under} className={`keel-rise scroll-mb-[140px] ${closed ? '' : 'mt-4'}`}>
              {panel === 'spoken' && <SpokenFix a={a} onDone={() => setPanel(null)} />}
              {panel === 'replied' && <Replied a={a} onDone={() => setPanel(null)} />}
              {panel === 'step' && <StepFix a={a} onDone={() => setPanel(null)} />}
              {panel === 'ice' && <IcePanel plain applicant={a} onClose={() => setPanel(null)} />}
              {panel === 'close' && <ClosePanel plain applicant={a} onClose={() => setPanel(null)} guard={{ check: (r) => closeCheck(w, r), sure: sureAbout(a) }} />}
            </div>
          )}
          {closed && !panel && <p className="m-0 text-[14px] text-[var(--ink-muted)]">Closed. <Link to={`/applicants/${a.id}`} className="font-medium text-[var(--link)] hover:underline">Open {first}'s page</Link> to bring them back.</p>}
        </section>
      </div>
      <div className="sticky bottom-0 z-10 flex items-center gap-3 border-t border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 max-lg:bottom-[calc(var(--dock)-14px)] max-lg:pb-[22px] sm:px-5">
        <span className="min-w-0 flex-1 text-[14px] leading-snug text-[var(--ink)]" role="status">
          {moved ? <span className="keel-rise inline-flex items-start gap-1.5 font-medium"><Icon name="check" size={16} strokeWidth={2.6} className="mt-0.5 shrink-0 text-[var(--accent)]" />{moved}</span>
            : sent ? <span className="text-[var(--ink-muted)]">Try {w.next.n} of {w.next.of} noted. {first} stays here until they answer.</span> : null}
        </span>
        <Button variant={sent || moved ? 'primary' : 'secondary'} className="min-w-[104px]" onClick={onNext}>{next ? (sent || moved ? 'Next' : 'Skip') : 'Finish'}<Icon name="arrowRight" size={16} /></Button>
      </div>
    </>
  );
}

// ── What's needed ───────────────────────────────────────────────────

const MARK: Record<WarmStep['state'], string> = { done: 'Done', wait: 'Waiting', todo: 'To do' };
function Step({ s, children }: { s: WarmStep; children: ReactNode }) {
  return (
    <li className="flex gap-3 border-t border-[var(--line)] py-3 first:border-t-0">
      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center border" title={MARK[s.state]}
        style={{ borderColor: s.state === 'todo' ? 'var(--ink-muted)' : 'var(--accent)', background: s.state === 'done' ? 'var(--accent)' : 'transparent', color: s.state === 'done' ? 'var(--on-accent)' : 'var(--accent)' }}>
        {s.state !== 'todo' && <Icon name={s.state === 'done' ? 'check' : 'clock'} size={13} strokeWidth={3} />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div>
          <span className="block text-[15px] font-medium text-[var(--ink)]">{s.label}<span className="sr-only"> {MARK[s.state]}.</span></span>
          <span className="block text-[14px] leading-snug text-[var(--ink-muted)]">{s.words}</span>
        </div>
        {children}
      </div>
    </li>
  );
}

const link = 'inline-flex min-h-[32px] items-center self-start text-[14px] font-medium text-[var(--link)] hover:underline pointer-coarse:min-h-[44px]';
const does = `${small} self-start pointer-coarse:min-h-[44px]`;

/** What can be done about one step, there and then. */
function StepDo({ s, a, w, stock, sentTo, onWrite }: { s: WarmStep; a: Applicant; w: Warm; stock: Stock<Property>; sentTo: Array<string | null>; onWrite: () => void }) {
  const mark = useSetOutreach(), said = useSaid();
  const first = a.full_name.trim().split(/\s+/)[0] || 'them';
  if (s.key === 'reach') {
    if (s.state === 'todo') return a.outreach_status === 'not_on_whatsapp' ? <Link to={`/applicants/${a.id}#details`} className={link}>Add an email</Link> : <PhoneFix a={a} />;
    if (!waNumber(a.phone) || a.outreach_status === 'not_on_whatsapp' || a.outreach_status === undefined) return null;
    return <button type="button" className={link} disabled={mark.isPending} onClick={() => mark.mutate({ ids: [a.id], status: 'not_on_whatsapp' }, said(`${first} marked as not on WhatsApp`))}>They are not on WhatsApp</button>;
  }
  // logged as a warm-up try, so asking does not read as a conversation
  if (s.key === 'missing') return w.steps.find((x) => x.key === 'missing')?.words.startsWith('Nothing') ? null
    : <Button className={does} onClick={() => askForInfo(a.id, (words) => tryNote(w.next.n, w.next.of, words.charAt(0).toLowerCase() + words.slice(1)))}>Ask them</Button>;
  if (s.key === 'homes') {
    if (!stock.homes.length) return <Link to={`/applicants/${a.id}#suitable`} className={link}>See what comes close</Link>;
    return (
      <>
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[14px] text-[var(--ink)]">
          {stock.homes.map((p) => <li key={p.id}>{homeWords(p)}{sentTo.includes(p.id) && <span className="text-[var(--ink-muted)]"> · sent before</span>}</li>)}
        </ul>
        {s.state === 'todo' && <Button className={does} onClick={onWrite}>Write to them about {stock.homes.length === 1 ? 'it' : 'these'}</Button>}
      </>
    );
  }
  if (s.key === 'officer' && s.state === 'todo') return <OfficerStep a={a} w={w} />;
  return null;
}

const homeWords = (p: Property) => [shortAddress(p.address_line), p.property_type, rentShown(p)].filter(Boolean).join(' · ');

/** Their own officer, asked whether there is another way to reach them: an email to read, then send or copy. */
function OfficerStep({ a, w }: { a: Applicant; w: Warm }) {
  const { officers } = useOfficers();
  const { myName } = usePeople();
  const note = useAddNote(), said = useSaid();
  const [open, setOpen] = useState(false);
  const officer = a.officer_name?.trim() || 'their officer';
  const to = caseworkAddress(a, officers);
  const draft = officerQuietEmail(a, w.tries, myName);
  const told = () => note.mutate({ applicantId: a.id, channel: 'note', text: officerTold() }, said(`Noted: ${officer} told`));
  if (!open) return <Button className={does} onClick={() => setOpen(true)}>Tell {officer}</Button>;
  return (
    <div className="keel-rise flex flex-col gap-2">
      <p className="m-0 whitespace-pre-wrap break-words border-l-2 border-[var(--line-strong)] pl-3 text-[14px] leading-relaxed text-[var(--ink)]">{draft.body}</p>
      <div className="flex flex-wrap items-center gap-2">
        {to.address && <a href={mailtoLink(to.address, draft)} onClick={told} className={`inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-strong)] ${does}`}><Icon name="mail" size={14} />Email {officer === 'their officer' ? officer : officer.split(' ')[0]}</a>}
        {to.address && <OutlookSendButton to={[to.address]} subject={draft.subject} body={draft.body} what={`the email to ${officer}`} onSent={told} />}
        <Button className={does} onClick={async () => { if (await copyText(draft.body)) said('Email copied').onSuccess(); }}>Copy</Button>
        <Button className={does} busy={note.isPending} onClick={told}>They have been told</Button>
      </div>
      {to.note ? <span className="text-[13px] text-[var(--ink-muted)]">{to.note}</span> : !to.address && <span className="text-[13px] text-[var(--ink-muted)]">No email saved for {officer}: copy it into a message instead.</span>}
    </div>
  );
}

// ── The message ─────────────────────────────────────────────────────

function Message({ a, w, stock, sentTo, kind, onKind, onSent }: { a: Applicant; w: Warm; stock: Stock<Property>; sentTo: Array<string | null>; kind: DraftKind; onKind: (k: DraftKind) => void; onSent: () => void }) {
  const { myName } = usePeople();
  const note = useAddNote(), log = useLogWhatsApp(), track = useAddDeals(), said = useSaid();
  const homes = stock.homes;
  // homes they were sent before start unticked, unless that is all there is
  const [off, setOff] = useState<ReadonlySet<string>>(() => { const old = homes.filter((p) => sentTo.includes(p.id)); return new Set(old.length < homes.length ? old.map((p) => p.id) : []); });
  const picked = homes.filter((p) => !off.has(p.id));
  const kinds = w.drafts.includes(kind) ? w.drafts : [kind, ...w.drafts];
  const draft = warmUpText(kind, a, { myName, homes: { n: picked.length, text: propertiesText(picked, (p) => lhaFitOf(p, a), (p) => askTheFloor(p, a)) }, template: activeSettings().warmUpMessages[kind] });
  const sent = (by: SentBy) => {
    onSent();
    note.mutate({ applicantId: a.id, channel: by, text: tryNote(w.next.n, w.next.of, tryWhat(kind, a, picked.length)) }, { onError: said('').onError });
    if (kind !== 'home') return;
    // the same record as homes sent anywhere else in Keel: a line for each on WhatsApp, and each one on Progress
    if (by === 'whatsapp') log.mutate({ applicantId: a.id, properties: picked });
    track.mutate({ applicantId: a.id, properties: picked, status: 'sent', quiet: true });
  };
  return (
    <div className="mt-2 flex flex-col gap-3">
      {kinds.length > 1 && (
        <div role="radiogroup" aria-label="Which message" className="flex flex-wrap gap-1.5">
          {kinds.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => onKind(k)}
              className={`min-h-[36px] rounded border px-3 text-[13px] font-medium pointer-coarse:min-h-[44px] ${kind === k ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]' : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'}`}>{DRAFTS[k].label}</button>
          ))}
        </div>
      )}
      {kind === 'home' && homes.length > 1 && (
        <div role="group" aria-label="Homes in the message" className="flex flex-col">
          {homes.map((p) => (
            <label key={p.id} className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-[14px] text-[var(--ink)] pointer-coarse:min-h-[44px]">
              <input type="checkbox" checked={!off.has(p.id)} onChange={() => setOff((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} className="h-5 w-5 shrink-0 accent-[var(--accent)]" />
              <span className="min-w-0">{homeWords(p)}</span>
            </label>
          ))}
        </div>
      )}
      {kind === 'home' && !picked.length ? <p className="m-0 text-[14px] text-[var(--ink-muted)]">Tick a home to put in the message.</p>
        : <ClientMessage key={`${kind}${picked.map((p) => p.id).join()}`} applicant={a} draft={draft} what="the message" onSent={sent}
          subject={kind === 'home' ? (picked.length === 1 ? 'A home for you' : 'Homes for you') : kind === 'details' ? ASK_SUBJECT : 'Your enquiry with Keel Lettings'} />}
      <p className="m-0 text-[13px] text-[var(--ink-muted)]">This is try {w.next.n} of {Math.max(w.next.n, w.next.of)}. Keel opens it for you to send, and notes it on their timeline.</p>
    </div>
  );
}

// ── They replied ────────────────────────────────────────────────────

function Replied({ a, onDone }: { a: Applicant; onDone: () => void }) {
  const [day, setDay] = useState(todayIso());
  const [how, setHow] = useState<Exclude<Channel, 'note'>>('whatsapp');
  const [what, setWhat] = useState('');
  const save = useTheyReplied(), said = useSaid();
  const first = a.full_name.trim().split(/\s+/)[0] || 'them';
  return (
    <Row onSubmit={() => save.mutate({ applicant: a, day, channel: how, text: what }, said(`${first}'s reply is logged`, onDone))}>
      <input type="date" value={day} max={todayIso()} onChange={(e) => setDay(e.target.value)} aria-label={`The day ${first} replied`} className={box} />
      <select value={how} onChange={(e) => setHow(e.target.value as typeof how)} aria-label="How they replied" className={box}>
        {CHANNELS.filter((c) => c.key !== 'note').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
      </select>
      <input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="What they said, if you like" aria-label="What they said" className={`${box} flex-1 basis-[180px]`} />
      <Button type="submit" variant="primary" className={small} busy={save.isPending} disabled={!day || day > todayIso()}>They replied</Button>
    </Row>
  );
}
