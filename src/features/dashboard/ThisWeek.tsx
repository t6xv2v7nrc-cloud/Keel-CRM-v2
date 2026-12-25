import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Empty, Icon, useToast } from '../../components/ui';
import { useDeals, useMarkCold } from '../../lib/hooks';
import { activeSettings } from '../../lib/settings';
import { dayLabel, isoDay } from '../../lib/calls';
import { clockTime } from '../../lib/format';
import { coldDays, isLive, shortAddress, stuckDays, viewingsBetween } from '../../lib/progress';
import { isActive } from '../../lib/search';
import type { Applicant, Deal } from '../../lib/types';
import { ReminderLink, STAGE_NAME, StuckChip, dealWords } from '../progress/Progress';
import { openViewingChange } from '../progress/ViewingChange';

const time = clockTime;

/** Home: the week's viewings (with a one-tap reminder) and the clients who have stopped moving. */
export function ThisWeek({ applicants }: { applicants: Applicant[] }) {
  const { deals, ready } = useDeals();
  const byId = useMemo(() => new Map(applicants.map((a) => [a.id, a])), [applicants]);

  const viewings = useMemo(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + 7);
    const days = new Map<string, Deal[]>();
    for (const d of viewingsBetween(deals, start, end)) {
      const day = isoDay(new Date(d.viewing_at!));
      days.set(day, [...(days.get(day) ?? []), d]);
    }
    return [...days.entries()];
  }, [deals]);
  const viewingCount = viewings.reduce((s, [, ds]) => s + ds.length, 0);

  // Gone cold (nothing for the team's cold limit) are offered as one tap to Lost; the rest are worth a push
  const cold = useMemo(() => applicants.filter((a) => isActive(a))
    .map((a) => ({ a, days: coldDays(a, deals) }))
    .filter((x): x is { a: Applicant; days: number } => x.days !== null), [applicants, deals]);
  const stuck = useMemo(() => {
    const coldIds = new Set(cold.map((x) => x.a.id));
    return applicants.filter((a) => isActive(a) && !coldIds.has(a.id))
      .map((a) => ({ a, days: stuckDays(a, deals) }))
      .filter((x): x is { a: Applicant; days: number } => x.days !== null)
      .sort((x, y) => y.days - x.days);
  }, [applicants, deals, cold]);
  const markCold = useMarkCold();
  const { toast } = useToast();
  const moveColdToLost = () => {
    const limit = activeSettings().coldAfterDays;
    if (!window.confirm(`Move ${cold.length} ${cold.length === 1 ? 'client' : 'clients'} to Lost? Nothing has moved for them in ${limit} days or more and no next step is booked. Each gets a line on their timeline, and you can set any of them back on their page.`)) return;
    markCold.mutate(cold.map(({ a, days }) => ({ id: a.id, stage: a.stage, days })), {
      onSuccess: (n) => toast(`Moved ${n} to Lost. Find them in Pipeline under Stage: Lost.`, 'success'),
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };

  const month = useMemo(() => {
    const since = Date.now() - 30 * 86_400_000;
    const recent = deals.filter((d) => new Date(d.created_at).getTime() >= since);
    const reached = (keys: Deal['status'][]) => recent.filter((d) => keys.includes(d.status)).length;
    return {
      sent: recent.length,
      viewed: reached(['viewing', 'viewed', 'offered', 'accepted', 'moved_in']),
      offers: reached(['offered', 'accepted', 'moved_in']),
      moved: reached(['moved_in']),
    };
  }, [deals]);

  if (!ready) return null;

  return (
    <Card fold="home.v2.thisweek" startsFolded>
      <CardHeader icon="calendar" title="This week" sub={`${viewingCount} ${viewingCount === 1 ? 'viewing' : 'viewings'} · ${stuck.length} stuck${cold.length ? ` · ${cold.length} cold` : ''}`} help="progress"
        badge={{ count: stuck.length + cold.length, what: 'stuck or gone cold' }} />
      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-3">
          <h3 className="m-0 text-[13px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">Viewings</h3>
          {viewings.length === 0 ? (
            <p className="m-0 text-[15px] text-[var(--ink-muted)]">None booked for the next 7 days. Book one from a client's Progress.</p>
          ) : viewings.map(([day, ds]) => (
            <div key={day}>
              <div className="mb-1 text-[13px] font-semibold text-[var(--ink)]">{dayLabel(day)}</div>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {ds.map((d) => {
                  const a = byId.get(d.applicant_id);
                  return (
                    <li key={d.id} className="flex items-center gap-3 rounded-md bg-[var(--surface-2)] px-3 py-2">
                      <span className="w-12 shrink-0 font-mono text-[14px] font-semibold text-[var(--accent-ink)]">{time(d.viewing_at!)}</span>
                      <div className="min-w-0 flex-1">
                        <Link to={`/applicants/${d.applicant_id}`} className="block truncate text-[15px] font-medium text-[var(--ink)] hover:underline">{a?.full_name ?? 'A client'}</Link>
                        <div className="truncate text-[13px] text-[var(--ink-muted)]">{d.address}</div>
                      </div>
                      {a && <ReminderLink applicant={a} deal={d} label />}
                      <button type="button" onClick={() => openViewingChange(d.id)} title="Move or cancel this viewing" aria-label="Move or cancel this viewing"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]">
                        <Icon name="calendar" size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>

        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-[13px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">Needs a push</h3>
            {stuck.length > 6 && <Link to="/pipeline?progress=stuck" className="text-[13px] text-[var(--link)] hover:underline">See all {stuck.length}</Link>}
          </div>
          {cold.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-[var(--surface-2)] px-3 py-2.5 text-[14px] text-[var(--ink)]">
              <span className="min-w-0 flex-1 basis-[180px]">
                <Link to="/pipeline?progress=cold" className="font-medium hover:underline">{cold.length} {cold.length === 1 ? 'lead has' : 'leads have'} gone cold</Link>
                <span className="text-[var(--ink-muted)]">: nothing for {activeSettings().coldAfterDays}+ days</span>
              </span>
              <Button busy={markCold.isPending} className="min-h-0 px-3 py-1.5 text-[13px]" disabled={markCold.isPending} onClick={moveColdToLost}>
                {markCold.isPending ? 'Moving…' : 'Move them to Lost'}
              </Button>
            </div>
          )}
          {stuck.length === 0 ? (
            <Empty icon="check" title={cold.length ? 'Nobody else is stuck' : 'Everyone is moving'}>Nobody has been stuck at a stage for longer than Team settings allow.</Empty>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {stuck.slice(0, 6).map(({ a, days }) => {
                const live = deals.filter((d) => d.applicant_id === a.id && isLive(d));
                return (
                  <li key={a.id}>
                    <Link to={`/applicants/${a.id}`} className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-[var(--surface-2)]">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-medium text-[var(--ink)]">{a.full_name}</div>
                        <div className="truncate text-[13px] text-[var(--ink-muted)]">
                          {STAGE_NAME[a.stage]} · {live.length ? `${shortAddress(live[0].address)}: ${dealWords(live[0]).toLowerCase()}` : 'no properties sent yet'}
                        </div>
                      </div>
                      <StuckChip days={days} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      {month.sent > 0 && (
        <div className="border-t border-[var(--line)] px-5 py-3 text-[13px] text-[var(--ink-muted)]">
          Last 30 days: <strong className="text-[var(--ink)]">{month.sent}</strong> properties sent · <strong className="text-[var(--ink)]">{month.viewed}</strong> got to a viewing ·{' '}
          <strong className="text-[var(--ink)]">{month.offers}</strong> to an offer · <strong className="text-[var(--ink)]">{month.moved}</strong> moved in
        </div>
      )}
    </Card>
  );
}
