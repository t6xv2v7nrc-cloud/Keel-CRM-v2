import { useMemo, useState } from 'react';
import { DoFirst, Empty, Icon, Ruled, WORD_LINK } from '../../components/ui';
import { byNeed, onMapByDefault, STATE_HINT, STATE_WORDS, STATES } from '../../lib/councilActivity';
import type { CouncilState } from '../../lib/councilActivity';
import { ContactGapsCard, CouncilSheet, LatestCard, NextActions, OutlookLine, StateMark, StateWords, Swatch, WeekBars } from './parts';
import { useAsOf } from './useCouncilActivity';
import type { CouncilData } from './useCouncilActivity';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const FEW = 10;

/** What Councils opens on: the council that needs you first in its box, then every other in the order they need you. Tap one
 *  and it opens where it is, with its emails, contacts, homes and the next thing to do. The map is its own page, and is not
 *  fetched for this one. */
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
  // the one in the box: whoever needs you first, whatever the list below is showing
  const top = useMemo(() => [...mine].sort(byNeed).find((c) => c.next), [mine]);
  const waiting = counts.get('waiting') ?? 0;
  const asked = first && !term && !only ? councils.find((c) => c.council.name.toLowerCase() === first.toLowerCase()) : undefined;
  // it is not said twice: the box has it, unless it was asked for, searched for or filtered to
  const rest = term || only ? list : list.filter((c) => c !== top || c === asked);
  const ordered = asked ? [asked, ...rest.filter((c) => c !== asked)] : rest;
  const shown = all || term ? ordered : ordered.slice(0, FEW);

  return (
    <div className="flex flex-col gap-8">
      <OutlookLine ready={ready} asOf={asOf} only="needs" />

      {top && (
        <DoFirst ring={top.next?.kind === 'reply' ? `${waiting} waiting` : undefined} label={top.next?.kind === 'reply' ? undefined : 'Nobody is waiting for you. Next:'}
          title={top.next?.kind === 'reply' ? `Answer ${top.council.name}` : top.council.name}
          late={top.next?.kind === 'reply' ? `Waiting for you: ${top.words}` : undefined}
          actions={<><NextActions c={top} main />
            <button type="button" onClick={() => pick(top.council.name)} className={WORD_LINK}>See everything with {top.council.name}</button></>}>
          {top.next?.words}
        </DoFirst>
      )}

      <div id="council-list" className="scroll-mt-[var(--land)]">
        <Ruled title={top && !term && !only ? 'Then these' : 'Councils'} side={(
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Council or officer" aria-label="Search councils"
            className="min-h-[44px] w-full min-w-0 rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)] sm:w-[260px]" />
        )}>
          <div className="flex flex-col gap-2 border-b border-[var(--line)] py-3">
            <StateFilter counts={counts} only={only} onPick={setOnly} />
            <WeeksKey />
          </div>
          {shown.length === 0 ? <Empty title="No council matches that">Clear the search or tap the button above again.</Empty> : (
            <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
              {shown.map((c) => {
                const isOpen = open?.toLowerCase() === c.council.name.toLowerCase();
                return (
                  <li key={c.council.name}>
                    {!isOpen ? (
                      <button type="button" onClick={() => setOpen(c.council.name)} aria-expanded={false}
                        className="flex min-h-[60px] w-full items-center gap-3 py-3 text-left hover:bg-[var(--soft)]">
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-1.5 text-[16px] font-semibold text-[var(--text)]">{c.focus === 0 && <span title="Focus borough">★</span>}<span className="min-w-0 truncate">{c.council.name}</span></span>
                          <span className="block text-[14px] leading-snug text-[var(--quiet)]"><StateWords c={c} /></span>
                          {c.next && <span className="mt-0.5 line-clamp-2 block text-[14px] leading-snug text-[var(--text)]">{c.next.words}</span>}
                        </span>
                        <span className="shrink-0"><WeekBars c={c} /></span>
                        <Icon name="chevronDown" size={19} strokeWidth={2.1} className="shrink-0 -rotate-90 text-[var(--action)]" />
                      </button>
                    ) : (
                      <div className="keel-rise my-3 border-l-2 border-[var(--text)]"><CouncilSheet c={c} asOf={asOf} onClose={() => setOpen(null)} /></div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!term && ordered.length > FEW && (
            <button type="button" onClick={() => setAll((v) => !v)} className={`${WORD_LINK} self-start border-t border-[var(--line)]`}>{all ? 'Show fewer' : `Show all ${plural(ordered.length, 'council')}`}</button>
          )}
        </Ruled>
      </div>

      <Ruled>
        <ContactGapsCard councils={councils} onPick={pick} />
        <LatestCard councils={councils} onPick={pick} />
      </Ruled>

      <OutlookLine ready={ready} asOf={asOf} only="fine" />
    </div>
  );
}

/** How many councils stand where, each a filter: a dot, its words and its count. */
export function StateFilter({ counts, only, onPick, every = false, faint = false }: {
  counts: Map<CouncilState, number>; only: CouncilState | null; onPick: (s: CouncilState | null) => void;
  /** those with none as well */
  every?: boolean;
  /** the emails are out of date: the counts are as they were */
  faint?: boolean;
}) {
  return (
    <div role="group" aria-label="Where things stand" className="flex flex-wrap gap-2">
      {STATES.filter((s) => every || (counts.get(s) ?? 0) > 0 || only === s).map((s) => {
        const on = only === s;
        return (
          <button key={s} type="button" aria-pressed={on} title={STATE_HINT[s]} onClick={() => onPick(on ? null : s)}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded border px-3 text-[14px] font-semibold ${on ? 'border-[var(--text)] bg-[var(--picked)] text-[var(--text)]' : 'border-[var(--edge)] bg-[var(--card)] text-[var(--action)] hover:border-[var(--action)]'}`}>
            <StateMark state={s} />{STATE_WORDS[s]}<span className={`font-normal tabular-nums ${faint && s !== 'none' ? 'italic' : ''} text-[var(--quiet)]`}>{counts.get(s) ?? 0}</span>
          </button>
        );
      })}
    </div>
  );
}

/** What the small bars on each row are. */
export const WeeksKey = () => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--quiet)]">
    <span>Emails in the last 12 weeks:</span><Swatch colour="var(--chart-due)" words="You wrote (up)" /><Swatch colour="var(--chart-in)" words="They wrote (down)" />
  </div>
);
