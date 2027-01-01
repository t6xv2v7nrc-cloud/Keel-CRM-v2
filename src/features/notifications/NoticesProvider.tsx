// The one list of what needs someone, kept for the whole app: the bell and its pop-ups (Notifications.tsx) and the red
// badges on the tabs (newBadges.ts) read the same one, so they can never disagree.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useApplicants, useCalls, useClientTriage, useDeals, useOutlookMessages, usePeople, useReceivables, useTasks } from '../../lib/hooks';
import { tasksDueFor } from '../../lib/tasks';
import { callQueue, lastCallMap } from '../../lib/calls';
import { noticesFor, unreadOf } from '../../lib/notifications';
import type { Notice } from '../../lib/notifications';
import { paidByOthers, seesFinances } from '../../lib/moneyIn';
import { BADGE_TABS, newCounts, newTotal, NO_NEW, tabOpen, thingsUnder } from '../../lib/newBadges';
import type { Activity, Receivable } from '../../lib/types';
import { useAccess } from '../auth/session';
import { useKeelParts } from '../money/useFinanceTasks';
import { playsNow } from '../../lib/momentNow';
import type { InboxItem } from '../bin/useInbox';
import { iconNumber } from '../../lib/appIcon';
import { NoticesContext } from './useNotices';

// kept on this device, per person: what was read in the bell, and what was there when each tab was last open
type Kept = 'read' | 'tabs';
const keptKey = (what: Kept, uid: string | null) => `keel.notices.${what}.${uid ?? 'me'}`;
function load(what: Kept, uid: string | null): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(keptKey(what, uid)) ?? '[]') as string[]); } catch { return new Set(); }
}
function save(what: Kept, uid: string | null, ids: Set<string>, stillThere: Set<string>) {
  // only what still shows is kept, so the list never grows
  try { localStorage.setItem(keptKey(what, uid), JSON.stringify([...ids].filter((id) => stillThere.has(id)))); } catch { /* fine */ }
}

/** Everything the bell needs, refreshed every minute while Keel is open. */
function useEverything(): { notices: Notice[]; loaded: boolean } {
  const { data: applicants = [], isSuccess: haveClients } = useApplicants();
  const { deals } = useDeals();
  const { receivables } = useReceivables();
  const { pending } = useOutlookMessages();
  const { calls } = useCalls();
  const { door } = useAccess();
  const { meId, members } = usePeople();
  const inbox = useQuery({
    queryKey: ['inbox'], refetchInterval: 60_000,
    queryFn: async (): Promise<InboxItem[]> => {
      const { data, error } = await supabase.from('inbox_items').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as InboxItem[];
    },
  });
  const emails = useQuery({
    queryKey: ['activities', 'emails'], refetchInterval: 120_000,
    queryFn: async (): Promise<Activity[]> => {
      const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
      const { data, error } = await supabase.from('activities').select('*').eq('kind', 'email').gte('created_at', since).order('created_at', { ascending: false }).limit(30);
      if (error) return [];
      return data as Activity[];
    },
  });
  // what someone else marked paid in the last day, with the payments as they are now (moneyIn.ts)
  const moneySeen = seesFinances(door?.access);
  const moneyIn = useQuery({
    queryKey: ['activities', 'money-in', meId], refetchInterval: 120_000, enabled: moneySeen && !!meId,
    queryFn: async (): Promise<{ lines: Activity[]; receivables: Receivable[] }> => {
      const since = new Date(Date.now() - 86_400_000).toISOString();
      const lines = await supabase.from('activities').select('*').eq('kind', 'money').gte('created_at', since).order('created_at', { ascending: false }).limit(100);
      const theirs = lines.error ? [] : (lines.data as Activity[]).filter((l) => l.actor && l.actor !== meId && l.body.endsWith(' paid'));
      if (!theirs.length) return { lines: [], receivables: [] };
      const paid = await supabase.from('receivables').select('*').eq('status', 'paid').in('applicant_id', [...new Set(theirs.map((l) => l.entity_id))]);
      return { lines: theirs, receivables: paid.error ? [] : (paid.data as Receivable[]).map((r) => ({ ...r, amount: r.amount == null ? null : Number(r.amount) })) };
    },
  });
  const { partOf } = useKeelParts();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const stepsDue = useMemo(() => callQueue(applicants, lastCallMap(calls)).filter((q) => q.state.kind === 'due').length, [applicants, calls]);
  const { rows: triage } = useClientTriage();
  const { tasks } = useTasks();
  const reading = useIsFetching({ predicate: (q) => q.state.data === undefined });
  const [loaded, setLoaded] = useState(false);
  if (!loaded && reading === 0 && haveClients && inbox.isFetched && emails.isFetched) setLoaded(true);
  const paid = useMemo(() => (moneySeen && moneyIn.data ? paidByOthers({
    ...moneyIn.data, meId, keelPart: (r) => partOf(r).keel, nameOf: (id) => members.find((m) => m.id === id)?.display_name ?? null, now,
  }) : []), [moneySeen, moneyIn.data, meId, partOf, members, now]);
  const notices = useMemo(() => noticesFor({
    applicants, deals, receivables, inbox: inbox.data ?? [], officerEmails: pending, emails: emails.data ?? [], stepsDue, triage, tasksDue: tasksDueFor(tasks, meId, now), paid, now,
  }), [applicants, deals, receivables, inbox.data, pending, emails.data, stepsDue, triage, tasks, meId, paid, now]);
  return { notices, loaded };
}

/** Whether Keel is on the screen, not behind another app or tab. */
function useOnScreen(): boolean {
  const [on, setOn] = useState(() => document.visibilityState !== 'hidden');
  useEffect(() => {
    const read = () => setOn(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, []);
  return on;
}

export function NoticesProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { meId } = usePeople();
  const { notices, loaded } = useEverything();
  const onScreen = useOnScreen();

  // a moment after everything has been read, what turns up is news
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!loaded || settled) return;
    const t = setTimeout(() => setSettled(true), 1500);
    return () => clearTimeout(t);
  }, [loaded, settled]);

  const [read, setRead] = useState(() => load('read', meId));
  const [seen, setSeen] = useState(() => load('tabs', meId));
  const [who, setWho] = useState(meId);
  if (who !== meId) { setWho(meId); setRead(load('read', meId)); setSeen(load('tabs', meId)); }
  const unread = useMemo(() => unreadOf(notices, read), [notices, read]);

  // opening a tab clears its badge, and so does anything that arrives while it is being looked at
  const looking = onScreen ? tabOpen(pathname) : null;
  const here = loaded && looking ? thingsUnder(notices, looking) : [];
  if (here.some((k) => !seen.has(k))) setSeen(new Set([...seen, ...here]));
  useEffect(() => { if (loaded) save('tabs', meId, seen, new Set(notices.flatMap((n) => n.of))); }, [loaded, meId, seen, notices]);
  const markRead = useCallback((ids: string[]) => {
    setRead((was) => { const next = new Set([...was, ...ids]); save('read', meId, next, new Set(notices.map((n) => n.id))); return next; });
    // read in the bell is not new on the tab either
    setSeen((was) => new Set([...was, ...notices.filter((n) => ids.includes(n.id)).flatMap((n) => n.of)]));
  }, [meId, notices]);

  const fresh = useMemo(() => (loaded ? newCounts(notices, read, seen, looking) : NO_NEW), [loaded, notices, read, seen, looking]);
  // the same total on Keel's icon: again each minute, and each time Keel is looked at, as notifications add to it meanwhile
  useEffect(() => { if (loaded) iconNumber(newTotal(fresh)); }, [loaded, fresh, onScreen]);
  // a badge pops when its number goes up while Keel is open, never for what was there when it opened
  const [pops, setPops] = useState(NO_NEW);
  const last = useRef(fresh);
  useEffect(() => {
    const up = BADGE_TABS.filter((t) => fresh[t] > last.current[t]);
    last.current = fresh;
    if (settled && up.length && playsNow('badge')) setPops((was) => ({ ...was, ...Object.fromEntries(up.map((t) => [t, was[t] + 1])) }));
  }, [fresh, settled]);

  const value = useMemo(() => ({ notices, unread, read, markRead, settled, fresh, pops }), [notices, unread, read, markRead, settled, fresh, pops]);
  return <NoticesContext.Provider value={value}>{children}</NoticesContext.Provider>;
}
