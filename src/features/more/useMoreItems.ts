import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { MenuItem } from '../../components/ui';
import { MORE, placeAt } from '../../lib/places';
import type { Count } from '../../lib/places';
import { useCouncilsWaiting } from '../councils/useCouncilActivity';
import { useKeelWrong } from '../health/useKeelWrong';
import { hasNews, NEWS_SEEN } from '../guide/news';
import { useFinanceTasks } from '../money/useFinanceTasks';
import { useNotices } from '../notifications/useNotices';
import { isBadgeTab } from '../../lib/newBadges';

/** What More holds, with how much each page wants you: the figure is the page's own list (Finances' Do next, the councils
 *  waiting for an answer, what has stopped working in Keel on Data health), so tapping it always finds what was counted. */
export function useMoreItems(): MenuItem[] {
  const { pathname } = useLocation();
  const tasks = useFinanceTasks();
  const councils = useCouncilsWaiting();
  const [news, setNews] = useState(hasNews);
  useEffect(() => {
    const read = () => setNews(hasNews());
    window.addEventListener(NEWS_SEEN, read);
    return () => window.removeEventListener(NEWS_SEEN, read);
  }, []);
  const wrong = useKeelWrong();
  const late = tasks.filter((t) => t.late).length;
  const counts: Record<string, Count | undefined> = {
    '/finances': { count: tasks.length, late: late > 0, what: late ? `to do, ${late} late` : 'to do' },
    '/councils': { count: councils, what: councils === 1 ? 'council waiting for you' : 'councils waiting for you' },
    '/data-health': { count: wrong, late: true, what: wrong === 1 ? 'thing in Keel has stopped working' : 'things in Keel have stopped working' },
  };
  const { fresh } = useNotices();
  const here = placeAt(pathname)?.to;
  return MORE.map((p) => ({ key: p.to, to: p.to, label: p.label, icon: p.icon, on: here === p.to, badge: counts[p.to], fresh: isBadgeTab(p.to) ? fresh[p.to] : undefined, note: p.to === '/whats-new' && news ? 'New' : undefined }));
}
