// Where things are kept (December 2026, his brief: "Every page should open on one thing, with everything else one tap
// away" and "Never hide something that needs me"). The main menu's four pages and what More holds, what a menu's button
// says about the things put away behind it, and which page an address belongs to. One list, used by the bar on a
// computer and the one at the foot of a phone, so the two never differ. scripts/test-put-away.ts checks it.

/** How many things want someone; `late` turns it red. */
export type Count = { count: number; late?: boolean; what: string };

export interface MenuItem {
  key: string; label: string; sub?: string; icon: string;
  badge?: Count;
  /** its count is already in another one here, or on the page itself: shown on its row, not added to the total twice */
  counted?: boolean;
  /** how many are new there, in a red circle (newBadges.ts). One number, not two: while there is one, it stands in for the count */
  fresh?: number;
  /** a word in place of a count ("New"): something to see, not something to do */
  note?: string;
  /** deletes something: red, with its bin, under a line of its own */
  danger?: boolean;
  on?: boolean; to?: string; onPick?: () => void;
}

/** What a menu's own button says: everything counted inside it, late if any of it is. */
export function menuTotal(items: Array<Pick<MenuItem, 'badge' | 'label' | 'counted'>>): Count | undefined {
  const counted = items.filter((i) => i.badge && i.badge.count > 0 && !i.counted);
  if (!counted.length) return undefined;
  return {
    count: counted.reduce((s, i) => s + i.badge!.count, 0),
    late: counted.some((i) => i.badge!.late),
    what: `inside: ${counted.map((i) => `${i.label} ${i.badge!.count}`).join(', ')}`,
  };
}

/** How many are new inside, for the same button. */
export const menuFresh = (items: Array<Pick<MenuItem, 'fresh'>>): number => items.reduce((s, i) => s + (i.fresh ?? 0), 0);

export interface Place { to: string; label: string; icon: string }
export const MAIN: Place[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/bin', label: 'Bin', icon: 'inbox' },
  { to: '/pipeline', label: 'Pipeline', icon: 'list' },
  { to: '/properties', label: 'Properties', icon: 'building' },
];
export const MORE: Place[] = [
  { to: '/finances', label: 'Finances', icon: 'pound' },
  { to: '/councils', label: 'Councils', icon: 'users' },
  { to: '/numbers', label: 'Weekly numbers', icon: 'trend' },
  { to: '/data-health', label: 'Data health', icon: 'check' },
  { to: '/whats-new', label: "What's new", icon: 'gift' },
  { to: '/settings', label: 'Settings', icon: 'sliders' },
];

/** The page an address belongs to: a client's own page is the Pipeline's, an invoice is Finances'. */
export function placeAt(pathname: string): Place | null {
  if (pathname === '/') return MAIN[0];
  if (/^\/(applicants|calls)(\/|$)/.test(pathname)) return MAIN[2];
  return [...MAIN, ...MORE].find((p) => p.to !== '/' && (pathname === p.to || pathname.startsWith(`${p.to}/`))) ?? null;
}

// ── Councils: Who needs you first, and the four pages in its menu ───

export type CouncilsTab = 'first' | 'map' | 'mailer' | 'officers' | 'schemes';
/** The page of Councils a link asks for. Older links still land: alerts, digest and all are the Mailer (which reads which
 *  one was asked for), who and old are the officer list; anything else opens on who needs you first. */
export function councilsTab(asked: string | null): CouncilsTab {
  if (asked === 'who' || asked === 'old') return 'officers';
  if (asked === 'alerts' || asked === 'digest' || asked === 'all') return 'mailer';
  return asked === 'map' || asked === 'mailer' || asked === 'officers' || asked === 'schemes' ? asked : 'first';
}

// ── Finances: what is owed, and the rest in its menu ────────────────

export type FinancesView = 'owed' | 'glance' | 'potential' | 'paid' | 'placements' | 'calendar';
export const financesView = (asked: string | null): FinancesView => (
  asked === 'glance' || asked === 'potential' || asked === 'paid' || asked === 'placements' || asked === 'calendar' ? asked : 'owed');
