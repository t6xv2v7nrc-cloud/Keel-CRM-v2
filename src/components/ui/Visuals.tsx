// Visual building blocks: avatars, page headers, stat tiles and small SVG
// charts. Plain SVG on the design tokens, so every chart follows the theme.

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { PageHelp } from './Help';
import { PenBoat, PenUnderline } from './Pen';
import type { HelpTopic } from '../../lib/help';
import type { TipId } from '../../lib/guide';
import { grouped } from '../../lib/format';

// ── Avatar ─────────────────────────────────────────────────────────

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '·';

/** Initials in a soft disc; `accent` rings it black (e.g. Tier 1); `colour` (a hex) tints and rings it in a colour
 *  someone chose for the client. */
export function Avatar({ name, size = 36, accent = false, colour = null }: { name: string; size?: number; accent?: boolean; colour?: string | null }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-semibold"
      style={{
        width: size, height: size, fontSize: Math.round(size * 0.38),
        background: colour ? `color-mix(in srgb, ${colour} 22%, var(--card))` : accent ? 'var(--soft)' : 'var(--track)',
        color: colour ? 'var(--text)' : accent ? 'var(--text)' : 'var(--quiet)',
        boxShadow: colour ? `inset 0 0 0 2px ${colour}` : accent ? 'inset 0 0 0 1.5px var(--text)' : 'inset 0 0 0 1px var(--line)',
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

// ── Page header ────────────────────────────────────────────────────

/** Every page's title: on the same starting line, with no icon before it, a pen line under it, the page's buttons and its
 *  one "?" at the far end. `after` sits beside the title (a star, a tag). */
export function PageHeader({ title, sub, help, tip, children, after, above, instead, tight = false }: {
  title: string; sub?: ReactNode; help?: HelpTopic; tip?: TipId; children?: ReactNode; after?: ReactNode; above?: ReactNode;
  /** its buttons are one small one on a phone, which stays on the title's line */
  tight?: boolean;
  /** on a phone, when one part of the page has the screen to itself (an open bucket): its name, its line and the way back */
  instead?: { title: string; sub?: ReactNode; above: ReactNode };
}) {
  return (
    <header className="flex flex-col gap-1">
      {above}{instead && <div className="sm:hidden">{instead.above}</div>}
      <div className={`keel-head ${tight ? 'is-tight' : ''}`}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 [grid-area:title]">
          <div className="min-w-0">
            <h1 className="m-0 -ml-px text-[30px] font-bold leading-[1.15] text-[var(--text)] [overflow-wrap:anywhere] lg:text-[36px]">{instead ? <><span className="max-sm:hidden">{title}</span><span className="sm:hidden">{instead.title}</span></> : title}</h1>
            <PenUnderline className="mt-0.5" />
          </div>
          {after}
        </div>
        <div className="pt-1 [grid-area:help] lg:pt-1.5"><PageHelp topic={help} tip={tip} title={title} /></div>
        {(sub || instead?.sub) && <div className="mt-1.5 text-[15px] leading-snug text-[var(--quiet)] [grid-area:sub]">{instead ? <><div className="max-sm:hidden">{sub}</div><div className="sm:hidden">{instead.sub}</div></> : sub}</div>}
        {children && <div className={`flex flex-wrap items-center gap-2.5 [grid-area:acts] ${instead ? 'max-sm:hidden' : ''}`}>{children}</div>}
      </div>
    </header>
  );
}

// ── Stat tile ──────────────────────────────────────────────────────

/** A number that counts up to its value the first time it shows (straight to it with reduced motion). */
export function CountUp({ value, format = grouped }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const started = useRef(false);
  useEffect(() => {
    if (started.current || value <= 0) { setShown(value); return; }
    started.current = true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(value); return; }
    const t0 = performance.now(), ms = 650;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(shown)}</>;
}

/** Where a page will be, while it loads: plain bars in the shape of a page, so nothing jumps when it arrives. */
export function PageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="keel-wide flex flex-col gap-6" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-3">
        <div className="keel-skeleton h-8 w-40" />
        <span className="text-[15px] text-[var(--quiet)]">Loading</span>
      </div>
      <div className="flex flex-col">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex flex-col gap-2.5 border-t border-[var(--line)] py-4" style={{ opacity: 1 - i * 0.16 }}>
            <div className="keel-skeleton h-4 w-2/5" /><div className="keel-skeleton h-3.5 w-3/5" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A figure that only tells you something: no box, no button. */
export function StatTile({ label, value, hint, children }: { label: ReactNode; value: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="text-[28px] font-bold leading-none tabular-nums text-[var(--text)]" style={{ fontFamily: 'var(--font-display)' }}>{typeof value === 'number' ? <CountUp value={value} /> : value}</div>
      <span className="text-[15px] font-semibold text-[var(--text)]">{label}</span>
      {hint && <div className="text-[14px] text-[var(--quiet)]">{hint}</div>}
      {children}
    </div>
  );
}

// ── Charts ─────────────────────────────────────────────────────────

export interface Slice { label: string; value: number; color: string }

/** Ring chart with the total in the middle. */
export function Donut({ slices, size = 140, thickness = 18, centre, centreSub }: {
  slices: Slice[]; size?: number; thickness?: number; centre?: ReactNode; centreSub?: string;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={thickness} />
        {total > 0 && slices.map((s) => {
          const len = (s.value / total) * c;
          const el = (
            <circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth={thickness}
              strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-offset} strokeLinecap="butt" />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="font-[var(--font-display)] text-[26px] font-bold leading-none text-[var(--text)]">{centre ?? total}</div>
          {centreSub && <div className="mt-1 text-[12px] text-[var(--quiet)]">{centreSub}</div>}
        </div>
      </div>
    </div>
  );
}

/** Legend rows for a Donut. */
export function Legend({ slices, onPick }: { slices: Slice[]; onPick?: (label: string) => void }) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <ul className="m-0 flex min-w-0 flex-1 basis-[170px] list-none flex-col gap-2 p-0">
      {slices.map((s) => (
        <li key={s.label}>
          <button onClick={() => onPick?.(s.label)} disabled={!onPick}
            className="flex w-full items-center gap-2.5 rounded-md px-1.5 py-1 text-left enabled:hover:bg-[var(--soft)]">
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: s.color }} />
            <span className="flex-1 text-[15px] text-[var(--text)]">{s.label}</span>
            <span className="tabular-nums text-[15px] text-[var(--text)]">{s.value}</span>
            <span className="w-10 text-right tabular-nums text-[13px] text-[var(--quiet)]">{Math.round((s.value / total) * 100)}%</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export interface DayBar { label: string; sub?: string; value: number; highlight?: number; today?: boolean }

/** Vertical bars, one per day. `highlight` is the part drawn in the accent
 *  (e.g. answered calls), the rest in grey. */
export function DayBars({ bars, height = 120 }: { bars: DayBar[]; height?: number }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div className="flex items-end gap-1.5" style={{ height: height + 34 }}>
      {bars.map((b) => {
        const h = (b.value / max) * height;
        const hh = ((b.highlight ?? 0) / max) * height;
        return (
          <div key={b.label + (b.sub ?? '')} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${b.sub ?? b.label}: ${b.value}`}>
            <span className="tabular-nums text-[11px] text-[var(--quiet)]">{b.value || ''}</span>
            <div className="flex w-full max-w-[28px] flex-col justify-end border-b-2 border-[var(--track)]" style={{ height }}>
              <div className="w-full overflow-hidden rounded-t">
                <div className="w-full bg-[var(--chart)] opacity-50" style={{ height: Math.max(0, h - hh) }} />
                <div className="w-full bg-[var(--chart)]" style={{ height: hh }} />
              </div>
            </div>
            <span className={`text-[11px] ${b.today ? 'font-semibold text-[var(--text)]' : 'text-[var(--quiet)]'}`}>{b.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Horizontal meter: a labelled bar, used for funnels and breakdowns. */
export function Meter({ label, value, max, accent = false, onClick, right }: {
  label: ReactNode; value: number; max: number; accent?: boolean; onClick?: () => void; right?: ReactNode;
}) {
  const pct = max ? Math.max(value ? 3 : 0, (value / max) * 100) : 0;
  const body = (
    <>
      <span className="w-28 shrink-0 text-left text-[15px] text-[var(--text)]">{label}</span>
      <span className="relative h-2.5 flex-1 overflow-hidden rounded bg-[var(--track)]">
        <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${pct}%`, background: accent ? 'var(--chart)' : 'var(--chart)' }} />
      </span>
      <span className="w-10 shrink-0 text-right tabular-nums text-[15px] text-[var(--text)]">{right ?? value}</span>
    </>
  );
  return onClick ? (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 pointer-coarse:min-h-[44px] hover:bg-[var(--soft)]">{body}</button>
  ) : (
    <div className="flex w-full items-center gap-3 px-2 py-1.5">{body}</div>
  );
}

/** Tiny trend line for a stat tile. */
export function Sparkline({ values, width = 68, height = 20 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} preserveAspectRatio="none" aria-hidden className="shrink-0">
      <polyline points={pts.join(' ')} fill="none" stroke="var(--chart)" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Nothing here yet: what is empty, and (with `action`) the one thing to press next. `boat` is for a page with nothing at
 *  all on it: the pen drawing of the house on a boat. */
export function Empty({ title, children, action, boat = false }: { title: string; children?: ReactNode; action?: ReactNode; boat?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
      {boat && <PenBoat className="mb-3 h-[140px] max-w-[220px]" />}
      <div className="text-[18px] font-semibold text-[var(--text)]" style={{ fontFamily: 'var(--font-display)' }}>{title}</div>
      {children && <div className="max-w-[440px] text-[15px] text-[var(--quiet)]">{children}</div>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** "Urgent" in inverted ink, with the reason on hover; `showReason` writes it out too: "Urgent · In temporary accommodation". */
export function UrgentChip({ reason, showReason = false }: { reason?: string; showReason?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold"
      style={{ background: 'var(--text)', color: 'var(--page)' }} title={reason ? `Urgent: ${reason}` : 'Urgent'}>
      <Icon name="alert" size={12} strokeWidth={2.2} /> <span>Urgent</span>
      {showReason && reason && <span className="font-medium">· {reason}</span>}
    </span>
  );
}

// ── Database update note ───────────────────────────────────────────

/** "This needs a one-off database update": what it is for, and the file to run in the Supabase SQL Editor. */
export function UpdateNote({ file, title, children }: { file: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div role="alert" className="keel-note flex gap-3 text-[15px]">
      <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <strong>{title}</strong> In Supabase, open the SQL Editor, paste in{' '}
        <code className="break-all text-[13px]">supabase/migrations/{file}</code> and click Run. Then reload this page.
        {children && <> {children}</>}
      </div>
    </div>
  );
}
