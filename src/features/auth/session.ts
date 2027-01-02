// The sign-in on this device: when Keel was last used here, signing out (which forgets Keel's copies on the device too)
// and who may do what. Signing out here leaves this person's other devices signed in.
import { createContext, useContext } from 'react';
import { supabase } from '../../lib/supabase';
import { iconNumber } from '../../lib/appIcon';
import { awayTooLong, forgetsOnSignOut } from '../../lib/security';
import type { Door } from '../../lib/security';

const ACTIVE = 'keel.lastActive.v1', HOURS = 'keel.signOutHours.v1', WHY = 'keel.signedOut';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window: nothing to remember */ } };

export const markActive = () => set(ACTIVE, String(Date.now()));
/** The team's limit, kept on the device so it holds before the settings have loaded. */
export const keepSignOutHours = (hours: number) => set(HOURS, String(hours));
export const signOutHours = () => Number(get(HOURS)) || 24;
export const awayHere = () => awayTooLong(Number(get(ACTIVE)) || null, Date.now(), signOutHours());

// arriving from a sign-in or invite link counts as being here
if (typeof window !== 'undefined' && /access_token=|join=/.test(window.location.hash)) markActive();

/** Sign out on this device and forget what Keel kept on it, Outlook's sign-in included. Then start afresh, so nothing
 *  stays in memory either. */
export async function leaveKeel(why: 'asked' | 'away') {
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* no signal: the device forgets it below all the same */ }
  try {
    for (const k of Object.keys(localStorage)) if (forgetsOnSignOut(k)) localStorage.removeItem(k);
    iconNumber(0);
    sessionStorage.clear();
    if (why === 'away') sessionStorage.setItem(WHY, String(signOutHours()));
  } catch { /* storage not allowed: nothing was kept */ }
  if (why === 'away') window.location.reload(); else window.location.replace('/');
}

/** The hours, when the last sign-out was Keel's own doing (said once on the sign-in page). */
export const signedOutAfter = (): number | null => { try { return Number(sessionStorage.getItem(WHY)) || null; } catch { return null; } };

/** What the signed-in person may do: null when Keel could not ask (the database still decides what they see). */
export const AccessContext = createContext<Door | null>(null);
export const useAccess = () => {
  const d = useContext(AccessContext);
  return { door: d, lookOnly: d?.access === 'viewer', homesOnly: d?.access === 'limited' };
};
