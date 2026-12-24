// Checks for homes nobody has confirmed lately (December 2026): gathered by supplier, asked about in one message.
// Run with: npx tsx scripts/test-recheck.ts
import { daysSinceConfirmed, recheckGroups, recheckMessage } from '../src/lib/recheck';
import type { Property, Provider } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
const today = '2026-12-24';
let n = 0;
const home = (p: Partial<Property>) => ({ id: `p${++n}`, address_line: `${n} Example Road, Harrow`, postcode: 'HA1 1AA', status: 'void', rent_pcm: 1350, provider_id: 'a', created_at: '2026-10-01T09:00:00Z', availability_confirmed_at: '2026-12-01T09:00:00Z', ...p }) as Property;
const provider = (p: Partial<Provider>) => ({ id: 'a', name: 'Supplier A', contact_first_name: 'First', company: null, tag: 'AAA', whatsapp: null, email: null, rules: {}, active: true, ...p }) as Provider;
const providers = [provider({}), provider({ id: 'b', name: 'Supplier B', tag: 'BBB', contact_first_name: null })];
const homes = [
  home({}), home({ availability_confirmed_at: '2026-12-20T09:00:00Z' }), home({ status: 'let' }), home({ availability_confirmed_at: null }), home({ provider_id: 'b' }), home({ provider_id: null, address_line: 'Flat 2, Example House HA1 1AA' }),
];
const groups = recheckGroups(homes, providers, today);
check('by supplier, most first, no supplier last', groups.map((g) => `${g.name}:${g.homes.length}`).join() === 'Supplier A:2,Supplier B:1,No supplier set:1', groups.map((g) => `${g.name}:${g.homes.length}`).join());
check('fresh and let homes are left out', !groups.some((g) => g.homes.some((h) => h.id === 'p2' || h.id === 'p3')));
check('never confirmed counts from when it was added, longest first', daysSinceConfirmed(homes[3], today) === 84 && groups[0].homes[0].id === 'p4' && groups[0].oldestDays === 84);
const text = recheckMessage(groups[0], '[Your name]');
check('one message, greeted Salam, each home with its rent', text.startsWith('Salam First, could you let me know which of these are still available?') && text.includes('1 Example Road, Harrow HA1 1AA, £1,350') && text.trim().endsWith('[Your name]'), text.replace(/\n/g, ' / '));
check('a supplier with no contact name is greeted by name; one home reads as one', recheckMessage(groups[1], null).startsWith('Salam Supplier B, could you let me know if this one is still available?'));
check('a postcode already in the address is not written twice', (recheckMessage(groups[2], null).match(/HA1 1AA/g) ?? []).length === 1 && recheckMessage(groups[2], null).startsWith('Hello, '));
check('nothing before 0031 is run', recheckGroups([(({ availability_confirmed_at: _gone, ...x }) => x as Property)(home({}))], providers, today).length === 0);

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
