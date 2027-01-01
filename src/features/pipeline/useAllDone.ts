// All done today (pen and flow, 1 January 2027): the last one in Do today has just been dealt with, so the boat sails in on the
// empty bucket. Once a day at most, never for a bucket that was empty when Keel opened, and never because someone was lost.
import { useCallback, useEffect, useState } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import type { Buckets } from '../../lib/buckets';
import { todayIso } from '../../lib/calls';
import { allDone, clearedWell } from '../../lib/moments';
import { useBoat } from '../../lib/momentNow';
import type { Applicant, Deal } from '../../lib/types';

const KEY = 'keel.allDone';
const drawnOn = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
/** who was in Do today when the Pipeline last had anyone there, kept while Keel is open: the last one is often dealt with on
 *  their own page */
let last: { ids: string[]; at: number } | null = null;

export function useAllDone(buckets: Buckets | null, applicants: Applicant[], deals: Deal[]) {
  // only once everything on the page has been read: part-read, someone can look due who is not
  const reading = useIsFetching({ predicate: (q) => q.state.data === undefined }) > 0;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (reading) return;
    const t = setTimeout(() => setReady(true), 600);
    return () => { clearTimeout(t); setReady(false); };
  }, [reading]);
  const [due, setDue] = useState(false);
  const today = buckets?.by.today;
  useEffect(() => {
    if (!ready || !today) return;
    if (today.length) { last = { ids: today.map((p) => p.applicant.id), at: Date.now() }; return; }
    if (!last) return;
    const was = last;
    last = null;
    // a moment after the bucket is seen to empty
    if (allDone(was.ids.length, 0, todayIso(), drawnOn()) && clearedWell(was.ids, was.at, applicants, deals)) setTimeout(() => setDue(true), 300);
  }, [ready, today, applicants, deals]);
  return useBoat(due && !today?.length, useCallback(() => { try { localStorage.setItem(KEY, todayIso()); } catch { /* fine */ } }, []));
}
