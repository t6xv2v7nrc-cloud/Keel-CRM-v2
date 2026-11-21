// Each morning: active clients whose WhatsApp outreach has had no reply for Team settings' "Move to Lost after" days
// move to Lost, each with a line on their timeline. Who moves is decided by src/lib/outreach.ts (`outreachLostDue`), the
// same rule the app shows: never a client on ice, with a viewing booked or further, or with a message, note or call since.
// Off while that setting is 0 (as standard), and quiet until 0043_outreach.sql is run.

process.env.TZ = 'Europe/London';

import { admin } from './lib/push';
import { activeSettings, mergeSettings, setActiveSettings } from '../../src/lib/settings';
import { outreachLostDue } from '../../src/lib/outreach';
import type { Activity, Applicant, Deal } from '../../src/lib/types';

// 08:40 UTC: before the working day in London, winter or summer
export const config = { schedule: '40 8 * * *' };

export default async (): Promise<Response> => {
  const db = admin();
  if (!db) return new Response('Not set up (no Supabase service key)');
  const team = await db.from('settings').select('value').eq('key', 'app').maybeSingle();
  setActiveSettings(mergeSettings(team.data?.value, undefined));
  const rules = activeSettings().outreach;
  if (!(rules.lostAfterDays > 0)) return new Response('Off: Move to Lost after is 0 in Team settings');

  const apps = await db.from('applicants').select('*').not('last_outreach_at', 'is', null);
  if (apps.error) return new Response('Outreach needs 0043_outreach.sql');
  const applicants = (apps.data ?? []) as Applicant[];
  if (!applicants.length) return new Response('Nobody messaged yet');
  const oldest = applicants.map((a) => a.last_outreach_at!).sort()[0];
  const [deals, acts] = await Promise.all([
    db.from('deals').select('applicant_id, status'),
    db.from('activities').select('entity_id, kind, created_at').eq('entity_type', 'applicant').in('kind', ['contact', 'note', 'call']).gte('created_at', oldest),
  ]);
  if (deals.error || acts.error) return new Response('Could not read deals or the timeline');

  const due = outreachLostDue(applicants, (deals.data ?? []) as Pick<Deal, 'applicant_id' | 'status'>[],
    (acts.data ?? []) as Pick<Activity, 'entity_id' | 'kind' | 'created_at'>[], rules);
  const now = new Date().toISOString();
  let moved = 0;
  for (const d of due) {
    // only if still where it was: two runs, or someone moving them meanwhile, never moves them twice
    const res = await db.from('applicants').update({ stage: 'lost', stage_changed_at: now, outreach_status: 'no_reply' })
      .eq('id', d.id).eq('stage', d.stage).select('id');
    if (res.error || !(res.data ?? []).length) continue;
    await db.from('activities').insert({ entity_type: 'applicant', entity_id: d.id, kind: 'stage_change', body: d.body });
    moved++;
  }
  return new Response(`Moved ${moved} to Lost`);
};
