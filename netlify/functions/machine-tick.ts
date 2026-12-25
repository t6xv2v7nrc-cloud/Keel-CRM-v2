// Every 15 minutes: the machine ticks. Each client still being housed is triaged again by the same rules as the app
// (src/lib/triage.ts): how hot, where on the line, the one thing to do next. The result is kept in client_triage
// (0045). A new referral is triaged on arrival and a client who turns hot gets a line on their timeline; the bell and
// push-send.ts then say so once. Each tick is logged in machine_ticks, which Home reads for "Ticked 4 minutes ago".
// First names only in anything written. The very first tick only notes where everyone is, quietly.

process.env.TZ = 'Europe/London';

import { admin } from './lib/push';
import { mergeSettings, setActiveSettings } from '../../src/lib/settings';
import { setLhaFromDatabase, setPostcodeBrma, tableFromRows } from '../../src/lib/lha';
import type { LhaRateRow } from '../../src/lib/lha';
import { prospectContext } from '../../src/lib/prospects';
import { PRIORITY_WORDS, triageOf } from '../../src/lib/triage';
import type { Triage } from '../../src/lib/triage';
import { isActive, receivedAt } from '../../src/lib/search';
import type { CouncilScheme } from '../../src/lib/councils';
import type { Applicant, Deal, Property, Provider, Receivable } from '../../src/lib/types';

export const config = { schedule: '*/15 * * * *' };

interface Kept { applicant_id: string; priority: string; score: number; next_kind: string | null; next_words: string | null; late: boolean; changed_at: string }

const rows = async <T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
  const { data, error } = await q;
  return error ? [] : ((data ?? []) as T[]);
};
const first = (name: string) => name.trim().split(/\s+/)[0] || 'A client';
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default async (): Promise<Response> => {
  const db = admin();
  if (!db) return new Response('Not set up (no Supabase service key)');
  const kept = await db.from('client_triage').select('applicant_id, priority, score, next_kind, next_words, late, changed_at');
  if (kept.error) return new Response('The machine needs 0045_triage.sql');
  const before = new Map(((kept.data ?? []) as Kept[]).map((k) => [k.applicant_id, k]));
  const firstTick = before.size === 0;

  const team = await db.from('settings').select('value').eq('key', 'app').maybeSingle();
  setActiveSettings(mergeSettings(team.data?.value, undefined));

  // the LHA rates in force today and the postcode corrections checked by hand, as the app loads them
  const now = new Date();
  const today = isoDay(now);
  const latest = await db.from('lha_rates').select('effective_from').lte('effective_from', today).order('effective_from', { ascending: false }).limit(1);
  const from = (latest.data as Array<{ effective_from: string }> | null)?.[0]?.effective_from ?? null;
  if (from) setLhaFromDatabase(tableFromRows(await rows<LhaRateRow>(db.from('lha_rates').select('brma, bedrooms, monthly_uc, source_url, effective_from').eq('effective_from', from))));
  setPostcodeBrma((await rows<{ postcode_prefix: string; brma: string; manual_override: boolean | null }>(db.from('postcode_brma').select('postcode_prefix, brma, manual_override')))
    .filter((r) => r.manual_override !== false));

  const [applicants, properties, deals, providers, schemes, receivables] = await Promise.all([
    rows<Applicant>(db.from('applicants').select('*')),
    rows<Property>(db.from('properties').select('*')),
    rows<Deal>(db.from('deals').select('*')),
    rows<Provider>(db.from('providers').select('*')),
    rows<CouncilScheme>(db.from('council_schemes').select('*')),
    rows<Receivable>(db.from('receivables').select('*')),
  ]);
  if (!applicants.length) return new Response('No clients yet');

  const available = properties.filter((p) => p.status === 'void' || p.status === 'under_offer');
  const opts = { providers, schemes: schemes.map((s) => ({ ...s, max_incentive: s.max_incentive == null ? null : Number(s.max_incentive) })), receivables, deals };
  const contactOf = new Map(applicants.map((a) => [a.id, a.last_contact_at ?? null]));
  const ctx = prospectContext({ deals, properties, receivables, lastContact: (id) => contactOf.get(id) ?? null, now });
  const byClient = new Map<string, Deal[]>();
  for (const d of deals) byClient.set(d.applicant_id, [...(byClient.get(d.applicant_id) ?? []), d]);

  const stamp = now.toISOString();
  const upserts: Array<Record<string, unknown>> = [];
  const notes: Array<{ entity_type: string; entity_id: string; kind: string; body: string }> = [];
  const turnedHot: string[] = [];
  const arrived: string[] = [];
  let checked = 0;
  let changed = 0;
  let hot = 0;
  let late = 0;
  const recent = new Date(now.getTime() - 3 * 86_400_000).toISOString();

  for (const a of applicants) {
    const was = before.get(a.id);
    if (!isActive(a, now)) {
      // no longer being housed, or paused: parked, quietly
      if (was && was.priority !== 'parked') {
        upserts.push({ applicant_id: a.id, priority: 'parked', score: 0, station: null, next_kind: null, next_words: null, next_due: null, late: false,
          verdict: null, triaged_at: stamp, changed_at: stamp });
        changed++;
      }
      continue;
    }
    checked++;
    let t: Triage;
    try {
      t = triageOf(a, { properties: available, deals: byClient.get(a.id) ?? [], opts, ctx, now });
    } catch {
      continue; // one odd record never stops the rest
    }
    if (t.priority === 'hot') hot++;
    if (t.late) late++;
    const next = t.next;
    const differs = !was || was.priority !== t.priority || was.next_kind !== (next?.kind ?? null) || was.next_words !== (next?.words ?? null) || was.late !== t.late;
    if (differs) changed++;
    upserts.push({
      applicant_id: a.id, priority: t.priority, score: t.score, station: t.at, next_kind: next?.kind ?? null, next_words: next?.words ?? null,
      next_due: next?.due ?? null, late: t.late, verdict: t.verdict, triaged_at: stamp, changed_at: differs ? stamp : was!.changed_at,
    });
    if (firstTick) continue;
    const why = t.factors.filter((f) => f.points > 0).slice(0, 2).map((f) => f.words.toLowerCase()).join(', ');
    const doNext = next ? ` Do next: ${next.words}.` : '';
    if (!was && receivedAt(a) >= recent) {
      arrived.push(first(a.full_name));
      notes.push({ entity_type: 'applicant', entity_id: a.id, kind: 'triage',
        body: `Triaged on arrival: ${PRIORITY_WORDS[t.priority]} (${t.score})${why ? `, ${why}` : ''}.${doNext}` });
    } else if (was && was.priority !== 'hot' && t.priority === 'hot') {
      turnedHot.push(first(a.full_name));
      notes.push({ entity_type: 'applicant', entity_id: a.id, kind: 'triage',
        body: `Turned hot (${t.score})${t.late ? ': something is late' : why ? `: ${why}` : ''}.${doNext}` });
    }
  }

  for (let i = 0; i < upserts.length; i += 200) {
    const res = await db.from('client_triage').upsert(upserts.slice(i, i + 200), { onConflict: 'applicant_id' });
    if (res.error) return new Response(`Could not keep the triage: ${res.error.message}`);
  }
  if (notes.length) await db.from('activities').insert(notes);

  const summary = [
    `Checked ${checked} ${checked === 1 ? 'client' : 'clients'}`,
    changed ? `${changed} changed` : 'nothing changed',
    `${hot} hot`,
    late ? `${late} late` : null,
    arrived.length ? `new: ${arrived.slice(0, 4).join(', ')}${arrived.length > 4 ? ` and ${arrived.length - 4} more` : ''}` : null,
    turnedHot.length ? `turned hot: ${turnedHot.slice(0, 4).join(', ')}${turnedHot.length > 4 ? ` and ${turnedHot.length - 4} more` : ''}` : null,
    firstTick ? 'first tick: noted where everyone is' : null,
  ].filter(Boolean).join(', ');
  await db.from('machine_ticks').insert({ checked, changed, hot, late, summary, details: { arrived, turnedHot } });
  // keep 60 days of ticks
  await db.from('machine_ticks').delete().lt('ran_at', new Date(now.getTime() - 60 * 86_400_000).toISOString());
  // the log of who did what is kept two years (0048; nothing happens before it is run)
  await db.rpc('keel_clear_old_merges'); // copies kept so a merge can be undone go after 30 days (0051)
  await db.from('audit_log').delete().lt('at', new Date(now.getTime() - 730 * 86_400_000).toISOString());
  return new Response(summary);
};
