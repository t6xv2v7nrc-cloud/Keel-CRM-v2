// Money in: something was marked paid. The whole screen for about two seconds, a banknote, a green ring and a tick over the flow
// lines, and Keel's part in words. Any tap closes it. It sits under the toasts, so an error or an undo is never hidden.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Drawing } from '../../components/ui';
import { poundsAsGiven } from '../../lib/format';
import { closeMoney, useMoneyIn } from '../../lib/momentNow';
import { linesOverAll } from './flowPlay';

const STAYS = 2100;

export function MoneyInScreen() {
  const now = useMoneyIn();
  const id = now?.id ?? null, drawn = now?.how === 'drawn', total = now?.total ?? null;
  // the clock starts again when another payment joins it, so its total can be read
  useEffect(() => {
    if (id === null) return;
    const t = setTimeout(closeMoney, STAYS);
    return () => clearTimeout(t);
  }, [id, total]);
  useEffect(() => (id !== null && drawn ? linesOverAll() : undefined), [id, drawn]);
  useEffect(() => {
    if (id === null) return;
    const key = (e: KeyboardEvent) => { if (['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); closeMoney(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [id]);
  if (!now) return null;
  return createPortal(
    <>
      <div className="fixed inset-0 z-[960] bg-[var(--page)]" />
      <div role="status" onClick={closeMoney} className="fixed inset-0 z-[962] flex cursor-pointer flex-col items-center justify-center gap-4 text-center">
        <Drawing key={now.id} moment="paid" how={now.how} className="w-[min(300px,76vw)]" />
        <span className="text-[24px] font-semibold tabular-nums text-[var(--text)]">{total ? `Paid, ${poundsAsGiven(total)}` : 'Paid'}</span>
      </div>
    </>,
    document.body,
  );
}
