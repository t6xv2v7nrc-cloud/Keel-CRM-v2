import { useLhaDatabase, useMachineTicks } from '../../lib/hooks';
import { keelFacts } from '../../lib/dataHealth';
import { useInbox } from '../bin/useInbox';

/** How many things have gone wrong in Keel itself (the rates, the website, the automatic checks): the count Data health
 *  carries on More. Not the hundreds of missing answers, which would keep More at 99+ for good. 0 until all three are read. */
export function useKeelWrong(): number {
  const inbox = useInbox(), ticks = useMachineTicks(), lha = useLhaDatabase();
  if (!inbox.data || !ticks.loaded || lha.loading) return 0;
  return keelFacts({ inbox: inbox.data, lastTick: ticks.last?.ran_at ?? null }).filter((f) => f.wrong).length;
}
