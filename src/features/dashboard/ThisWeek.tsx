import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Icon } from '../../components/ui';
import { useDeals } from '../../lib/hooks';
import { dayLabel, isoDay } from '../../lib/calls';
import { clockTime } from '../../lib/format';
import { viewingsBetween } from '../../lib/progress';
import type { Applicant, Deal } from '../../lib/types';
import { ReminderLink } from '../progress/Progress';
import { openViewingChange } from '../progress/ViewingChange';

const time = clockTime;

/** Home: the week's viewings, with a one-tap reminder, and how the last 30 days went. */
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
      <CardHeader icon="calendar" title="Viewings" sub={`${viewingCount} ${viewingCount === 1 ? 'viewing' : 'viewings'} in the next 7 days`} help="progress"
        badge={{ count: viewings[0]?.[0] === isoDay(new Date()) ? viewings[0][1].length : 0, what: 'today' }} />
      <div className="p-4 sm:p-5">
        <section className="flex min-w-0 flex-col gap-3">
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
                      <span className="w-12 shrink-0 tabular-nums text-[14px] font-semibold text-[var(--accent-ink)]">{time(d.viewing_at!)}</span>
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
