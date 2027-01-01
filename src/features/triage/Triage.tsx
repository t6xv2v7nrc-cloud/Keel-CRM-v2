// Triage on screen: the card at the top of a client's page (how hot, where they are on the line, the one thing to do
// next, the drafted reply to their officer) and the machine on Home (everyone on the line, what to do next across them
// all). The thinking is src/lib/triage.ts; nothing here decides anything.

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Beside, Button, Card, CardHeader, Icon, MAIN_BUTTON, useToast, WORD_LINK } from '../../components/ui';
import type { IconName } from '../../components/ui';
import { useMachineTicks, useOfficerReply, useOfficers } from '../../lib/hooks';
import { goToCard, goToTop, useMachine, useTriage } from './useTriage';
import { byUrgency, PRIORITY_HINT, PRIORITY_WORDS } from '../../lib/triage';
import type { Priority, Station, StationKey, Triage, TriageAction } from '../../lib/triage';
import { caseworkAddress, dueWords, mailtoLink } from '../../lib/viewings';
import { clientFold } from '../../lib/clientLayout';
import { copyText } from '../../lib/clipboard';
import { money, timeAgo } from '../../lib/format';
import type { Applicant } from '../../lib/types';
import { askForInfo } from '../applicants/AskInfo';
import { OutlookSendButton } from '../outlook/Outlook';

const small = 'min-h-0 px-3 py-1.5 text-[13px]';

// ── Pieces ─────────────────────────────────────────────────────────

/** "Hot 82": how much this client needs someone now. Only Hot is a pill, as it is the one to act on; the rest are words. */
export function PriorityChip({ priority, score, title }: { priority: Priority; score?: number; title?: string }) {
  return (
    <span title={title ?? PRIORITY_HINT[priority]}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap ${priority === 'hot' ? 'rounded bg-[var(--text)] px-2 py-0.5 text-[12px] font-semibold leading-5 text-[var(--page)]' : 'text-[13px] text-[var(--quiet)]'}`}>
      {priority === 'hot' && <Icon name="bolt" size={12} />}
      {PRIORITY_WORDS[priority]}{score != null && priority !== 'parked' ? <span className="tabular-nums">{score}</span> : null}
    </span>
  );
}

const STATION_ICON: Record<StationKey, IconName> = {
  received: 'inbox', details: 'user', replied: 'mail', matched: 'layers', sent: 'send', viewing: 'calendar', offer: 'pound', housed: 'home',
};

/** The line a referral runs down, one dot per station: done (filled), now (ringed), late (red), still to come. */
export function Conveyor({ stations, at }: { stations: Station[]; at: StationKey }) {
  const shown = stations.filter((s) => s.state !== 'skip');
  const reached = Math.max(0, shown.findIndex((s) => s.key === at));
  const pct = shown.length > 1 ? (reached / (shown.length - 1)) * 100 : 0;
  const current = shown[reached];
  return (
    <div>
      <ol className="relative m-0 grid list-none p-0" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }} aria-label="Where this referral is">
        {/* the line behind the dots, filled up to where they are */}
        <span aria-hidden className="absolute top-[15px] h-[3px] rounded bg-[var(--edge)]" style={{ left: `${50 / shown.length}%`, right: `${50 / shown.length}%` }}>
          <span className="keel-fill block h-full rounded bg-[var(--chart)]" style={{ width: `${pct}%` }} />
        </span>
        {shown.map((s, i) => {
          const tone = s.state === 'done' ? 'border-[var(--chart)] bg-[var(--chart)] text-[var(--page)]'
            : s.state === 'late' ? 'border-[var(--late)] bg-[var(--card)] text-[var(--late)]'
            : s.state === 'now' ? 'border-[var(--text)] bg-[var(--card)] text-[var(--quiet)] ring-4 ring-[var(--soft)]'
            : 'border-[var(--edge)] bg-[var(--card)] text-[var(--chart)]';
          return (
            <li key={s.key} className="relative flex min-w-0 flex-col items-center gap-1" title={[s.label, s.note].filter(Boolean).join(': ')}>
              <span className={`keel-dot relative grid h-[33px] w-[33px] place-items-center rounded border-2 ${tone}`} style={{ animationDelay: `${i * 45}ms` }}>
                <Icon name={s.state === 'done' ? 'check' : STATION_ICON[s.key]} size={15} />
              </span>
              <span className={`hidden w-full truncate text-center text-[12px] sm:block ${s.key === at ? 'font-semibold text-[var(--text)]' : 'text-[var(--quiet)]'}`}>{s.label}</span>
            </li>
          );
        })}
      </ol>
      {current && (
        <p className="m-0 mt-2 text-[13px] text-[var(--quiet)]">
          <span className="font-semibold text-[var(--text)]">{current.state === 'done' ? 'Done' : `At: ${current.label}`}</span>
          {current.note ? ` · ${current.note}` : ''}
        </p>
      )}
    </div>
  );
}

const ACTION_ICON: Record<TriageAction['kind'], IconName> = {
  reply: 'mail', record: 'pencil', outcome: 'mail', viewing: 'calendar', offer: 'pound', movein: 'home', step: 'check',
  send: 'send', ask: 'user', chase: 'phone', source: 'building', checkin: 'clock',
};

function ActionLine({ action, go, onGo }: { action: TriageAction; go: string; onGo: () => void }) {
  return (
    <li className="flex items-start gap-2.5 py-1.5">
      <Icon name={ACTION_ICON[action.kind] ?? 'arrowRight'} size={15} className={`mt-0.5 shrink-0 ${action.late ? 'text-[var(--late)]' : 'text-[var(--quiet)]'}`} />
      <div className="min-w-0 flex-1 text-[14px]">
        <span className="text-[var(--text)]">{action.words}</span>
        <span className={`block text-[12px] ${action.late ? 'keel-late' : 'text-[var(--quiet)]'}`}>{action.why}</span>
      </div>
      <button type="button" onClick={onGo} className="shrink-0 rounded-md px-2 py-1 text-[13px] text-[var(--action)] hover:bg-[var(--soft)]">{go}</button>
    </li>
  );
}

// ── The client page ────────────────────────────────────────────────

/** On a client's page: how hot, where on the line, and everything to do in order. The first of them is at the top of the page. */
export function TriageCard({ applicant }: { applicant: Applicant }) {
  const t = useTriage(applicant);
  const [showWhy, setShowWhy] = useState(false);
  const next = t.next;
  return (
    <Card fold={clientFold('triage')} startsFolded id="card-triage" className="scroll-mt-[var(--land)] overflow-hidden lg:scroll-mt-20">
      {/* folded, the header still says what to do next */}
      <CardHeader title="Triage" help="triage"
        sub={next ? `${next.late ? '' : 'next: '}${next.words.charAt(0).toLowerCase()}${next.words.slice(1)}` : t.priority === 'parked' ? 'Parked' : PRIORITY_HINT[t.priority]}
        badge={{ count: t.actions.length, late: t.actions.some((a) => a.late), what: t.actions.some((a) => a.late) ? 'to do, one late' : 'to do' }}>
        <PriorityChip priority={t.priority} score={t.score} />
      </CardHeader>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <p className="m-0 text-[15px] leading-snug text-[var(--text)]">{t.verdict}</p>
        <Conveyor stations={t.stations} at={t.at} />

        {t.actions.length > 0 ? (
          <div>
            <p className="m-0 text-[14px] font-semibold text-[var(--text)]">To do, in order</p>
            <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
              {t.actions.slice(0, 5).map((a, i) => <ActionLine key={`${a.kind}${i}`} action={a} go={a.kind === 'ask' ? 'Ask' : 'Go'} onGo={() => (a.kind === 'ask' ? askForInfo(applicant.id) : a.kind === 'reply' ? goToTop() : goToCard(a.card))} />)}
            </ul>
          </div>
        ) : (
          <p className="m-0 text-[14px] text-[var(--quiet)]">
            {t.priority === 'parked' ? 'Nothing to do: they are not being housed right now.' : 'Nothing is due for them now.'}
          </p>
        )}

        {t.factors.length > 0 && (
          <div>
            <button type="button" onClick={() => setShowWhy((v) => !v)} aria-expanded={showWhy} className="text-[13px] text-[var(--action)] hover:underline">
              {showWhy ? 'Hide why' : `Why ${PRIORITY_WORDS[t.priority].toLowerCase()}`}
            </button>
            {showWhy && (
              <ul className="keel-rise m-0 mt-2 grid list-none gap-x-6 gap-y-1 p-0 text-[13px] sm:grid-cols-2">
                {t.factors.map((f) => (
                  <li key={f.words} className={`flex gap-2 ${f.points > 0 ? 'text-[var(--text)]' : 'text-[var(--quiet)]'}`}>
                    <span className="w-8 shrink-0 text-right font-semibold tabular-nums">{f.points > 0 ? '+' : '−'}{Math.abs(f.points)}</span>{f.words}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

/** The first reply to their officer, drafted, and where it goes; `mark` records that it went. */
function useFirstReply(applicant: Applicant, triage: Triage) {
  const { officers } = useOfficers();
  const reply = useOfficerReply();
  const { toast } = useToast();
  const draft = triage.reply!;
  const to = caseworkAddress(applicant, officers);
  const officer = applicant.officer_name?.trim() || 'the officer';
  const mark = () => reply.mutate({ applicant, patch: { officer_replied_at: new Date().toISOString() }, officer }, {
    onSuccess: () => toast(`First reply to ${officer} recorded`, 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  const copy = async () => { if (await copyText(draft.body)) toast('Reply copied', 'success'); };
  return { draft, to, officer, mark, copy, pending: reply.isPending };
}

const Draft = ({ body }: { body: string }) => <pre className="keel-rise m-0 basis-full whitespace-pre-wrap break-words border-l-2 border-[var(--edge)] py-1 pl-3 font-sans text-[14px] leading-relaxed text-[var(--text)]">{body}</pre>;

/** At the top of their page: one button that opens the drafted reply in an email, then the other ways in words. */
export function ReplyFirst({ applicant, triage, more }: { applicant: Applicant; triage: Triage; more: ReactNode }) {
  const r = useFirstReply(applicant, triage);
  const [open, setOpen] = useState(false);
  const officer = r.officer.split(/\s+/)[0];
  return (
    <>
      <Beside>
        {r.to.address
          ? <a href={mailtoLink(r.to.address, { subject: r.draft.subject, body: r.draft.body })} onClick={r.mark} className={MAIN_BUTTON}><Icon name="mail" size={18} />{r.officer === 'the officer' ? 'Email the reply' : `Reply to ${officer}`}</a>
          : <button type="button" onClick={r.copy} className={MAIN_BUTTON}><Icon name="file" size={18} />Copy the reply</button>}
        {more}
      </Beside>
      <div className="flex basis-full flex-wrap items-center gap-x-6">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={WORD_LINK}>{open ? 'Hide the reply' : 'See the reply'}</button>
        {r.to.address && <button type="button" onClick={r.copy} className={WORD_LINK}>Copy it</button>}
        <button type="button" onClick={r.mark} disabled={r.pending} className={WORD_LINK}>I replied another way</button>
        {r.to.address && <OutlookSendButton plain to={[r.to.address]} subject={r.draft.subject} body={r.draft.body} what={`the first reply to ${r.officer}`} onSent={r.mark} disabled={r.pending} />}
      </div>
      {r.to.note && <span className="basis-full text-[13px] text-[var(--quiet)]">{r.to.note}</span>}
      {open && <Draft body={r.draft.body} />}
    </>
  );
}

/** The same in the Bin's last step: email it, send it from Outlook, copy it, then mark it done. */
export function ReplyButtons({ applicant, triage }: { applicant: Applicant; triage: Triage }) {
  const r = useFirstReply(applicant, triage);
  const [open, setOpen] = useState(false);
  return (
    <>
      {r.to.address && (
        <a href={mailtoLink(r.to.address, { subject: r.draft.subject, body: r.draft.body })} onClick={r.mark}
          className={`inline-flex items-center gap-1.5 rounded-md bg-[var(--action)] font-medium text-[var(--on-action)] hover:bg-[var(--action-hover)] pointer-coarse:min-h-[44px] ${small}`}>
          <Icon name="mail" size={14} />Email the reply
        </a>
      )}
      {r.to.address && <OutlookSendButton to={[r.to.address]} subject={r.draft.subject} body={r.draft.body} what={`the first reply to ${r.officer}`} onSent={r.mark} disabled={r.pending} />}
      <Button className={small} onClick={r.copy}><Icon name="file" size={14} />Copy</Button>
      <Button busy={r.pending} className={small} disabled={r.pending} onClick={r.mark}>Replied another way</Button>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-[13px] text-[var(--action)] hover:underline">
        {open ? 'Hide the draft' : 'See the draft'}
      </button>
      {r.to.note && <span className="basis-full text-[12px] text-[var(--quiet)]">{r.to.note}</span>}
      {open && <Draft body={r.draft.body} />}
    </>
  );
}

// ── Home: the machine ──────────────────────────────────────────────

/** Everyone still being housed, on one line: how many at each station, how many late, and what to do next across them. */
export function MachineCard() {
  const m = useMachine();
  const ticks = useMachineTicks();
  const [station, setStation] = useState<StationKey | null>(null);
  const queue = (station ? m.queue.filter((q) => q.triage.at === station) : m.queue).slice().sort((p, q) => byUrgency(p.triage, q.triage));
  const shown = queue.slice(0, 8);
  const total = m.stations.reduce((s, st) => s + st.count, 0);
  const last = ticks.last;
  return (
    <Card fold="home.v2.machine" startsFolded id="home-machine" className="scroll-mt-20">
      <CardHeader title="The machine" help="machine"
        badge={m.late ? { count: m.late, late: true, what: 'late' } : { count: m.byPriority.hot, what: 'hot' }}
        late={m.late ? `${m.late} late` : undefined} sub={`${m.byPriority.hot} hot, ${total} on the line`}>
        {last && <span className="text-[12px] text-[var(--quiet)]" title={last.summary ?? undefined}><Icon name="clock" size={12} className="mr-1 inline" />Checked {timeAgo(last.ran_at)}</span>}
      </CardHeader>
      <div className="flex flex-col gap-4 pb-5 pt-1">
        {/* the line: tap a station to see who is there */}
        <ol className="m-0 grid list-none grid-cols-3 gap-1.5 p-0 @md:grid-cols-6">
          {/* everyone here has been received and nobody here is housed yet: the stations between */}
          {m.stations.filter((s) => s.key !== 'received' && s.key !== 'housed').map((s) => {
            const on = station === s.key;
            return (
              <li key={s.key} className="min-w-0">
                <button type="button" onClick={() => setStation(on ? null : s.key)} aria-pressed={on}
                  className={`flex w-full flex-col items-center gap-0.5 rounded border px-1 py-2 transition-colors ${on ? 'border-[var(--text)] bg-[var(--picked)]' : 'border-transparent hover:bg-[var(--soft)]'}`}>
                  <Icon name={STATION_ICON[s.key]} size={15} className={s.count ? 'text-[var(--quiet)]' : 'text-[var(--chart)]'} />
                  <span className={`tabular-nums text-[18px] font-semibold leading-tight ${s.count ? 'text-[var(--action)]' : 'text-[var(--quiet)]'}`}>{s.count}</span>
                  <span className="w-full truncate text-center text-[11px] text-[var(--quiet)]">{s.label}</span>
                  {s.late > 0 && <span className="keel-late text-[12px]">{s.late} late</span>}
                </button>
              </li>
            );
          })}
        </ol>

        <div>
          <p className="m-0 mb-1 text-[12px] font-semibold text-[var(--quiet)]">
            {station ? `Do first at ${m.stations.find((s) => s.key === station)?.label}` : 'Do first'}
          </p>
          {shown.length === 0 ? (
            <p className="m-0 text-[14px] text-[var(--quiet)]">
              {station ? 'Nobody is waiting here. Tap it again to see everyone.' : 'Nobody is waiting on Keel. Put a new referral in the Bin and it shows here.'}
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-x-6 p-0 @2xl:grid-cols-2">
              {shown.map(({ applicant: a, triage: t }) => (
                <li key={a.id} className="min-w-0">
                  <Link to={`/applicants/${a.id}`} className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-[var(--soft)]">
                    <Avatar name={a.full_name} size={32} accent={t.priority === 'hot'} />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[15px] font-medium text-[var(--text)]">{a.full_name}</span>
                        <PriorityChip priority={t.priority} score={t.score} />
                      </div>
                      <div className={`truncate text-[13px] ${t.next?.late ? 'keel-late' : 'text-[var(--quiet)]'}`}>
                        {t.next?.words}{t.next?.due && t.next.kind !== 'record' ? ` · ${t.next.late ? 'was due' : 'due'} ${dueWords(new Date(t.next.due)).replace(/^by /, '')}` : ''}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {queue.length > shown.length && (
            <p className="m-0 mt-1 px-2 text-[13px] text-[var(--quiet)]">and {queue.length - shown.length} more{station ? ' here' : ''}. <Link to="/pipeline?sort=triage" className="text-[var(--action)] hover:underline">Hottest first on the Pipeline</Link></p>
          )}
        </div>
        {last?.summary && <p className="m-0 text-[12px] text-[var(--quiet)]">Last check: {last.summary}</p>}
        {m.queue.some((q) => q.triage.expected) && (
          <p className="m-0 text-[12px] text-[var(--quiet)]">
            What the hot ones could bring: about {money(Math.round(m.queue.filter((q) => q.triage.priority === 'hot').reduce((s, q) => s + (q.triage.expected ?? 0), 0) / 50) * 50)}, from their best match and its chance.
          </p>
        )}
      </div>
    </Card>
  );
}
