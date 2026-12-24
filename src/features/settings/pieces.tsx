import type { ReactNode } from 'react';
import { Icon } from '../../components/ui';
import type { IconName } from '../../components/ui';

// Pieces the Settings tabs share

export function WhoNote({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-4 py-3 text-[15px] text-[var(--ink)]">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)]"><Icon name={icon} size={16} /></span>
      {children}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-[var(--accent)]' : 'bg-[var(--paper-2)]'}`}>
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-[var(--surface)] shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

export function Row({ icon, title, text, children }: { icon: IconName; title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--paper-2)] text-[var(--ink-muted)]"><Icon name={icon} size={16} /></span>
      <div className="min-w-[220px] flex-1">
        <div className="text-[15px] font-medium text-[var(--ink)]">{title}</div>
        <div className="text-[13px] text-[var(--ink-muted)]">{text}</div>
      </div>
      {children}
    </div>
  );
}
