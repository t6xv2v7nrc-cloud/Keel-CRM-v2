// Checks what was put away on 31 December 2026: every page opens on one thing, the rest is one tap away, nothing late or
// waiting is out of sight, and every old link still lands. Run with: npx tsx scripts/test-put-away.ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { councilActivity, councilsWaiting, RECENT_DAYS } from '../src/lib/councilActivity';
import type { CouncilMailRow } from '../src/lib/councilMail';
import { councilsTab, financesView, MAIN, menuTotal, MORE, placeAt } from '../src/lib/places';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── the main menu ──
check('the main menu is Home, Bin, Pipeline, Properties', same(MAIN.map((p) => p.label), ['Home', 'Bin', 'Pipeline', 'Properties']));
check('More holds the rest, in his order', same(MORE.map((p) => p.label), ['Finances', 'Councils', 'Weekly numbers', 'Data health', "What's new", 'Settings']));
const shell = readFileSync('src/Shell.tsx', 'utf8');
for (const p of [...MAIN, ...MORE]) check(`${p.label} is a real page`, shell.includes(`path="${p.to}"`) || (p.to === '/' && /<Route (index|path="\/")/.test(shell)), p.to);
check('a client\'s page belongs to the Pipeline, an invoice to Finances', placeAt('/applicants/1')?.label === 'Pipeline' && placeAt('/finances/invoice/1')?.label === 'Finances'
  && placeAt('/')?.label === 'Home' && placeAt('/binary') === null && placeAt('/settings')?.label === 'Settings');

// ── what a menu's button says ──
const item = (label: string, count: number, late = false, counted = false) => ({ label, counted, badge: { count, late, what: 'to do' } });
check('the button adds up what is inside', menuTotal([item('Finances', 7), item('Councils', 4), item('Nothing', 0), { label: 'Settings' }])?.count === 11);
check('and is red when any of it is late', menuTotal([item('Finances', 1, true), item('Councils', 4)])?.late === true && !menuTotal([item('Councils', 4)])?.late);
check('something late with nothing to count does not turn it red', !menuTotal([item('Finances', 0, true), item('Councils', 4)])?.late);
check('nothing inside, no number', menuTotal([item('Finances', 0), { label: 'Settings' }]) === undefined);
check('the same thing is not counted twice', menuTotal([item('Owed', 3), item('Placements', 2, true, true)])?.count === 3 && menuTotal([item('Placements', 2, false, true)]) === undefined);

// ── old links ──
check('Councils opens on who needs you first', councilsTab(null) === 'first' && councilsTab('nonsense') === 'first');
check('its pages open by name', (['map', 'mailer', 'officers', 'schemes'] as const).every((t) => councilsTab(t) === t));
check('older links still land: alerts, digest and all on the Mailer, who and old on Officers', ['alerts', 'digest', 'all'].every((t) => councilsTab(t) === 'mailer') && ['who', 'old'].every((t) => councilsTab(t) === 'officers'));
check('Finances opens on what is owed, and its pages by name', financesView(null) === 'owed' && financesView('charts') === 'owed'
  && (['glance', 'potential', 'paid', 'placements', 'calendar'] as const).every((v) => financesView(v) === v));

// every link written in Keel goes to a page there is, with something that page reads
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [...walk('src'), ...walk('netlify/functions')].filter((f) => /\.tsx?$/.test(f) && !f.includes('__harness'));
const text = new Map(files.map((f) => [f, readFileSync(f, 'utf8')]));
const paths = [...shell.matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1].replace(/\/:.*/, ''));
const readsOf: Record<string, string> = {
  '/properties': 'src/features/properties/PropertiesPage.tsx',
  '/finances': 'src/features/money/MoneyPage.tsx', '/': 'src/features/dashboard/DashboardPage.tsx',
};
const councils = files.filter((f) => /features\/(councils|mailer)\//.test(f)).map((f) => text.get(f)).join('\n');
// the Pipeline's filters are read in search.ts, and Buckets or List in pipelineView.ts
const pipelineReads = text.get('src/features/pipeline/PipelinePage.tsx')! + text.get('src/lib/search.ts')! + text.get('src/lib/pipelineView.ts')!;
const lost: string[] = [], unread: string[] = [];
let links = 0;
for (const [f, t] of text) {
  for (const m of t.matchAll(/["'`](\/[a-z][a-z-]*)?(\/?\?[a-z]+=[^"'`\s]*)?["'`]/g)) {
    const [whole, page = '/', query = ''] = m;
    if (whole.length < 4 || (!m[1] && !query.startsWith('/?'))) continue;
    if (m[1] && !paths.includes(page)) { if (query) lost.push(`${f}: ${whole}`); continue; }
    links += 1;
    const source = page === '/councils' || page === '/mailer' ? councils : page === '/pipeline' ? pipelineReads : readsOf[page] ? text.get(readsOf[page])! : null;
    if (!source || !query) continue;
    for (const k of query.replace(/^\/?\?/, '').split('&').map((x) => x.split('=')[0]).filter((k) => /^[a-z]+$/.test(k))) {
      // read by name, or in the Pipeline's list of filters
      if (!new RegExp(`get\\('${k}'\\)|'${k}'|\\b${k}:`).test(source)) unread.push(`${f}: ${whole} (${k})`);
    }
  }
}
check(`every link in Keel goes to a page there is (${links} looked at)`, links > 60 && lost.length === 0, lost.join(' | '));
check('and carries only what that page reads', unread.length === 0, unread.join(' | '));
const pipeline = text.get('src/features/pipeline/PipelinePage.tsx')!;
check('the boxes under Tools open from their links', /BOXES = \['duplicates', 'emails', 'officers', 'outreach'\]/.test(pipeline) && pipeline.includes("p.get(b) === '1'"));

// ── opens light: neither map is fetched until it is asked for ──
const properties = text.get('src/features/properties/PropertiesPage.tsx')!;
check('Properties always starts on the list', properties.includes("useState<View>(() => (onMapBefore ? 'map' : 'list'))") && !properties.includes('keel-properties-view'));
check('its map is fetched on its own', /lazy\(/.test(text.get('src/features/map/MapView.tsx')!) && !/from '.*PropertyMap'/.test(properties));
check('and nothing in the drawn map needs Leaflet', ['PenMap.tsx', 'LondonDrawing.tsx'].every((f) => !/leaflet|PropertyMap|from '\./i.test(text.get(`src/features/map/${f}`)!.replace(/from '\.\/(LondonDrawing|penmap\.css)'|import '\.\/penmap\.css'/g, '').replace(/from '\.\.\//g, '').replace(/^\/\/.*$/gm, '').replace(/Leaflet/g, ''))));
check('who needs you first has no map in it', !/Map'|leaflet/i.test(text.get('src/features/councils/WhoNeedsYou.tsx')!) && !/from '.*CouncilMap'|leaflet/i.test(text.get('src/features/councils/parts.tsx')!));

// ── the councils More counts are the ones the page lists ──
const now = Date.parse('2026-12-31T12:00:00Z');
const row = (council: string, days: number, direction: 'in' | 'out'): CouncilMailRow => ({
  message_id: `${council}${days}${direction}`, direction: direction === 'in' ? 'received' : 'sent', kind: 'email', address: `someone@${council.toLowerCase()}.gov.uk`, name: null, subject: 'A home',
  at: new Date(now - days * 86_400_000).toISOString(), thread: null, link: null,
});
const mail = [row('Harrow', 2, 'in'), row('Harrow', 5, 'out'), row('Brent', 3, 'out'), row('Brent', 4, 'in'), row('Croydon', RECENT_DAYS - 1, 'in'), row('Hounslow', RECENT_DAYS + 5, 'in'), row('Islington', 200, 'in'), row('Islington', 1, 'out')];
const onPage = councilActivity({ mail, officers: [], sends: [], applicants: [], properties: [], now }).filter((c) => c.state === 'waiting').map((c) => c.council.name).sort();
const lately = mail.filter((m) => now - Date.parse(m.at) <= RECENT_DAYS * 86_400_000);
check('More counts the councils the page says are waiting', onPage.length > 0 && councilsWaiting(lately, [], [], now) === onPage.length, `${councilsWaiting(lately, [], [], now)} against ${onPage.join()}`);
check('no emails, nobody waiting', councilsWaiting([], [], [], now) === 0);

console.log(failed ? `\n${failed} failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
