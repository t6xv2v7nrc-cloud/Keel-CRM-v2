import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useMoment } from '../../lib/momentNow';
import type { Moment } from '../../lib/moments';
import { Drawing } from './Drawing';
import { Icon } from './Icon';

interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'danger';
  leaving?: boolean;
  /** a pen moment drawn on it, once (moments.ts) */
  draw?: Moment;
  /** asked for with Show me: drawn whatever the setting */
  shown?: boolean;
}

interface ToastContextValue {
  toast: (message: string, tone?: Toast['tone'], more?: Pick<Toast, 'draw' | 'shown'>) => void;
}

const ToastContext = createContext<ToastContextValue>({ toast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

const STAY_MS = 4000;
const LEAVE_MS = 200;
/** one with a drawing on it stays until the drawing has been seen */
const DRAWN_MS = 5500;
const TONE = {
  success: { icon: 'check', fg: 'var(--good)', mark: 'var(--good)', markFg: 'var(--page)' },
  danger: { icon: 'alert', fg: 'var(--danger)', mark: 'var(--danger)', markFg: 'var(--card)' },
  info: { icon: 'info', fg: 'var(--text)', mark: 'var(--track)', markFg: 'var(--text)' },
} as const;

/** Toasts rise in at the foot of the screen, say what happened with an icon, and slip away (a bar shows how long
 *  they stay; pointing at one keeps it). Announced via aria-live (§7.4 accessibility floor). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), LEAVE_MS);
  }, []);

  const toast = useCallback((message: string, tone: Toast['tone'] = 'info', more: Pick<Toast, 'draw' | 'shown'> = {}) => {
    const id = ++seq.current;
    // the same words again (a double tap): one toast, not two
    setToasts((t) => [...t.filter((x) => x.message !== message), { id, message, tone, ...more }].slice(-3));
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-[calc(var(--dock)+env(safe-area-inset-bottom)+16px)] left-1/2 z-[1000] flex w-[min(420px,92vw)] -translate-x-1/2 flex-col gap-2">
        {toasts.map((t) => <ToastCard key={t.id} toast={t} onGone={dismiss} />)}
      </div>
    </ToastContext.Provider>
  );
}

/** One toast: gone by itself after a few seconds, counted only while nobody is pointing at it. */
function ToastCard({ toast: t, onGone }: { toast: Toast; onGone: (id: number) => void }) {
  const stay = t.draw ? DRAWN_MS : t.tone === 'danger' ? STAY_MS + 2000 : STAY_MS;
  const left = useRef(stay);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || t.leaving) return;
    const from = Date.now();
    const timer = setTimeout(() => onGone(t.id), left.current);
    return () => { clearTimeout(timer); left.current = Math.max(800, left.current - (Date.now() - from)); };
  }, [held, t.id, t.leaving, onGone]);
  const k = TONE[t.tone];
  const how = useMoment(t.draw ?? null, t.shown), large = t.draw === 'moved' || t.draw === 'done';
  return (
    <div role={t.tone === 'danger' ? 'alert' : 'status'} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true); }} onPointerLeave={() => setHeld(false)}
      className={`pointer-events-auto relative flex gap-3 overflow-hidden keel-float rounded-lg py-3 pl-3 pr-2 text-[15px] ${how && large ? 'max-sm:flex-col max-sm:items-center max-sm:px-4 max-sm:pb-4' : 'items-start'}`}
      style={{ color: k.fg, animation: t.leaving ? `keel-toast-out ${LEAVE_MS}ms ease-in both` : 'keel-toast-in var(--dur-slow) var(--ease-spring) both' }}>
      {t.draw && how ? <Drawing moment={t.draw} how={how} className={large ? 'w-[170px]' : 'w-[104px]'} /> : (
        <span className="mt-px grid h-6 w-6 shrink-0 place-items-center rounded" style={{ background: k.mark, color: k.markFg }}>
          <Icon name={k.icon} size={14} strokeWidth={2.4} />
        </span>
      )}
      <span className={`min-w-0 flex-1 pt-0.5 [overflow-wrap:anywhere] ${how ? (large ? 'max-sm:text-center sm:self-center' : 'self-center') : ''}`}>{t.message}</span>
      <button type="button" onClick={() => onGone(t.id)} aria-label="Close this message"
        className={`grid h-7 w-7 shrink-0 place-items-center rounded-md text-[var(--quiet)] hover:bg-[var(--soft)] hover:text-[var(--text)] ${how && large ? 'max-sm:absolute max-sm:right-2 max-sm:top-2' : ''}`}>
        <Icon name="x" size={14} />
      </button>
      {/* how long it stays */}
      <span aria-hidden className="absolute bottom-0 left-0 h-[3px] w-full origin-left opacity-60"
        style={{ background: k.mark === 'var(--track)' ? 'var(--edge)' : k.mark, animation: `keel-countdown ${stay}ms linear both`, animationPlayState: held ? 'paused' : 'running' }} />
    </div>
  );
}
