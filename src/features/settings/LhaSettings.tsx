import { useMemo, useRef, useState } from 'react';
import { Button, Card, CardHeader, Icon, UpdateNote, useToast, WORD_LINK } from '../../components/ui';
import type { AppSettings } from '../../lib/settings';
import { areaSource, lhaLooksRounded, lhaSourceWords, lhaVerified, lookupPostcode, monthlyToWeekly, parseDistrict, parseGovLhaCsv, parseLhaCsv, rowsForDatabase } from '../../lib/lha';
import type { GovLhaFile, LhaTable } from '../../lib/lha';
import { canonicalBorough } from '../../lib/london';
import { poundsAsGiven, shortDate } from '../../lib/format';
import { useLhaDatabase, useLoadLhaRates, usePeople, useProperties, useSetPostcodeBrma } from '../../lib/hooks';
import { areasToCheck } from '../../lib/propertyHealth';
import type { AreaToCheck } from '../../lib/propertyHealth';
import { LHA_RATES, LHA_YEAR } from '../../data/lha-rates';
import { AreaChoices, BrmaSelect, LhaLookup, whereWords } from '../properties/Lha';
import { Row } from './pieces';

const SIZES = ['shared', '1 bed', '2 bed', '3 bed', '4 bed'];
const SAMPLES = ['Inner North London', 'Outer West London', 'Outer South London', 'North West London'];
const pounds = poundsAsGiven;
const input = 'min-h-[44px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]';
const chip = (on: boolean) => `inline-flex min-h-[40px] items-center rounded border px-3 text-[14px] font-semibold ${on
  ? 'border-[var(--text)] bg-[var(--picked)] text-[var(--text)]' : 'border-[var(--edge)] text-[var(--action)] hover:border-[var(--action)]'}`;

/** "NW10 4" (a postcode sector, typed as such) → itself; anything else postcode-like → its district; null if not a postcode. */
function postcodeKey(typed: string): string | null {
  const t = typed.trim().toUpperCase().replace(/\s+/g, ' ');
  if (/^[A-Z]{1,2}\d[A-Z\d]? \d$/.test(t)) return t;
  return parseDistrict(t);
}

/** Team settings: which LHA rates are in use and where they came from, loading gov.uk's, a rate finder, the top-up leeway and area corrections. */
export function LhaSettings({ draft, set }: { draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void }) {
  const lha = useLhaDatabase();
  const { isOwner } = usePeople();
  const setPostcode = useSetPostcodeBrma();
  const table: LhaTable = lha.table
    ?? (draft.lhaRates ? { ...draft.lhaRates, source: { kind: 'file' } } : { year: LHA_YEAR, rates: LHA_RATES, source: { kind: 'built_in' } });
  const names = Object.keys(table.rates);
  const checked = lhaVerified(table);
  const [district, setDistrict] = useState('');
  const [area, setArea] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const { data: properties = [] } = useProperties();
  const toCheck = useMemo(() => areasToCheck(properties), [properties, lha.table, lha.postcodes, draft.lhaAreaOverrides]); // eslint-disable-line react-hooks/exhaustive-deps
  const unsure = toCheck.reduce((s, g) => s + g.homes.length, 0);

  // corrections: postcodes in the database once 0018 is in (boroughs stay in Team settings), all in Team settings before
  const inDb = new Set(lha.postcodes.map((r) => r.postcode_prefix));
  const settingsOnes = Object.entries(draft.lhaAreaOverrides ?? {})
    .filter(([k]) => !lha.ready || !inDb.has(k))
    .sort(([a], [b]) => a.localeCompare(b));

  const loadOld = async (f: File) => {
    try {
      const t = parseLhaCsv(await f.text());
      set('lhaRates', t);
      toast(`Loaded ${t.year}: ${Object.keys(t.rates).length} areas. Save team settings to start using them.`, 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    }
  };
  const addOverride = () => {
    const pc = postcodeKey(district);
    if (!area) return;
    if (pc && lha.ready) {
      setPostcode.mutate({ prefix: pc, brma: area }, {
        onSuccess: () => { toast(`Every ${pc} property now uses ${area}`, 'success'); setDistrict(''); setArea(''); },
        onError: (e) => toast((e as Error).message, 'danger'),
      });
      return;
    }
    // before 0018, or a borough: kept in Team settings by its proper name
    const key = pc ?? canonicalBorough(district) ?? district.trim();
    if (!key) return;
    set('lhaAreaOverrides', { ...draft.lhaAreaOverrides, [key]: area });
    setDistrict(''); setArea('');
  };
  const typed = district.trim() ? lookupPostcode(district) : null;

  return (
    <Card id="lha" fold="settings.lha" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader title="LHA rates" sub={`${table.year}, ${names.length} areas${unsure ? `. ${unsure} ${unsure === 1 ? 'home has' : 'homes have'} an area to check` : ''}`} help="lha"
        badge={{ count: unsure, what: unsure === 1 ? 'home with an LHA area to check' : 'homes with an LHA area to check' }} />
      <div className="flex flex-col gap-5 p-5">
        <AreasToCheck groups={toCheck} n={unsure} />
        {/* Which rates, and where they came from */}
        <div>
          <div>
            <div className="text-[16px] font-semibold text-[var(--text)]">Rates in use: {table.year}</div>
            <div className="text-[14px] text-[var(--quiet)]">
              {names.length} areas. Source: {table.source?.kind === 'database' && table.source.url
                ? <a href={table.source.url} target="_blank" rel="noreferrer" className="break-all text-[var(--action)] hover:underline">{lhaSourceWords(table)}</a>
                : lhaSourceWords(table)}.
            </div>
            {lha.later && <div className="text-[14px] text-[var(--quiet)]">Rates applying from {shortDate(lha.later)} are loaded and take over that day.</div>}
          </div>
        </div>
        {lhaLooksRounded(table.rates) && (
          <p className="keel-note m-0 text-[14px]">
            <span>
              Most of these rates are whole pounds, so they look rounded
              {table.rates['Outer West London'] ? <> (Outer West London 1 bed is {pounds(table.rates['Outer West London'][1])} here)</> : null}.
              Monthly rates worked out from gov.uk&apos;s weekly ones are to the penny: £230.14 a week is £997.27 a month.
              {lha.ready && isOwner ? ' Load the gov.uk file with weekly figures below, and check a few against the gov.uk page.' : ''}
            </span>
          </p>
        )}
        {!checked && (
          <p className="keel-note m-0 text-[14px]">
            <span>These figures are not checked against gov.uk, so treat every LHA amount and gap as a guide.{' '}
              {lha.ready ? 'Load the gov.uk CSV below to replace them.' : 'Once the update below is run, the gov.uk CSV can be loaded with its source.'}</span>
          </p>
        )}

        {!lha.ready && !lha.loading && (
          <>
            <UpdateNote title="LHA rates kept with their source need a one-off database update." file="0018_lha_rates.sql">
              Until then Keel uses the rates above.
            </UpdateNote>
            <div className="flex flex-wrap items-center gap-3">
              <input ref={file} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadOld(f); e.target.value = ''; }} />
              <button type="button" onClick={() => file.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--edge)] px-3.5 text-[15px] font-semibold text-[var(--action)] hover:border-[var(--action)]">
                <Icon name="plus" size={14} /> Load a CSV without its source
              </button>
              {draft.lhaRates && (
                <button type="button" onClick={() => set('lhaRates', null)} className="text-[14px] text-[var(--action)] hover:underline">
                  Use the built-in {LHA_YEAR} rates
                </button>
              )}
            </div>
          </>
        )}
        {lha.ready && (isOwner
          ? <GovImport />
          : <p className="m-0 text-[14px] text-[var(--quiet)]">Only the owner can load new rates.</p>)}

        {/* Postcode and area lookup */}
        <div className="flex flex-col gap-2">
          <div className="text-[16px] font-semibold text-[var(--text)]">Look up a rate</div>
          <LhaLookup />
        </div>

        {/* Leeway */}
        <Row title="Top-up a client might cover" text="In matching, a rent up to this much over a client's LHA is a small top-up; more than this counts against the match.">
          <span className="flex items-center rounded-md border border-[var(--edge)] bg-[var(--card)] focus-within:border-[var(--action)]">
            <span className="pl-2.5 tabular-nums text-[15px] text-[var(--quiet)]">£</span>
            <input type="number" min={0} step={10} value={draft.lhaLeeway} aria-label="Top-up a client might cover"
              onChange={(e) => set('lhaLeeway', Math.max(0, Number(e.target.value) || 0))}
              className="min-h-[44px] w-24 bg-transparent px-2.5 tabular-nums text-[15px] text-[var(--text)] outline-none" />
          </span>
        </Row>

        {/* Corrections */}
        <div className="flex flex-col gap-2">
          <div className="text-[16px] font-semibold text-[var(--text)]">Area corrections</div>
          <p className="m-0 text-[14px] text-[var(--quiet)]">
            Keel estimates each property's area from its postcode. If you check one on LHA Direct and it is different, correct the whole district (NW11)
            or sector (NW10 4) here, or one property from its card.{lha.ready ? ' Postcode corrections are saved straight away.' : ''}
          </p>
          {(lha.postcodes.length > 0 || settingsOnes.length > 0) && (
            <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] border-y border-[var(--line)] p-0">
              {lha.postcodes.map((r) => (
                <li key={`db-${r.postcode_prefix}`} className="flex items-center gap-3 py-2 text-[15px]">
                  <span className="w-16 shrink-0 tabular-nums font-semibold text-[var(--text)]">{r.postcode_prefix}</span>
                  <Icon name="arrowRight" size={14} className="shrink-0 text-[var(--quiet)]" />
                  <span className="min-w-0 flex-1 text-[var(--text)]">{r.brma}{r.manual_override && <span className="text-[14px] text-[var(--quiet)]">, checked by hand</span>}</span>
                  {isOwner && (
                    <button type="button" disabled={setPostcode.isPending} onClick={() => setPostcode.mutate({ prefix: r.postcode_prefix, brma: null }, {
                      onSuccess: () => toast(`${r.postcode_prefix} is back to the estimate`, 'success'), onError: (e) => toast((e as Error).message, 'danger'),
                    })}
                      aria-label={`Remove the correction for ${r.postcode_prefix}`} className="grid h-9 w-9 shrink-0 place-items-center rounded text-[var(--action)] hover:bg-[var(--soft)]">
                      <Icon name="x" size={14} />
                    </button>
                  )}
                </li>
              ))}
              {settingsOnes.map(([k, v]) => (
                <li key={`set-${k}`} className="flex items-center gap-3 py-2 text-[15px]">
                  <span className="w-16 shrink-0 tabular-nums font-semibold text-[var(--text)]">{k}</span>
                  <Icon name="arrowRight" size={14} className="shrink-0 text-[var(--quiet)]" />
                  <span className="min-w-0 flex-1 text-[var(--text)]">{v}</span>
                  <button type="button" onClick={() => { const next = { ...draft.lhaAreaOverrides }; delete next[k]; set('lhaAreaOverrides', next); }}
                    aria-label={`Remove the correction for ${k}`} className="grid h-9 w-9 shrink-0 place-items-center rounded text-[var(--action)] hover:bg-[var(--soft)]">
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. N17 or Barnet" aria-label="Postcode district, sector or borough" maxLength={24}
              className="min-h-[44px] w-36 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2.5 tabular-nums text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
            <Icon name="arrowRight" size={14} className="text-[var(--quiet)]" />
            <BrmaSelect value={area} onChange={setArea} placeholder="Choose the area…" label="Correct area"
              className="min-h-[44px] max-w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]" />
            <button type="button" onClick={addOverride} disabled={!district.trim() || !area || setPostcode.isPending}
              className={`${WORD_LINK} disabled:opacity-40`}>
              Add correction
            </button>
          </div>
          {typed && (
            <p className="m-0 text-[14px] text-[var(--quiet)]">
              {typed.district}{whereWords(typed) ? ` (${whereWords(typed)})` : ''} is {typed.area ? `now ${typed.area.brma}, ${areaSource(typed.area)}.` : 'not known to Keel yet.'}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

const FIRST = 6;

/** The homes whose LHA area nobody is sure of, each with the areas it could be: tap the right one and it leaves the list. */
function AreasToCheck({ groups, n }: { groups: AreaToCheck[]; n: number }) {
  const [all, setAll] = useState(false);
  if (!n) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="m-0 text-[16px] font-semibold text-[var(--text)]">{n} {n === 1 ? 'home has' : 'homes have'} an area to check</h4>
      <p className="m-0 text-[14px] text-[var(--quiet)]">
        The area sets the LHA, so it decides who a home is offered to. Look the postcode up on LHA Direct, then tap the right one. It saves straight away.
      </p>
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] border-y border-[var(--line)] p-0">
        {(all ? groups : groups.slice(0, FIRST)).map(({ homes, doubt }) => (
          <li key={homes[0].id} className="flex flex-col items-start gap-1.5 py-3">
            <span className="text-[15px] font-semibold text-[var(--text)]">{homes[0].address_line}{homes.length > 1 && <span className="font-normal text-[var(--quiet)]"> and {homes.length - 1} more at {homes[0].postcode}</span>}</span>
            <span className="text-[14px] text-[var(--quiet)]">{doubt.why}</span>
            <AreaChoices homes={homes} options={doubt.options} />
          </li>
        ))}
      </ul>
      {groups.length > FIRST && <button type="button" className={`${WORD_LINK} self-start`} onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${n}`}</button>}
    </section>
  );
}

/** Load the gov.uk rates CSV: where it came from, the day it applies from, a look at what was read, then load. */
function GovImport() {
  const load = useLoadLhaRates();
  const { toast } = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [unit, setUnit] = useState<'auto' | 'weekly' | 'monthly'>('auto');
  const [url, setUrl] = useState('');
  const [from, setFrom] = useState('');
  const read = useMemo((): { file: GovLhaFile } | { error: string } | null => {
    if (!text) return null;
    try { return { file: parseGovLhaCsv(text, unit) }; } catch (e) { return { error: (e as Error).message }; }
  }, [text, unit]);
  const f = read && 'file' in read ? read.file : null;
  const count = f ? Object.keys(f.rates).length : 0;
  const urlOk = /^https:\/\/[^\s/]+\.[^\s]+$/.test(url.trim());
  const samples = f ? SAMPLES.filter((n) => f.rates[n]).slice(0, 3) : [];
  const reset = () => { setText(null); setFileName(''); setUnit('auto'); setUrl(''); setFrom(''); };

  const go = () => {
    if (!f || !urlOk || !from) return;
    load.mutate({ rows: rowsForDatabase(f, url.trim(), from), areas: count }, {
      onSuccess: () => { toast(`Loaded ${count} areas, applying from ${shortDate(from)}`, 'success'); reset(); },
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="text-[16px] font-semibold text-[var(--text)]">Load rates from gov.uk</div>
      <p className="m-0 text-[14px] text-[var(--quiet)]">
        Download the LHA rates CSV from gov.uk, then choose it here with the page it came from and the day the rates apply from. Weekly figures are changed to the monthly
        Universal Credit amount (× 52 ÷ 12). Nothing is typed in by hand.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-[14px] font-medium text-[var(--quiet)]">gov.uk page the CSV came from</span>
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.gov.uk/government/publications/..." className={`${input} w-full`} />
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-[14px] font-medium text-[var(--quiet)]">Rates apply from</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${input} w-full`} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={file} type="file" accept=".csv,text/csv" className="hidden"
          onChange={async (e) => { const fl = e.target.files?.[0]; if (fl) { setText(await fl.text()); setFileName(fl.name); setUnit('auto'); } e.target.value = ''; }} />
        <Button onClick={() => file.current?.click()}><Icon name="plus" size={14} />{fileName ? 'Choose a different CSV' : 'Choose the CSV'}</Button>
        {fileName && <span className="min-w-0 break-all text-[14px] text-[var(--quiet)]">{fileName}</span>}
      </div>

      {read && 'error' in read && <p className="m-0 text-[14px] text-[var(--danger)]">{read.error}</p>}
      {f && (
        <div className="flex flex-col gap-2 border-l-2 border-[var(--text)] pl-4 text-[14px] text-[var(--text)]">
          <div><strong>{count} areas read.</strong> The file's figures are {f.unit}
            {f.unitFrom === 'heading' ? ' (from its headings)' : f.unitFrom === 'size' ? ' (judged from their size)' : ''}{f.unit === 'weekly' ? ', shown here as monthly' : ''}.</div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[14px] text-[var(--quiet)]">The figures are</span>
            <button type="button" className={chip(f.unit === 'weekly')} onClick={() => setUnit('weekly')}>Weekly</button>
            <button type="button" className={chip(f.unit === 'monthly')} onClick={() => setUnit('monthly')}>Monthly</button>
          </div>
          {samples.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[14px]">
              {samples.map((n) => (
                <li key={n}><strong>{n}:</strong> {f.rates[n].map((v, i) => `${pounds(v)} ${SIZES[i]}`).join(', ')}
                  <span className="text-[var(--quiet)]"> (1 bed {pounds(monthlyToWeekly(f.rates[n][1]))} a week)</span></li>
              ))}
            </ul>
          )}
          <p className="m-0 text-[14px] text-[var(--quiet)]">Check these against the gov.uk page before loading.</p>
          {lhaLooksRounded(f.rates) && (
            <p className="keel-due m-0 text-[14px]">
              Most of these monthly figures are whole pounds, so this file looks rounded. gov.uk&apos;s weekly figures give monthly rates to the
              penny (£230.14 a week is £997.27 a month): use the file with weekly figures, or pick Weekly above if these are weekly.
            </p>
          )}
          {f.newNames.length > 0 && (
            <p className="keel-due m-0 text-[14px]">
              {f.newNames.length} {f.newNames.length === 1 ? 'name' : 'names'} Keel does not know yet: {f.newNames.slice(0, 6).join(', ')}{f.newNames.length > 6 ? '…' : ''}.
              Postcode estimates use the names Keel knows, so a different spelling of a London area would leave it without a rate.
            </p>
          )}
          {f.incomplete.length > 0 && (
            <p className="keel-due m-0 text-[14px]">Left out for a missing size: {f.incomplete.join(', ')}.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button busy={load.isPending} variant="primary" disabled={!urlOk || !from || load.isPending} onClick={go}>
              {load.isPending ? 'Loading…' : `Load ${count} areas${from ? `, applying from ${shortDate(from)}` : ''}`}
            </Button>
            <button type="button" className={WORD_LINK} disabled={load.isPending} onClick={reset}>Cancel</button>
            {(!urlOk || !from) && <span className="text-[14px] text-[var(--quiet)]">Add the gov.uk page and the date first.</span>}
          </div>
        </div>
      )}
    </div>
  );
}
