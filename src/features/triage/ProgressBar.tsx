// How far each client has got, as one slim line: on every Pipeline row and at the top of their page.
// What it says is worked out in src/lib/progressLine.ts from the same triage everything else reads.

import type { ProgressLine, SegmentState } from '../../lib/progressLine';
import { progressSentence } from '../../lib/progressLine';

const FILL: Record<SegmentState, string> = {
  done: 'var(--chart)',
  now: 'color-mix(in srgb, var(--chart) 38%, var(--track))',
  late: 'var(--late)',
  todo: 'var(--track)',
};

/** The line, where they have got to, and what is next. `big` (their own page) names each piece on a wider screen. */
export function ProgressBar({ line, big = false, next = true, className = '' }: { line: ProgressLine; big?: boolean; next?: boolean; className?: string }) {
  const grey = (s: SegmentState) => (line.still && s === 'done' ? 'var(--chart)' : FILL[s]);
  return (
    <div className={`min-w-0 ${className}`} title={progressSentence(line)}>
      <div role="progressbar" aria-label="How far they have got" aria-valuemin={0} aria-valuemax={line.of} aria-valuenow={line.done} aria-valuetext={progressSentence(line)}
        className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${line.of}, minmax(0, 1fr))` }}>
        {line.segments.map((s) => (
          <span key={s.key} className={`block ${big ? 'h-2' : 'h-[5px]'} rounded`} style={{ background: grey(s.state) }} />
        ))}
      </div>
      {big && (
        <div aria-hidden className="mt-1.5 hidden gap-[3px] sm:grid" style={{ gridTemplateColumns: `repeat(${line.of}, minmax(0, 1fr))` }}>
          {line.segments.map((s) => (
            <span key={s.key} className={`truncate text-[12px] ${s.state === 'late' ? 'keel-late' : s.state === 'done' ? 'text-[var(--text)]' : 'text-[var(--quiet)]'}`}>{s.label}</span>
          ))}
        </div>
      )}
      <div className={`flex flex-wrap items-baseline gap-x-2 ${big ? 'mt-2 text-[14px]' : 'mt-1.5 text-[13px]'}`}>
        <span className="font-medium text-[var(--text)]">{line.at}</span>
        {next && line.next && (
          <span className={`min-w-0 ${line.late ? 'keel-late' : 'text-[var(--quiet)]'}`}>{line.late ? 'Late' : 'Next'}: {line.next}</span>
        )}
      </div>
    </div>
  );
}
