import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader } from '../../components/ui';
import { useApplicants, useDeals, useLostLines, usePeople } from '../../lib/hooks';
import { countWords } from '../../lib/counts';
import { funnelOf } from '../../lib/funnel';
import { isoDay } from '../../lib/calls';
import { councilOf } from '../../lib/search';
import { lostCounts, lostReasons } from '../../lib/stageRules';

const pick = 'min-h-[44px] max-w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]';
const PERIODS: Array<[string, string]> = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months'], ['all', 'Everyone']];
const Bar = ({ share }: { share: number }) => (
  <div className="h-2 w-full rounded bg-[var(--track)]" aria-hidden><div className="h-full rounded bg-[var(--chart)]" style={{ width: share > 0 ? `max(${share * 100}%, 6px)` : 0 }} /></div>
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
    <Card fold="numbers.funnel.v2" startsFolded>
      <CardHeader title="From referral to moved in" help="funnel" sub={top ? `${f.steps[4].n} of ${top} moved in` : 'Nobody came in'} />
      <div className="flex flex-col gap-5 pb-5">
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
                  <div className="flex items-baseline gap-2 text-[15px]">
                    <span className="min-w-0 flex-1 text-[var(--text)]">{s.label}
                      <span className="ml-2 text-[14px] text-[var(--quiet)]">{[s.rate !== null ? `${Math.round(s.rate * 100)}% of the step before` : null, s.days !== null && s.n ? `${s.days} ${s.days === 1 ? 'day' : 'days'} in` : null].filter(Boolean).join(', ')}</span></span>
                    <strong className="tabular-nums text-[var(--text)]">{s.n}</strong>
                  </div>
                  <Bar share={top ? s.n / top : 0} />
                </li>
              ))}
            </ul>
            <p className="m-0 mt-3 text-[14px] text-[var(--quiet)]">Where they are now: {countWords(f.now) || 'nobody'}.</p>
          </div>
          <div>
            <h4 className="m-0 mb-2 text-[16px] font-semibold text-[var(--text)]">Where they came from</h4>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {f.sources.map((s) => (
                <li key={s.key} className="flex flex-col gap-1 text-[15px]">
                  <div className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-[var(--text)]">{s.label}</span><span className="shrink-0 text-[14px] text-[var(--quiet)]">{s.moved} moved in</span><strong className="w-9 shrink-0 text-right tabular-nums text-[var(--text)]">{s.n}</strong></div>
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
    <Card fold="numbers.clientslost.v2" startsFolded>
      <CardHeader title="Why clients were lost" help="lostReasons" sub={why.length ? `${why.length} lost: ${rows.slice(0, 2).map((r) => `${r.label} ${r.n}`).join(', ')}${rows.length > 2 ? ` and ${rows.length - 2} more` : ''}` : 'Nobody lost in this period'} />
      <div className="max-w-[640px] pb-5">
        {rows.length === 0 ? <p className="m-0 text-[15px] text-[var(--quiet)]">Nobody lost in this period.</p> : (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-col gap-1 text-[15px]">
                <Link to={`/pipeline?stage=lost&why=${r.key}`} className="flex min-h-[32px] items-center gap-2 text-[var(--action)] hover:underline"><span className="min-w-0 flex-1 truncate font-semibold">{r.label}</span><strong className="tabular-nums text-[var(--text)]">{r.n}</strong></Link>
                <Bar share={r.n / max} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
