// How far each client has got, as one slim line: on every Pipeline row and at the top of their page.
// What it says is worked out in src/lib/progressLine.ts from the same triage everything else reads.

import type { ProgressLine, SegmentState } from '../../lib/progressLine';
import { progressSentence } from '../../lib/progressLine';

const FILL: Record<SegmentState, string> = {
  done: 'var(--accent)',
  now: 'color-mix(in srgb, var(--accent) 38%, var(--track))',
  late: 'var(--gold)',
  todo: 'var(--track)',
};

/** The line, where they have got to, and what is next. `big` (their own page) names each piece on a wider screen. */
export function ProgressBar({ line, big = false, next = true, className = '' }: { line: ProgressLine; big?: boolean; next?: boolean; className?: string }) {
  const grey = (s: SegmentState) => (line.still && s === 'done' ? 'var(--ink-faint)' : FILL[s]);
  return (
    <div className={`min-w-0 ${className}`} title={progressSentence(line)}>
      <div role="progressbar" aria-label="How far they have got" aria-valuemin={0} aria-valuemax={line.of} aria-valuenow={line.done} aria-valuetext={progressSentence(line)}
        className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${line.of}, minmax(0, 1fr))` }}>
        {line.segments.map((s) => (
          <span key={s.key} className={`block ${big ? 'h-2' : 'h-[5px]'} first:rounded-l-full last:rounded-r-full rounded-[2px]`} style={{ background: grey(s.state) }} />
        ))}
      </div>
      {big && (
        <div aria-hidden className="mt-1.5 hidden gap-[3px] sm:grid" style={{ gridTemplateColumns: `repeat(${line.of}, minmax(0, 1fr))` }}>
          {line.segments.map((s) => (
            <span key={s.key} className={`truncate text-[12px] ${s.state === 'late' ? 'font-semibold text-[var(--gold-ink)]' : s.state === 'done' ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'}`}>{s.label}</span>
          ))}
        </div>
      )}
      <div className={`flex flex-wrap items-baseline gap-x-2 ${big ? 'mt-2 text-[14px]' : 'mt-1.5 text-[13px]'}`}>
        <span className="font-medium text-[var(--ink)]">{line.at}</span>
        {next && line.next && (
          <span className={`min-w-0 ${line.late ? 'font-medium text-[var(--gold-ink)]' : 'text-[var(--ink-muted)]'}`}>{line.late ? 'Late' : 'Next'}: {line.next}</span>
        )}
      </div>
    </div>
  );
}
