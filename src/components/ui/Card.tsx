import { Children, createContext, isValidElement, useContext, useMemo, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';
import { useHelpFor } from '../../lib/helpHere';
import { CountBadge } from './CountBadge';
import type { CardBadge } from './CountBadge';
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

const cardClass = 'keel-pane rounded-lg';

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

/** A card's title. One that opens is a row in a list (its count, its title, a line that says what is inside, a blue chevron)
 *  with no box round it; one that only tells you something has neither count column nor chevron. */
export function CardHeader({ title, sub, late, help, badge, children, open, onToggle }: {
  title: string;
  sub?: ReactNode;
  /** what is late inside, in words ("2 late"), in red before the sub. With a late count and no words of its own, it says Late */
  late?: ReactNode;
  help?: HelpTopic;
  /** shown only when the count is above 0, folded or open, so a folded card still says it wants you */
  badge?: CardBadge;
  children?: ReactNode;
  /** With onToggle, the title folds the card away and opens it again; the summary (sub) stays in view. A card
   *  with a `fold` name does this by itself. */
  open?: boolean;
  onToggle?: () => void;
}) {
  useHelpFor(help);
  const ctx = useContext(FoldContext);
  const toggle = onToggle ?? ctx?.toggle;
  const isOpen = onToggle ? !!open : ctx ? ctx.open : true;
  const red = late ?? (badge?.late && badge.count > 0 ? 'Late' : null);
  const count = badge && badge.count > 0 ? badge : undefined;
  const words = (red || sub) && (
    <span className="block text-[14px] leading-snug text-[var(--quiet)]">
      {red && <span className="keel-late">{red}</span>}{red && sub ? ', ' : ''}{sub}
    </span>
  );
  if (!toggle) {
    return (
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 px-4 pb-0.5 pt-3 sm:px-5">
        <h3 className="m-0 text-[17px] font-semibold text-[var(--text)]">{title}</h3>
        <CountBadge badge={count} />
        {words && <span className="min-w-0">{words}</span>}
        {children && <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">{children}</div>}
      </div>
    );
  }
  const rise = (el: HTMLElement) => { if (onToggle && !isOpen) el.closest('.keel-pane')?.classList.add('keel-unfolded'); };
  return (
    <div className="keel-fold">
      <button type="button" aria-expanded={isOpen} title={isOpen ? `Fold ${title} away` : `Open ${title}`}
        onClick={(e) => { rise(e.currentTarget); toggle(); }}
        className="flex min-h-[58px] w-full items-center gap-1.5 py-2.5 text-left hover:bg-[var(--soft)]">
        <span className="keel-count w-[42px] shrink-0 text-[20px] font-bold leading-none tabular-nums text-[var(--text)]" style={{ fontFamily: 'var(--font-display)' }}>
          {count && <span key={count.count} className="keel-bump inline-block" title={`${count.count} ${count.what}`}><span aria-hidden>{count.count > 99 ? '99+' : count.count}</span><span className="sr-only">{`${count.count} ${count.what}, `}</span></span>}
        </span>
        <span className="min-w-0 flex-1">
          <h3 className="m-0 text-[16px] font-semibold leading-snug text-[var(--text)]" style={{ fontFamily: 'var(--font-body)' }}>{title}</h3>
          {words}
        </span>
        <Icon name="chevronDown" size={19} strokeWidth={2.1} className={`mr-0.5 shrink-0 text-[var(--action)] transition-transform ${isOpen ? 'rotate-180' : '-rotate-90'}`} />
      </button>
      {/* its buttons, once it is open */}
      {children && isOpen && <div className="keel-fold-acts flex max-w-full flex-wrap items-center gap-2 pb-3">{children}</div>}
    </div>
  );
}
