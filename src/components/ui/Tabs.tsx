import type { ReactNode } from 'react';
import { PenUnderline } from './Pen';

/** A choice of a few, as words: the chosen one in black ink with a pen line under it, the others in blue, each with how many
 *  there are beside it where that helps. */
export function Tabs<T extends string>({ label, value, options, onPick, className = '', small = false }: {
  /** what is being chosen, said aloud */
  label: string;
  value: T;
  options: ReadonlyArray<{ key: T; label: ReactNode; count?: number; /** chosen for another reason than `value` */ on?: boolean }>;
  onPick: (key: T) => void;
  className?: string;
  small?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={`flex max-w-full flex-wrap items-center ${small ? 'gap-x-4 text-[14.5px]' : 'gap-x-5 text-[15.5px]'} ${className}`}>
      {options.map((o) => {
        const on = o.on ?? value === o.key;
        return (
          <button key={o.key} type="button" aria-pressed={on} onClick={() => onPick(o.key)}
            className={`relative inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap font-semibold pointer-coarse:min-h-[44px] ${on ? 'text-[var(--text)]' : 'text-[var(--action)] hover:underline'}`}>
            {o.label}
            {o.count !== undefined && <span className="font-normal tabular-nums text-[var(--quiet)]">{o.count}</span>}
            {on && <span className="pointer-events-none absolute inset-x-0 bottom-0"><PenUnderline /></span>}
          </button>
        );
      })}
    </div>
  );
}
