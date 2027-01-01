// The red badges: how many things are new under each tab (pen and flow, 1 January 2027). A solid red circle with a white
// number means new and nothing else; red words still mean late. They count what the bell already lists (notifications.ts),
// never a list of their own. Opening a tab clears its badge: nothing is marked done, and the bell keeps its list.
// scripts/test-new-badges.ts checks it.
import type { Notice, NoticeKind } from './notifications';

/** The tabs that can have one. Finances is inside More, so it shows on its line there and on More. */
export const BADGE_TABS = ['/', '/bin', '/pipeline', '/finances'] as const;
export type BadgeTab = (typeof BADGE_TABS)[number];
export type NewCounts = Record<BadgeTab, number>;
export const NO_NEW: NewCounts = { '/': 0, '/bin': 0, '/pipeline': 0, '/finances': 0 };
export const isBadgeTab = (to: string | undefined): to is BadgeTab => (BADGE_TABS as readonly string[]).includes(to ?? '');

export const TAB_OF: Record<NoticeKind, BadgeTab> = {
  bin: '/bin', officer_email: '/bin',
  reply: '/pipeline', record: '/pipeline', outcome: '/pipeline', viewing: '/pipeline', hot: '/pipeline', email: '/pipeline', ice: '/pipeline',
  steps: '/', task: '/',
  overdue: '/finances', paid: '/finances',
};

/** The tab that is open: the page itself, not a client or an invoice inside it. */
export const tabOpen = (pathname: string): BadgeTab | null => BADGE_TABS.find((t) => t === pathname) ?? null;

/** Everything under a tab right now, to remember as seen when it is opened. */
export const thingsUnder = (notices: Notice[], tab: BadgeTab): string[] => notices.filter((n) => TAB_OF[n.kind] === tab).flatMap((n) => n.of);

/** How many are new under each tab: not seen on the tab, and not read in the bell. None under the tab being looked at. */
export function newCounts(notices: Notice[], read: ReadonlySet<string>, seen: ReadonlySet<string>, looking: BadgeTab | null): NewCounts {
  const out = { ...NO_NEW };
  for (const n of notices) {
    const tab = TAB_OF[n.kind];
    if (tab === looking || read.has(n.id)) continue;
    out[tab] += n.of.filter((k) => !seen.has(k)).length;
  }
  return out;
}

/** The same total, for the app's icon. */
export const newTotal = (c: NewCounts) => BADGE_TABS.reduce((s, t) => s + c[t], 0);
/** What the circle says. */
export const badgeFigure = (n: number) => (n > 99 ? '99+' : String(n));
/** What a screen reader says: "2 new in Bin". */
export const badgeWords = (n: number, where: string) => `${n} new in ${where}`;
