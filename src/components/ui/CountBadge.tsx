/** How many things want someone, beside whatever holds them. `late` when one of them is late. */
export type CardBadge = { count: number; late?: boolean; what: string };

/** The one count: a plain figure beside a title, a menu or a button things are put away behind. Red when one is late, and
 *  then the words near it, or its own for a screen reader, say so. Hidden at 0. */
export function CountBadge({ badge, className = '' }: { badge?: CardBadge; className?: string }) {
  if (!badge || badge.count <= 0) return null;
  return (
    <span key={badge.count} title={`${badge.count} ${badge.what}`}
      className={`keel-bump shrink-0 text-[14px] font-semibold leading-none tabular-nums ${badge.late ? 'text-[var(--late)]' : 'text-[var(--text)]'} ${className}`}>
      <span aria-hidden>{badge.count > 99 ? '99+' : badge.count}</span>
      <span className="sr-only">{`, ${badge.count} ${badge.what}`}</span>
    </span>
  );
}
