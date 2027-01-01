import { lazy, Suspense, useMemo, useState } from 'react';
import { Empty, Ruled, Tabs } from '../../components/ui';
import { byNeed, STATE_WORDS, STATES, onMapByDefault } from '../../lib/councilActivity';
import type { CouncilState } from '../../lib/councilActivity';
import { CouncilSheet, OutlookLine, StateWords, Swatch, WeekBars } from './parts';
import { StateFilter, WeeksKey } from './WhoNeedsYou';
import { useAsOf } from './useCouncilActivity';
import type { CouncilData } from './useCouncilActivity';
import { LENS, lensValue, stepRanges } from './lens';
import type { Lens } from './lens';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const CouncilMap = lazy(() => import('./CouncilMap'));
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
  const counts = useMemo(() => new Map(STATES.map((s) => [s, shown.filter((c) => c.state === s).length])), [shown]);
  const onMap = only ? shown.filter((c) => c.state === only) : shown;
  const term = q.trim().toLowerCase();
  const list = useMemo(() => {
    const rows = onMap.filter((c) => !term || c.council.name.toLowerCase().includes(term) || c.officers.some((o) => o.name?.toLowerCase().includes(term) || o.email?.toLowerCase().includes(term)));
    return lens === 'activity' ? [...rows].sort(byNeed) : [...rows].sort((a, b) => lensValue(b, lens) - lensValue(a, lens) || a.council.name.localeCompare(b.council.name));
  }, [onMap, term, lens]);
  const max = Math.max(1, ...onMap.map((c) => lensValue(c, lens)));
  const picked = selected ? councils.find((c) => c.council.name === selected) ?? null : null;
  const hidden = councils.length - councils.filter(onMapByDefault).length;

  const asOf = useAsOf(data);

  return (
    <div className="flex flex-col gap-6">
      <OutlookLine ready={ready} asOf={asOf} only="needs" />

      <div className="grid items-start gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 scroll-mt-[var(--land)] flex-col gap-3" id="council-map">
          {/* how many councils stand where: the key to the map, and its filter */}
          <StateFilter counts={counts} only={only} onPick={setOnly} every faint={!!asOf} />
          <Tabs label="Colour the map by" small value={lens} onPick={setLens} options={(Object.keys(LENS) as Lens[]).map((l) => ({ key: l, label: LENS[l].label }))} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-[var(--quiet)]">
            <span>{LENS[lens].hint}.</span>
            {lens !== 'activity' && (
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Swatch colour="var(--chart-none)" words="None" />
                {stepRanges(max).map((r) => <Swatch key={r.step} colour={`var(--chart-step-${r.step})`} words={r.words} />)}
              </span>
            )}
          </div>
          <div className="overflow-hidden border border-[var(--line)]">
            <Suspense fallback={<div className="grid place-items-center text-[14px] text-[var(--quiet)]" style={{ height: '62vh', minHeight: 380 }}>Drawing the map…</div>}>
              <CouncilMap councils={onMap} lens={lens} selected={selected} onSelect={setSelected}
                sheet={picked ? <CouncilSheet key={picked.council.name} c={picked} asOf={asOf} main onClose={() => setSelected(null)} /> : undefined} />
            </Suspense>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[14px] text-[var(--quiet)]">
            <span>Each pin is a council's main office. Tap one, or its borough, for its emails, officers and homes.</span>
            {hidden > 0 && (
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[var(--text)]">
                <input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} className="h-5 w-5 accent-[var(--action)]" />Show {hidden} more outside London
              </label>
            )}
          </div>
        </div>

        <Ruled title={only ? STATE_WORDS[only] : lens === 'activity' ? 'Who needs you first' : `Most ${LENS[lens].label.toLowerCase()}`}
          side={<span className="text-[14px] text-[var(--quiet)]">{plural(list.length, 'council')}</span>}>
          <div className="flex flex-col gap-2 border-b border-[var(--line)] py-3">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Council or officer" aria-label="Search councils"
              className="min-h-[44px] w-full min-w-0 rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
            <WeeksKey />
          </div>
          {list.length === 0 ? <Empty title="No council matches that">Clear the search or tap the button above again.</Empty> : (
            <ul className="m-0 flex max-h-[520px] list-none flex-col divide-y divide-[var(--line)] overflow-y-auto p-0 lg:max-h-[calc(62vh+40px)]">
              {list.map((c) => (
                <li key={c.council.name}>
                  <button type="button" onClick={() => pick(c.council.name)} aria-pressed={selected === c.council.name}
                    className={`flex w-full items-start gap-2.5 py-3 pr-1 text-left hover:bg-[var(--soft)] ${selected === c.council.name ? 'bg-[var(--picked)]' : ''}`}>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-1.5 text-[15px] font-semibold text-[var(--action)]">{c.focus === 0 && <span title="Focus borough" className="text-[var(--text)]">★</span>}<span className="min-w-0 truncate">{c.council.name}</span></span>
                      <span className="block text-[13.5px] leading-snug text-[var(--quiet)]">{lens === 'activity' ? <StateWords c={c} /> : `${lensValue(c, lens)} ${LENS[lens].unit(lensValue(c, lens))}`}</span>
                      {lens === 'activity' && c.next && <span className="mt-0.5 line-clamp-2 block text-[13.5px] leading-snug text-[var(--text)]">{c.next.words}</span>}
                    </span>
                    <span className="mt-1 shrink-0"><WeekBars c={c} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Ruled>
      </div>

      {others.length > 0 && (
        <p className="m-0 text-[14px] text-[var(--quiet)]">
          Not on the map (no council of that name): {others.slice(0, 6).map((o) => `${o.domain} (${o.sent} sent, ${o.received} received)`).join(', ')}{others.length > 6 ? ` and ${others.length - 6} more` : ''}.
        </p>
      )}
      <OutlookLine ready={ready} asOf={asOf} only="fine" />
    </div>
  );
}
