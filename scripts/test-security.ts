// Checks for signing in safely (December 2026): who gets in, when someone away too long is signed out, what is forgotten
// from the device, codes and passwords, looking only, and what the browser is told Keel may do (netlify.toml).
// Run with: npx tsx scripts/test-security.ts
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { ACCESS_WORDS, awayTooLong, doorStep, forgetsOnSignOut, isWrite, opensClients, passwordProblem, readCode, SIGN_OUT_CHOICES, signOutWords } from '../src/lib/security';
import type { Door } from '../src/lib/security';
import { DEFAULT_SETTINGS } from '../src/lib/settings';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// ── the door ──────────────────────────────────────────────────────
const door = (p: Partial<Door>): Door => ({ team: true, allowed: true, access: 'member', has_code: false, code_required: false, ...p });
check('on the team goes in', doorStep(door({})) === 'in');
check('not on the team stops', doorStep(door({ team: false, allowed: false, access: null })) === 'not_on_team');
check('a code set up is asked for', doorStep(door({ allowed: false, has_code: true })) === 'code');
check('a code required and not set up yet', doorStep(door({ allowed: false, code_required: true })) === 'set_up_code');
check('no answer leaves it to the database', doorStep(null) === 'in');

// ── homes only, how everyone new starts (0050) ────────────────────
check('homes only goes in, and opens no clients', doorStep(door({ access: 'limited' })) === 'in' && !opensClients('limited') && opensClients('viewer') && opensClients('member'));
check('every level has its words', ACCESS_WORDS.limited === 'Homes only' && new Set(Object.values(ACCESS_WORDS)).size === 4);
{
  const app = read('src/App.tsx'), page = read('src/features/auth/HomesOnly.tsx'), invite = read('netlify/functions/invite.ts'), push = read('netlify/functions/push-send.ts'), lib = read('netlify/functions/lib/push.ts');
  check('homes only never draws the rest of Keel', /homesOnly \? <HomesOnly \/> : <Shell \/>/.test(app) && !/lib\/hooks|useApplicants|from\('/.test(page) && /rpc\('keel_homes'\)/.test(page));
  check('an invite always starts on homes only', /access: 'limited'/.test(invite) && !/'member'|'viewer'|body\.access/.test(invite));
  check('no notifications and no server functions for homes only', /in\('access', \['member', 'viewer'\]\)/.test(push) && /said\.access !== 'limited'/.test(lib));
}

// ── away ──────────────────────────────────────────────────────────
const now = Date.parse('2026-12-24T12:00:00Z'), H = 3_600_000;
check('a day away signs out', awayTooLong(now - 25 * H, now, 24) && !awayTooLong(now - 23 * H, now, 24));
check('never seen here is not away', !awayTooLong(null, now, 24) && !awayTooLong(Number.NaN, now, 24));
check('the standard is one of the choices, in words', signOutWords(DEFAULT_SETTINGS.security.signOutHours) === '1 day' && SIGN_OUT_CHOICES.some(([h]) => h === DEFAULT_SETTINGS.security.signOutHours));
check('codes are off until chosen', DEFAULT_SETTINGS.security.requireCode === false);

// ── forgotten when signing out ────────────────────────────────────
for (const k of ['sb-abc-auth-token', 'msal.account.keys', 'x-login.windows.net-idtoken', 'keel.geo.v2', 'keel.outlook.check.a@b.uk', 'keel.settings.v1']) check(`forgets ${k}`, forgetsOnSignOut(k));
for (const k of ['keel-theme', 'keel.folded', 'keel-properties-view', 'keel.properties.v1', 'someone-elses-key']) check(`keeps ${k}`, !forgetsOnSignOut(k));

// ── codes and passwords ───────────────────────────────────────────
check('a code with a space in it', readCode('123 456') === '123456' && readCode('12345') === null && readCode('1234567') === null);
check('short passwords are refused', !!passwordProblem('short') && !!passwordProblem('aaaaaaaaaaaa') && !!passwordProblem('1234567890'));
check('a few words are fine', passwordProblem('navy gold river') === null);

// ── looking only ──────────────────────────────────────────────────
const rest = (t: string) => `https://x.supabase.co/rest/v1/${t}`;
check('reading is not a change', !isWrite(rest('applicants?select=*'), 'GET') && !isWrite(rest('rpc/match_applicants'), 'POST'));
check('changing a client is', isWrite(rest('applicants?id=eq.1'), 'PATCH') && isWrite(rest('deals'), 'POST') && isWrite(rest('properties?id=eq.1'), 'DELETE'));
check('their own settings are theirs', !isWrite(rest('settings'), 'POST') && !isWrite(rest('push_subscriptions'), 'POST'));
check('saving a screenshot is a change, a link to one is not', isWrite('https://x.supabase.co/storage/v1/object/screenshots/a.png', 'POST') && !isWrite('https://x.supabase.co/storage/v1/object/sign/screenshots/a.png', 'POST'));

// ── what the browser is told ──────────────────────────────────────
const toml = read('netlify.toml'), html = read('index.html');
const csp = /Content-Security-Policy = """([^"]+)"""/.exec(toml)?.[1] ?? '';
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `sha256-${createHash('sha256').update(m[1]).digest('base64')}`);
check('the theme script\'s fingerprint is the one allowed', inline.length === 1 && csp.includes(`'${inline[0]}'`), inline.join(', '));
check('no inline scripts by rule', !/script-src[^;]*'unsafe-inline'/.test(csp) && !/script-src[^;]*'unsafe-eval'/.test(csp));
check('nobody else can put Keel in a frame', /frame-ancestors 'self'/.test(csp) && /X-Frame-Options = "SAMEORIGIN"/.test(toml));
check('search engines are told to stay out', /noindex/.test(html) && /X-Robots-Tag = "noindex/.test(toml) && !/Disallow: \//.test(read('public/robots.txt')));
// every place the code talks to is on the list
const files: string[] = [];
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) files.push(p); } };
walk(new URL('../src', import.meta.url).pathname);
const code = files.map((f) => readFileSync(f, 'utf8')).join('\n');
const talked = new Set([...code.matchAll(/fetch\(\s*[`'"]https:\/\/([a-z0-9.-]+)/g), ...code.matchAll(/(?:const|url:?)\s*\w*\s*[=:]?\s*['"`]https:\/\/(api\.postcodes\.io|graph\.microsoft\.com|[a-z.{}]*tile\.openstreetmap\.org)/g)].map((m) => m[1].replace('{s}.', '')));
check('every address Keel fetches is allowed', talked.size > 0 && [...talked].every((h) => csp.includes(h)), [...talked].join(', '));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
