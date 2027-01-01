import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HELP } from '../../lib/help';
import type { HelpTopic } from '../../lib/help';
import { TIPS } from '../../lib/guide';
import type { TipId } from '../../lib/guide';
import { useHelpFor, useHelpHere } from '../../lib/helpHere';
import { Icon } from './Icon';

/** Help for one part of a page. It draws nothing where it stands: the page's one "?" (PageHelp) lists it while that part
 *  is on the screen. */
export function Help({ topic }: { topic: HelpTopic }) {
  useHelpFor(topic);
  return null;
}

const WIDTH = 380;

/** The page's one "?": one short tip first, then the page explained, then each part of it. A sheet that covers the page has
 *  its own. Opened only by a tap. */
export function PageHelp({ topic, tip, title, alone = false }: {
  topic?: HelpTopic; tip?: TipId; title?: string;
  /** a sheet's own "?": only its own topic, not the page's underneath */
  alone?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState<HelpTopic | null>(null);
  const [at, setAt] = useState<{ left: number; top: number; max: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const parts = useHelpHere().filter((t) => t !== topic);
  const rest = alone ? [] : parts;
  const entry = topic ? HELP[topic] : null;
  const heading = title ?? entry?.title ?? 'Help';

  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const width = Math.min(WIDTH, document.documentElement.clientWidth - 16);
    const left = Math.max(8, Math.min(r.right - width, document.documentElement.clientWidth - width - 8));
    setAt({ left, top: r.bottom + 6, max: window.innerHeight - r.bottom - 22 });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); button.current?.focus(); } };
    const onScroll = (e: Event) => { if (!panel.current?.contains(e.target as Node)) close(); };
    const wide = window.innerWidth;
    const onSize = () => { if (window.innerWidth !== wide) close(); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onSize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onSize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  if (!entry && !tip && !rest.length) return null;
  return (
    <>
      <button ref={button} type="button" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`Help: ${heading}`}
        onClick={() => { setMore(null); setOpen((o) => !o); }}
        className="-m-2 grid h-11 w-11 shrink-0 place-items-center print:hidden">
        <span className={`grid h-7 w-7 place-items-center rounded border text-[15px] font-semibold leading-none text-[var(--action)] ${open ? 'border-[var(--text)] bg-[var(--picked)]' : 'border-[var(--edge)]'}`}>?</span>
      </button>
      {open && createPortal(
        <div ref={panel} id={id} role="dialog" aria-label={`Help: ${heading}`}
          className="keel-float keel-rise fixed z-[960] w-[380px] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-lg px-4 pb-3 pt-3.5 text-left print:hidden"
          style={at ? { left: at.left, top: at.top, maxHeight: Math.max(220, at.max) } : { visibility: 'hidden' }}>
          <div className="flex items-start justify-between gap-3">
            <span className="text-[18px] font-semibold text-[var(--text)]" style={{ fontFamily: 'var(--font-display)' }}>{heading}</span>
            <button type="button" onClick={() => { setOpen(false); button.current?.focus(); }} aria-label="Close help" className="-mr-2 -mt-1.5 grid h-9 w-9 shrink-0 place-items-center text-[var(--action)]"><Icon name="x" size={19} /></button>
          </div>
          {tip && <p className="m-0 mt-1.5 text-[15px] font-semibold text-[var(--text)]">{TIPS[tip]}</p>}
          {entry && <Words body={entry.body} />}
          {rest.length > 0 && (
            <div className="mt-4">
              <div className="text-[14px] font-semibold text-[var(--text)]">On this page</div>
              <ul className="m-0 mt-1 list-none p-0">
                {rest.map((t) => (
                  <li key={t} className="border-t border-[var(--line)]">
                    <button type="button" aria-expanded={more === t} onClick={() => setMore(more === t ? null : t)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left text-[15px] font-medium text-[var(--action)]">
                      {HELP[t].title}<Icon name="chevronDown" size={16} className={`shrink-0 transition-transform ${more === t ? 'rotate-180' : ''}`} />
                    </button>
                    {more === t && <div className="pb-3"><Words body={HELP[t].body} /></div>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

const Words = ({ body }: { body: readonly string[] }) => (
  <div className="mt-2 flex flex-col gap-2 text-[14px] leading-relaxed text-[var(--quiet)]">{body.map((p, i) => <p key={i} className="m-0">{p}</p>)}</div>
);
