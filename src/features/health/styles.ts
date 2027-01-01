import { createContext } from 'react';
import { useToast } from '../../components/ui';
import type { HealthGroup } from '../../lib/dataHealth';
import { IS_KEEL_WORKING } from '../../lib/names';

/** What a group is called on the page; the name in old links stays the same. */
export const groupWords = (g: HealthGroup) => (g === 'Keel itself' ? IS_KEEL_WORKING : g);

/** true while one record is being put right at a time: its button is then the one filled button on the page */
export const OneAtATime = createContext(false);

export const small = 'min-h-0 px-3 py-1.5 text-[13px]';
export const box = 'h-10 min-w-0 max-w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)] pointer-coarse:h-11';

/** What to say when a save works, and the reason when it does not. */
export function useSaid() {
  const { toast } = useToast();
  return (words: string, then?: () => void) => ({ onSuccess: () => { toast(words, 'success'); then?.(); }, onError: (e: unknown) => toast((e as Error).message, 'danger') });
}
