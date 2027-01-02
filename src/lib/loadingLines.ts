// Whether the flow lines are drawn on a loading screen (ui/FlowLines.tsx). It is often there before the person's own setting has
// loaded, so it goes by what that was last time on this device: never with Movement on Small or Off, or with Reduce Motion on.
// On its own, as the sign-in page and Keel opening use it and their first download stays small.
import type { Movement } from './moments';

const KEPT_AS = 'keel-movement';
export function keepMovement(m: Movement) {
  try { if (localStorage.getItem(KEPT_AS) !== m) localStorage.setItem(KEPT_AS, m); } catch { /* fine */ }
}
export function linesWhileLoading(): boolean {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  try { const m = localStorage.getItem(KEPT_AS); return m !== 'small' && m !== 'off'; } catch { return true; }
}
