import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'brass';

const styles: Record<Variant, string> = {
  primary:
    'bg-[var(--action)] text-[var(--on-action)] border border-[var(--action)] hover:bg-[var(--action-hover)] hover:border-[var(--action-hover)]',
  secondary:
    'bg-[var(--card)] text-[var(--action)] border border-[var(--edge)] hover:border-[var(--action)]',
  ghost:
    'bg-transparent text-[var(--action)] border border-transparent hover:bg-[var(--soft)]',
  danger:
    'bg-transparent text-[var(--danger)] border border-[var(--danger)] hover:bg-[var(--danger-soft)]',
  // same as primary now there is one accent; kept so existing call sites work
  brass:
    'bg-[var(--action)] text-[var(--on-action)] border border-[var(--action)] hover:bg-[var(--action-hover)] hover:border-[var(--action-hover)]',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** working on it: a small spinner, and no second press */
  busy?: boolean;
}

/** Buttons say what they do ("Confirm and update [client]", not "Submit"). Blue is what you can press: one filled button a page, the
 *  next thing to do; the rest are outlined. They give under a press (index.css) and spin while busy. */
// A size given in className (a small button's "min-h-0 px-3 py-1.5 text-[13px]") replaces the standard one rather than
// fighting it, which the stylesheet's order would otherwise decide. Small buttons are 44px tall on touch screens.
const SIZE: Array<[RegExp, string]> = [
  [/(^|\s)min-h-/, 'min-h-[44px]'], [/(^|\s)px-/, 'px-4'], [/(^|\s)py-/, 'py-2'], [/(^|\s)text-\[\d/, 'text-[15px]'],
];
const sizeFor = (className: string) => SIZE.map(([given, standard]) => (given.test(className) ? '' : standard)).join(' ')
  + (/(^|\s)min-h-/.test(className) ? ' pointer-coarse:min-h-[44px]' : '');

export function Button({ variant = 'secondary', className = '', busy = false, disabled, children, ...rest }: ButtonProps) {
  return (
    <button
      className={`inline-flex ${sizeFor(className)} cursor-pointer items-center justify-center gap-2 font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 rounded-md ${styles[variant]} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

/** A small spinner in the colour of the text around it. */
export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="keel-spin shrink-0">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
