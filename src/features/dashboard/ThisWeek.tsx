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
  const todays = viewings[0]?.[0] === isoDay(new Date()) ? viewings[0][1].length : 0;

  return (
    <Card fold="home.v2.thisweek" startsFolded>
      <CardHeader title="Viewings" sub={viewingCount ? `${todays ? `${todays} today, ` : ''}${viewingCount} in the next 7 days` : 'None in the next 7 days'} help="progress"
        badge={{ count: viewingCount, what: 'in the next 7 days' }} />
      <div className="pb-5 pt-1">
        <section className="flex min-w-0 flex-col gap-3">
          {viewings.length === 0 ? (
            <p className="m-0 text-[15px] text-[var(--quiet)]">None booked for the next 7 days. Book one from a client's Progress.</p>
          ) : viewings.map(([day, ds]) => (
            <div key={day}>
              <div className="mb-1 text-[13px] font-semibold text-[var(--text)]">{dayLabel(day)}</div>
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
                {ds.map((d) => {
                  const a = byId.get(d.applicant_id);
                  return (
                    <li key={d.id} className="flex items-center gap-3 py-2">
                      <span className="w-[66px] shrink-0 tabular-nums text-[14px] font-semibold text-[var(--text)]">{time(d.viewing_at!)}</span>
                      <div className="min-w-0 flex-1">
                        <Link to={`/applicants/${d.applicant_id}`} className="block truncate text-[15px] font-medium text-[var(--text)] hover:underline">{a?.full_name ?? 'A client'}</Link>
                        <div className="truncate text-[13px] text-[var(--quiet)]">{d.address}</div>
                      </div>
                      {a && <ReminderLink applicant={a} deal={d} label />}
                      <button type="button" onClick={() => openViewingChange(d.id)} title="Move or cancel this viewing" aria-label="Move or cancel this viewing"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[var(--line)] text-[var(--quiet)] hover:border-[var(--action)] hover:text-[var(--text)]">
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
        <div className="px-4 pb-4 text-[13px] text-[var(--quiet)] sm:px-5">
          Last 30 days: <strong className="text-[var(--text)]">{month.sent}</strong> properties sent · <strong className="text-[var(--text)]">{month.viewed}</strong> got to a viewing ·{' '}
          <strong className="text-[var(--text)]">{month.offers}</strong> to an offer · <strong className="text-[var(--text)]">{month.moved}</strong> moved in
        </div>
      )}
    </Card>
  );
}
