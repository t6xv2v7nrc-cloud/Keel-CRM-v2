// Checks for the website form's way into the Bin (netlify/functions/intake.ts), with the database answered from memory:
// the key, a referral, the same one sent twice, an organisation, a landlord, words it cannot read, and nothing personal
// in the logs. Run with: npx tsx scripts/test-intake.ts
process.env.SUPABASE_URL = 'https://placeholder.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
process.env.INTAKE_SECRET = 'secret';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
interface Row { detected_type: string; raw_text: string; source_hint: string; extraction: { doc_type: string; summary: string; applicant?: Record<string, unknown>; suggested_actions: string[] } }
const rows: Row[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if ((init?.method ?? 'GET') === 'POST') { rows.push(JSON.parse(String(init!.body)) as Row); return new Response(null, { status: 201 }); }
  const same = (url.searchParams.get('raw_text') ?? '').replace(/^eq\./, '');
  return new Response(JSON.stringify(rows.filter((r) => r.raw_text === same).map((_, i) => ({ id: String(i) }))), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
const logged: string[] = [];
for (const k of ['log', 'info', 'warn', 'error'] as const) { const was = console[k]; console[k] = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); was(...a); }; }

async function main() {
  const { default: intake } = await import('../netlify/functions/intake');
  const post = async (data: Record<string, string>, key = 'secret') => {
    const r = await intake(new Request(`https://example.test/api/intake?key=${key}`, { method: 'POST', body: JSON.stringify({ data }) }));
    return { status: r.status, said: r.status === 200 ? await r.json() as { ok: boolean; parsed?: boolean; repeat?: boolean } : null };
  };
  const before = logged.length;
  const referral = { 'first-name': 'Example', 'last-name': 'Person', email: ' Example.Person@Example.com ', phone: '07700 900123', household: 'Single', 'universal-credit': 'Yes', council: 'Harrow', message: 'I am looking for a studio in Harrow.' };
  check('the wrong key is refused', (await post(referral, 'nope')).status === 401 && rows.length === 0);
  const first = await post(referral);
  check('a referral lands in the Bin as a client', first.said?.ok === true && rows.length === 1 && rows[0].detected_type === 'applicant_referral' && rows[0].extraction.applicant?.email === 'example.person@example.com' && rows[0].extraction.applicant?.phone === '+447700900123');
  const again = await post(referral);
  check('sent twice, filed once', again.said?.repeat === true && rows.length === 1);
  await post({ ...referral, message: 'I also need parking.' });
  check('new words from the same person are kept', rows.length === 2);
  await post({ name: 'Example Lead', email: 'lead@example.org', message: 'We are a supported housing charity in Brent and would love to explore how we could work with you. Our residents often need move-on homes.' });
  check('a charity is a partnership enquiry, not a client', rows[2]?.detected_type === 'partner_enquiry' && /Not a client/.test(rows[2].extraction.summary) && rows[2].extraction.suggested_actions.join() === 'log_note_only' && !('tier' in (rows[2].extraction.applicant ?? {})), rows[2]?.extraction.summary);
  await post({ name: 'Example Owner', phone: '07700 900124', message: 'I am a landlord with a two bed flat in Ealing, do you offer guaranteed rent?' });
  check('a landlord is a landlord enquiry', rows[3]?.detected_type === 'landlord_offer');
  await post({ favourite: 'blue' });
  check('words it cannot read are kept, never lost', rows[4]?.detected_type === 'unknown' && rows[4].raw_text.includes('blue'));
  check('nobody\'s details in the logs', !logged.slice(before).some((l) => /07700|example\.com|Example Person/.test(l.replace(/^(?:PASS|FAIL).*/, ''))));
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
}
void main();
