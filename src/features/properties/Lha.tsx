import { useState } from 'react';
import { Button, Icon, useToast } from '../../components/ui';
import { useLhaDatabase, usePeople, useSaveSettings, useSetLhaArea, useSetPostcodeBrma, useSettings } from '../../lib/hooks';
import { activeSettings } from '../../lib/settings';
import {
  areaDoubt, areaSource, brmaGroups, districtFor, LHA_DIRECT_URL, lhaCheck, lhaSizeOf, lhaSourceWords, lhaTable, lhaVerified, lhaWords, lookupPostcode, overLha, rateFor, searchPlaces, sizeWords,
} from '../../lib/lha';
import type { LhaCheck, PostcodeLookup, PropertyForLha } from '../../lib/lha';
import type { Property } from '../../lib/types';
import { poundsAsGiven, poundsRounded } from '../../lib/format';

const pounds = poundsAsGiven;

function tone(c: LhaCheck): { bg: string; fg: string } {
  if (c.status === 'under' || c.status === 'at') return { bg: 'var(--soft)', fg: 'var(--good)' };
  // over LHA is a stop: officers cannot place a client into a shortfall
  if (c.status === 'over') return { bg: 'var(--danger-soft)', fg: 'var(--danger)' };
  return { bg: 'var(--soft)', fg: 'var(--text)' };
}

/** "£36 over LHA" / "£120 under LHA" / "At LHA", coloured, with the detail on hover. */
export function LhaChip({ property }: { property: PropertyForLha }) {
  const c = lhaCheck(property);
  if (!c) return null;
  const t = tone(c);
  const overLeeway = c.status === 'over' && (c.diff ?? 0) > activeSettings().lhaLeeway;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-[13px] ${overLeeway ? 'font-semibold' : 'font-medium'}`} style={{ color: t.fg }}
      title={`${sizeWords(c.size)} LHA in ${c.area.brma}: ${pounds(c.rate)} pcm${c.area.how === 'estimated' ? ' (area estimated)' : ''}. Rates: ${lhaSourceWords()}`}>
      {c.status === 'over' && <Icon name="alert" size={13} />}{lhaWords(c)}
    </span>
  );
}

/** The areas a home could be in, each with its LHA and what that makes the rent: tap the right one and it is settled. */
export function AreaChoices({ homes, options }: { homes: Property[]; options: string[] }) {
  const setLha = useSetLhaArea();
  const { toast } = useToast();
  const [p] = homes;
  const size = lhaSizeOf(p);
  const pick = (area: string) => setLha.mutate({ properties: homes, area }, {
    onSuccess: () => toast(`${homes.length > 1 ? `${homes.length} homes` : p.address_line.split(',')[0]} set to ${area}`, 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  const going = setLha.isPending ? setLha.variables?.area : null;
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`LHA area of ${p.address_line}`}>
      {options.map((name) => {
        const rate = size ? rateFor(name, size) : null;
        const gap = rate !== null && p.rent_pcm != null ? p.rent_pcm - rate : null;
        return (
          <Button key={name} type="button" busy={going === name} disabled={setLha.isPending} onClick={() => pick(name)} className="min-h-0 max-w-full px-3 py-1.5 text-left text-[13px]">
            <span>{name}{rate !== null && <span className="font-normal tabular-nums text-[var(--quiet)]">, {sizeWords(size!)} {pounds(rate)}{overLha(gap) ? `, rent ${poundsRounded(gap!)} over` : ''}</span>}</span>
          </Button>
        );
      })}
      <BrmaSelect value="" placeholder={options.length ? 'Another area…' : 'Pick its LHA area…'} label={`Another LHA area for ${p.address_line}`} onChange={(v) => { if (v) pick(v); }}
        className="h-10 max-w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[14px] text-[var(--text)] pointer-coarse:h-11" />
      <a href={LHA_DIRECT_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-[36px] items-center gap-1 text-[13px] font-semibold text-[var(--action)] hover:underline">
        Check {p.postcode?.trim() || 'it'} on LHA Direct <Icon name="arrowRight" size={12} className="-rotate-45" />
      </a>
    </div>
  );
}

/** On a home whose LHA area nobody is sure of: why, and the areas it could be. Nothing once it is settled. */
function AreaNotCertain({ property }: { property: Property }) {
  const d = areaDoubt(property);
  if (!d) return null;
  return (
    <div className="keel-note flex flex-col items-start gap-2 text-[14px]">
      <span><strong className="font-semibold">LHA area not certain.</strong> {d.why}</span>
      <AreaChoices homes={[property]} options={d.options} />
    </div>
  );
}

/** The LHA a home is measured against, with a way to correct its area. How far under or over is beside its rent (LhaChip). */
export function LhaLine({ property }: { property: Property }) {
  const c = lhaCheck(property);
  const [editing, setEditing] = useState(false);
  const district = districtFor(property);

  if (!c) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-[var(--quiet)]">
          LHA: {property.postcode || property.borough ? 'size not known' : 'area not known (no postcode)'}
          <button type="button" onClick={() => setEditing(true)} className="min-h-[28px] font-semibold text-[var(--action)] hover:underline">Set the LHA area</button>
          {editing && <AreaEditor property={property} district={district} current={null} onClose={() => setEditing(false)} />}
        </div>
        {!editing && <AreaNotCertain property={property} />}
      </div>
    );
  }

  const source = c.area.how === 'set' ? 'Set by hand' : c.area.how === 'team' ? `Team setting for ${c.area.basis}` : `Estimated from ${c.area.basis}: check on LHA Direct if unsure`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-[var(--quiet)]">
        <span>{sizeWords(c.size)} LHA is <span className="font-medium tabular-nums text-[var(--text)]">{pounds(c.rate)}</span> in <span title={source}>{c.area.brma}</span>{c.area.how === 'estimated' ? ' (area estimated)' : ''}{!lhaVerified() && <span title={lhaSourceWords()}> (rate not checked)</span>}</span>
        {!editing && <button type="button" onClick={() => setEditing(true)} aria-label={`Change the LHA area, now ${c.area.brma}`} className="min-h-[28px] font-semibold text-[var(--action)] hover:underline">Change area</button>}
      </div>
      {editing ? <AreaEditor property={property} district={district} current={c.area.brma} onClose={() => setEditing(false)} /> : <AreaNotCertain property={property} />}
    </div>
  );
}

function AreaEditor({ property, district, current, onClose }: { property: Property; district: string | null; current: string | null; onClose: () => void }) {
  const [area, setArea] = useState(current ?? '');
  const [everywhere, setEverywhere] = useState(false);
  const setLha = useSetLhaArea();
  const save = useSaveSettings();
  const setPostcode = useSetPostcodeBrma();
  const lhaDb = useLhaDatabase();
  const { settings } = useSettings();
  const people = usePeople();
  const { toast } = useToast();
  const busy = setLha.isPending || save.isPending || setPostcode.isPending;

  const apply = () => {
    if (!area) return;
    if (everywhere && district && lhaDb.ready) {
      // once 0018 is in, a district correction is kept in the database, checked by hand
      setPostcode.mutate({ prefix: district, brma: area, note: `Checked for ${property.address_line}` }, {
        onSuccess: () => { toast(`Every ${district} property now uses ${area}`, 'success'); onClose(); },
        onError: (e) => toast((e as Error).message, 'danger'),
      });
      return;
    }
    if (everywhere && district) {
      save.mutate({ scope: 'team', value: { ...settings, lhaAreaOverrides: { ...settings.lhaAreaOverrides, [district]: area } } }, {
        onSuccess: () => { toast(`Every ${district} property now uses ${area}`, 'success'); onClose(); },
        onError: (e) => toast((e as Error).message, 'danger'),
      });
      return;
    }
    setLha.mutate({ properties: [property], area }, {
      onSuccess: () => { toast(`LHA area set to ${area}`, 'success'); onClose(); },
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  const useEstimate = () => setLha.mutate({ properties: [property], area: null }, {
    onSuccess: () => { toast('Back to the estimated LHA area', 'success'); onClose(); },
    onError: (e) => toast((e as Error).message, 'danger'),
  });

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px]">
      <BrmaSelect value={area} onChange={setArea} placeholder="Choose the LHA area…"
        className="h-10 max-w-[240px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[14px] text-[var(--text)]" />
      {district && (lhaDb.ready ? people.isOwner : people.canEditTeam) && (
        <label className="inline-flex min-h-[40px] items-center gap-2 text-[var(--text)]">
          <input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} className="h-5 w-5 accent-[var(--action)]" />
          Use for every {district} property
        </label>
      )}
      <button type="button" onClick={apply} disabled={!area || busy}
        className="min-h-[40px] rounded-md border border-[var(--edge)] px-3 font-semibold text-[var(--action)] hover:border-[var(--action)] disabled:opacity-40">Save area</button>
      {property.lha_area && <button type="button" onClick={useEstimate} disabled={busy} className="min-h-[40px] font-semibold text-[var(--action)] hover:underline">Use the estimate</button>}
      <button type="button" onClick={onClose} className="min-h-[40px] font-semibold text-[var(--action)] hover:underline">Cancel</button>
      <a href={LHA_DIRECT_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center gap-1 font-semibold text-[var(--action)] hover:underline">
        Check on LHA Direct <Icon name="arrowRight" size={12} className="-rotate-45" />
      </a>
      <span className="w-full text-[12px] text-[var(--quiet)]">Rates: {lhaTable().year}, {lhaSourceWords()}.</span>
    </div>
  );
}

const SHOW_ALL = '__all';

/** LHA areas: London and the home counties first; the rest of England only when asked for. */
export function BrmaSelect({ value, onChange, placeholder, className, label = 'LHA area' }: {
  value: string; onChange: (brma: string) => void; placeholder?: string; className?: string; label?: string;
}) {
  const [all, setAll] = useState(false);
  return (
    <select value={value} aria-label={label} className={className}
      onChange={(e) => (e.target.value === SHOW_ALL ? setAll(true) : onChange(e.target.value))}>
      {placeholder && <option value="">{placeholder}</option>}
      {brmaGroups(all, value).map(([group, names]) => (
        <optgroup key={group} label={group}>
          {names.map((n) => <option key={n} value={n}>{n}</option>)}
        </optgroup>
      ))}
      {!all && <option value={SHOW_ALL}>Show the rest of England…</option>}
    </select>
  );
}

/** "Golders Green, Hampstead Garden Suburb, Barnet" */
export const whereWords = (l: PostcodeLookup) => [l.places, l.borough && !l.places?.includes(l.borough) ? l.borough : null].filter(Boolean).join(', ');

/** Type a postcode or a place and see where it is, its LHA area and the rates; or pick an area. */
export function LhaLookup() {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState('Outer North London');
  const hit = lookupPostcode(q);
  const places = hit ? [] : searchPlaces(q);
  const shown = hit?.area?.brma ?? (places.length === 1 ? places[0].area?.brma : null) ?? (q.trim() ? null : pick);
  const rates = shown ? lhaTable().rates[shown] ?? [] : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 focus-within:border-[var(--action)]">
          <Icon name="search" size={16} className="text-[var(--quiet)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Postcode or place, e.g. NW11 or Golders Green"
            aria-label="Postcode or place" className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--text)] outline-none" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear" className="text-[var(--quiet)] hover:text-[var(--text)]"><Icon name="x" size={14} /></button>}
        </span>
        <span className="text-[13px] text-[var(--quiet)]">or</span>
        <BrmaSelect value={pick} onChange={(v) => { setPick(v); setQ(''); }} label="Look up an LHA area"
          className="h-10 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]" />
      </div>

      {hit && (
        <div className="text-[15px] text-[var(--text)]">
          <strong className="tabular-nums">{hit.district}</strong>
          {whereWords(hit) && <span className="text-[var(--quiet)]">, {whereWords(hit)}</span>}
          {hit.area ? (
            <> <Icon name="arrowRight" size={14} className="mx-1 inline align-[-2px] text-[var(--quiet)]" />
              <strong>{hit.area.brma}</strong> <span className="text-[13px] text-[var(--quiet)]">({areaSource(hit.area)})</span></>
          ) : (
            <span className="block text-[13px] keel-due">
              Keel does not know this district's LHA area. Check it on LHA Direct, then add it under Area corrections in Team settings.
            </span>
          )}
        </div>
      )}
      {!hit && places.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px]">
          {places.map((l) => (
            <li key={l.district}>
              <button type="button" onClick={() => setQ(l.district)} className="text-left hover:underline">
                <strong className="tabular-nums text-[var(--text)]">{l.district}</strong>
                <span className="text-[var(--quiet)]">, {whereWords(l)}{l.area ? `. LHA area ${l.area.brma}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!hit && places.length === 0 && q.trim().length > 0 && (
        <p className="m-0 text-[13px] text-[var(--quiet)]">No postcode or place matches "{q.trim()}". Try the start of a postcode, like NW11 or HA8.</p>
      )}

      {shown && (
        <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
          {['Shared room', '1 bed', '2 bed', '3 bed', '4 bed'].map((label, i) => (
            <div key={label} className="rounded-md bg-[var(--card)] px-2 py-2">
              <div className="text-[12px] text-[var(--quiet)]">{label}</div>
              <div className="tabular-nums text-[15px] font-semibold text-[var(--text)]">{rates[i] != null && Number.isFinite(rates[i]) ? pounds(rates[i]) : 'None'}</div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--quiet)]">
        <span>{shown ? `${shown}, monthly, ${lhaTable().year} (${lhaSourceWords()}).` : ''} Studios and en-suite rooms use the 1 bed rate; other rooms the shared rate.</span>
        <a href={LHA_DIRECT_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--action)] hover:underline">
          Check an exact address on LHA Direct <Icon name="arrowRight" size={12} className="-rotate-45" />
        </a>
      </div>
    </div>
  );
}
