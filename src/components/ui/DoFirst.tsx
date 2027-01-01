import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { PenBox, PenRing, PenRule } from './Pen';

/** The one thing to do on a page, in a box ruled in blue pen: what is late is ringed in red. It holds the page's one filled
 *  button. */
export function DoFirst({ ring, label, title, late, children, actions, plain = false, className = '' }: {
  /** "8 late", ringed in red */
  ring?: string;
  /** a few quiet words over the title: "Fix this first" */
  label?: string;
  title: ReactNode;
  /** when it was due, in red words that say so */
  late?: ReactNode;
  /** why, in a line */
  children?: ReactNode;
  actions?: ReactNode;
  /** nothing is waiting: the same words with no box round them, as there is nothing to pull the eye to */
  plain?: boolean;
  className?: string;
}) {
  return (
    <section aria-label={plain ? 'Where they are' : label ?? 'Do this first'} className={`relative flex flex-col gap-2 ${plain ? '' : 'px-4 pb-4 pt-5 sm:px-7 sm:pb-6 sm:pt-6'} ${className}`}>
      {!plain && <PenBox />}
      {label && <p className="relative m-0 -mb-1 text-[14.5px] text-[var(--quiet)]">{label}</p>}
      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2.5 text-[23px] font-semibold leading-[1.2] text-[var(--text)] lg:text-[28px]" style={{ fontFamily: 'var(--font-display)' }}>
        {ring && <PenRing><span className="font-bold">{ring}</span></PenRing>}
        <h2 className="m-0 min-w-0 text-[1em] font-semibold leading-[1.2] [overflow-wrap:anywhere]">{title}</h2>
      </div>
      {late && <p className="keel-late m-0 text-[15px]">{late}</p>}
      {children && <div className="relative text-[15.5px] leading-snug text-[var(--text)] lg:text-[17px]">{children}</div>}
      {actions && <div className="relative mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 [&>.keel-main]:w-full sm:[&>.keel-main]:w-auto">{actions}</div>}
    </section>
  );
}

/** The one button and More next to it: side by side on a phone as well, where they share the width of the box. */
export const Beside = ({ children }: { children: ReactNode }) => (
  <div className="flex w-full flex-wrap items-stretch gap-2.5 sm:w-auto sm:gap-3 [&>.keel-main]:flex-[1_1_180px] sm:[&>.keel-main]:flex-none">{children}</div>
);

/** The size of the one filled button in that box. */
export const MAIN_BUTTON = 'keel-main inline-flex min-h-[50px] items-center justify-center gap-2 rounded-md bg-[var(--action)] px-5 text-[16px] font-semibold text-[var(--on-action)] hover:bg-[var(--action-hover)]';
/** A link or button in blue words, tall enough for a thumb. */
export const WORD_LINK = 'inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-semibold text-[var(--action)] hover:underline';

/** A heading over a list, ruled in pen under it: the rows below touch, each with its own thin line. */
export function Ruled({ title, side, children, className = '', list = true }: {
  title?: ReactNode; side?: ReactNode; children: ReactNode; className?: string;
  /** false when what is under it is not rows */
  list?: boolean;
}) {
  return (
    <section className={`keel-section @container flex min-w-0 flex-col ${className}`}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-2">
          <h2 className="m-0 text-[20px] font-semibold leading-tight text-[var(--text)]">{title}</h2>
          {side}
        </div>
      )}
      <PenRule />
      <div className={list ? 'keel-rows' : ''}>{children}</div>
    </section>
  );
}

/** A figure that is also a way in: the number, then where pressing it goes, in blue with an arrow. */
export function FigureLink({ value, label, hint, late, beside }: { value: ReactNode; label: ReactNode; hint?: ReactNode; late?: ReactNode; beside?: ReactNode }) {
  return (
    <span className="group flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-3 text-[26px] font-bold leading-none tabular-nums text-[var(--text)] lg:text-[28px]" style={{ fontFamily: 'var(--font-display)' }}>{value}{beside}</span>
      <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold leading-snug text-[var(--action)] group-hover:underline">{label}<Icon name="arrowRight" size={17} className="shrink-0" /></span>
      {(late || hint) && <span className="text-[14px] leading-snug text-[var(--quiet)]">{late && <span className="keel-late">{late}</span>}{late && hint ? ', ' : ''}{hint}</span>}
    </span>
  );
}
