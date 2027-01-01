import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Drawing, Icon } from '../../components/ui';
import type { IconName } from '../../components/ui';
import type { Notice, NoticeKind } from '../../lib/notifications';
import { timeAgo } from '../../lib/format';
import { useMoment } from '../../lib/momentNow';
import type { Moment } from '../../lib/moments';
import { useNotices } from './useNotices';

const ICON: Record<NoticeKind, IconName> = {
  bin: 'inbox', reply: 'mail', outcome: 'mail', record: 'clock', viewing: 'calendar', steps: 'flag', overdue: 'pound',
  officer_email: 'mail', email: 'chat', ice: 'clock', hot: 'bolt', task: 'check', paid: 'pound',
};

/** What is drawn in its pop-up, once (moments.ts): someone new in the Bin, or an officer writing back. */
const DRAWN: Partial<Record<NoticeKind, Moment>> = { bin: 'client', email: 'reply', officer_email: 'reply' };

/** The bell in the top bar: how many things need you, and the list. New ones pop up briefly while you work. */
export function Notifications() {
  const navigate = useNavigate();
  const { notices, unread, read, settled, markRead } = useNotices();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // the bell rings and the count bumps when something new arrives
  const [ring, setRing] = useState(0);
  const lastCount = useRef(unread.length);
  useEffect(() => { if (unread.length > lastCount.current) setRing((r) => r + 1); lastCount.current = unread.length; }, [unread.length]);

  // pop-ups: only for what turns up while Keel is open, not what was there when it opened
  const seen = useRef<Set<string> | null>(null);
  const [pops, setPops] = useState<Notice[]>([]);
  useEffect(() => {
    if (!settled) return;
    if (seen.current === null) { seen.current = new Set(notices.flatMap((n) => n.of)); return; }
    // by what each line stands for: taking one thing off a list is not news
    const fresh = notices.filter((n) => !read.has(n.id) && n.of.some((k) => !seen.current!.has(k)));
    fresh.forEach((n) => n.of.forEach((k) => seen.current!.add(k)));
    if (fresh.length) setPops((p) => [...p.filter((x) => !fresh.some((n) => n.id === x.id)), ...fresh].slice(-2));
  }, [notices, read, settled]);
  const dropPop = useCallback((id: string) => setPops((p) => p.filter((x) => x.id !== id)), []);

  const go = (n: Notice) => { markRead([n.id]); setOpen(false); setPops((p) => p.filter((x) => x.id !== n.id)); navigate(n.href); };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={unread.length ? `Notifications: ${unread.length} new` : 'Notifications'} title="Notifications"
        className={`relative grid h-11 w-11 place-items-center transition-colors hover:text-[var(--action)] ${open ? 'text-[var(--action)]' : 'text-[var(--text)]'}`}>
        <span key={`ring-${ring}`} className={ring ? 'keel-ring' : ''}><Icon name="bell" size={20} /></span>
        {unread.length > 0 && (
          <span key={`n-${unread.length}`} className="keel-bump absolute left-[27px] top-[5px] text-[12px] font-semibold leading-none tabular-nums text-[var(--text)]">
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications"
          className="keel-pop fixed left-2 right-2 top-14 z-[900] flex max-h-[min(70vh,560px)] flex-col overflow-hidden keel-float rounded-xl sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-[380px]">
          <div className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3">
            <span className="text-[15px] font-semibold text-[var(--text)]">Notifications</span>
            {unread.length > 0 && <span className="rounded bg-[var(--soft)] px-2 py-0.5 text-[12px] font-semibold text-[var(--text)]">{unread.length} new</span>}
            {unread.length > 0 && (
              <button type="button" onClick={() => markRead(unread.map((n) => n.id))} className="ml-auto text-[13px] text-[var(--action)] hover:underline">Mark all as read</button>
            )}
          </div>
          {notices.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <Icon name="check" size={24} strokeWidth={2.2} className="text-[var(--quiet)]" />
              <span className="text-[15px] font-semibold text-[var(--text)]">No notifications</span>
              <span className="text-[13px] text-[var(--quiet)]">Replies due, viewings coming up and new things in the Bin show here.</span>
            </div>
          ) : (
            <ul className="keel-stagger m-0 flex list-none flex-col overflow-y-auto p-1.5">
              {notices.map((n) => {
                const isNew = !read.has(n.id);
                return (
                  <li key={n.id}>
                    <button type="button" onClick={() => go(n)}
                      className={`flex w-full items-start gap-3 rounded-lg px-2.5 py-2.5 text-left hover:bg-[var(--soft)] ${isNew ? '' : 'opacity-70'}`}>
                      <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded ${n.urgent ? 'text-[var(--late)]' : 'bg-[var(--soft)] text-[var(--quiet)]'}`}>
                        <Icon name={ICON[n.kind]} size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[14px] leading-snug text-[var(--text)] ${isNew ? 'font-semibold' : 'font-medium'}`}>{n.title}</span>
                        {n.detail && <span className="mt-0.5 block text-[13px] leading-snug text-[var(--quiet)] [overflow-wrap:anywhere]">{n.detail}</span>}
                        <span className="mt-0.5 block text-[12px] text-[var(--quiet)]">{n.urgent ? 'Needs you soon, ' : ''}{timeAgo(n.at)}</span>
                      </span>
                      {isNew && <span aria-label="New" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[var(--action)]" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="border-t border-[var(--line)] px-4 py-2.5 text-[12px] text-[var(--quiet)]">
            Want these on your phone when Keel is closed? <button type="button" onClick={() => { setOpen(false); navigate('/settings#notifications'); }} className="text-[var(--action)] hover:underline">Turn on notifications</button>
          </div>
        </div>
      )}

      {/* new while you work: a card slides in at the top right for a few seconds */}
      {pops.length > 0 && !open && (
        <div aria-live="polite" className="pointer-events-none fixed right-3 top-16 z-[950] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2">
          {pops.map((n) => <Pop key={n.id} notice={n} onOpen={() => go(n)} onGone={dropPop} />)}
        </div>
      )}
    </div>
  );
}

/** One pop-up, gone by itself after five seconds (each on its own clock, so several never queue up). */
function Pop({ notice: n, onOpen, onGone }: { notice: Notice; onOpen: () => void; onGone: (id: string) => void }) {
  useEffect(() => { const t = setTimeout(() => onGone(n.id), 5000); return () => clearTimeout(t); }, [n.id, onGone]);
  const draw = DRAWN[n.kind] ?? null, how = useMoment(draw);
  return (
    <div className="pointer-events-auto flex items-start gap-3 keel-float rounded-xl p-3"
      style={{ animation: 'keel-slide-in var(--dur-slow) var(--ease-spring) both' }}>
      {draw && how ? <Drawing moment={draw} how={how} className="-my-1 w-[96px]" /> : (
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded ${n.urgent ? 'text-[var(--late)]' : 'bg-[var(--soft)] text-[var(--text)]'}`}>
          <Icon name={ICON[n.kind]} size={15} />
        </span>
      )}
      <button type="button" onClick={onOpen} className={`min-w-0 flex-1 text-left ${draw && how ? 'self-center' : ''}`}>
        <span className="block text-[14px] font-semibold leading-snug text-[var(--text)]">{n.title}</span>
        {n.detail && <span className="mt-0.5 block truncate text-[13px] text-[var(--quiet)]">{n.detail}</span>}
      </button>
      <button type="button" onClick={() => onGone(n.id)} aria-label="Close"
        className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[var(--quiet)] hover:bg-[var(--soft)]"><Icon name="x" size={14} /></button>
    </div>
  );
}
