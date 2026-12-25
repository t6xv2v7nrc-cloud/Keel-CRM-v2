import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui';
import { money } from '../../lib/format';
import { rentShown } from '../../lib/lha';
import { hiddenWords } from '../../lib/matchRules';
import type { CloseMatch, HiddenCounts, Income, RuleProperty, Warning } from '../../lib/matchRules';
import { chanceWords, whyWords } from '../../lib/prospects';
import type { Ease, Prospect, ProspectContext } from '../../lib/prospects';
import type { Strength } from '../../lib/propertyMatch';

/** The rules' warnings on a match: red over LHA (shown on request), amber outside London, age not known, benefit cap. */
/** A warning in as few words as it takes, for a list of homes to pick from: the full words stay in its title. */
const inBrief = (words: string) => {
  const short = words.replace(/^Check still available \((.+)\)$/, '$1').split(':')[0];
  return short.charAt(0).toUpperCase() + short.slice(1);
};

export function RuleWarnings({ warnings, first = false, brief = false }: { warnings: Warning[]; first?: boolean; brief?: boolean }) {
  const list = first ? warnings.slice(0, 1) : warnings;
  if (!list.length) return null;
  return (
    <>
      {list.map((w) => (
        <span key={w.words} title={brief ? w.words : undefined} className="inline-flex max-w-full items-start gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold"
          style={w.tone === 'red' ? { background: 'var(--danger-soft)', color: 'var(--danger)' } : { background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
          <Icon name={w.tone === 'red' ? 'x' : 'alert'} size={12} className="mt-[2px] shrink-0" />{brief ? inBrief(w.words) : w.words}
        </span>
      ))}
    </>
  );
}

/** What Keel could expect from a match, fee and incentive apart: "£120 fee + about £2,500 incentive (estimated)", "fee
 *  not known". The same words on the property card and the client's page. */
export function IncomeTag({ income, prospect = null }: { income: Income; prospect?: Prospect | null }) {
  if (!income.words && !prospect) return null;
  const strong = income.incentive !== null || income.likely;
  const label = prospect?.worthWords ?? income.words;
  return (
    <span title="What Keel could expect"
      className="inline-flex max-w-full items-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold"
      style={strong ? { background: 'var(--accent-soft)', color: 'var(--accent-ink)' } : { background: 'var(--chip-bg)', color: 'var(--chip-fg)' }}>
      <Icon name="pound" size={11} className="shrink-0" />{label}
    </span>
  );
}

/** What to ask before a home could fit: "£60 over their LHA: ask what they can add each month". */
export function AskChip({ ask }: { ask: string }) {
  return (
    <span className="inline-flex max-w-full items-start gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
      <Icon name="alert" size={12} className="mt-[2px] shrink-0" />{ask}
    </span>
  );
}

/** When nothing fits: the homes with one thing in the way, and what to ask about each. */
export function CloseList<P extends RuleProperty>({ items }: { items: CloseMatch<P>[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h5 className="m-0 text-[14px] font-medium text-[var(--ink)]">{items.length === 1 ? 'One comes close' : 'These come close'}</h5>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map(({ property: p, ask }) => (
          <li key={p.id} className="rounded-lg border border-[var(--line)] px-3 py-2.5">
            <span className="block text-[15px] font-medium text-[var(--ink)]">{p.address_line}</span>
            <span className="mb-1.5 mt-0.5 block text-[14px] text-[var(--ink-muted)]">{[p.property_type, rentShown(p)].filter(Boolean).join(' · ')}</span>
            <AskChip ask={ask} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "3 more hidden by the rules: 2 over their LHA, 1 outside the areas they want", with the switches that show them. */
export function HiddenNote({ counts, overLha, onOverLha, outside, onOutside, studios, onStudios, elsewhere, onElsewhere }: {
  counts: HiddenCounts; overLha: boolean; onOverLha: (v: boolean) => void; outside: boolean; onOutside: (v: boolean) => void;
  /** a single or couple who asked for a bedroom: studios and rooms too */
  studios: boolean; onStudios: (v: boolean) => void;
  /** areas they did not ask for; null when they are not held to any */
  elsewhere: boolean | null; onElsewhere: (v: boolean) => void;
}) {
  const boxes = [
    { on: overLha, set: onOverLha, label: 'Show over LHA', show: (counts.over_lha ?? 0) > 0 },
    { on: studios, set: onStudios, label: 'Show studios too', show: (counts.wants_1bed ?? 0) > 0 },
    { on: elsewhere === true, set: onElsewhere, label: 'Show other areas', show: elsewhere !== null },
    { on: outside, set: onOutside, label: 'Show outside London', show: (counts.outside_london ?? 0) > 0 },
  ].filter((b) => b.on || b.show);
  if (counts.total === 0 && !boxes.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-[var(--ink-muted)]">
      {counts.total > 0 && <span className="min-w-0">{counts.total} more hidden by the rules: {hiddenWords(counts)}.</span>}
      {boxes.length > 0 && (
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          {boxes.map((b) => (
            <label key={b.label} className="inline-flex min-h-[32px] items-center gap-1.5 text-[var(--ink)]">
              <input type="checkbox" checked={b.on} onChange={(e) => b.set(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
              {b.label}
            </label>
          ))}
        </span>
      )}
    </div>
  );
}

const STRENGTH_STYLE: Record<Strength, { label: string; bg: string; fg: string }> = {
  strong: { label: 'Strong', bg: 'var(--strong-bg)', fg: 'var(--strong-fg)' },
  good: { label: 'Good', bg: 'var(--good-bg)', fg: 'var(--good-fg)' },
  possible: { label: 'Possible', bg: 'var(--possible-bg)', fg: 'var(--possible-fg)' },
};

/** "Strong 86": how well they fit, as a word and a score out of 100. */
export function FitBadge({ strength, fit }: { strength: Strength; fit: number | null }) {
  const x = STRENGTH_STYLE[strength];
  return (
    <span title={fit !== null ? `Fit ${fit} out of 100` : undefined} className="inline-flex w-[84px] shrink-0 items-center justify-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: x.bg, color: x.fg }}>
      {x.label}{fit !== null && <span className="tabular-nums opacity-80">{fit}</span>}
    </span>
  );
}

const EASE_STYLE: Record<Ease, { bg: string; fg: string }> = {
  easy: { bg: 'var(--accent)', fg: 'var(--on-accent)' },
  fair: { bg: 'var(--good-bg)', fg: 'var(--good-fg)' },
  hard: { bg: 'var(--note-bg)', fg: 'var(--note-fg)' },
  long_shot: { bg: 'var(--note-bg)', fg: 'var(--note-fg)' },
};

/** "Easy money · 70%", "45% to place", "Hard work · 15%": tap for why. */
export function ProspectTag({ prospect, open, onToggle }: { prospect: Prospect; open: boolean; onToggle: () => void }) {
  const s = EASE_STYLE[prospect.ease];
  const words = prospect.label ? `${prospect.label} · ${chanceWords(prospect)}` : `${chanceWords(prospect)} to place`;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} title="Chance this ends in a placement: tap for why"
      className="inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: s.bg, color: s.fg }}>
      <Icon name="trend" size={11} />{words}
      {prospect.expected !== null && prospect.expected > 0 && <span className="font-medium opacity-90">· ≈{money(prospect.expected)}{prospect.estimated ? ' estimated' : prospect.brings === 'incentive' ? ' with incentive' : ' fee only'}</span>}
    </button>
  );
}

/** The answers matching still needs from a client (MAT-3), on every match: tap to fill them in on their page. */
export function GapsNote({ gaps, id }: { gaps: string[]; id: string }) {
  if (!gaps.length) return null;
  return (
    <Link to={`/applicants/${id}#details`} title="A best guess until these are answered: tap to fill them in"
      className="inline-flex max-w-full items-start gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold hover:underline" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
      <Icon name="pencil" size={12} className="mt-[2px] shrink-0" />Missing: {gaps.map((g) => (/^(UC|PIP)/.test(g) ? g : g.toLowerCase())).join(', ')}
    </Link>
  );
}

/** Why the chance is what it is, under a match. */
export function ProspectWhy({ prospect, ctx }: { prospect: Prospect; ctx: Pick<ProspectContext, 'base' | 'closed'> }) {
  return <p className="keel-rise m-0 mt-1 rounded-md bg-[var(--surface-2)] px-2.5 py-1.5 text-[12px] leading-snug text-[var(--ink-muted)]">{whyWords(prospect, ctx)}</p>;
}
