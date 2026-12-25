import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { openCard } from '../../lib/collapse';
import { TasksFor } from '../tasks/Tasks';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Empty, Icon, UpdateNote, useToast } from '../../components/ui';
import { clockTime, shortDate } from '../../lib/format';
import { contactGaps, STATE_HINT, STATE_WORDS, STATES, agoWords, onMapByDefault, WINDOW_DAYS } from '../../lib/councilActivity';
import type { CouncilActivity, CouncilState, FeedItem, NextStep } from '../../lib/councilActivity';
import { STATUS_WORDS, statusOf, whyNotSendable } from '../../lib/councils';
import { nominationsFrom } from '../../lib/mailer';
import { useApplicants, useCouncilMailSync, useOutlook, useOutlookState, useSetOfficerStatus, useAddCouncilMailboxes } from '../../lib/hooks';
import type { CouncilData } from './useCouncilActivity';
import { LENS, lensValue, STATE_COLOUR, stepRanges } from './lens';
import type { Lens } from './lens';

const CouncilMap = lazy(() => import('./CouncilMap'));
const small = 'min-h-0 px-3 py-1.5 text-[13px]';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const primary = 'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-[13px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-strong)]';
const quiet = 'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--accent)]';

const URGENCY: Record<NextStep['kind'], number> = { reply: 0, add_contact: 1, send_list: 2, bounced: 3, follow_up: 4, check_in: 5, introduce: 6 };
/** Who needs something first: a reply owed, then homes with nobody to tell, then the rest; focus boroughs lead. */
const byNeed = (a: CouncilActivity, b: CouncilActivity) =>
  (a.next ? URGENCY[a.next.kind] : 9) - (b.next ? URGENCY[b.next.kind] : 9) || a.focus - b.focus || b.homes.length - a.homes.length || a.council.name.localeCompare(b.council.name);

export function StateMark({ state, size = 10 }: { state: CouncilState; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: STATE_COLOUR[state], boxShadow: state === 'none' ? 'inset 0 0 0 1.5px var(--ink-muted)' : undefined }} />;
}

/** The map of councils with Outlook behind it: how things stand with each, coloured on the map and listed beside it. */
export function CouncilsMapView({ data }: { data: CouncilData }) {
  const { councils, ready, others } = data;
  const [lens, setLens] = useState<Lens>('activity');
  const [only, setOnly] = useState<CouncilState | null>(null);
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(window.location.search).get('council'));
  // a council picked from a list opens over the map, so bring the map into view when it is not (a phone, or further down)
  const pick = (name: string) => {
    setSelected(name);
    window.setTimeout(() => {
      const el = document.getElementById('council-map');
      if (el && (el.getBoundingClientRect().top < 0 || el.getBoundingClientRect().bottom > window.innerHeight + 240)) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };
  const [everywhere, setEverywhere] = useState(false);
  const [q, setQ] = useState('');

  const shown = useMemo(() => councils.filter((c) => everywhere || onMapByDefault(c)), [councils, everywhere]);
  const counts = useMemo(() => Object.fromEntries(STATES.map((s) => [s, shown.filter((c) => c.state === s).length])) as Record<CouncilState, number>, [shown]);
  const onMap = only ? shown.filter((c) => c.state === only) : shown;
  const term = q.trim().toLowerCase();
  const list = useMemo(() => {
    const rows = onMap.filter((c) => !term || c.council.name.toLowerCase().includes(term) || c.officers.some((o) => o.name?.toLowerCase().includes(term) || o.email?.toLowerCase().includes(term)));
    return lens === 'activity' ? [...rows].sort(byNeed) : [...rows].sort((a, b) => lensValue(b, lens) - lensValue(a, lens) || a.council.name.localeCompare(b.council.name));
  }, [onMap, term, lens]);
  const max = Math.max(1, ...onMap.map((c) => lensValue(c, lens)));
  const picked = selected ? councils.find((c) => c.council.name === selected) ?? null : null;
  const hidden = councils.length - councils.filter(onMapByDefault).length;

  // with Outlook not connected (or not readable), who wrote last is only as good as the newest email Keel has seen
  const { account, checking } = useOutlook();
  const reading = useOutlookState();
  const newest = useMemo(() => data.mail.reduce((m, r) => (r.at > m ? r.at : m), ''), [data.mail]);
  const old = ready && !checking && (!account || (!!reading && !reading.ok)) && Date.now() - Date.parse(newest || '2000-01-01') > 2 * 86_400_000;
  const asOf = old ? newest || 'never' : null;

  return (
    <div className="flex flex-col gap-4">
      <OutlookLine ready={ready} asOf={asOf} />

      {/* how many councils stand where: the key to the map, and its filter */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {STATES.map((s) => (
          <button key={s} type="button" aria-pressed={only === s} title={STATE_HINT[s]} onClick={() => setOnly((v) => (v === s ? null : s))}
            className={`flex min-w-0 flex-col items-start gap-1 rounded-lg border bg-[var(--surface)] p-3 text-left shadow-[var(--shadow-card)] last:col-span-2 sm:last:col-span-1 ${only === s ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]' : 'border-[var(--line)] hover:border-[var(--accent)]'}`}>
            <span className={`text-[22px] font-semibold leading-none tabular-nums ${asOf && s !== 'none' ? 'text-[var(--ink-muted)]' : 'text-[var(--ink)]'}`}>{counts[s]}</span>
            <span className="flex items-center gap-1.5 text-[13px] text-[var(--ink-muted)]"><StateMark state={s} />{STATE_WORDS[s]}</span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="overflow-hidden scroll-mt-[118px] lg:scroll-mt-[76px]" id="council-map">
          <div className="flex flex-col gap-2 border-b border-[var(--line)] px-3 py-2.5 sm:px-4">
            <div role="group" aria-label="Colour the map by" className="grid grid-cols-2 gap-1 rounded-md border border-[var(--line)] bg-[var(--paper-2)] p-1 sm:flex sm:w-fit">
              {(Object.keys(LENS) as Lens[]).map((l) => (
                <button key={l} type="button" aria-pressed={lens === l} onClick={() => setLens(l)}
                  className={`rounded px-3 py-1.5 text-[13px] font-medium ${lens === l ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>{LENS[l].label}</button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--ink-muted)]">
              <span>{LENS[lens].hint}.</span>
              {lens !== 'activity' && (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Swatch colour="var(--viz-none)" words="None" />
                  {stepRanges(max).map((r) => <Swatch key={r.step} colour={`var(--viz-step-${r.step})`} words={r.words} />)}
                </span>
              )}
            </div>
          </div>
          <Suspense fallback={<div className="grid place-items-center text-[14px] text-[var(--ink-muted)]" style={{ height: '62vh', minHeight: 380 }}>Drawing the map…</div>}>
            <CouncilMap councils={onMap} lens={lens} selected={selected} onSelect={setSelected}
              sheet={picked ? <CouncilSheet key={picked.council.name} c={picked} asOf={asOf} onClose={() => setSelected(null)} /> : undefined} />
          </Suspense>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[var(--line)] px-4 py-2.5 text-[12px] text-[var(--ink-muted)]">
            <span>Each pin is the council's main office. Tap one, or its borough, for the emails, officers and homes.</span>
            {hidden > 0 && (
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--ink)]">
                <input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />Show {hidden} more outside London
              </label>
            )}
          </div>
        </Card>

        <Card className="flex flex-col overflow-hidden lg:max-h-[calc(62vh+168px)]">
          <div className="flex flex-col gap-2 border-b border-[var(--line)] px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="m-0 text-[15px] font-semibold text-[var(--ink)]">{only ? STATE_WORDS[only] : lens === 'activity' ? 'Who needs you first' : `Most ${LENS[lens].label.toLowerCase()}`}</h3>
              <span className="text-[13px] text-[var(--ink-muted)]">{plural(list.length, 'council')}</span>
            </div>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Council or officer" aria-label="Search councils"
              className="h-9 w-full min-w-0 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
            <div className="flex items-center gap-4 text-[12px] text-[var(--ink-muted)]" title="Emails each week for 12 weeks">
              <Swatch colour="var(--viz-due)" words="You wrote" /><Swatch colour="var(--viz-in)" words="They wrote" /><span className="ml-auto">12 weeks</span>
            </div>
          </div>
          {list.length === 0 ? <Empty icon="users" title="No council matches that">Clear the search or tap the box above again.</Empty> : (
            <ul className="m-0 flex max-h-[520px] list-none flex-col divide-y divide-[var(--line)] overflow-y-auto p-0 lg:max-h-none">
              {list.map((c) => (
                <li key={c.council.name}>
                  <button type="button" onClick={() => pick(c.council.name)} aria-pressed={selected === c.council.name}
                    className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-left hover:bg-[var(--surface-2)] ${selected === c.council.name ? 'bg-[var(--accent-soft)]' : ''}`}>
                    <span className="mt-[6px]"><StateMark state={c.state} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-1.5 text-[14px] font-semibold text-[var(--ink)]">{c.focus === 0 && <span title="Focus borough" className="text-[var(--gold-ink)]">★</span>}<span className="min-w-0 truncate">{c.council.name}</span></span>
                      <span className="block text-[12px] text-[var(--ink-muted)]">{lens === 'activity' ? c.words : `${lensValue(c, lens)} ${LENS[lens].unit(lensValue(c, lens))}`}</span>
                      {lens === 'activity' && c.next && <span className="mt-0.5 line-clamp-2 block text-[12px] font-medium text-[var(--accent-ink)]">{c.next.words}</span>}
                    </span>
                    <span className="mt-1 shrink-0"><WeekBars c={c} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <ContactGapsCard councils={councils} onPick={pick} />
      <LatestCard councils={councils} onPick={pick} />
      {others.length > 0 && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">
          Not on the map (no council of that name): {others.slice(0, 6).map((o) => `${o.domain} (${o.sent} sent, ${o.received} received)`).join(', ')}{others.length > 6 ? ` and ${others.length - 6} more` : ''}.
        </p>
      )}
    </div>
  );
}

const Swatch = ({ colour, words }: { colour: string; words: string }) => (
  <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: colour }} />{words}</span>
);

/** Twelve weeks of emails with one council: what you sent up, what they sent down from the line. */
function WeekBars({ c, width = 74, height = 30, label = false }: { c: CouncilActivity; width?: number; height?: number; label?: boolean }) {
  const top = Math.max(1, ...c.weeks.map((w) => Math.max(w.sent, w.received)));
  const n = c.weeks.length, gap = 2, w = (width - gap * (n - 1)) / n, mid = height / 2, unit = (mid - 1.5) / top;
  const total = `${plural(c.weeks.reduce((s, x) => s + x.sent, 0), 'email')} sent and ${c.weeks.reduce((s, x) => s + x.received, 0)} received in 12 weeks`;
  return (
    <svg width={width} height={height} role="img" aria-label={total} className={label ? 'w-full' : ''} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <title>{total}</title>
      <line x1="0" x2={width} y1={mid} y2={mid} stroke="var(--viz-axis)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {c.weeks.map((x, i) => (
        <g key={x.from}>
          {x.sent > 0 && <rect x={i * (w + gap)} width={w} y={mid - 1 - Math.max(2, x.sent * unit)} height={Math.max(2, x.sent * unit)} rx={Math.min(1.5, w / 2)} fill="var(--viz-due)" />}
          {x.received > 0 && <rect x={i * (w + gap)} width={w} y={mid + 1} height={Math.max(2, x.received * unit)} rx={Math.min(1.5, w / 2)} fill="var(--viz-in)" />}
        </g>
      ))}
    </svg>
  );
}

/** Whether Outlook is feeding the map, and what to do when it is not. */
function OutlookLine({ ready, asOf }: { ready: boolean; asOf: string | null }) {
  const { configured, account, checking, connect } = useOutlook();
  const sync = useCouncilMailSync();
  const { toast } = useToast();
  const state = useOutlookState();
  if (!ready) return <UpdateNote title="Council activity from Outlook needs a one-off database update." file="0046_council_emails.sql">Until then the map shows what Keel already holds: clients, officers, homes and emails brought into the Bin.</UpdateNote>;
  const strip = 'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-[13px] text-[var(--ink-muted)] shadow-[var(--shadow-card)]';
  const since = !asOf ? null : asOf === 'never' ? ' No council emails have been read yet, so who wrote last is not known.' : ` Until then, who wrote last is as it was on ${shortDate(asOf)}.`;
  if (!account) {
    return (
      <div className={strip} style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
        <Icon name="mail" size={16} className="shrink-0" />
        <span className="min-w-0 flex-1 basis-[220px]">{configured
          ? 'Connect your Outlook on this device and the map keeps itself up to date: who each council last heard from, who answered, who has gone quiet.'
          : 'Outlook is not set up for Keel yet. The owner sets it up once in Team settings, under Outlook.'}{since}</span>
        {configured ? (
          <Button variant="primary" className={small} busy={connect.isPending} disabled={checking || connect.isPending} onClick={() => connect.mutate(undefined, {
            onSuccess: (a) => { if (a) { toast(`Outlook connected: ${a.email}`, 'success'); } },
            onError: (e) => toast(/popup|cancel|user_cancelled/i.test((e as Error).message) ? 'Sign-in closed before it finished. Try again, and allow the Microsoft window.' : (e as Error).message, 'danger'),
          })}>{connect.isPending ? 'Signing in…' : 'Connect Outlook'}</Button>
        ) : <Link to="/settings?tab=team#outlook" className={quiet}>Team settings, Outlook</Link>}
      </div>
    );
  }
  const read = () => sync.mutate(undefined, {
    onSuccess: (n) => toast(n ? `${plural(n, 'council email')} read` : 'Nothing new from councils', 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  // it could not be read: say so plainly, with the way to put it right
  if (state && !state.ok) {
    return (
      <div className={strip} style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }} role="status">
        <Icon name="alert" size={16} className="shrink-0" />
        <span className="min-w-0 flex-1 basis-[220px]">{state.needsSignIn
          ? <>Microsoft has signed you out of <strong className="break-all font-semibold">{account.email}</strong>, so council emails have stopped coming in.</>
          : <>Outlook could not be read at {clockTime(state.at)}. {state.error}</>}{since}</span>
        {state.needsSignIn ? (
          <Button variant="primary" className={small} busy={connect.isPending || sync.isPending} disabled={connect.isPending || sync.isPending}
            onClick={() => connect.mutate(undefined, { onSuccess: (a) => { if (a) read(); }, onError: (e) => toast((e as Error).message, 'danger') })}>Sign in again</Button>
        ) : <Button className={small} busy={sync.isPending} disabled={!sync.ready || sync.isPending} onClick={read}>Try again</Button>}
      </div>
    );
  }
  return (
    <div className={strip}>
      {state?.ok
        ? <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full" style={{ background: 'var(--good-bg)', color: 'var(--good-fg)' }}><Icon name="check" size={12} strokeWidth={3} /></span>
        : <Icon name="mail" size={16} className="shrink-0" />}
      <span className="min-w-0 flex-1 basis-[220px]">Reading council emails from <strong className="break-all font-semibold text-[var(--ink)]">{account.email}</strong>: who, when and the subject, never the email itself.{state?.ok ? ` Checked at ${clockTime(state.at)}.` : ''}</span>
      <Button className={small} busy={sync.isPending} disabled={!sync.ready || sync.isPending} onClick={read}>{sync.isPending ? 'Reading…' : 'Check now'}</Button>
    </div>
  );
}

/** Councils with homes and nobody to tell, in two groups, each with the next thing to do (COU-1). */
function ContactGapsCard({ councils, onPick }: { councils: CouncilActivity[]; onPick: (name: string) => void }) {
  const gaps = useMemo(() => contactGaps(councils), [councils]);
  const asked = useMemo(() => new URLSearchParams(window.location.search).get('show') === 'contacts', []);
  useEffect(() => {
    if (!asked) return;
    openCard('councils.contacts');
    const t = window.setTimeout(() => document.getElementById('council-contacts')?.scrollIntoView({ block: 'start' }), 400);
    return () => window.clearTimeout(t);
  }, [asked]);
  const add = useAddCouncilMailboxes();
  const { toast } = useToast();
  if (!gaps.length) return null;
  const groups = [
    { key: 'none', title: 'No contact yet', list: gaps.filter((g) => g.why === 'none') },
    { key: 'not_allowed', title: 'Nobody you may email', list: gaps.filter((g) => g.why === 'not_allowed') },
  ].filter((g) => g.list.length);
  return (
    <div id="council-contacts" className="scroll-mt-28">
      <Card fold="councils.contacts" startsFolded>
        <CardHeader icon="users" title="Homes with nobody to tell" help="councilContacts" badge={{ count: gaps.length, what: 'councils with nobody to send their homes to' }}
          sub={groups.map((g) => `${g.title.toLowerCase()}: ${g.list.length}`).join(', ')} />
        <div className="flex flex-col gap-4 py-4">
          {groups.map((g) => (
            <div key={g.key}>
              <h4 className="m-0 px-4 pb-1 text-[13px] font-semibold text-[var(--ink-muted)] sm:px-5">{g.title} ({g.list.length})</h4>
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
                {g.list.map(({ council: c, why, box }) => (
                  <li key={c.council.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-5">
                    <span className="min-w-0 flex-1 basis-[200px]">
                      <button type="button" onClick={() => onPick(c.council.name)} className="block text-left text-[14px] font-semibold text-[var(--ink)] hover:underline">{c.council.name}</button>
                      <span className="block text-[13px] text-[var(--ink-muted)]">{plural(c.homes.length, 'home')} there. {box ? 'You have written to a mailbox there before: add it.' : why === 'none' ? 'Add an officer or their lettings mailbox.' : `Ask ${plural(c.officers.length, 'officer')} if they would like the lists, or add their lettings mailbox.`}</span>
                    </span>
                    {box ? (
                      <Button className={`${small} max-w-full`} busy={add.isPending && add.variables?.[0]?.address === box.address} disabled={add.isPending} onClick={() => add.mutate([box], { onSuccess: () => toast(`Added ${box.address}: it can be sent lists now`, 'success'), onError: (e) => toast((e as Error).message, 'danger') })}>
                        <Icon name="plus" size={14} /><span className="min-w-0 break-all text-left">Add {box.address}</span></Button>
                    ) : <Link to={`/councils?tab=officers&council=${encodeURIComponent(c.council.name)}`} className={quiet}>{why === 'none' ? 'Add a contact' : 'See who is listed'}</Link>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ── One council ────────────────────────────────────────────────────

const FEED: Record<FeedItem['kind'], { icon: 'mail' | 'send' | 'user' | 'clock' | 'alert' | 'list'; words: string }> = {
  in: { icon: 'mail', words: 'wrote' }, out: { icon: 'send', words: 'You wrote to' }, mailer: { icon: 'list', words: 'List sent to' },
  auto: { icon: 'clock', words: 'Automatic reply from' }, bounce: { icon: 'alert', words: 'Could not be delivered to' }, client: { icon: 'user', words: 'sent a client' },
};
const feedLead = (f: FeedItem) => (f.kind === 'in' || f.kind === 'client' ? `${f.who} ${FEED[f.kind].words}` : `${FEED[f.kind].words} ${f.who}`);

function CouncilSheet({ c, asOf, onClose }: { c: CouncilActivity; asOf: string | null; onClose: () => void }) {
  const { data: applicants = [] } = useApplicants();
  const setStatus = useSetOfficerStatus();
  const { toast } = useToast();
  const add = useAddCouncilMailboxes();
  const boxes = c.unlisted.filter((u) => u.mailbox);
  const [who, setWho] = useState(false);
  const [all, setAll] = useState(false);
  const nominated = useMemo(() => nominationsFrom(applicants), [applicants]);
  const last = c.feed.find((f) => f.kind === 'in' && f.link);
  const send = `/councils?tab=mailer&mode=borough&borough=${encodeURIComponent(c.council.name)}`;
  const feed = all ? c.feed : c.feed.slice(0, 3);
  const figures: Array<[string, number]> = [['Sent', c.sent], ['Received', c.received], ['Clients', c.clients], ['Homes', c.homes.length]];
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-[17px] font-semibold text-[var(--ink)]">{c.focus === 0 && <span title="Focus borough" className="text-[var(--gold-ink)]">★ </span>}{c.council.name}{c.council.county ? <span className="font-normal text-[var(--ink-muted)]">, {c.council.county}</span> : null}</h3>
          <p className="m-0 mt-0.5 text-[13px] text-[var(--ink)]"><StateMark state={c.state} /> <strong className="font-semibold">{STATE_WORDS[c.state]}</strong> <span className="text-[var(--ink-muted)]">· {c.words}{asOf && asOf !== 'never' && c.state !== 'none' ? ` (emails up to ${shortDate(asOf)})` : ''}</span></p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 grid h-10 w-10 shrink-0 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)]"><Icon name="x" size={18} /></button>
      </div>

      {c.next && (
        <div className="flex flex-col gap-2 rounded-md px-3 py-2.5" style={{ background: c.next.kind === 'reply' ? 'var(--gold-soft)' : 'var(--accent-soft)' }}>
          <p className="m-0 text-[13px] text-[var(--ink)]"><strong className="font-semibold">Next: </strong>{c.next.words}</p>
          <div className="flex flex-wrap gap-2">
            {c.next.kind === 'reply' && last?.link && <a href={last.link} target="_blank" rel="noreferrer" className={primary}><Icon name="mail" size={14} />Open it in Outlook</a>}
            {(c.next.kind === 'send_list' || (c.next.kind !== 'add_contact' && c.homes.length > 0 && c.sendable.length > 0)) && <Link to={send} className={c.next.kind === 'send_list' ? primary : quiet}><Icon name="send" size={14} />Send them the list</Link>}
            {(c.next.kind === 'add_contact' || c.next.kind === 'bounced') && (boxes.length ? boxes.map((u) => (
              <Button key={u.address} variant="primary" className={`${small} max-w-full`} busy={add.isPending} disabled={add.isPending} onClick={() => add.mutate([u], { onSuccess: () => toast(`Added ${u.address}: it can be sent lists now`, 'success'), onError: (e) => toast((e as Error).message, 'danger') })}>
                <Icon name="plus" size={14} /><span className="min-w-0 break-all text-left">Add {u.address}</span></Button>
            )) : <Link to="/councils?tab=officers" className={primary}><Icon name="plus" size={14} />Add a contact</Link>)}
          </div>
        </div>
      )}

      <dl className="m-0 grid grid-cols-4 gap-1 text-center">
        {figures.map(([label, n]) => (
          <div key={label} className="flex flex-col-reverse rounded-md bg-[var(--surface-2)] px-1 py-2"><dt className="text-[12px] text-[var(--ink-muted)]">{label}</dt><dd className="m-0 text-[17px] font-semibold leading-tight tabular-nums text-[var(--ink)]">{n}</dd></div>
        ))}
      </dl>
      <div>
        <WeekBars c={c} width={340} height={56} label />
        <div className="mt-1 flex items-center gap-4 text-[12px] text-[var(--ink-muted)]"><Swatch colour="var(--viz-due)" words="You wrote" /><Swatch colour="var(--viz-in)" words="They wrote" /><span className="ml-auto">{shortDate(c.weeks[0].from)} to today</span></div>
        <p className="m-0 mt-1 text-[12px] text-[var(--ink-muted)]">Sent and received are the last {WINDOW_DAYS} days.{c.lastMailer ? ` Last list ${agoWords(c.lastMailer.at, Date.now())}.` : ''}{c.housed ? ` ${plural(c.housed, 'client')} of theirs housed.` : ''}</p>
      </div>

      {c.bounced.map((a) => {
        const o = c.officers.find((x) => x.email?.toLowerCase() === a || x.send_to_mailbox?.toLowerCase() === a);
        return (
          <div key={a} className="flex flex-wrap items-center gap-2 rounded-md px-3 py-2 text-[13px]" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            <span className="min-w-0 flex-1 basis-[160px] break-all">{a} came back undelivered</span>
            {o && statusOf(o) === 'active' && <Button className={small} busy={setStatus.isPending} onClick={() => setStatus.mutate({ officer: o, status: 'bounced' }, { onSuccess: () => toast(`${o.name ?? a}: bounced`, 'success'), onError: (e) => toast((e as Error).message, 'danger') })}>Mark as bounced</Button>}
          </div>
        );
      })}

      {c.feed.length > 0 && (
        <div>
          <Label>Lately</Label>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {feed.map((f, i) => <FeedRow key={`${f.at}${i}`} f={f} />)}
          </ul>
          {c.feed.length > 3 && <button type="button" onClick={() => setAll((v) => !v)} className="mt-1.5 text-[13px] font-medium text-[var(--link)] hover:underline">{all ? 'Show less' : `Show ${c.feed.length - 3} more`}</button>}
        </div>
      )}

      <div>
        <Label>Contacts</Label>
        {c.officers.length === 0 ? <p className="m-0 text-[13px] text-[var(--ink-muted)]">Nobody on the officer list yet.</p> : (
          <button type="button" aria-expanded={who} onClick={() => setWho((v) => !v)} className="text-left text-[13px] font-medium text-[var(--link)] hover:underline">
            {plural(c.officers.length, 'contact')}, {c.sendable.length} can be sent lists{who ? ': hide' : ''}
          </button>
        )}
        {who && (
          <ul className="m-0 mt-1.5 flex list-none flex-col gap-1.5 p-0">
            {c.officers.map((o) => {
              const why = whyNotSendable(o, { nominatedFromClients: nominated(o) });
              return (
                <li key={String(o.id)} className="text-[13px] text-[var(--ink)]">
                  {o.name ?? o.send_to_mailbox ?? o.email ?? 'Name not given'}{o.title ? <span className="text-[var(--ink-muted)]">, {o.title}</span> : null}
                  <span className="block break-all text-[12px] text-[var(--ink-muted)]">{o.name ? `${o.send_to_mailbox ?? o.email ?? 'No email'} · ` : ''}{why ?? 'Can be sent lists'}{!why && statusOf(o) !== 'active' ? ` · ${STATUS_WORDS[statusOf(o)]}` : ''}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <TasksFor about={{ council: c.council.name }} />

      <div className="flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
        {!c.next && c.homes.length > 0 && c.sendable.length > 0 && <Link to={send} className={quiet}><Icon name="send" size={14} />Send them the list</Link>}
        {c.homes.length > 0 && <Link to={`/properties?q=${encodeURIComponent(c.homes[0].borough ?? c.homes[0].area ?? c.council.name)}`} className={quiet}><Icon name="building" size={14} />See {plural(c.homes.length, 'home')}</Link>}
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${c.council.office}, ${c.council.postcode}`)}`} target="_blank" rel="noreferrer" className={quiet}><Icon name="route" size={14} />Directions</a>
      </div>
      <p className="m-0 text-[12px] text-[var(--ink-muted)]">{c.council.office}, {c.council.postcode}</p>
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => <div className="mb-1 text-[12px] font-semibold text-[var(--ink-muted)]">{children}</div>;

function FeedRow({ f, council, onPick }: { f: FeedItem; council?: string; onPick?: () => void }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full" style={{
        background: f.kind === 'in' ? 'var(--accent-soft)' : f.kind === 'bounce' ? 'var(--danger-soft)' : f.kind === 'client' ? 'var(--gold-soft)' : 'var(--chip-bg)',
        color: f.kind === 'in' ? 'var(--accent-ink)' : f.kind === 'bounce' ? 'var(--danger)' : f.kind === 'client' ? 'var(--gold-ink)' : 'var(--chip-fg)' }}><Icon name={FEED[f.kind].icon} size={13} /></span>
      <span className="min-w-0 flex-1 text-[13px] text-[var(--ink)]">
        {council && <button type="button" onClick={onPick} className="font-semibold text-[var(--ink)] hover:underline">{council}</button>}{council && ' · '}
        <span className="break-words">{feedLead(f)}</span> <span className="text-[var(--ink-muted)]">{agoWords(f.at, Date.now())}</span>
        <span className="block break-words text-[12px] text-[var(--ink-muted)]">
          {f.applicantId ? <Link to={`/applicants/${f.applicantId}`} className="text-[var(--link)] hover:underline">{f.words}</Link>
            : f.link ? <a href={f.link} target="_blank" rel="noreferrer" className="text-[var(--link)] hover:underline">{f.words}</a> : f.words}
        </span>
      </span>
    </li>
  );
}

/** Everything lately, from every council, newest first. */
function LatestCard({ councils, onPick }: { councils: CouncilActivity[]; onPick: (name: string) => void }) {
  const [more, setMore] = useState(false);
  const all = useMemo(() => {
    // one list to twenty councils is one line here, not twenty
    const seen = new Set<string>();
    return councils.flatMap((c) => c.feed.map((f) => ({ f, council: c.council.name })))
      .filter(({ f }) => f.kind !== 'mailer' && f.kind !== 'auto').sort((a, b) => b.f.at.localeCompare(a.f.at))
      .filter(({ f, council }) => { const k = `${f.at}|${f.words}|${f.kind === 'out' ? '' : council}`; return !seen.has(k) && !!seen.add(k); });
  }, [councils]);
  if (!all.length) return null;
  const rows = all.slice(0, more ? 24 : 6);
  const week = all.filter(({ f }) => Date.now() - Date.parse(f.at) < 7 * 86_400_000).length;
  return (
    <Card fold="councils.latest">
      <CardHeader icon="clock" title="Latest from councils" sub={week ? `${plural(week, 'thing')} this week` : 'Nothing this week'} />
      <div className="flex flex-col gap-3 px-5 py-4">
        <ul className="m-0 grid list-none gap-x-8 gap-y-3 p-0 md:grid-cols-2">{rows.map(({ f, council }, i) => <FeedRow key={`${f.at}${council}${i}`} f={f} council={council} onPick={() => onPick(council)} />)}</ul>
        {all.length > 6 && <button type="button" onClick={() => setMore((v) => !v)} className="self-start text-[13px] font-medium text-[var(--link)] hover:underline">{more ? 'Show less' : 'Show more'}</button>}
      </div>
    </Card>
  );
}
