// One page at a time, and for under half a second two (pen and flow, 1 January 2027): when a tab is tapped the page being left
// stays where it was, under the new one, which spreads out from the tab with the flow lines along its edge (lib/flow.ts). Any
// other way of arriving (a client, a filter, back, a notification) keeps the small ease it always had.
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { askedFor, holdPages, play } from './flowPlay';

/** One page. While it is being left it is not worked out again, whatever changes: it is only there to be covered. */
const Screen = memo(function Screen({ location, screens }: { location: Location; screens: (l: Location) => ReactNode; fixed: boolean }) {
  return <>{screens(location)}</>;
}, (was, is) => is.fixed || (was.location === is.location && was.screens === is.screens));

interface View { now: Location; leaving: Location | null; /** it came in with the lines, so it does not fade in as well */ flowed: boolean }

export function Pages({ screens }: { screens: (l: Location) => ReactNode }) {
  const location = useLocation();
  const [view, setView] = useState<View>({ now: location, leaving: null, flowed: false });
  if (view.now !== location) {
    const moved = view.now.pathname !== location.pathname, flowed = moved && !!askedFor(location.pathname);
    setView(moved ? { now: location, leaving: flowed ? view.now : null, flowed } : { ...view, now: location });
  }
  const page = useRef<HTMLDivElement>(null), old = useRef<HTMLDivElement>(null), lines = useRef<HTMLCanvasElement>(null);
  const over = useCallback(() => setView((v) => (v.leaving ? { ...v, leaving: null } : v)), []);
  useLayoutEffect(() => holdPages(() => page.current), []);
  const { leaving } = view;
  useLayoutEffect(() => {
    if (!leaving) return;
    return play({ page: page.current, old: old.current, canvas: lines.current, to: view.now.pathname, over });
  }, [leaving, view.now.pathname, over]);

  return (
    <>
      <div key={view.now.pathname} ref={page} className={view.flowed ? 'keel-page is-flowed' : 'keel-page'}>
        <Screen location={view.now} screens={screens} fixed={false} />
      </div>
      {leaving && (
        <div key={leaving.pathname} ref={old} aria-hidden className="keel-page is-flowed">
          <Screen location={leaving} screens={screens} fixed />
        </div>
      )}
      <canvas ref={lines} aria-hidden hidden className="keel-flow" />
    </>
  );
}
