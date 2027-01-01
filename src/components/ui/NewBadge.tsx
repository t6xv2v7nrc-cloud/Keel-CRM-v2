import { badgeFigure, badgeWords } from '../../lib/newBadges';

/** What is new: a solid red circle with a white number, as on a phone's own icons. Only ever for "new": late is said in red
 *  words (CountBadge). It pops once when `pop` goes up, and is still after that. Hidden at 0. */
export function NewBadge({ n, where, pop = 0, className = '' }: { n: number; where: string; pop?: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span key={pop} title={badgeWords(n, where)} className={`keel-new rounded-full ${pop ? 'keel-new-pop' : ''} ${className}`}>
      <span aria-hidden>{badgeFigure(n)}</span>
      <span className="sr-only">{`, ${badgeWords(n, where)}`}</span>
    </span>
  );
}
