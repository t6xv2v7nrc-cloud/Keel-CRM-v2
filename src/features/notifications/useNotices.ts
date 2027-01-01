import { createContext, useContext } from 'react';
import type { Notice } from '../../lib/notifications';
import { NO_NEW } from '../../lib/newBadges';
import type { NewCounts } from '../../lib/newBadges';

export interface Notices {
  notices: Notice[];
  unread: Notice[];
  read: ReadonlySet<string>;
  markRead: (ids: string[]) => void;
  /** every part has been read, a moment ago: what turns up from now on is news, not the page filling in */
  settled: boolean;
  /** what is new under each tab, for the red badges */
  fresh: NewCounts;
  /** goes up each time something new arrives under a tab, so its badge pops once */
  pops: NewCounts;
}

export const NoticesContext = createContext<Notices>({ notices: [], unread: [], read: new Set(), markRead: () => {}, settled: false, fresh: NO_NEW, pops: NO_NEW });
/** The one list of what needs someone: the bell, its pop-ups and the red badges on the tabs all read it. */
export const useNotices = () => useContext(NoticesContext);
