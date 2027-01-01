// Beside the checks on Data health: the score with its five bars, and what is missing most. Every bar is a button, its words in
// blue; every number is also in the figures. Under the checks on a phone.

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Icon, WORD_LINK } from '../../components/ui';
import { HEALTH_LEVELS, HOW_SCORED, missingMost } from '../../lib/dataHealth';
import type { HealthCheck, HealthGroup, HealthScore } from '../../lib/dataHealth';
import { grouped } from '../../lib/format';
import { groupWords } from './styles';

const things = (n: number) => (n ? `${grouped(n)} to fix` : 'Nothing to fix');
const levelWords = (k: HealthCheck) => HEALTH_LEVELS.find((l) => l.key === k.level)!.label;
const heading = 'm-0 text-[20px] font-semibold leading-tight text-[var(--text)]';

/** A bar with its words over it: the whole row is the button, so a thumb cannot miss. */
function BarButton({ label, value, share, end, on, onClick, title }: { label: string; value: string; share: number; end?: string; on?: boolean; onClick: () => void; title: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title} className={`group flex min-h-[48px] w-full flex-col justify-center gap-1 py-1.5 text-left ${on ? 'bg-[var(--picked)]' : ''}`}>
      <span className="flex w-full items-baseline gap-2 text-[15px] text-[var(--text)]">
        <span className="min-w-0 flex-1 truncate font-semibold text-[var(--action)] group-hover:underline">{label}</span>
        {end && <span className="text-[14px] text-[var(--quiet)]">{end}</span>}
        <span className="min-w-[24px] text-right font-semibold tabular-nums">{value}</span>
      </span>
      <span aria-hidden className="block h-2 w-full border border-[var(--chart-edge)]">
        <span className="block h-full bg-[var(--chart)]" style={{ width: `${Math.max(share > 0 ? 1.5 : 0, Math.min(100, share * 100))}%` }} />
      </span>
    </button>
  );
}

const th = 'py-2 pr-3 text-left font-normal last:pr-0', td = 'py-2 pr-3 last:pr-0', num = 'text-right tabular-nums';
function Figures({ head, rows }: { head: string[]; rows: Array<Array<ReactNode>> }) {
  return (
    <table className="w-full border-collapse text-[15px] text-[var(--text)]">
      <thead><tr className="border-b border-[var(--line)] text-[14px] text-[var(--quiet)]">{head.map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-[var(--line)]">{r.map((c, j) => <td key={j} className={`${td} ${j ? num : ''}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

export function Score({ score, checks, group, onGroup, onCheck }: { score: HealthScore; checks: HealthCheck[]; group: HealthGroup | null; onGroup: (g: HealthGroup | null) => void; onCheck: (key: string) => void }) {
  const [figures, setFigures] = useState(false);
  const [how, setHow] = useState(false);
  const missing = missingMost(checks);
  return (
    <section aria-label="Your score" className="flex min-w-0 flex-col gap-2">
      <h2 className={heading}>Your score</h2>
      <p className="m-0 flex flex-wrap items-baseline gap-x-2.5 text-[var(--text)]">
        <strong className="text-[44px] font-bold leading-none tabular-nums" style={{ fontFamily: 'var(--font-display)' }}>{score.score}</strong>
        <span className="text-[16px] font-semibold">out of 100</span>
        <span className="text-[15px] text-[var(--quiet)]">{things(score.toFix)}</span>
      </p>
      {figures
        ? <>
          <Figures head={['', 'Out of 100', 'To fix']} rows={score.groups.map((g) => [groupWords(g.group), g.score, grouped(g.toFix)])} />
          {missing.length > 0 && <Figures head={['Missing most', 'How many', 'It is']} rows={missing.map((k) => [<button key={k.key} type="button" onClick={() => onCheck(k.key)} className="text-left font-semibold text-[var(--action)] hover:underline">{k.label}</button>, grouped(k.items.length), levelWords(k)])} />}
        </>
        : <div className="flex flex-col">{score.groups.map((g) => (
          <BarButton key={g.group} label={groupWords(g.group)} value={String(g.score)} share={g.score / 100} end={things(g.toFix)} on={group === g.group}
            title={group === g.group ? 'Show everything' : `Show only ${groupWords(g.group)}`} onClick={() => onGroup(group === g.group ? null : g.group)} />
        ))}</div>}
      <div className="flex flex-wrap gap-x-6">
        <button type="button" aria-pressed={figures} className={WORD_LINK} onClick={() => setFigures((v) => !v)}>{figures ? 'Show as bars' : 'Show as figures'}</button>
        <button type="button" aria-expanded={how} className={WORD_LINK} onClick={() => setHow((v) => !v)}>How it is worked out</button>
      </div>
      {how && <p className="m-0 text-[14.5px] leading-snug text-[var(--quiet)]">{HOW_SCORED}</p>}
    </section>
  );
}

const wide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 64rem)').matches;

/** What is missing most: always open beside the checks on a computer, a line that opens on a phone. */
export function Missing({ checks, onCheck }: { checks: HealthCheck[]; onCheck: (key: string) => void }) {
  const [open, setOpen] = useState(wide);
  const missing = missingMost(checks);
  if (!missing.length) return null;
  const biggest = missing[0].items.length;
  return (
    <section aria-label="What's missing most" className="flex min-w-0 flex-col gap-1 max-lg:border-y max-lg:border-[var(--line)]">
      <h2 className={`${heading} max-lg:hidden`}>What's missing most</h2>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-[58px] w-full items-center gap-2 py-2.5 text-left hover:bg-[var(--soft)] lg:hidden">
        <span className="min-w-0 flex-1"><span className="block text-[16px] font-semibold leading-snug text-[var(--text)]">What's missing most</span>
          <span className="block text-[14px] leading-snug text-[var(--quiet)]">{missing.slice(0, 2).map((k) => `${k.label}: ${grouped(k.items.length)}`).join('. ')}</span></span>
        <Icon name="chevronDown" size={19} strokeWidth={2.1} className={`mr-0.5 shrink-0 text-[var(--action)] transition-transform ${open ? 'rotate-180' : '-rotate-90'}`} />
      </button>
      <div className={`flex-col pb-2 ${open ? 'flex' : 'hidden lg:flex'}`}>{missing.map((k) => (
        <BarButton key={k.key} label={k.label} value={grouped(k.items.length)} share={k.items.length / biggest} title={`Open: ${k.label}`} onClick={() => onCheck(k.key)} />
      ))}</div>
    </section>
  );
}
