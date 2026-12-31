import { lazy, Suspense, useMemo, useState } from 'react';
import { Card, Empty } from '../../components/ui';
import { byNeed, STATE_HINT, STATE_WORDS, STATES, onMapByDefault } from '../../lib/councilActivity';
import type { CouncilState } from '../../lib/councilActivity';
import { CouncilSheet, OutlookLine, StateMark, Swatch, WeekBars } from './parts';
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
  const counts = useMemo(() => Object.fromEntries(STATES.map((s) => [s, shown.filter((c) => c.state === s).length])) as Record<CouncilState, number>, [shown]);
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
    <div className="flex flex-col gap-4">
      <OutlookLine ready={ready} asOf={asOf} />

      {/* how many councils stand where: the key to the map, and its filter */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {STATES.map((s) => (
          <button key={s} type="button" aria-pressed={only === s} title={STATE_HINT[s]} onClick={() => setOnly((v) => (v === s ? null : s))}
            className={`flex min-w-0 flex-col items-start gap-1 rounded-lg border bg-[var(--surface)] p-3 text-left shadow-[var(--shadow-card)] last:col-span-2 sm:last:col-span-1 ${only === s ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]' : 'border-[var(--line)] hover:border-[var(--accent)]'}`}>
            <span className={`text-[22px] font-semibold leading-none tabular-nums ${asOf && s !== 'none' ? 'text-[var(--ink-muted)]' : 'text-[var(--ink)]'}`}>{counts[s]}</span>
            <span className="flex items-center gap-1.5 text-[13px] text-[var(--ink-muted)]"><StateMark state={s} />{STATE_WORDS[s]}</span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="overflow-hidden scroll-mt-[var(--land)]" id="council-map">
          <div className="flex flex-col gap-2 border-b border-[var(--line)] px-3 py-2.5 sm:px-4">
            <div role="group" aria-label="Colour the map by" className="grid grid-cols-2 gap-1 rounded-md border border-[var(--line)] bg-[var(--paper-2)] p-1 sm:flex sm:w-fit">
              {(Object.keys(LENS) as Lens[]).map((l) => (
                <button key={l} type="button" aria-pressed={lens === l} onClick={() => setLens(l)}
                  className={`rounded px-3 py-1.5 text-[13px] font-medium ${lens === l ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>{LENS[l].label}</button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--ink-muted)]">
              <span>{LENS[lens].hint}.</span>
              {lens !== 'activity' && (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Swatch colour="var(--viz-none)" words="None" />
                  {stepRanges(max).map((r) => <Swatch key={r.step} colour={`var(--viz-step-${r.step})`} words={r.words} />)}
                </span>
              )}
            </div>
          </div>
          <Suspense fallback={<div className="grid place-items-center text-[14px] text-[var(--ink-muted)]" style={{ height: '62vh', minHeight: 380 }}>Drawing the map…</div>}>
            <CouncilMap councils={onMap} lens={lens} selected={selected} onSelect={setSelected}
              sheet={picked ? <CouncilSheet key={picked.council.name} c={picked} asOf={asOf} onClose={() => setSelected(null)} /> : undefined} />
          </Suspense>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[var(--line)] px-4 py-2.5 text-[12px] text-[var(--ink-muted)]">
            <span>Each pin is the council's main office. Tap one, or its borough, for the emails, officers and homes.</span>
            {hidden > 0 && (
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--ink)]">
                <input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />Show {hidden} more outside London
              </label>
            )}
          </div>
        </Card>

        <Card className="flex flex-col overflow-hidden lg:max-h-[calc(62vh+168px)]">
          <div className="flex flex-col gap-2 border-b border-[var(--line)] px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="m-0 text-[15px] font-semibold text-[var(--ink)]">{only ? STATE_WORDS[only] : lens === 'activity' ? 'Who needs you first' : `Most ${LENS[lens].label.toLowerCase()}`}</h3>
              <span className="text-[13px] text-[var(--ink-muted)]">{plural(list.length, 'council')}</span>
            </div>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Council or officer" aria-label="Search councils"
              className="h-9 w-full min-w-0 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
            <div className="flex items-center gap-4 text-[12px] text-[var(--ink-muted)]" title="Emails each week for 12 weeks">
              <Swatch colour="var(--viz-due)" words="You wrote" /><Swatch colour="var(--viz-in)" words="They wrote" /><span className="ml-auto">12 weeks</span>
            </div>
          </div>
          {list.length === 0 ? <Empty icon="users" title="No council matches that">Clear the search or tap the box above again.</Empty> : (
            <ul className="m-0 flex max-h-[520px] list-none flex-col divide-y divide-[var(--line)] overflow-y-auto p-0 lg:max-h-none">
              {list.map((c) => (
                <li key={c.council.name}>
                  <button type="button" onClick={() => pick(c.council.name)} aria-pressed={selected === c.council.name}
                    className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-left hover:bg-[var(--surface-2)] ${selected === c.council.name ? 'bg-[var(--accent-soft)]' : ''}`}>
                    <span className="mt-[6px]"><StateMark state={c.state} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-1.5 text-[14px] font-semibold text-[var(--ink)]">{c.focus === 0 && <span title="Focus borough" className="text-[var(--accent-ink)]">★</span>}<span className="min-w-0 truncate">{c.council.name}</span></span>
                      <span className="block text-[12px] text-[var(--ink-muted)]">{lens === 'activity' ? c.words : `${lensValue(c, lens)} ${LENS[lens].unit(lensValue(c, lens))}`}</span>
                      {lens === 'activity' && c.next && <span className="mt-0.5 line-clamp-2 block text-[12px] font-medium text-[var(--accent-ink)]">{c.next.words}</span>}
                    </span>
                    <span className="mt-1 shrink-0"><WeekBars c={c} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {others.length > 0 && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">
          Not on the map (no council of that name): {others.slice(0, 6).map((o) => `${o.domain} (${o.sent} sent, ${o.received} received)`).join(', ')}{others.length > 6 ? ` and ${others.length - 6} more` : ''}.
        </p>
      )}
    </div>
  );
}

