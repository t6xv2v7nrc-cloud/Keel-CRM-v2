// What did not load, in words. Every page reads from the same few tables, so one message over the page says which of them
// did not come (components/LoadProblem.tsx), and no page shows an empty list as if there were nothing in it.
// Pure: no React, no Supabase.

/** What each thing Keel reads is called on screen, by the first part of its query key. */
const WORDS: Record<string, string> = {
  applicants: 'clients', properties: 'homes', deals: 'homes sent and viewings', inbox: 'the Bin', activities: 'notes and timelines',
  tasks: 'tasks', providers: 'providers', requests: 'messages to providers', receivables: 'fees', placements: 'placements',
  officers: 'officers', officer_sends: 'emails sent to officers', council_schemes: 'council schemes', council_emails: 'council emails',
  outlook_messages: 'Outlook emails', settings: 'settings', lha: 'LHA rates', team: 'the team', client_triage: 'who is hot',
  machine_ticks: 'the automatic checks', 'not-duplicates': 'clients entered twice', 'client-merges': 'merged clients',
};
/** These say so themselves, where they are shown, or are not worth a message of their own. */
const OWN_WORDS = new Set(['accounts', 'audit', 'homes-only', 'sign-ups-open', 'session-user']);

/** Whether a query that failed belongs in the message over the page. */
export const isLoadProblem = (queryKey: readonly unknown[]): boolean => !OWN_WORDS.has(String(queryKey[0]));

/** Whether something that has just opened may ask again for what failed: not within 30 seconds of it failing. Without this a
 *  page that waits for its clients went round for ever: they fail, the page opens, its cards ask again, the page waits. */
export const mayAskAgain = (failedAt: number, now = Date.now()): boolean => now - failedAt > 30_000;

/** "clients", "clients and homes", "clients, homes, fees and 2 more": each said once, in the order above. */
export function whatIsMissing(firstKeys: readonly string[]): string {
  const have = new Set(firstKeys);
  const words = Object.keys(WORDS).filter((k) => have.has(k)).map((k) => WORDS[k]);
  if (!words.length) return 'part of this page';
  const shown = words.length > 4 ? [...words.slice(0, 3), `${words.length - 3} more`] : words;
  return shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}
