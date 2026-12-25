// Signing in safely (December 2026): signed out after a while with nobody there, what is forgotten from the device then,
// and what the database says about the person at the door (0047, keel_door). The rules themselves live in the database:
// everything here only decides what to show.

/** The choices in Settings, Security. */
export const SIGN_OUT_CHOICES: Array<[number, string]> = [
  [1, '1 hour'], [4, '4 hours'], [8, '8 hours'], [12, '12 hours'], [24, '1 day'], [72, '3 days'], [168, '1 week'],
];
export const signOutWords = (hours: number) => SIGN_OUT_CHOICES.find(([h]) => h === hours)?.[1] ?? `${hours} hours`;

const HOUR = 3_600_000;

/** Whether nobody has used Keel here for longer than the team allows. Never seen on this device: not away. */
export function awayTooLong(lastActive: number | null, now: number, hours: number): boolean {
  if (!lastActive || !Number.isFinite(lastActive) || !(hours > 0)) return false;
  return now - lastActive > hours * HOUR;
}

/** Kept on the device after signing out: how it looks, and choices that name nobody. Lists still waiting to be saved
 *  to the account stay too, or they would be lost. */
const KEPT = ['keel-theme', 'keel-glass', 'keel-properties-', 'keel-map-', 'keel.folded', 'keel.unfolded', 'keel.guide', 'keel.tips', 'keel.whatsnew',
  'keel.notDuplicates', 'keel.noteChannel', 'keel.claudeRead', 'keel.properties.v1', 'keel.signOutHours'];
/** Whether a thing kept on the device goes when someone signs out: Keel's own copies and the Outlook sign-in. */
export const forgetsOnSignOut = (key: string): boolean =>
  (/^keel/.test(key) && !KEPT.some((k) => key.startsWith(k))) || /^(msal|sb-)/.test(key) || /login\.(microsoftonline\.com|windows\.net)/.test(key);

/** What someone on the team may open, besides the owner: homes only (limited, how everyone starts, 0050), everything
 *  without changing it (viewer), or everything (member). */
export type Access = 'limited' | 'viewer' | 'member';
export const ACCESS_WORDS: Record<Access | 'owner', string> = { owner: 'Owner', limited: 'Homes only', viewer: 'Sees everything', member: 'Sees and changes everything' };
/** Clients and figures come with this level: the owner is asked first. */
export const opensClients = (a: Access) => a !== 'limited';

/** What the database says about the signed-in person. */
export interface Door { team: boolean; allowed: boolean; access: Access | 'owner' | null; has_code: boolean; code_required: boolean }
export type DoorStep = 'in' | 'not_on_team' | 'code' | 'set_up_code';
/** What to show: Keel, "not on the team", the code from their phone, or setting one up first. No answer (before 0047 is
 *  run, or no signal) lets them through to the database, which decides for itself. */
export function doorStep(d: Door | null): DoorStep {
  if (!d || d.allowed) return 'in';
  if (!d.team) return 'not_on_team';
  return d.has_code ? 'code' : 'set_up_code';
}

/** The six figures of a sign-in code, however they were typed; null until there are six. */
export const readCode = (typed: string): string | null => {
  const d = typed.replace(/\D/g, '');
  return d.length === 6 ? d : null;
};

/** What is wrong with a new password, or null. Long beats clever. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return 'Use at least 10 characters. Three or four words together work well.';
  if (/^(.)\1+$/.test(pw) || /^(0?1234567890?|password\d*|qwertyuiop)$/i.test(pw)) return 'That one is easy to guess. Try three or four words together.';
  return null;
}

/** Someone who may look at Keel but not change it. The database refuses their changes; this says so in plain words. */
export const LOOK_ONLY = 'You can look at everything here, but not change it. Ask the owner if you need to.';
/** Whether a request to Supabase would change something a viewer may not: their own settings, name and notifications
 *  are theirs, and reading (including the matching functions) is fine. */
export function isWrite(url: string, method: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
  const table = url.match(/\/rest\/v1\/([a-z_]+)/)?.[1];
  if (table) return table !== 'rpc' && !['settings', 'profiles', 'push_subscriptions'].includes(table);
  return /\/storage\/v1\/object\/(?!sign\/|list\/)/.test(url);
}
