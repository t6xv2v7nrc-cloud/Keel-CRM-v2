import type { ReactNode } from 'react';
import { Icon } from '../../components/ui';

// Pieces the Settings tabs share

/** Who a page of settings is for, in a plain line at the top. */
export const WhoNote = ({ children }: { children: ReactNode }) => <p className="m-0 max-w-[70ch] text-[15px] text-[var(--quiet)]">{children}</p>;

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-8 w-14 shrink-0 rounded border transition-colors ${on ? 'border-[var(--action)] bg-[var(--action)]' : 'border-[var(--edge)] bg-[var(--card)]'}`}>
      <span className={`absolute top-1 grid h-[22px] w-[22px] place-items-center rounded transition-all ${on ? 'left-[29px] bg-[var(--card)] text-[var(--action)]' : 'left-1 bg-[var(--edge)]'}`}>{on && <Icon name="check" size={14} strokeWidth={3} />}</span>
    </button>
  );
}

/** One setting: what it is, a line on what it does, and its box or switch beside it. */
export function Row({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
      <div className="min-w-[240px] flex-1">
        <div className="text-[16px] font-semibold text-[var(--text)]">{title}</div>
        <div className="max-w-[62ch] text-[14px] text-[var(--quiet)]">{text}</div>
      </div>
      {children}
    </div>
  );
}

/** Something to tick, as a button: a tick and a black outline when it is on, blue words when it is not. */
export function Toggle({ on, label, onChange, disabled }: { on: boolean; label: ReactNode; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={() => onChange(!on)} aria-pressed={on}
      className={`inline-flex min-h-[40px] items-center gap-2 rounded border px-3 text-left text-[14px] font-semibold ${
        on ? 'border-[var(--text)] bg-[var(--picked)] text-[var(--text)]' : 'border-[var(--edge)] text-[var(--action)] hover:border-[var(--action)]'}`}>
      {on && <Icon name="check" size={15} strokeWidth={2.8} className="shrink-0" />}{label}
    </button>
  );
}
