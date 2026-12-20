import { Children, createContext, isValidElement, useContext, useMemo, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Help } from './Help';
import type { HelpTopic } from '../../lib/help';
import { useFold } from '../../lib/collapse';

// A card given a `fold` name folds away from its header and stays as left on this device. Folded, only its
// CardHeader (a direct child) shows, with its summary; a card inside it is its own card and does not fold with it.
const FoldContext = createContext<{ open: boolean; toggle: () => void } | null>(null);

type CardProps = HTMLAttributes<HTMLDivElement> & {
  /** a name to remember the fold by on this device ("home.week"), which makes the card fold */
  fold?: string;
  /** folded until opened (then remembered open) */
  startsFolded?: boolean;
};

const cardClass = 'rounded-lg border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-card)]';

export function Card({ className = '', fold, startsFolded, ...rest }: CardProps) {
  if (fold) return <FoldingCard fold={fold} startsFolded={startsFolded} className={className} {...rest} />;
  return (
    <FoldContext.Provider value={null}>
      <div className={`${cardClass} ${className}`} {...rest} />
    </FoldContext.Provider>
  );
}

function FoldingCard({ fold, startsFolded = false, className = '', children, ...rest }: Omit<CardProps, 'fold'> & { fold: string }) {
  const f = useFold(fold, !startsFolded);
  // opened from its header (not on arriving at the page): what was folded away rises into place
  const [unfolded, setUnfolded] = useState(false);
  const { open, toggle } = f;
  const value = useMemo(() => ({ open, toggle: () => { setUnfolded(!open); toggle(); } }), [open, toggle]);
  const shown = open ? children : Children.toArray(children).filter((c) => isValidElement(c) && c.type === CardHeader);
  return (
    <FoldContext.Provider value={value}>
      <div className={`${cardClass} ${open && unfolded ? 'keel-unfolded' : ''} ${className}`} data-open={open ? 'true' : undefined} {...rest}>{shown}</div>
    </FoldContext.Provider>
  );
}

/** A count by a card's title, like the bell's: how many things inside want someone. Gold when one is late. */
export type CardBadge = { count: number; late?: boolean; what: string };

export function CardHeader({
  title,
  sub,
  icon,
  help,
  badge,
  children,
  open,
  onToggle,
}: {
  title: string;
  sub?: ReactNode;
  icon?: IconName;
  help?: HelpTopic;
  /** shown only when the count is above 0, folded or open, so a folded card still says it wants you */
  badge?: CardBadge;
  children?: ReactNode;
  /** With onToggle, the title folds the card away and opens it again; the summary (sub) stays in view. A card
   *  with a `fold` name does this by itself. */
  open?: boolean;
  onToggle?: () => void;
}) {
  const ctx = useContext(FoldContext);
  const toggle = onToggle ?? ctx?.toggle;
  const isOpen = onToggle ? !!open : ctx ? ctx.open : true;
  const heading = (
    <>
      {icon && (
        <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)]">
          <Icon name={icon} size={15} />
        </span>
      )}
      <h3 className="m-0 text-[15px] font-semibold text-[var(--ink)]">{title}</h3>
      {badge && badge.count > 0 && (
        <span key={badge.count} title={`${badge.count} ${badge.what}`}
          className={`keel-bump grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-bold leading-none ${badge.late ? 'bg-[var(--gold)] text-[var(--on-gold)]' : 'bg-[var(--accent)] text-[var(--on-accent)]'}`}>
          <span aria-hidden>{badge.count > 99 ? '99+' : badge.count}</span>
          <span className="sr-only">{`, ${badge.count} ${badge.what}`}</span>
        </span>
      )}
    </>
  );
  return (
    <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-2 px-4 py-3 sm:px-5 ${toggle && !isOpen ? 'cursor-pointer' : 'border-b border-[var(--line)]'}`}
      // folded, the whole row opens it (not only the title), so it is easy to hit on a phone
      onClick={toggle && !isOpen ? (e) => {
        if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
        if (onToggle) e.currentTarget.closest('.rounded-lg')?.classList.add('keel-unfolded');
        toggle();
      } : undefined}>
      {toggle ? (
        <button type="button" aria-expanded={isOpen} title={isOpen ? `Fold ${title} away` : `Open ${title}`}
          onClick={(e) => {
            // a card folded by its own useFold (the client page): what opens rises into place too
            if (onToggle && !isOpen) e.currentTarget.closest('.rounded-lg')?.classList.add('keel-unfolded');
            toggle();
          }}
          className="-my-1 -ml-1.5 flex min-h-[36px] items-center gap-2.5 rounded-md px-1.5 text-left hover:bg-[var(--surface-2)]">
          <Icon name="chevronDown" size={16} className={`shrink-0 text-[var(--ink-muted)] transition-transform ${isOpen ? '' : '-rotate-90'}`} />
          {heading}
        </button>
      ) : heading}
      {help && <Help topic={help} />}
      {sub && <span className="min-w-0 text-[14px] text-[var(--ink-muted)]">{sub}</span>}
      {/* on a phone the buttons drop under the title rather than push the page wider; folded away, they are hidden */}
      {children && (!toggle || isOpen) && <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">{children}</div>}
    </div>
  );
}
