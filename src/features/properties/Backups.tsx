// Back-ups: the homes the rules hold back from a client (or the clients they hold back from a home), and each rule as a
// button to let it go. No rule is a deal breaker (the owner's rule, 26 December 2026). What is let go is for this page
// and this client only: give the panel a `key`, and the next one starts fresh.

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../../components/ui';
import { letGo, RULE_LABEL } from '../../lib/matchRules';
import type { Hidden, Stop } from '../../lib/matchRules';

const FIRST = 8;

export function Backups<T>({ load, stopsOf, idOf, what, sub, start = [], startOpen = false, children }: {
  /** every one held back, the fewest things in the way first; only called once the panel is open */
  load: () => T[];
  stopsOf: (t: T) => Stop[];
  idOf: (t: T) => string;
  what: 'homes' | 'clients';
  sub?: string;
  /** rules let go from the start (My settings) */
  start?: Hidden[];
  startOpen?: boolean;
  children: (t: T) => ReactNode;
}) {
  const [opened, setOpened] = useState<boolean | null>(null);
  const [off, setOff] = useState<ReadonlySet<Hidden>>(() => new Set(start));
  const [most, setMost] = useState(FIRST);
  const open = opened ?? startOpen;
  const items = useMemo(() => (open ? load() : []), [open, load]);
  const { shown, rules, still } = useMemo(() => letGo(items, stopsOf, off), [items, off]); // eslint-disable-line react-hooks/exhaustive-deps
  const every = rules.length > 0 && rules.every((r) => off.has(r.rule));
  const change = (next: Set<Hidden>) => { setOff(next); setMost(FIRST); };
  const flip = (rule: Hidden) => { const n = new Set(off); if (n.has(rule)) n.delete(rule); else n.add(rule); change(n); };

  return (
    <section className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)]">
      <button type="button" onClick={() => setOpened(!open)} aria-expanded={open} className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left">
        <Icon name="chevronDown" size={16} className={`shrink-0 text-[var(--ink-muted)] transition-transform ${open ? '' : '-rotate-90'}`} />
        <span className="min-w-0 flex-1 text-[14px]">
          <span className="font-medium text-[var(--ink)]">{what === 'homes' ? 'Back-up homes' : 'Back-up clients'}</span>
          {sub && <span className="text-[var(--ink-muted)]"> · {sub}</span>}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-3 px-3 pb-3">
          {rules.length === 0 ? <p className="m-0 text-[13px] text-[var(--ink-muted)]">Nothing is being held back.</p> : (
            <>
              <p className="m-0 text-[13px] text-[var(--ink-muted)]">Tap what you are happy to let go. The number is how many more {what} it brings in.</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Rules to let go">
                {rules.map((r) => {
                  const on = off.has(r.rule);
                  return (
                    <button key={r.rule} type="button" aria-pressed={on} onClick={() => flip(r.rule)}
                      title={`${r.n} ${r.n === 1 ? what.slice(0, -1) : what} held back by this${!on && !r.adds ? ', every one by something else too' : ''}`}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${
                        on ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : `bg-[var(--surface)] hover:border-[var(--accent)] ${r.adds ? 'border-[var(--line-strong)] text-[var(--ink)]' : 'border-[var(--line)] text-[var(--ink-muted)]'}`}`}>
                      {on && <Icon name="check" size={13} strokeWidth={2.6} />}
                      {RULE_LABEL[r.rule]}
                      {!on && r.adds > 0 && <span className="tabular-nums text-[var(--ink-muted)]">+{r.adds}</span>}
                    </button>
                  );
                })}
                <button type="button" onClick={() => change(every ? new Set() : new Set(rules.map((r) => r.rule)))} className="min-h-[36px] px-1 text-[13px] font-medium text-[var(--link)] hover:underline">
                  {every ? 'Put them all back' : `Show all ${items.length}`}
                </button>
              </div>
            </>
          )}
          {shown.length > 0 && (
            <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
              {shown.slice(0, most).map((t) => <li key={idOf(t)}>{children(t)}</li>)}
            </ul>
          )}
          {shown.length > most && (
            <button type="button" onClick={() => setMost((n) => n + 20)} className="min-h-[36px] self-start text-[13px] font-medium text-[var(--link)] hover:underline">Show {Math.min(20, shown.length - most)} more</button>
          )}
          {still > 0 && <p className="m-0 text-[13px] text-[var(--ink-muted)]">{shown.length ? `${still} more ${still === 1 ? 'has' : 'have'} something else in the way too.` : `${still === 1 ? 'The one' : `All ${still}`} held back by that ${still === 1 ? 'has' : 'have'} something else in the way too. Tap another, or Show all.`}</p>}
        </div>
      )}
    </section>
  );
}

/** A size to mention on a back-up when no rule already says it: "Bigger than needed". */
export const sizeNote = (m: { stops: Stop[]; cautions: string[] }) =>
  (m.stops.some((s) => ['size', 'too_big', 'wants_1bed', 'one_room'].includes(s.rule)) ? undefined : m.cautions.find((c) => /igger than|^Smaller than|^Size not stated|^En-suite studio/.test(c)));

/** What is in the way, each on its own chip: red over their LHA, amber for the rest. */
export function StopChips({ stops }: { stops: Stop[] }) {
  return (
    <>
      {stops.map((s) => (
        <span key={s.rule} className="inline-flex max-w-full items-start gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold"
          style={s.rule === 'over_lha' ? { background: 'var(--danger-soft)', color: 'var(--danger)' } : { background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
          <Icon name="alert" size={12} className="mt-[2px] shrink-0" />{s.why}
        </span>
      ))}
    </>
  );
}
