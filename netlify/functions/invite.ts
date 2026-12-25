// POST /api/invite { email }: a link that lets a co-worker into Keel. The owner only, checked by the database
// (keel_door, 0047), and past their own sign-in code. Nothing is emailed: Keel hands the link back and the owner sends
// it themselves. The link opens Keel's own "Join Keel" page, so a message app fetching a preview cannot use it up.
// Someone who already has an account gets a sign-in link instead. Everyone new starts on homes only (0050): no clients
// and no figures until the owner opens them in Settings, Team. Someone already on the team keeps what they have.

import { admin, caller, json } from './lib/push';
import { cleanEmail, isEmail } from '../../src/lib/email';

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const who = await caller(req);
  if (!who) return json({ error: 'Sign in first' }, 401);
  if (who.access !== 'owner') return json({ error: 'Only the owner can invite people' }, 403);
  const db = admin();
  if (!db) return json({ error: 'Inviting needs the Supabase service key, which is missing in Netlify' }, 501);

  let body: { email?: unknown };
  try { body = await req.json() as typeof body; } catch { return json({ error: 'Bad JSON' }, 400); }
  const email = cleanEmail(typeof body.email === 'string' ? body.email : '');
  if (!isEmail(email)) return json({ error: 'That does not look like an email address' }, 400);

  let kind: 'invite' | 'magiclink' = 'invite';
  let made = await db.auth.admin.generateLink({ type: 'invite', email });
  if (made.error && /already|registered|exists/i.test(made.error.message)) {
    kind = 'magiclink';
    made = await db.auth.admin.generateLink({ type: 'magiclink', email });
  }
  const token = made.data?.properties?.hashed_token, user = made.data?.user;
  if (made.error || !token || !user) return json({ error: made.error?.message ?? 'Supabase did not make a link' }, 502);
  if (user.id === who.id) return json({ error: 'That is your own email' }, 400);

  const already = await db.from('team_members').select('access').eq('user_id', user.id).eq('active', true).maybeSingle();
  if (!already.data) {
    const saved = await db.from('team_members').upsert(
      { user_id: user.id, email, access: 'limited', active: true, invited_by: who.id, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (saved.error) return json({ error: 'The team list needs 0050_new_people_see_homes_only.sql: run it in the Supabase SQL Editor' }, 503);
  }
  return json({ link: `${new URL(req.url).origin}/#join=${token}&kind=${kind}` });
};
