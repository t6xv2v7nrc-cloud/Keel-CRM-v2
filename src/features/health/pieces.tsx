// The small parts every fix on Data health is made of: a line of controls, a quiet word, and a list to pick from.

import { useContext } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from '../../components/ui';
import { box, OneAtATime, small } from './styles';

/** The fix's controls on one line, wrapping on a phone. */
export const Line = ({ children, onSubmit }: { children: ReactNode; onSubmit?: () => void }) => (onSubmit
  ? <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>
  : <div className="flex flex-wrap items-center gap-2">{children}</div>);

/** The button that puts it right: outlined down a list, filled when going through them one at a time. */
export const Do = (props: ComponentProps<typeof Button>) => <Button {...props} variant={useContext(OneAtATime) ? 'primary' : 'secondary'} className={small} />;

export const Quiet = ({ children }: { children: ReactNode }) => <span className="text-[13px] text-[var(--quiet)]">{children}</span>;

/** A list to pick from, saved as soon as one is picked. */
export function Pick({ label, first, options, onPick, busy, value = '' }: {
  label: string; first: string; options: Array<[string, string]> | Array<{ group: string; options: Array<[string, string]> }>; onPick: (v: string) => void; busy?: boolean; value?: string;
}) {
  const one = ([v, t]: [string, string]) => <option key={v} value={v}>{t}</option>;
  return (
    <select aria-label={label} value={value} disabled={busy} onChange={(e) => { if (e.target.value) onPick(e.target.value); }} className={`${box} w-full sm:w-[260px]`}>
      <option value="">{first}</option>
      {options.map((o) => (Array.isArray(o) ? one(o) : <optgroup key={o.group} label={o.group}>{o.options.map(one)}</optgroup>))}
    </select>
  );
}
