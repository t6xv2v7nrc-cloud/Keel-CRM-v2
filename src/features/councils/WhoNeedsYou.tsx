import { useMemo, useState } from 'react';
import { Card, Empty, Icon } from '../../components/ui';
import { byNeed, onMapByDefault, STATE_HINT, STATE_WORDS, STATES } from '../../lib/councilActivity';
import type { CouncilState } from '../../lib/councilActivity';
import { ContactGapsCard, CouncilSheet, LatestCard, OutlookLine, StateMark, Swatch, WeekBars } from './parts';
import { useAsOf } from './useCouncilActivity';
import type { CouncilData } from './useCouncilActivity';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const FEW = 10;

/** What Councils opens on: every council in the order they need you, a reply owed first. Tap one and it opens where it is,
 *  with its emails, contacts, homes and the next thing to do. The map is its own page, and is not fetched for this one. */
export function WhoNeedsYou({ data }: { data: CouncilData }) {
  const { councils, ready } = data;
  const asOf = useAsOf(data);
  const [only, setOnly] = useState<CouncilState | null>(null);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  // ?council=Harrow opens on that council, wherever it is in the list
  const [open, setOpen] = useState<string | null>(() => new URLSearchParams(window.location.search).get('council'));
  const [first, setFirst] = useState(open);
  // a council picked from a card further down: to the top of the list, opened
  const pick = (name: string) => {
    setOnly(null); setQ(''); setFirst(name); setOpen(name);
    window.setTimeout(() => document.getElementById('council-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
  };

  const mine = useMemo(() => councils.filter(onMapByDefault), [councils]);
  const counts = useMemo(() => new Map(STATES.map((s) => [s, mine.filter((c) => c.state === s).length])), [mine]);
  const term = q.trim().toLowerCase();
  const list = useMemo(() => {
    // a search looks at every council, not only London's and those Keel deals with
    const rows = (term ? councils : mine).filter((c) => (!only || c.state === only)
      && (!term || c.council.name.toLowerCase().includes(term) || c.officers.some((o) => o.name?.toLowerCase().includes(term) || o.email?.toLowerCase().includes(term))));
    return rows.sort(byNeed);
  }, [councils, mine, only, term]);
  const asked = first && !term && !only ? councils.find((c) => c.council.name.toLowerCase() === first.toLowerCase()) : undefined;
  const ordered = asked ? [asked, ...list.filter((c) => c !== asked)] : list;
  const shown = all || term ? ordered : ordered.slice(0, FEW);

  return (
    <div className="flex flex-col gap-4">
      <OutlookLine ready={ready} asOf={asOf} />

      <Card id="council-list" className="scroll-mt-[var(--land)] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[var(--line)] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="m-0 text-[17px] font-semibold text-[var(--ink)]">Who needs you first</h2>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Council or officer" aria-label="Search councils"
              className="min-h-[44px] w-full min-w-0 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)] sm:ml-auto sm:w-[240px]" />
          </div>
          <div role="group" aria-label="Where things stand" className="flex flex-wrap gap-1.5">
            {STATES.filter((s) => (counts.get(s) ?? 0) > 0 || only === s).map((s) => {
              const on = only === s;
              return (
                <button key={s} type="button" aria-pressed={on} title={STATE_HINT[s]} onClick={() => setOnly(on ? null : s)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded border px-2.5 text-[13px] font-medium transition-colors"
                  style={{ borderColor: on ? 'var(--accent)' : 'var(--line)', background: on ? 'var(--accent-soft)' : 'var(--surface)', color: on ? 'var(--accent-ink)' : 'var(--ink)' }}>
                  <StateMark state={s} />{STATE_WORDS[s]}<span className="text-[12px] font-semibold text-[var(--ink-muted)]">{counts.get(s)}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-4 text-[12px] text-[var(--ink-muted)]" title="Emails each week for 12 weeks">
            <Swatch colour="var(--viz-due)" words="You wrote" /><Swatch colour="var(--viz-in)" words="They wrote" /><span className="ml-auto">12 weeks</span>
          </div>
        </div>
        {shown.length === 0 ? <Empty icon="users" title="No council matches that">Clear the search or tap the button above again.</Empty> : (
          <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
            {shown.map((c) => {
              const isOpen = open?.toLowerCase() === c.council.name.toLowerCase();
              return (
                <li key={c.council.name}>
                  {!isOpen ? (
                    <button type="button" onClick={() => setOpen(c.council.name)} aria-expanded={false}
                      className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[var(--surface-2)] sm:px-5">
                      <StateMark state={c.state} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-1.5 text-[15px] font-semibold text-[var(--ink)]">{c.focus === 0 && <span title="Focus borough" className="text-[var(--accent-ink)]">★</span>}<span className="min-w-0 truncate">{c.council.name}</span></span>
                        <span className="block text-[13px] text-[var(--ink-muted)]">{c.words}</span>
                        {c.next && <span className="mt-0.5 line-clamp-2 block text-[13px] font-medium text-[var(--accent-ink)]">{c.next.words}</span>}
                      </span>
                      <span className="shrink-0"><WeekBars c={c} /></span>
                      <Icon name="chevronDown" size={16} className="shrink-0 text-[var(--ink-muted)]" />
                    </button>
                  ) : (
                    <div className="keel-rise border-l-2 border-[var(--accent)]"><CouncilSheet c={c} asOf={asOf} onClose={() => setOpen(null)} /></div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!term && ordered.length > FEW && (
          <div className="border-t border-[var(--line)] px-4 py-2 sm:px-5">
            <button type="button" onClick={() => setAll((v) => !v)} className="min-h-[36px] text-[13px] font-medium text-[var(--link)] hover:underline">{all ? 'Show fewer' : `Show all ${plural(ordered.length, 'council')}`}</button>
          </div>
        )}
      </Card>

      <ContactGapsCard councils={councils} onPick={pick} />
      <LatestCard councils={councils} onPick={pick} />
    </div>
  );
}
