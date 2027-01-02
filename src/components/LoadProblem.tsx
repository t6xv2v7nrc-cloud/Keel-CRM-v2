import { useCallback, useState, useSyncExternalStore } from 'react';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
import type { Query } from '@tanstack/react-query';
import { isLoadProblem, whatIsMissing } from '../lib/loadProblem';
import { Button, Icon } from './ui';

/** Asked for by something on screen, and nothing came: it failed twice, or there is no signal to ask with. */
const failed = (q: Query) => (q.state.status === 'error' || q.state.fetchStatus === 'paused') && q.state.data === undefined && q.isActive() && isLoadProblem(q.queryKey);

/** Over every page: what did not load, said once in plain words, with a way to try again. Without it a page that could not
 *  be read would look like a page with nothing on it. What was read before and only failed to refresh stays as it was. */
export function LoadProblem() {
  const qc = useQueryClient();
  const cache = qc.getQueryCache();
  const missing = useSyncExternalStore(
    useCallback((changed: () => void) => cache.subscribe(notifyManager.batchCalls(changed)), [cache]),
    () => [...new Set(cache.findAll({ predicate: failed }).map((q) => String(q.queryKey[0])))].sort().join('|'));
  // what it said stays while it tries again, so nothing jumps
  const [trying, setTrying] = useState<string | null>(null);
  const keys = missing || trying;
  if (!keys) return null;
  const again = async () => {
    setTrying(keys);
    await qc.refetchQueries({ predicate: failed });
    setTrying(null);
  };
  const what = whatIsMissing(keys.split('|'));
  return (
    <div className="keel-wide keel-load-problem print:hidden">
      <div role="alert" className="keel-note flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
        <span className="flex min-w-0 flex-1 basis-[260px] gap-2.5">
          <Icon name="alert" size={20} className="keel-mark mt-0.5" />
          <span><strong className="font-semibold">Keel could not load {what}.</strong> This page may look emptier than it is, and its numbers may be wrong.
            {keys.split('|').includes('settings') && ' The standard rules apply, and settings cannot be saved, until yours load.'} Nothing has been lost.</span>
        </span>
        <Button busy={trying !== null} disabled={trying !== null} onClick={() => void again()}>{trying !== null ? 'Trying…' : 'Try again'}</Button>
      </div>
    </div>
  );
}
