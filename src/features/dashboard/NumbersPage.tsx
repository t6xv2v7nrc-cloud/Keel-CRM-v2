import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Icon, PageHeader, Ruled, StatTile } from '../../components/ui';
import {
  useApplicants, useDeals, useOfficerSends, useOfficers, usePlacements, useProperties, useProviders, useReceivables,
} from '../../lib/hooks';
import { money } from '../../lib/format';
import { listHealth } from '../../lib/councils';
import type { HealthKey } from '../../lib/councils';
import { nominationsFrom } from '../../lib/mailer';
import { goalLines, kpiPeriod, kpisFor, percent, recentWeeks } from '../../lib/kpis';
import type { Count, KpiData } from '../../lib/kpis';
import { activeSettings } from '../../lib/settings';
import { TargetBar } from './Targets';
import { ClientsLostCard, FunnelCard } from './FunnelCard';

const HEALTH: Array<{ key: HealthKey; label: string; warn: boolean }> = [
  { key: 'sendable', label: 'Can be emailed', warn: false },
  { key: 'notOptedIn', label: 'Not opted in', warn: true },
  { key: 'bounced', label: 'Bounced', warn: true },
  { key: 'overSent', label: 'Sent to twice in 30 days', warn: true },
  { key: 'left', label: 'Left', warn: false },
  { key: 'onLeave', label: 'On leave', warn: false },
  { key: 'optedOut', label: 'Opted out', warn: false },
];

/** A figure, or "None" in quiet words when there was nothing to count: why is in the line under it. */
const figure = (value: ReactNode | null) => value ?? <span className="text-[20px] font-semibold text-[var(--quiet)]">None</span>;
const share = (x: number | null) => figure(x === null ? null : percent(x));
/** What a folded list holds, in its first few: "Harrow 3, Brent 2". */
const firstFew = (items: Count[], empty: string) => (items.length
  ? `${items.slice(0, 2).map((x) => `${x.label} ${x.n}`).join(', ')}${items.length > 2 ? ` and ${items.length - 2} more` : ''}` : empty);

/** Weekly numbers (Step 8): placements, viewings, losses, money, LHA, replies and the officer list, a week at a time. */
export function NumbersPage() {
  const { deals } = useDeals();
  const { data: applicants = [] } = useApplicants();
  const { placements } = usePlacements();
  const { receivables } = useReceivables();
  const { providers } = useProviders();
  const { data: properties = [] } = useProperties();
  const sends = useOfficerSends();
  const { officers } = useOfficers();
  const [pick, setPick] = useState('week-0');

  const data: KpiData = useMemo(() => ({ deals, applicants, placements, receivables, providers, properties, sends }),
    [deals, applicants, placements, receivables, providers, properties, sends]);
  const [kind, back] = pick.split('-') as ['week' | 'month', string];
  const period = useMemo(() => kpiPeriod(kind, Number(back)), [kind, back]);
  const k = useMemo(() => kpisFor(period, data), [period, data]);
  const month = useMemo(() => kpiPeriod('month', 0), []);
  const goal = useMemo(() => goalLines(month, data), [month, data]);
  const fromClients = useMemo(() => nominationsFrom(applicants), [applicants]);
  const health = useMemo(() => listHealth(officers, sends, { nominatedFromClients: fromClients }), [officers, sends, fromClients]);
  const rules = activeSettings().responses;
  const toCheck = HEALTH.filter((h) => h.warn && health[h.key].length > 0).map((h) => `${health[h.key].length} ${h.label.toLowerCase()}`);

  return (
    <div className="keel-wide flex flex-col gap-8">
      <PageHeader title="Weekly numbers" help="numbers" tip="numbers" sub={period.label}>
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Which week or month"
          className="min-h-[44px] max-w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]">
          {recentWeeks().map(({ back: b, period: p }) => <option key={`week-${b}`} value={`week-${b}`}>{b === 0 ? 'This week' : b === 1 ? 'Last week' : p.label}</option>)}
          <option value="month-0">This month</option>
          <option value="month-1">Last month</option>
        </select>
      </PageHeader>

      {goal.length > 0 && (
        <Ruled title={`${month.label} goal`} list={false}>
          <div className="grid gap-x-10 gap-y-5 py-5 md:grid-cols-2">
            {goal.map((l) => <TargetBar key={l.key} line={l} period={month} />)}
          </div>
        </Ruled>
      )}

      <Ruled title="What we placed" list={false}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-7 py-5 lg:grid-cols-4 lg:gap-x-10">
          <StatTile label="Placements" value={k.placements} hint={`${k.incentive.placements} with an incentive`} />
          <StatTile label="Viewings per placement" value={figure(k.viewingsPerPlacement)} hint={`${k.viewings} ${k.viewings === 1 ? 'viewing' : 'viewings'} took place`} />
          <StatTile label="Incentive per placement" value={figure(k.incentive.perPlacement !== null ? money(k.incentive.perPlacement) : null)}
            hint={k.incentive.placements ? `${money(k.incentive.total)} in all` : 'No incentive placements'} />
          <StatTile label="Split in writing" value={share(k.incentive.inWritingShare)}
            hint={k.incentive.placements ? `${k.incentive.inWriting} of ${k.incentive.placements} incentive placements` : 'Of incentive placements'} />
        </div>
      </Ruled>

      <Ruled title="How well we did it" list={false}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-7 py-5 lg:grid-cols-4 lg:gap-x-10">
          <StatTile label={`First replies in ${rules.replyHours} hours`} value={share(k.replies.share)}
            hint={k.replies.onTime + k.replies.late ? `${k.replies.onTime} on time, ${k.replies.late} late` : 'No officer nominations'} />
          <StatTile label="Outcomes back same day" value={share(k.outcomes.share)}
            hint={k.outcomes.onTime + k.outcomes.late ? `${k.outcomes.onTime} on time, ${k.outcomes.late} late` : 'No officer viewings recorded'} />
          <StatTile label="Sent within LHA" value={share(k.withinLha.share)}
            hint={k.withinLha.sent ? `${k.withinLha.within} of ${k.withinLha.sent} sent${k.withinLha.over ? `, ${k.withinLha.over} over` : ''}${k.withinLha.unknown ? `, ${k.withinLha.unknown} not known` : ''}. Target 100%` : 'Nothing sent. Target 100%'} />
          <StatTile label="Sign up to cash" value={figure(k.signUpToCash.days !== null ? `${k.signUpToCash.days} days` : null)}
            hint={k.signUpToCash.count ? `Middle of ${k.signUpToCash.count} paid` : 'Nothing paid in this period'} />
        </div>
      </Ruled>

      <Ruled title="Look closer">
        <FunnelCard />
        <Card fold="numbers.borough.v2" startsFolded>
          <CardHeader title="Placements by borough" sub={firstFew(k.byBorough, 'No placements in this period')} />
          <BarList items={k.byBorough} empty="No placements in this period." />
        </Card>
        <Card fold="numbers.route.v2" startsFolded>
          <CardHeader title="Placements by route" sub={firstFew(k.byRoute, 'No placements in this period')} />
          <BarList items={k.byRoute} empty="No placements in this period." />
        </Card>
        <Card fold="numbers.lost.v2" startsFolded>
          <CardHeader title="Why properties were lost" sub={k.lostTotal ? `${k.lostTotal} lost: ${firstFew(k.lost, '')}` : 'Nothing lost in this period'} />
          <BarList items={k.lost} empty="Nothing lost in this period." />
        </Card>
        <ClientsLostCard from={period.from} to={period.to} />
        <Card fold="numbers.listhealth.v2" startsFolded>
          <CardHeader title="Officer list health" sub={`${officers.length} on the list${toCheck.length ? `: ${toCheck.join(', ')}` : ''}`} help="councils" />
          <ul className="m-0 flex max-w-[640px] list-none flex-col pb-4 pl-0">
            {HEALTH.map((h) => {
              const n = health[h.key].length;
              return (
                <li key={h.key}>
                  <Link to="/councils?tab=officers" className="flex min-h-[48px] items-center gap-3 border-b border-[var(--line)] text-[15px] hover:bg-[var(--soft)]">
                    <span className={`min-w-0 flex-1 ${h.warn && n > 0 ? 'keel-due' : 'text-[var(--text)]'}`}>{h.label}</span>
                    <span className="tabular-nums text-[17px] font-semibold text-[var(--text)]">{n}</span>
                    <Icon name="arrowRight" size={17} className="shrink-0 text-[var(--action)]" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </Ruled>
    </div>
  );
}

/** One measure across a few groups: a single-colour bar each, the count written beside it (so colour is never needed). */
function BarList({ items, empty }: { items: Count[]; empty: string }) {
  if (!items.length) return <p className="m-0 pb-4 text-[15px] text-[var(--quiet)]">{empty}</p>;
  const max = Math.max(1, ...items.map((x) => x.n));
  const all = items.reduce((s, x) => s + x.n, 0);
  return (
    <ul className="m-0 flex max-w-[640px] list-none flex-col gap-3 pb-5 pl-0">
      {items.map((x) => (
        <li key={x.key} className="flex flex-col gap-1" title={`${x.label}: ${x.n} of ${all} (${Math.round((x.n / all) * 100)}%)`}>
          <div className="flex items-baseline justify-between gap-3 text-[15px]">
            <span className="min-w-0 truncate text-[var(--text)]">{x.label}{x.focus === 0 && <span className="text-[14px] text-[var(--quiet)]"> focus borough</span>}</span>
            <span className="shrink-0 tabular-nums font-semibold text-[var(--text)]">{x.n}</span>
          </div>
          <div className="h-2 w-full rounded bg-[var(--track)]" aria-hidden>
            <div className="h-full rounded bg-[var(--chart)]" style={{ width: `max(${(x.n / max) * 100}%, 6px)` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
