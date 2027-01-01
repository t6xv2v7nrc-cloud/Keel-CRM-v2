import type { ReactNode } from 'react';
import { Icon } from './Icon';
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

/** One of a longer list, as blue words with a chevron: "Anyone paying". */
export function WordSelect({ label, value, onChange, disabled, children, className = '' }: {
  label: string; value: string; onChange: (v: string) => void; disabled?: boolean; children: ReactNode; className?: string;
}) {
  return (
    <span className={`relative inline-flex min-w-0 max-w-full items-center ${className}`}>
      <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
        className="min-h-[38px] w-full min-w-0 max-w-[230px] cursor-pointer appearance-none truncate [field-sizing:content] bg-transparent pr-6 text-[15.5px] font-semibold text-[var(--action)] pointer-coarse:min-h-[44px]">{children}</select>
      <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-0 text-[var(--action)]" />
    </span>
  );
}
