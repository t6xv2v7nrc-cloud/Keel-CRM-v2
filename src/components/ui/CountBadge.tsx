/** How many things want someone, beside whatever holds them. Gold when one is late. */
export type CardBadge = { count: number; late?: boolean; what: string };

/** The one count badge: on cards, menus and the buttons things are put away behind. Hidden at 0. */
export function CountBadge({ badge, className = '' }: { badge?: CardBadge; className?: string }) {
  if (!badge || badge.count <= 0) return null;
  return (
    <span key={badge.count} title={`${badge.count} ${badge.what}`}
      className={`keel-bump grid h-5 min-w-5 shrink-0 place-items-center rounded px-1.5 text-[11px] font-bold leading-none ${badge.late ? 'bg-[var(--gold)] text-[var(--on-gold)]' : 'bg-[var(--accent)] text-[var(--on-accent)]'} ${className}`}>
      <span aria-hidden>{badge.count > 99 ? '99+' : badge.count}</span>
      <span className="sr-only">{`, ${badge.count} ${badge.what}`}</span>
    </span>
  );
}
