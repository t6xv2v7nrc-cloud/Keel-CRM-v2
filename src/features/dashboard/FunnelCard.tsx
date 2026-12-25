import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader } from '../../components/ui';
import { useApplicants, useDeals, useLostLines, usePeople } from '../../lib/hooks';
import { countWords } from '../../lib/counts';
import { funnelOf } from '../../lib/funnel';
import { isoDay } from '../../lib/calls';
import { councilOf } from '../../lib/search';
import { lostCounts, lostReasons } from '../../lib/stageRules';

const pick = 'h-9 max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[13px] text-[var(--ink)]';
const PERIODS: Array<[string, string]> = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months'], ['all', 'Everyone']];
const Bar = ({ share }: { share: number }) => (
  <div className="h-2 w-full rounded-full bg-[var(--paper-2)]" aria-hidden><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: share > 0 ? `max(${share * 100}%, 6px)` : 0 }} /></div>
);

/** Weekly numbers: from referral to moved in for the clients who came in during a period, and where they came from. */
export function FunnelCard() {
  const { data: applicants = [] } = useApplicants();
  const { deals } = useDeals();
  const people = usePeople();
  const [period, setPeriod] = useState('90');
  const [source, setSource] = useState('');
  const [council, setCouncil] = useState('');
  const [owner, setOwner] = useState('');
  const f = useMemo(() => {
    const to = new Date(Date.now() + 86_400_000);
    return funnelOf(applicants, deals, { from: period === 'all' ? null : new Date(Date.now() - Number(period) * 86_400_000), to, source, council, owner }, councilOf);
  }, [applicants, deals, period, source, council, owner]);
  const councils = useMemo(() => [...new Set(applicants.map(councilOf).filter((c): c is string => !!c))].sort(), [applicants]);
  const top = f.steps[0].n;
  const most = Math.max(1, ...f.sources.map((s) => s.n));
  return (
    <Card fold="numbers.funnel">
      <CardHeader icon="trend" title="From referral to moved in" help="funnel" sub={top ? `${f.steps[4].n} of ${top} moved in` : 'Nobody came in'} />
      <div className="flex flex-col gap-4 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap gap-2">
          <select className={pick} value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Came in during">{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className={pick} value={source} onChange={(e) => setSource(e.target.value)} aria-label="Where they came from"><option value="">Every source</option>{f.sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
          <select className={pick} value={council} onChange={(e) => setCouncil(e.target.value)} aria-label="Council"><option value="">Every council</option>{councils.map((c) => <option key={c}>{c}</option>)}</select>
          {people.members.length > 1 && <select className={pick} value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Assigned to"><option value="">Everyone's</option>{people.members.map((m) => <option key={m.id} value={m.id}>{m.id === people.meId ? 'Mine' : people.nameOf(m.id) ?? 'Someone'}</option>)}<option value="none">Nobody's</option></select>}
        </div>
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[3fr_2fr]">
          <div>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {f.steps.map((s) => (
                <li key={s.key} className="flex flex-col gap-1">
                  <div className="flex items-baseline gap-2 text-[14px]">
                    <span className="min-w-0 flex-1 text-[var(--ink)]">{s.label}
                      <span className="ml-2 text-[13px] text-[var(--ink-muted)]">{[s.rate !== null ? `${Math.round(s.rate * 100)}% of the step before` : null, s.days !== null && s.n ? `${s.days} ${s.days === 1 ? 'day' : 'days'} in` : null].filter(Boolean).join(', ')}</span></span>
                    <strong className="tabular-nums text-[var(--ink)]">{s.n}</strong>
                  </div>
                  <Bar share={top ? s.n / top : 0} />
                </li>
              ))}
            </ul>
            <p className="m-0 mt-3 text-[13px] text-[var(--ink-muted)]">Where they are now: {countWords(f.now) || 'nobody'}.</p>
          </div>
          <div>
            <h4 className="m-0 mb-2 text-[13px] font-semibold text-[var(--ink-muted)]">Where they came from</h4>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {f.sources.map((s) => (
                <li key={s.key} className="flex flex-col gap-1 text-[14px]">
                  <div className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-[var(--ink)]">{s.label}</span><span className="shrink-0 text-[13px] text-[var(--ink-muted)]">{s.moved} moved in</span><strong className="w-9 shrink-0 text-right tabular-nums text-[var(--ink)]">{s.n}</strong></div>
                  <Bar share={s.n / most} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Card>
  );
}

/** Weekly numbers: why clients were lost in the period, in the same groups as the Pipeline's Lost list. */
export function ClientsLostCard({ from, to }: { from: string; to: string }) {
  const { data: applicants = [] } = useApplicants();
  const lines = useLostLines(true);
  const why = useMemo(() => [...lostReasons(applicants, lines).values()].filter((w) => { const d = isoDay(new Date(w.at)); return d >= from && d <= to; }), [applicants, lines, from, to]);
  const rows = lostCounts(why);
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Card fold="numbers.clientslost">
      <CardHeader icon="users" title="Why clients were lost" help="lostReasons" sub={`${why.length}`} />
      <div className="px-5 py-4">
        {rows.length === 0 ? <p className="m-0 text-[14px] text-[var(--ink-muted)]">Nobody lost in this period.</p> : (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-col gap-1 text-[14px]">
                <Link to={`/pipeline?stage=lost&why=${r.key}`} className="flex items-baseline gap-2 text-[var(--ink)] hover:underline"><span className="min-w-0 flex-1 truncate">{r.label}</span><strong className="tabular-nums">{r.n}</strong></Link>
                <Bar share={r.n / max} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
