// Triage on screen: the card at the top of a client's page (how hot, where they are on the line, the one thing to do
// next, the drafted reply to their officer) and the machine on Home (everyone on the line, what to do next across them
// all). The thinking is src/lib/triage.ts; nothing here decides anything.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import type { IconName } from '../../components/ui';
import { useApplicants, useMachineTicks, useOfficerReply, useOfficers } from '../../lib/hooks';
import { goToCard, useTriage, useTriageInputs } from './useTriage';
import { activeSettings } from '../../lib/settings';
import { byUrgency, machineOf, PRIORITY_HINT, PRIORITY_WORDS, triageOf } from '../../lib/triage';
import type { Priority, Station, StationKey, Triage, TriageAction } from '../../lib/triage';
import { caseworkAddress, dueWords, mailtoLink } from '../../lib/viewings';
import { clientFold } from '../../lib/clientLayout';
import { copyText } from '../../lib/clipboard';
import { shortAddress } from '../../lib/progress';
import { money, timeAgo } from '../../lib/format';
import type { Applicant } from '../../lib/types';
import type { ExtractedApplicant } from '../../types/extraction';
import { OutlookSendButton } from '../outlook/Outlook';

const small = 'min-h-0 px-3 py-1.5 text-[13px]';

// ── Pieces ─────────────────────────────────────────────────────────

const PRIORITY_TONE: Record<Priority, string> = {
  hot: 'bg-[var(--gold)] text-[var(--on-gold)]',
  warm: 'bg-[var(--accent-soft)] text-[var(--accent-ink)]',
  cool: 'bg-[var(--surface-2)] text-[var(--ink-muted)]',
  parked: 'bg-[var(--surface-2)] text-[var(--ink-faint)]',
};

/** "Hot 82": how much this client needs someone now. */
export function PriorityChip({ priority, score, title }: { priority: Priority; score?: number; title?: string }) {
  return (
    <span title={title ?? PRIORITY_HINT[priority]}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold leading-5 ${PRIORITY_TONE[priority]}`}>
      {priority === 'hot' && <Icon name="bolt" size={12} />}
      {PRIORITY_WORDS[priority]}{score != null && priority !== 'parked' ? <span className="font-mono font-medium opacity-80">{score}</span> : null}
    </span>
  );
}

const STATION_ICON: Record<StationKey, IconName> = {
  received: 'inbox', details: 'user', replied: 'mail', matched: 'layers', sent: 'send', viewing: 'calendar', offer: 'pound', housed: 'home',
};

/** The line a referral runs down, one dot per station: done (filled), now (ringed), late (gold), still to come. */
export function Conveyor({ stations, at }: { stations: Station[]; at: StationKey }) {
  const shown = stations.filter((s) => s.state !== 'skip');
  const reached = Math.max(0, shown.findIndex((s) => s.key === at));
  const pct = shown.length > 1 ? (reached / (shown.length - 1)) * 100 : 0;
  const current = shown[reached];
  return (
    <div>
      <ol className="relative m-0 grid list-none p-0" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }} aria-label="Where this referral is">
        {/* the line behind the dots, filled up to where they are */}
        <span aria-hidden className="absolute top-[15px] h-[3px] rounded-full bg-[var(--line-strong)]" style={{ left: `${50 / shown.length}%`, right: `${50 / shown.length}%` }}>
          <span className="keel-fill block h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
        </span>
        {shown.map((s, i) => {
          const tone = s.state === 'done' ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
            : s.state === 'late' ? 'border-[var(--gold)] bg-[var(--gold)] text-[var(--on-gold)]'
            : s.state === 'now' ? 'border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)] ring-4 ring-[var(--accent-soft)]'
            : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-faint)]';
          return (
            <li key={s.key} className="relative flex min-w-0 flex-col items-center gap-1" title={[s.label, s.note].filter(Boolean).join(': ')}>
              <span className={`keel-dot relative grid h-[33px] w-[33px] place-items-center rounded-full border-2 ${tone}`} style={{ animationDelay: `${i * 45}ms` }}>
                <Icon name={s.state === 'done' ? 'check' : STATION_ICON[s.key]} size={15} />
              </span>
              <span className={`hidden w-full truncate text-center text-[12px] sm:block ${s.key === at ? 'font-semibold text-[var(--ink)]' : 'text-[var(--ink-muted)]'}`}>{s.label}</span>
            </li>
          );
        })}
      </ol>
      {current && (
        <p className="m-0 mt-2 text-[13px] text-[var(--ink-muted)]">
          <span className="font-semibold text-[var(--ink)]">{current.state === 'done' ? 'Done' : `At: ${current.label}`}</span>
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

function ActionLine({ action, onGo }: { action: TriageAction; onGo: () => void }) {
  return (
    <li className="flex items-start gap-2.5 py-1.5">
      <Icon name={ACTION_ICON[action.kind] ?? 'arrowRight'} size={15} className={`mt-0.5 shrink-0 ${action.late ? 'text-[var(--gold-ink)]' : 'text-[var(--ink-muted)]'}`} />
      <div className="min-w-0 flex-1 text-[14px]">
        <span className="text-[var(--ink)]">{action.words}</span>
        <span className={`block text-[12px] ${action.late ? 'font-semibold text-[var(--gold-ink)]' : 'text-[var(--ink-muted)]'}`}>{action.why}</span>
      </div>
      <button type="button" onClick={onGo} className="shrink-0 rounded-md px-2 py-1 text-[13px] text-[var(--link)] hover:bg-[var(--surface-2)]">Go</button>
    </li>
  );
}

// ── The client page ────────────────────────────────────────────────

/** At the top of a client's page: how hot, where on the line, the one thing to do next, and the rest after it. */
export function TriageCard({ applicant }: { applicant: Applicant }) {
  const t = useTriage(applicant);
  const [showWhy, setShowWhy] = useState(false);
  const next = t.next;
  return (
    <Card fold={clientFold('triage')} startsFolded id="card-triage" className="scroll-mt-[var(--land)] overflow-hidden lg:scroll-mt-20">
      {/* folded, the header still says what to do next */}
      <CardHeader icon="bolt" title="Triage" help="triage"
        sub={[t.priority === 'parked' ? 'Parked' : `${PRIORITY_HINT[t.priority]} · ${t.score}`, next ? `${next.late ? 'late' : 'next'}: ${next.words}` : null].filter(Boolean).join(' · ')}
        badge={{ count: t.actions.length, late: t.actions.some((a) => a.late), what: t.actions.some((a) => a.late) ? 'to do, one late' : 'to do' }}>
        <PriorityChip priority={t.priority} score={t.score} />
      </CardHeader>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <p className="m-0 text-[15px] leading-snug text-[var(--ink)]">{t.verdict}</p>
        <Conveyor stations={t.stations} at={t.at} />

        {next ? (
          <div className={`keel-rise rounded-lg border px-4 py-3 ${next.late ? 'border-[var(--gold)] bg-[var(--gold-soft)]' : 'border-[var(--accent)] bg-[var(--accent-soft)]'}`}>
            <p className={`m-0 text-[12px] font-semibold uppercase tracking-wider ${next.late ? 'text-[var(--gold-ink)]' : 'text-[var(--accent-ink)]'}`}>
              {next.late ? 'Late: do this now' : 'Do next'}
            </p>
            <p className="m-0 mt-0.5 text-[17px] font-semibold leading-snug text-[var(--ink)]">{next.words}</p>
            <p className="m-0 mt-0.5 text-[13px] text-[var(--ink-muted)]">{next.why}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {next.kind === 'reply' && t.reply ? <ReplyButtons applicant={applicant} triage={t} />
                : <Button variant="primary" className={small} onClick={() => goToCard(next.card)}><Icon name="arrowRight" size={14} />{goWords(next)}</Button>}
            </div>
          </div>
        ) : (
          <p className="m-0 rounded-lg bg-[var(--surface-2)] px-4 py-3 text-[14px] text-[var(--ink-muted)]">
            {t.priority === 'parked' ? 'Nothing to do: they are not being housed right now.' : 'Nothing owed right now. Keel will say when something is.'}
          </p>
        )}

        {t.actions.length > 1 && (
          <div>
            <p className="m-0 text-[12px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">After that</p>
            <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
              {t.actions.slice(1, 5).map((a, i) => <ActionLine key={`${a.kind}${i}`} action={a} onGo={() => goToCard(a.card)} />)}
            </ul>
          </div>
        )}

        {t.factors.length > 0 && (
          <div>
            <button type="button" onClick={() => setShowWhy((v) => !v)} aria-expanded={showWhy} className="text-[13px] text-[var(--link)] hover:underline">
              {showWhy ? 'Hide why' : `Why ${PRIORITY_WORDS[t.priority].toLowerCase()}`}
            </button>
            {showWhy && (
              <ul className="keel-rise m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">
                {t.factors.map((f) => (
                  <li key={f.words} className={`rounded-full px-2.5 py-1 text-[12px] ${f.points > 0 ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'bg-[var(--surface-2)] text-[var(--ink-muted)]'}`}>
                    {f.points > 0 ? '+' : '−'}{Math.abs(f.points)} {f.words}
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

const goWords = (a: TriageAction) => ({
  reply: 'Reply', record: 'Record the viewing', outcome: 'Tell the officer', viewing: 'Open the viewing', offer: 'Open the offer', movein: 'Open the checklist',
  step: 'Open the next step', send: 'Pick what to send', ask: 'Fill in their details', chase: 'Add a note', source: 'Ask providers', checkin: 'Add a note',
}[a.kind]);

/** The drafted first reply: email it, send it from Outlook, copy it, then mark it done. */
function ReplyButtons({ applicant, triage }: { applicant: Applicant; triage: Triage }) {
  const { officers } = useOfficers();
  const reply = useOfficerReply();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const draft = triage.reply!;
  const to = caseworkAddress(applicant, officers);
  const officer = applicant.officer_name?.trim() || 'the officer';
  const mark = () => reply.mutate({ applicant, patch: { officer_replied_at: new Date().toISOString() }, officer }, {
    onSuccess: () => toast(`First reply to ${officer} recorded`, 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <>
      {to.address && (
        <a href={mailtoLink(to.address, { subject: draft.subject, body: draft.body })} onClick={mark}
          className={`inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-strong)] pointer-coarse:min-h-[40px] ${small}`}>
          <Icon name="mail" size={14} />Email the reply
        </a>
      )}
      {to.address && <OutlookSendButton to={[to.address]} subject={draft.subject} body={draft.body} what={`the first reply to ${officer}`} onSent={mark} disabled={reply.isPending} />}
      <Button className={small} onClick={async () => { if (await copyText(draft.body)) toast('Reply copied', 'success'); }}><Icon name="file" size={14} />Copy</Button>
      <Button busy={reply.isPending} className={small} disabled={reply.isPending} onClick={mark}>Replied another way</Button>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-[13px] text-[var(--link)] hover:underline">
        {open ? 'Hide the draft' : 'See the draft'}
      </button>
      {to.note && <span className="basis-full text-[12px] text-[var(--ink-muted)]">{to.note}</span>}
      {open && <pre className="keel-rise m-0 basis-full whitespace-pre-wrap break-words rounded-md border border-[var(--line)] bg-[var(--surface)] p-3 font-sans text-[13px] text-[var(--ink)]">{draft.body}</pre>}
    </>
  );
}

// ── Home: the machine ──────────────────────────────────────────────

/** Everyone still being housed, on one line: how many at each station, how many late, and what to do next across them. */
export function MachineCard() {
  const { data: applicants = [] } = useApplicants();
  const x = useTriageInputs();
  const ticks = useMachineTicks();
  const [station, setStation] = useState<StationKey | null>(null);
  const m = useMemo(() => machineOf(applicants, x), [applicants, x.properties, x.deals, x.opts, x.ctx, x.myName]); // eslint-disable-line react-hooks/exhaustive-deps
  const queue = (station ? m.queue.filter((q) => q.triage.at === station) : m.queue).slice().sort((p, q) => byUrgency(p.triage, q.triage));
  const shown = queue.slice(0, 8);
  const total = m.stations.reduce((s, st) => s + st.count, 0);
  const last = ticks.last;
  return (
    <Card fold="home.v2.machine" startsFolded>
      <CardHeader icon="bolt" title="The machine" help="machine"
        badge={m.late ? { count: m.late, late: true, what: 'late' } : { count: m.byPriority.hot, what: 'hot' }}
        sub={[m.late ? `${m.late} late` : null, `${m.byPriority.hot} hot`, `${total} on the line`].filter(Boolean).join(' · ')}>
        {last && <span className="text-[12px] text-[var(--ink-muted)]" title={last.summary ?? undefined}><Icon name="clock" size={12} className="mr-1 inline" />Ticked {timeAgo(last.ran_at)}</span>}
      </CardHeader>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        {/* the line: tap a station to see who is there */}
        <ol className="m-0 grid list-none grid-cols-3 gap-1.5 p-0 sm:grid-cols-6">
          {/* everyone here has been received and nobody here is housed yet: the stations between */}
          {m.stations.filter((s) => s.key !== 'received' && s.key !== 'housed').map((s) => {
            const on = station === s.key;
            return (
              <li key={s.key} className="min-w-0">
                <button type="button" onClick={() => setStation(on ? null : s.key)} aria-pressed={on}
                  className={`flex w-full flex-col items-center gap-0.5 rounded-lg border px-1 py-2 transition-colors ${on ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--line)] bg-[var(--surface-2)] hover:border-[var(--accent)]'}`}>
                  <Icon name={STATION_ICON[s.key]} size={15} className={s.count ? 'text-[var(--accent)]' : 'text-[var(--ink-faint)]'} />
                  <span className="font-mono text-[18px] font-semibold leading-tight text-[var(--ink)]">{s.count}</span>
                  <span className="w-full truncate text-center text-[11px] text-[var(--ink-muted)]">{s.label}</span>
                  {s.late > 0 && <span className="rounded-full bg-[var(--gold)] px-1.5 text-[11px] font-semibold text-[var(--on-gold)]">{s.late} late</span>}
                </button>
              </li>
            );
          })}
        </ol>

        <div>
          <p className="m-0 mb-1 text-[12px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            {station ? `Do next at ${m.stations.find((s) => s.key === station)?.label}` : 'Do next'}
          </p>
          {shown.length === 0 ? (
            <p className="m-0 rounded-md bg-[var(--surface-2)] px-3 py-2.5 text-[14px] text-[var(--ink-muted)]">
              {station ? 'Nobody waiting here.' : 'Nothing owed right now. New referrals land here as soon as they arrive.'}
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-x-6 p-0 md:grid-cols-2">
              {shown.map(({ applicant: a, triage: t }) => (
                <li key={a.id} className="min-w-0">
                  <Link to={`/applicants/${a.id}`} className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-[var(--surface-2)]">
                    <Avatar name={a.full_name} size={32} accent={t.priority === 'hot'} />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[15px] font-medium text-[var(--ink)]">{a.full_name}</span>
                        <PriorityChip priority={t.priority} score={t.score} />
                      </div>
                      <div className={`truncate text-[13px] ${t.next?.late ? 'font-semibold text-[var(--gold-ink)]' : 'text-[var(--ink-muted)]'}`}>
                        {t.next?.words}{t.next?.due && t.next.kind !== 'record' ? ` · ${t.next.late ? 'was due' : 'due'} ${dueWords(new Date(t.next.due)).replace(/^by /, '')}` : ''}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {queue.length > shown.length && (
            <p className="m-0 mt-1 px-2 text-[13px] text-[var(--ink-muted)]">and {queue.length - shown.length} more{station ? ' here' : ''}. <Link to="/pipeline?sort=triage" className="text-[var(--link)] hover:underline">Hottest first on the Pipeline</Link></p>
          )}
        </div>
        {last?.summary && <p className="m-0 text-[12px] text-[var(--ink-muted)]">Last tick: {last.summary}</p>}
        {m.queue.some((q) => q.triage.expected) && (
          <p className="m-0 text-[12px] text-[var(--ink-muted)]">
            What the hot ones could bring: about {money(Math.round(m.queue.filter((q) => q.triage.priority === 'hot').reduce((s, q) => s + (q.triage.expected ?? 0), 0) / 50) * 50)}, from their best match and its chance.
          </p>
        )}
      </div>
    </Card>
  );
}

// ── The Bin: a referral read before it is confirmed ────────────────

/** A referral still in the Bin, as a client would be once confirmed: what the extraction says, nothing else. */
function provisional(x: ExtractedApplicant, receivedAt: string): Applicant {
  const officer = !!(x.officer_name?.trim() || x.officer_email?.trim() || x.officer_phone?.trim());
  return {
    id: 'bin-preview', full_name: x.full_name?.trim() || 'New client', phone: x.phone ?? null, email: x.email ?? null, date_of_birth: x.date_of_birth ?? null,
    adults: x.adults ?? null, children: x.children ?? null, benefit_type: x.benefit_type ?? null, referring_borough: x.referring_borough ?? null,
    source: officer ? 'officer' : null, referred_by: null, stage: 'referred', budget_pcm: x.budget_pcm ?? null, lha_band: null, requirements: x.requirements ?? null,
    notes: x.notes ?? null, on_uc: x.on_uc ?? null, pip: x.pip ?? null, lcwra: x.lcwra ?? null, council_registered: x.council_registered ?? null,
    work_status: x.work_status ?? null, household_type: x.household_type ?? null, urgency: x.urgency ?? null, council: x.council ?? null,
    officer_name: x.officer_name ?? null, officer_email: x.officer_email ?? null, officer_phone: x.officer_phone ?? null, housing_situation: x.housing_situation ?? null,
    consent: x.consent ?? null, tier: x.tier ?? null, created_at: receivedAt, updated_at: receivedAt, stage_changed_at: receivedAt,
    nominated_at: officer ? receivedAt : null, officer_replied_at: null, age_band: x.age_band ?? null, bedrooms_needed: x.bedrooms_needed ?? null,
    move_by: x.move_by ?? null, max_top_up: x.max_top_up ?? null, anchor: x.anchor ?? null, anchor_postcode: x.anchor_postcode ?? null,
    max_travel_mins: x.max_travel_mins ?? null, female_only: x.female_only ?? null, wants_outdoor: x.wants_outdoor ?? null,
  } as Applicant;
}

/** On a Bin review card: how hot this referral is and what fits, before anyone confirms it. Changes as the fields do. */
export function BinTriage({ applicant, receivedAt }: { applicant: ExtractedApplicant; receivedAt: string }) {
  const x = useTriageInputs();
  const a = useMemo(() => provisional(applicant, receivedAt), [applicant, receivedAt]);
  const t = useMemo(() => triageOf(a, { ...x, deals: [] }), [a, x.properties, x.opts, x.ctx, x.myName]); // eslint-disable-line react-hooks/exhaustive-deps
  const after = t.actions.find((y) => y.kind !== 'reply');
  return (
    <div className="keel-rise flex flex-col gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Icon name="bolt" size={14} className="text-[var(--accent)]" />
        <span className="text-[13px] font-semibold text-[var(--ink)]">Keel's first read</span>
        <PriorityChip priority={t.priority} score={t.score} />
      </div>
      <p className="m-0 text-[14px] text-[var(--ink)]">{t.verdict}</p>
      {t.matches.best.length > 0 && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">Best now: {t.matches.best.map((b) => shortAddress(b.address)).join('; ')}</p>
      )}
      <p className="m-0 text-[13px] text-[var(--ink-muted)]">
        {t.reply ? `Once confirmed: reply to ${applicant.officer_name?.trim().split(/\s+/)[0] || 'the officer'} within ${activeSettings().responses.replyHours} working hours${after ? `, then ${after.words.charAt(0).toLowerCase()}${after.words.slice(1)}` : ''}.`
          : after ? `Once confirmed: ${after.words.charAt(0).toLowerCase()}${after.words.slice(1)}.` : 'Once confirmed, Keel will say what to do next.'}
      </p>
    </div>
  );
}
