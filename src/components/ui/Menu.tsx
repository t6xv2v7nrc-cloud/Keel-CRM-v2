import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { CountBadge } from './CountBadge';
import { menuTotal } from '../../lib/places';
import type { MenuItem } from '../../lib/places';

export type { MenuItem };

/** One button that holds the things put away behind it (More, Tools, the Councils pages). It carries the total of the
 *  counts inside, gold when one is late, so nothing put away is ever out of sight. */
export function Menu({ label, icon, items, primary = false, className = '', name }: {
  label: string; icon?: IconName; items: MenuItem[]; primary?: boolean; className?: string;
  /** what the menu holds, for a screen reader, when the label alone does not say ("Councils pages") */
  name?: string;
}) {
  return (
    <MenuButton items={items} render={({ ref, open, toggle }) => (
      <button ref={ref} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={name ? `${name}: ${label}` : undefined} onClick={toggle}
        className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border px-3.5 text-[15px] font-medium transition-colors ${primary
          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
          : `bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)] ${open ? 'border-[var(--accent)]' : 'border-[var(--line-strong)]'}`} ${className}`}>
        {icon && <Icon name={icon} size={16} />}{label}
        <CountBadge badge={menuTotal(items)} />
        <Icon name="chevronDown" size={15} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
    )} />
  );
}

/** The menu behind any button of your own (More in the bar and the dock draw theirs differently). */
export function MenuButton({ items, render }: {
  items: MenuItem[];
  render: (b: { ref: RefObject<HTMLButtonElement>; open: boolean; toggle: () => void }) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      {render({ ref: button, open, toggle: () => setOpen((v) => !v) })}
      {open && <Panel button={button} items={items} onClose={() => setOpen(false)} />}
    </>
  );
}

const GAP = 6, EDGE = 8, WIDTH = 304;

/** The menu itself, at the end of the page so nothing on it can sit over it: under its button, or above it when there is
 *  more room there (the bar at the foot of a phone). */
function Panel({ button, items, onClose }: { button: RefObject<HTMLButtonElement>; items: MenuItem[]; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number; width: number; max: number } | null>(null);
  const place = () => {
    const b = button.current?.getBoundingClientRect();
    if (!b) return;
    const w = document.documentElement.clientWidth, h = window.innerHeight;
    const width = Math.min(WIDTH, w - EDGE * 2);
    // lined up with the button's near side, and always whole on the screen
    const left = Math.max(EDGE, Math.min(b.left + b.width / 2 > w / 2 ? b.right - width : b.left, w - width - EDGE));
    const below = h - b.bottom, above = b.top;
    const tall = panel.current?.scrollHeight ?? 0;
    setAt(below < tall + GAP + EDGE && above > below
      ? { left, bottom: h - b.top + GAP, width, max: above - GAP - EDGE }
      : { left, top: b.bottom + GAP, width, max: below - GAP - EDGE });
  };
  useLayoutEffect(place, []); // eslint-disable-line react-hooks/exhaustive-deps
  // once it has its place: nothing hidden can take the focus, and without it Escape and the arrows do nothing
  const placed = at !== null;
  useEffect(() => { if (placed) panel.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true }); }, [placed]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) onClose();
    };
    let frame = 0;
    const follow = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); onClose(); button.current?.focus(); return; }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...panel.current!.querySelectorAll<HTMLElement>('a, button')];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };

  return createPortal(
    <div ref={panel} role="menu" onKeyDown={onKey}
      className="keel-pop keel-float fixed z-[950] flex flex-col overflow-y-auto rounded-lg py-1 print:hidden"
      style={at ? { left: at.left, top: at.top, bottom: at.bottom, width: at.width, maxHeight: at.max } : { visibility: 'hidden', left: 0, top: 0, width: WIDTH }}>
      {items.map((item) => <Row key={item.key} item={item} onClose={onClose} />)}
    </div>,
    document.body,
  );
}

function Row({ item, onClose }: { item: MenuItem; onClose: () => void }) {
  const row = `flex min-h-[48px] w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-[var(--surface-2)] focus-visible:bg-[var(--surface-2)] ${item.on ? 'shadow-[inset_3px_0_0_var(--accent)]' : ''}`;
  const inside = (
    <>
      <Icon name={item.icon as IconName} size={18} className={item.on ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'} />
      <span className="min-w-0 flex-1">
        <span className={`block text-[15px] leading-tight text-[var(--ink)] ${item.on ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
        {item.sub && <span className="mt-0.5 block text-[13px] leading-snug text-[var(--ink-muted)]">{item.sub}</span>}
      </span>
      {item.note && <span className="shrink-0 rounded border border-[var(--accent)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)]">{item.note}</span>}
      <CountBadge badge={item.badge} />
    </>
  );
  const pick = () => { onClose(); item.onPick?.(); };
  return item.to
    ? <Link role="menuitem" to={item.to} aria-current={item.on ? 'page' : undefined} className={row} onClick={pick}>{inside}</Link>
    : <button role="menuitem" type="button" className={row} onClick={pick}>{inside}</button>;
}
