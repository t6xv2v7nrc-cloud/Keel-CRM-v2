import { useToast } from '../../components/ui';

export const small = 'min-h-0 px-3 py-1.5 text-[13px]';
export const box = 'h-10 min-w-0 max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)] pointer-coarse:h-11';

/** What to say when a save works, and the reason when it does not. */
export function useSaid() {
  const { toast } = useToast();
  return (words: string, then?: () => void) => ({ onSuccess: () => { toast(words, 'success'); then?.(); }, onError: (e: unknown) => toast((e as Error).message, 'danger') });
}
