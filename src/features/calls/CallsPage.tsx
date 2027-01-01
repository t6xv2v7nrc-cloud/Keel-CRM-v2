import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button, Card, CardHeader, DayBars, Empty, Icon, Meter, PageHeader, Ruled, Sparkline, StatTile, Tabs, UpdateNote, UrgentChip, useToast, WORD_LINK,
} from '../../components/ui';
import { useApplicants, useAssign, useCalls, usePeople, useSettings } from '../../lib/hooks';
import { addDays, callQueue, callsPerDay, callState, dayLabel, isoDay, lastCallMap, OUTCOME_LABEL, queueLabel, todayIso } from '../../lib/calls';
import { isUrgent } from '../../lib/search';
import { URGENCY_LABEL } from '../../lib/tiering';
import { clockTime, shortDay, timeAgo, weekdayName } from '../../lib/format';
import { useShowMore } from '../../components/ui/showMore';
import { NeedsBadge } from '../applicants/AskInfo';
import type { Applicant, Call } from '../../lib/types';
import { CallLogger, OUTCOME_ICON, useCallWho } from './CallLogger';

type View = 'everyone' | 'mine' | 'unassigned';

export function CallsNeedUpdate() {
  return (
    <UpdateNote title="Call tracking needs a one-off database update." file="0005_calls_settings.sql" />
  );
}

/** Calls: who to ring now, what is coming up, and how calling is going. */
export function CallsPage() {
  const { data: everyone = [] } = useApplicants();
  const { calls: allCalls, ready } = useCalls();
  const people = usePeople();
  const { settings, isLoading: settingsLoading } = useSettings();
  const [view, setView] = useState<View>('everyone');
  useEffect(() => { if (!settingsLoading) setView(settings.callsView); }, [settingsLoading, settings.callsView]);

  // Mine and Unassigned narrow the clients, and the calls to those clients
  const applicants = useMemo(() => everyone.filter((a) =>
    view === 'everyone' || (view === 'mine' ? a.assigned_to === people.meId : !a.assigned_to)), [everyone, view, people.meId]);
  const shownIds = useMemo(() => new Set(applicants.map((a) => a.id)), [applicants]);
  const calls = useMemo(() => (view === 'everyone' ? allCalls : allCalls.filter((c) => shownIds.has(c.applicant_id))), [allCalls, view, shownIds]);

  const last = useMemo(() => lastCallMap(allCalls), [allCalls]);
  const queue = useMemo(() => callQueue(applicants, last), [applicants, last]);
  const rows = useShowMore(queue.length, 12, 1000);
  const byId = useMemo(() => new Map(everyone.map((a) => [a.id, a])), [everyone]);
  const weekStart = addDays(-6);
  const byPerson = people.members.map((m) => ({
    name: people.nameOf(m.id) ?? 'Someone', me: m.id === people.meId,
    calls: allCalls.filter((c) => c.created_by === m.id && isoDay(new Date(c.created_at)) >= weekStart).length,
  }));
  const upcoming = useMemo(() => applicants
    .map((a) => ({ a, state: callState(a, last.get(a.id)) }))
    .filter((x): x is { a: Applicant; state: { kind: 'scheduled'; date: string } } => x.state.kind === 'scheduled')
    .sort((x, y) => x.state.date.localeCompare(y.state.date))
    .slice(0, 12), [applicants, last]);

  const days = useMemo(() => callsPerDay(calls, 14), [calls]);
  const today = todayIso();
  const todayCalls = days[days.length - 1];
  const week = days.slice(-7);
  const weekTotal = week.reduce((s, d) => s + d.total, 0);
  const weekAnswered = week.reduce((s, d) => s + d.answered, 0);
  const overdue = queue.filter((q) => 'overdue' in q.state && q.state.overdue).length;

  return (
    <div className="keel-wide keel-narrow flex flex-col gap-8">
      <PageHeader title="Calls" help="calls" sub={`${queue.length} to call now, ${weekTotal} logged in the last 7 days`} />
      <Tabs label="Whose clients" value={view} onPick={setView}
        options={([['everyone', 'Everyone'], ['mine', 'Mine'], ['unassigned', 'Unassigned']] as Array<[View, string]>).filter(([v]) => v === 'everyone' || people.ready).map(([key, label]) => ({ key, label }))} />

      {!ready && <CallsNeedUpdate />}

      <Ruled title="To call now" side={overdue > 0 ? <span className="keel-late text-[15px]">{overdue} late</span> : null}>
        {queue.length === 0 ? (
          <Empty boat title={view === 'mine' ? 'Nothing to call for your clients' : 'Nobody to call'}>
            Follow-ups set when logging a call, and new clients nobody has called yet, show here.
            {view === 'mine' && ' Try Unassigned to pick up new clients.'}
          </Empty>
        ) : (
          <ul className="m-0 list-none p-0">
            {queue.slice(0, rows.limit).map(({ a, state, last: lastCall }) => (
              <QueueRow key={a.id} a={a} lastCall={lastCall} owner={people.nameOf(a.assigned_to)} canClaim={people.ready && !a.assigned_to}
                label={queueLabel(state, a.next_step)}
                overdue={'overdue' in state && state.overdue} />
            ))}
            {rows.more && <li><button type="button" className={WORD_LINK} onClick={rows.showAll}>Show all {queue.length}</button></li>}
          </ul>
        )}
      </Ruled>

      <Ruled title="How calling is going" list={false}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-7 py-5 lg:grid-cols-4 lg:gap-x-10">
          <StatTile label="To call now" value={queue.length} hint={overdue ? <span className="keel-late">{overdue} late</span> : 'Nothing late'} />
          <StatTile label="Calls today" value={todayCalls?.total ?? 0} hint={`${todayCalls?.answered ?? 0} answered`} />
          <StatTile label="Last 7 days" value={weekTotal} hint="Calls per day, last 14 days">
            <Sparkline values={days.map((d) => d.total)} />
          </StatTile>
          <StatTile label="Answered" value={weekTotal ? `${Math.round((weekAnswered / weekTotal) * 100)}%` : <span className="text-[20px] font-semibold text-[var(--quiet)]">No calls</span>}
            hint={`${weekAnswered} of ${weekTotal} this week`} />
        </div>
      </Ruled>

      <Ruled>
        <Card fold="calls.coming.v2" startsFolded>
          <CardHeader title="Coming up" sub={upcoming.length ? `${upcoming.length} booked` : 'No calls booked'} />
          {upcoming.length === 0 ? (
            <p className="m-0 pb-4 text-[15px] text-[var(--quiet)]">Nobody has a next call booked.</p>
          ) : (
            <ul className="m-0 list-none pb-4 pl-0">
              {upcoming.map(({ a, state }) => (
                <li key={a.id}>
                  <Link to={`/applicants/${a.id}`} className="flex min-h-[48px] items-center gap-3 border-b border-[var(--line)] text-[15px] hover:bg-[var(--soft)]">
                    <span className="min-w-0 flex-1 truncate font-semibold text-[var(--text)]">{a.full_name}</span>
                    <span className="text-[14px] text-[var(--quiet)]">{dayLabel(state.date)}</span>
                    <Icon name="arrowRight" size={17} className="shrink-0 text-[var(--action)]" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {byPerson.length > 1 && (
          <Card fold="calls.people.v2" startsFolded>
            <CardHeader title="Calls this week, by person" sub={byPerson.map((p) => `${p.me ? 'You' : p.name} ${p.calls}`).join(', ')} />
            <div className="flex max-w-[640px] flex-col gap-0.5 pb-4">
              {byPerson.map((p) => (
                <Meter key={p.name} label={p.me ? `${p.name} (you)` : p.name} value={p.calls} max={Math.max(1, ...byPerson.map((x) => x.calls))} accent={p.me} />
              ))}
            </div>
          </Card>
        )}

        <Card fold="calls.fortnight.v2" startsFolded>
          <CardHeader title="Last 14 days" sub={`${days.reduce((s, d) => s + d.total, 0)} calls, ${days.reduce((s, d) => s + d.answered, 0)} answered`} />
          <div className="max-w-[640px] pb-5">
            <DayBars bars={days.map((d) => ({
              label: weekdayName(d.date).slice(0, 1),
              sub: shortDay(`${d.date}T12:00:00`),
              value: d.total, highlight: d.answered, today: d.date === today,
            }))} height={90} />
            <div className="mt-3 flex gap-5 text-[14px] text-[var(--quiet)]">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-[var(--chart)]" />Answered</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-[var(--chart)] opacity-50" />Not answered</span>
            </div>
          </div>
        </Card>

        <Card fold="calls.recent.v2" startsFolded>
          <CardHeader title="Recent calls" sub={calls.length ? `The last ${Math.min(calls.length, 25)}` : 'None logged yet'} />
          {calls.length === 0 ? (
            <p className="m-0 pb-4 text-[15px] text-[var(--quiet)]">Log one from the list above.</p>
          ) : (
            <ul className="m-0 list-none pb-4 pl-0">
              {calls.slice(0, 25).map((c) => <RecentRow key={c.id} c={c} a={byId.get(c.applicant_id)} />)}
            </ul>
          )}
        </Card>
      </Ruled>
    </div>
  );
}

function QueueRow({ a, lastCall, label, overdue, owner, canClaim }: {
  a: Applicant; lastCall?: Call; label: string; overdue: boolean; owner: string | null; canClaim: boolean;
}) {
  const [open, setOpen] = useState(false);
  const assign = useAssign();
  const people = usePeople();
  const { toast } = useToast();
  const claim = () => assign.mutate({ applicant: a, userId: people.meId, name: people.myName }, {
    onSuccess: () => toast(`${a.full_name} is now assigned to you`, 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <li className="border-b border-[var(--line)] py-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <div className="min-w-0 flex-1 basis-[240px]">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/applicants/${a.id}`} className="text-[16px] font-semibold text-[var(--text)] hover:underline">{a.full_name}</Link>
            <NeedsBadge applicant={a} />
            {isUrgent(a) && <UrgentChip reason={URGENCY_LABEL[a.urgency ?? '']} />}
          </div>
          <div className="mt-0.5 text-[14px] text-[var(--quiet)]">
            <span className={overdue ? 'keel-late' : ''}>{label}</span>
            {lastCall && `. Last: ${OUTCOME_LABEL[lastCall.outcome].toLowerCase()}, ${timeAgo(lastCall.created_at)}`}
            {owner && `. Looked after by ${owner}`}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5">
          {a.phone && <a href={`tel:${a.phone}`} className={`${WORD_LINK} tabular-nums`}><Icon name="phone" size={15} />{a.phone}</a>}
          {canClaim && <button onClick={claim} disabled={assign.isPending} title="Assign this client to you" className={WORD_LINK}>Assign to me</button>}
          <Button onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? 'Close' : 'Log call'}</Button>
        </div>
      </div>
      {open && (
        <div className="mt-3 border-l-2 border-[var(--text)] pl-4">
          <CallLogger applicant={a} onDone={() => setOpen(false)} autoFocus />
        </div>
      )}
    </li>
  );
}

function RecentRow({ c, a }: { c: Call; a?: Applicant }) {
  const callWho = useCallWho();
  const reached = c.outcome === 'answered';
  const sameDay = isoDay(new Date(c.created_at)) === todayIso();
  return (
    <li className="flex items-start gap-3 border-b border-[var(--line)] py-3">
      <Icon name={OUTCOME_ICON[c.outcome]} size={17} className={`mt-1 shrink-0 ${reached ? 'text-[var(--good)]' : 'text-[var(--quiet)]'}`} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {a ? <Link to={`/applicants/${a.id}`} className="text-[15px] font-semibold text-[var(--text)] hover:underline">{a.full_name}</Link>
            : <span className="text-[15px] text-[var(--quiet)]">Deleted client</span>}
          <span className="text-[14px] text-[var(--quiet)]">{OUTCOME_LABEL[c.outcome]}, {callWho(c)}</span>
        </div>
        {c.notes && <p className="m-0 mt-0.5 truncate text-[14px] text-[var(--text)]" title={c.notes}>{c.notes}</p>}
      </div>
      <span className="shrink-0 tabular-nums text-[14px] text-[var(--quiet)]">
        {sameDay ? clockTime(c.created_at) : timeAgo(c.created_at)}
      </span>
    </li>
  );
}
