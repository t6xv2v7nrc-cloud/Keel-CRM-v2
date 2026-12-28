import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Help, Icon } from '../../components/ui';
import { useOfficers, usePeople } from '../../lib/hooks';
import { officerPlaces } from '../../lib/officerMap';
import type { OfficerPlace } from '../../lib/officerMap';
import { poundsRounded, shortDate } from '../../lib/format';
import { lhaCheck, lhaWords, rentShown } from '../../lib/lha';
import { POSTCODE_PLACES } from '../../data/postcode-places';
import { nearestWithHomes } from '../../lib/boroughMap';
import { boroughOf } from '../../lib/councilPlaces';
import { clientAreas, placeKey } from '../../lib/geo';
import { overTheirLha } from '../../lib/matchRules';
import type { RuledMatch } from '../../lib/matchRules';
import { availabilityOf, daysSinceConfirmed } from '../../lib/recheck';
import { lookOf, officesOf, sharesOf } from '../../lib/providerColours';
import type { Office, Share } from '../../lib/providerColours';
import { isActive } from '../../lib/search';
import { waLink } from '../../lib/whatsapp';
import type { Applicant, Property, Provider } from '../../lib/types';
import type { MapControls, PropertyMapProps } from './PropertyMap';
import { ProviderKey, ProviderTag } from '../properties/ProviderTag';
import { homeRent } from './rent';

// Leaflet only loads when a map is opened
const PropertyMap = lazy(() => import('./PropertyMap'));

export function LazyMap(props: PropertyMapProps) {
  return (
    <Suspense fallback={<div className="grid place-items-center rounded-[10px] bg-[var(--paper-2)] text-[13px] text-[var(--ink-muted)]" style={{ height: props.height ?? 480 }}>Loading the map…</div>}>
      <PropertyMap {...props} />
    </Suspense>
  );
}

/** What the shading on a client's map means. */
export function AreaKey() {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--ink-muted)]">
      <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-4 rounded-sm bg-[var(--accent)] opacity-40" /> Places they named</span>
      <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-4 rounded-sm bg-[var(--accent)] opacity-15" /> Wider area</span>
    </span>
  );
}

// ── What the map shows, set behind the Filters button ──────────────

export interface MapChoices {
  client: string; setClient: (name: string) => void; officers: boolean; setOfficers: (on: boolean) => void; offices: boolean; setOffices: (on: boolean) => void;
}

const remember = (key: string, on: boolean) => { try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* fine */ } };

/** The client whose homes and areas the map shows, and whether providers' offices (on as standard) and housing officers
 *  are on it (off: the Councils page has a map of its own). Both are remembered on this device. */
export function useMapChoices(): MapChoices {
  const [client, setClient] = useState('');
  const [officers, setOn] = useState(() => { try { return localStorage.getItem('keel-map-officers') === '1'; } catch { return false; } });
  const setOfficers = (on: boolean) => { setOn(on); remember('keel-map-officers', on); };
  const [offices, setOfficesOn] = useState(() => { try { return localStorage.getItem('keel-map-offices') !== '0'; } catch { return true; } });
  const setOffices = (on: boolean) => { setOfficesOn(on); remember('keel-map-offices', on); };
  return { client, setClient, officers, setOfficers, offices, setOffices };
}

const byName = (applicants: Applicant[]) => applicants.filter((a) => isActive(a)).sort((a, b) => a.full_name.localeCompare(b.full_name));
export const clientNamed = (applicants: Applicant[], name: string) => (name.trim() ? applicants.find((a) => isActive(a) && a.full_name.toLowerCase() === name.trim().toLowerCase()) ?? null : null);

/** The map's own choices, in the Filters panel. */
export function MapFilters({ choices, applicants, providers }: { choices: MapChoices; applicants: Applicant[]; providers: Provider[] }) {
  const { canEditTeam } = usePeople();
  const offices = useMemo(() => officesOf(providers).length, [providers]);
  const switchedOn = providers.filter((p) => p.active).length;
  const { officers: records } = useOfficers();
  const count = useMemo(() => officerPlaces(records, applicants).places.reduce((s, p) => s + p.officers.length, 0), [records, applicants]);
  const active = useMemo(() => byName(applicants), [applicants]);
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <label className="flex min-w-0 flex-1 basis-[220px] flex-col gap-1">
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-muted)]">Homes for one client <Help topic="map" /></span>
        <span className="flex min-h-[40px] items-center gap-2 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 focus-within:border-[var(--accent)]">
          <Icon name="user" size={16} className="shrink-0 text-[var(--ink-muted)]" />
          <input list="keel-map-clients" value={choices.client} onChange={(e) => choices.setClient(e.target.value)} placeholder="Type their name"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--ink)] outline-none" />
          {choices.client && <button type="button" onClick={() => choices.setClient('')} aria-label="Clear client" className="grid h-8 w-8 shrink-0 place-items-center text-[var(--ink-muted)] hover:text-[var(--ink)]"><Icon name="x" size={14} /></button>}
          <datalist id="keel-map-clients">{active.map((a) => <option key={a.id} value={a.full_name} />)}</datalist>
        </span>
      </label>
      {offices > 0 && (
        <label className="flex min-h-[44px] items-center gap-2 text-[14px] text-[var(--ink)]">
          <input type="checkbox" checked={choices.offices} onChange={(e) => choices.setOffices(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
          Providers&apos; offices ({offices})
        </label>
      )}
      {canEditTeam && offices < switchedOn && (
        <Link to="/settings?tab=providers" className="inline-flex min-h-[44px] items-center text-[13px] text-[var(--link)] hover:underline">
          {offices ? `Add the other ${switchedOn - offices === 1 ? 'office' : `${switchedOn - offices} offices`}` : 'Add providers\' offices'}
        </Link>
      )}
      {count > 0 && (
        <label className="flex min-h-[44px] items-center gap-2 text-[14px] text-[var(--ink)]">
          <input type="checkbox" checked={choices.officers} onChange={(e) => choices.setOfficers(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
          Housing officers ({count})
        </label>
      )}
    </div>
  );
}

/** Properties page, map view: the homes in the list on a map of London. Tap a borough for its homes, or a home for its card,
 *  over the foot of the map. The borough is the same one Filters and the list go by. */
export function MapView({ properties, everyone, borough, onBorough, provider, onProvider, onList, matches, applicants, providers, choices, renderCard }: {
  /** the homes to show, in every borough */
  properties: Property[];
  /** the same from every provider, for the key: one tap from one provider's homes to the next's */
  everyone: Property[];
  /** the provider Filters is on: an id, 'none' for homes with nobody set, or null */
  provider: string | null;
  onProvider: (key: string | null) => void;
  borough: string | null;
  onBorough: (name: string | null) => void;
  /** the same homes as a list */
  onList: () => void;
  matches: Map<string, RuledMatch[]>;
  applicants: Applicant[];
  providers: Provider[];
  choices: MapChoices;
  renderCard: (p: Property) => ReactNode;
}) {
  const [selected, setSelected] = useState<string[] | null>(null);
  const [one, setOne] = useState<string | null>(null); // a home picked from a borough's list: that one, not its neighbours at the address
  const [council, setCouncil] = useState<string | null>(null);
  const [officeOf, setOfficeOf] = useState<string | null>(null);
  const { officers: records } = useOfficers();
  const officers = useMemo(() => (choices.officers ? officerPlaces(records, applicants) : null), [choices.officers, records, applicants]);
  const picked = council ? officers?.places.find((p) => p.council === council) ?? null : null;
  const focus = clientNamed(applicants, choices.client);
  // one client: only the homes that suit them, by the same rules as everywhere else
  const suits = useMemo(() => (focus ? (p: Property) => !!matches.get(p.id)?.some((m) => m.applicant.id === focus.id) : null), [matches, focus]);
  const everywhere = useMemo(() => (suits ? properties.filter(suits) : properties), [properties, suits]);
  // whose homes they are: each provider its own colour, and how many each has in the key
  const look = useMemo(() => (p: Property) => lookOf(p, providers), [providers]);
  const key = useMemo(() => sharesOf(everyone.filter((p) => (!suits || suits(p)) && (!borough || boroughOf(p) === borough)).map(look)), [everyone, suits, borough, look]);
  const shares = useMemo(() => {
    const by = new Map<string, Property[]>();
    for (const p of everywhere) { const b = boroughOf(p); if (b) by.set(b, [...(by.get(b) ?? []), p]); }
    return new Map([...by].map(([b, list]): [string, Share[]] => [b, sharesOf(list.map(look))]));
  }, [everywhere, look]);
  const from = useMemo(() => sharesOf(everywhere.map(look)), [everywhere, look]);
  const offices = useMemo(() => (choices.offices ? officesOf(providers).filter((o) => !provider || o.provider.id === provider) : []), [choices.offices, providers, provider]);
  const office = officeOf ? offices.find((o) => o.provider.id === officeOf) ?? null : null;
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const p of everywhere) { const b = boroughOf(p); if (b) c.set(b, (c.get(b) ?? 0) + 1); }
    return c;
  }, [everywhere]);
  const homes = useMemo(() => (borough ? everywhere.filter((p) => boroughOf(p) === borough) : everywhere), [everywhere, borough]);
  const boroughs = useMemo(() => ({ counts, picked: borough, onPick: onBorough, shares: from.length > 1 ? shares : null }), [counts, borough, shares, from]); // eslint-disable-line react-hooks/exhaustive-deps
  const unplaced = homes.filter((p) => !placeKey(p));
  const here = one ? homes.filter((p) => p.id === one) : selected ? homes.filter((p) => selected.includes(placeKey(p) ?? '')) : [];
  const pick = (keys: string[] | null, id: string | null = null) => { setSelected(keys); setOne(id); if (keys) { setCouncil(null); setOfficeOf(null); } };
  const close = () => { pick(null); setCouncil(null); setOfficeOf(null); };
  useEffect(close, [choices.client, choices.officers, choices.offices, borough, provider]); // eslint-disable-line react-hooks/exhaustive-deps
  // the full card below the map, brought into view
  const showCard = (id: string, c: MapControls) => {
    c.exitFullScreen();
    window.setTimeout(() => document.getElementById(`map-card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  return (
    <div className="flex flex-col gap-3">
      {focus && (
        <div className="flex items-center gap-x-4 rounded-md bg-[var(--accent-soft)] py-1 pl-3 pr-1 text-[13px] text-[var(--accent-ink)]">
          <span className="min-w-0 flex-1"><strong>{everywhere.length} of {properties.length}</strong> homes suit <strong>{focus.full_name}</strong> · {clientAreas(focus).label}</span>
          <span className="hidden md:block"><AreaKey /></span>
          <button type="button" onClick={() => choices.setClient('')} aria-label="Show every home" title="Show every home" className="grid h-10 w-10 shrink-0 place-items-center rounded-md hover:bg-[var(--surface)]"><Icon name="x" size={16} /></button>
        </div>
      )}

      <LazyMap properties={homes} focus={focus} selected={selected} onSelect={(k) => pick(k)} boroughs={boroughs}
        height={focus ? 'calc(var(--map-h) - 62px)' : 'var(--map-h)'} officers={officers?.places} selectedCouncil={council} onSelectCouncil={(c) => { setCouncil(c); if (c) { pick(null); setOfficeOf(null); } }}
        look={look} shade={from.length === 1 ? from[0].hex : null} offices={offices} selectedOffice={officeOf} onSelectOffice={(id) => { setOfficeOf(id); if (id) { pick(null); setCouncil(null); } }}
        legend={key.length > 1 || provider ? <ProviderKey shares={key} picked={provider} onPick={onProvider} /> : undefined}
        sheet={picked ? (c) => <CouncilSheet place={picked} onClose={close} onMore={() => { c.exitFullScreen(); window.setTimeout(() => document.getElementById('map-council')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }} />
          : office ? <OfficeSheet office={office} homes={key.find((s) => s.key === office.provider.id)?.n ?? 0} where={borough} only={provider === office.provider.id} onOnly={onProvider} onClose={close} />
          : here.length ? (c) => <PlaceSheet properties={here} matches={matches} providers={providers} focus={focus} onClose={close} onCard={(id) => showCard(id, c)}
            back={borough ? `All ${homes.length} in ${borough}` : null} />
          : borough ? (c) => <BoroughSheet name={borough} homes={homes} counts={counts} focus={focus} providers={providers} onClose={() => onBorough(null)} onBorough={onBorough}
            onHome={(p) => pick([placeKey(p) ?? ''].filter(Boolean), p.id)} onList={() => { c.exitFullScreen(); onList(); }} />
          : undefined} />

      {picked ? <div id="map-council" className="scroll-mt-[var(--land)]"><CouncilOfficers place={picked} /></div> : here.length > 0 && (
        <div className="flex flex-col gap-4">{here.map((p) => <div key={p.id} id={`map-card-${p.id}`} className="scroll-mt-[var(--land)]">{renderCard(p)}</div>)}</div>
      )}
      {!borough && !here.length && !picked && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">
          Tap a borough to see its homes: the number is how many, darker means more, and the bar under it is whose they are. Tap a provider to see only theirs. Borough outlines contain OS and ONS data &copy; Crown copyright.
        </p>
      )}
      {officers && officers.unplaced.length > 0 && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]" title={officers.unplaced.map((o) => o.name).join('\n')}>
          {officers.unplaced.length} housing {officers.unplaced.length === 1 ? 'officer has' : 'officers have'} no council recorded, so {officers.unplaced.length === 1 ? 'is' : 'are'} not on the map (add it on Councils).
        </p>
      )}
      {!borough && unplaced.length > 0 && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]" title={unplaced.map((p) => p.address_line).join('\n')}>
          {unplaced.length} {unplaced.length === 1 ? 'home has' : 'homes have'} no postcode, so {unplaced.length === 1 ? 'it has' : 'they have'} no pin. Open {unplaced.length === 1 ? 'its' : 'their'} borough or the list to see {unplaced.length === 1 ? 'it' : 'them'}.
        </p>
      )}
    </div>
  );
}

const firstName = (a: Applicant) => a.full_name.split(' ')[0];

/** Over the foot of the map, after a tap on a borough: its homes, cheapest first, each a tap from its card and its pin. With
 *  none there, the nearest boroughs that have some. */
function BoroughSheet({ name, homes, counts, focus, providers, onClose, onBorough, onHome, onList }: {
  name: string; homes: Property[]; counts: ReadonlyMap<string, number>; focus: Applicant | null; providers: Provider[];
  onClose: () => void; onBorough: (name: string) => void; onHome: (p: Property) => void; onList: () => void;
}) {
  const list = useMemo(() => homes.map((p) => ({ p, rent: homeRent(p) })).sort((a, b) => (a.rent ?? Infinity) - (b.rent ?? Infinity) || a.p.address_line.localeCompare(b.p.address_line)), [homes]);
  const rents = list.map((x) => x.rent).filter((r): r is number => r !== null);
  const near = homes.length ? [] : nearestWithHomes(name, counts);
  const who = focus ? ` that ${homes.length === 1 ? 'suits' : 'suit'} ${firstName(focus)}` : '';
  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-1 border-b border-[var(--line)] bg-[var(--surface)] py-2 pl-4 pr-2">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 truncate text-[15px] font-semibold leading-tight text-[var(--ink)]">{name}</h2>
          <div className="truncate text-[13px] text-[var(--ink-muted)]">
            {homes.length} {homes.length === 1 ? 'home' : 'homes'}{who}{rents.length > 0 && ` · ${poundsRounded(rents[0])}${rents.length > 1 && rents[rents.length - 1] !== rents[0] ? ` to ${poundsRounded(rents[rents.length - 1])}` : ''}`}
          </div>
        </div>
        {homes.length > 0 && !focus && (
          <button type="button" onClick={onList} className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[var(--link)] hover:bg-[var(--surface-2)]">
            <Icon name="list" size={15} />As a list
          </button>
        )}
        <button type="button" onClick={onClose} aria-label={`Close ${name}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Icon name="x" size={18} /></button>
      </div>
      {homes.length === 0 && (
        <div className="flex flex-col gap-2 px-4 py-3 text-[14px] text-[var(--ink)]">
          <p className="m-0">None of the homes you are showing are in {name}.{near.length > 0 && ' The nearest are in:'}</p>
          {near.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {near.map((b) => (
                <button key={b.name} type="button" onClick={() => onBorough(b.name)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--accent)]">
                  {b.name}<span className="text-[12px] font-semibold text-[var(--ink-muted)]">{b.n}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {list.map(({ p }) => {
          const lha = lhaCheck(p);
          return (
            <li key={p.id}>
              <button type="button" onClick={() => onHome(p)} className="flex min-h-[56px] w-full items-center gap-2 px-4 py-2 text-left hover:bg-[var(--surface-2)]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-[var(--ink)]">{p.address_line}</span>
                  <span className="block text-[13px] text-[var(--ink-muted)]">
                    <strong className="text-[var(--ink)]">{rentShown(p)}</strong> · {p.property_type || 'Type not stated'}
                    {lha && lha.status !== 'unknown' && <> · <span className={lha.status === 'over' ? 'text-[var(--danger)]' : ''}>{lhaWords(lha)}</span></>}
                    {p.status === 'under_offer' && ' · Under offer'}
                    {p.not_ready_at && <span className="font-medium text-[var(--danger)]"> · Not ready</span>}
                  </span>
                </span>
                <span className="shrink-0 text-[12px] font-medium text-[var(--ink-muted)]"><ProviderTag look={lookOf(p, providers)} /></span>
                <Icon name="chevronRight" size={16} className="shrink-0 text-[var(--ink-muted)]" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Over the foot of the map, after a tap on a home: its address, type, rent, LHA and provider, and the way to it. Homes at
 *  one address are a list of the same. */
function PlaceSheet({ properties, matches, providers, focus, onClose, onCard, back }: {
  properties: Property[]; matches: Map<string, RuledMatch[]>; providers: Provider[]; focus: Applicant | null;
  onClose: () => void; onCard: (id: string) => void;
  /** the way back to the borough's list, in words */
  back: string | null;
}) {
  const many = properties.length > 1;
  const place = placeKey(properties[0]);
  const directions = (to: string, icon = false) => (
    <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}`} target="_blank" rel="noreferrer" aria-label="Directions" title="Directions"
      className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] text-[13px] font-medium text-[var(--ink)] hover:border-[var(--accent)] ${icon ? 'w-10' : 'px-3'}`}>
      <Icon name="route" size={15} />{!icon && 'Directions'}
    </a>
  );
  const open = (id: string, words: string) => (
    <button type="button" onClick={() => onCard(id)}
      className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[13px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-strong)]">
      {words}<Icon name="arrowRight" size={15} />
    </button>
  );
  const closeButton = <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Icon name="x" size={18} /></button>;
  return (
    <div className="flex flex-col">
      {back && (
        <button type="button" onClick={onClose} className="flex min-h-[40px] items-center gap-1 border-b border-[var(--line)] px-3 text-left text-[13px] font-medium text-[var(--link)] hover:bg-[var(--surface-2)]">
          <Icon name="chevronLeft" size={15} />{back}
        </button>
      )}
      {many && (
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-1.5">
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[var(--ink)]">
            {properties.length} homes here<span className="font-normal text-[var(--ink-muted)]">{place ? ` · ${place}` : ''}{place && POSTCODE_PLACES[place.split(' ')[0]] ? `, ${POSTCODE_PLACES[place.split(' ')[0]]}` : ''}</span>
          </span>
          {place && directions(place, true)}
          {closeButton}
        </div>
      )}
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {properties.map((p) => {
          const lha = lhaCheck(p);
          const fits = (matches.get(p.id) ?? []).filter((m) => !overTheirLha(m));
          const best = fits[0]?.applicant;
          return (
            <li key={p.id} className="flex flex-col gap-2 px-4 py-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold leading-snug text-[var(--ink)]">{p.address_line}</div>
                  <div className="mt-0.5 text-[14px] text-[var(--ink)]">
                    <strong>{rentShown(p)}</strong> <span className="text-[var(--ink-muted)]">· {p.property_type || 'Type not stated'}{p.available_from ? ` · free ${shortDate(p.available_from)}` : ''}</span>
                  </div>
                </div>
                {many ? open(p.id, 'Open') : closeButton}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--ink-muted)]">
                <span className={`inline-flex rounded px-1.5 py-0.5 text-[12px] font-semibold ${lha?.status === 'over' ? 'bg-[var(--danger-soft)] text-[var(--danger)]' : lha ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'bg-[var(--chip-bg)] text-[var(--chip-fg)]'}`}>{lha ? lhaWords(lha) : 'LHA not worked out'}</span>
                <ProviderTag look={lookOf(p, providers)} long />
                {p.status === 'void' && availabilityOf(p) !== 'confirmed' && <span className="text-[var(--note-fg)]">Not confirmed for {daysSinceConfirmed(p)} days</span>}
                {p.not_ready_at && <span className="font-semibold text-[var(--danger)]">Not ready to send{p.not_ready_note ? `: ${p.not_ready_note}` : ''}</span>}
              </div>
              {!many && <div className="flex flex-wrap items-center gap-2">
                {open(p.id, 'Open the home')}
                {directions([p.address_line, p.postcode].filter(Boolean).join(', '))}
                {!focus && best && (
                  <span className="min-w-0 text-[13px] text-[var(--ink-muted)]">
                    Suits {fits.length === 1 ? '' : `${fits.length}, best `}<Link to={`/applicants/${best.id}`} className="font-medium text-[var(--link)] hover:underline">{fits.length === 1 ? best.full_name : firstName(best)}</Link>
                  </span>
                )}
              </div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Over the foot of the map, after a tap on a provider's office: where it is, how to reach them, and only their homes. */
function OfficeSheet({ office, homes, where, only, onOnly, onClose }: {
  office: Office; homes: number; where: string | null; only: boolean; onOnly: (key: string | null) => void; onClose: () => void;
}) {
  const p = office.provider;
  const link = 'inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--accent)]';
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[15px] font-semibold leading-snug text-[var(--ink)]"><ProviderTag look={office.look} long /></h2>
          <div className="mt-0.5 text-[14px] text-[var(--ink)]">{office.address}</div>
          <div className="text-[13px] text-[var(--ink-muted)]">Their office{p.contact_first_name ? ` · ask for ${p.contact_first_name}` : ''} · {homes} {homes === 1 ? 'home' : 'homes'} shown{where ? ` in ${where}` : ''}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Icon name="x" size={18} /></button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(homes > 0 || only) && (
          <button type="button" onClick={() => onOnly(only ? null : p.id)}
            className="inline-flex min-h-[40px] shrink-0 items-center rounded-md bg-[var(--accent)] px-3 text-[13px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-strong)]">
            {only ? 'Show everyone\'s homes' : `Only ${office.look.tag}'s homes`}
          </button>
        )}
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(office.address)}`} target="_blank" rel="noreferrer" className={link}><Icon name="route" size={15} />Directions</a>
        {p.whatsapp && <a href={waLink(p.whatsapp, `Salam${p.contact_first_name ? ` ${p.contact_first_name}` : ''}, `)} target="_blank" rel="noreferrer" className={link}><Icon name="chat" size={15} />WhatsApp</a>}
        {p.email && <a href={`mailto:${p.email}`} className={link}><Icon name="mail" size={15} />Email</a>}
      </div>
    </div>
  );
}

/** Over the map, after a tap on a council's square: its officers, with a call or email each. */
function CouncilSheet({ place, onClose, onMore }: { place: OfficerPlace; onClose: () => void; onMore: () => void }) {
  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2">
        <Icon name="users" size={16} className="text-[var(--accent-ink)]" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--ink-muted)]">
          {place.council} · {place.officers.length} {place.officers.length === 1 ? 'officer' : 'officers'}, {place.sendable} can be emailed
        </span>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Icon name="x" size={18} /></button>
      </div>
      <OfficerList place={place} />
      <div className="px-4 pb-3"><button type="button" onClick={onMore} className="min-h-[40px] text-[13px] text-[var(--link)] hover:underline">Show under the map</button></div>
    </div>
  );
}

/** Under the map: the housing officers at the council picked, how each stands, their clients, and how to reach them. */
function CouncilOfficers({ place }: { place: OfficerPlace }) {
  const n = place.officers.length;
  return (
    <Card>
      <CardHeader icon="users" title={`${place.focus === 0 ? '★ ' : ''}${place.council}`} help="officers"
        sub={`${n} housing ${n === 1 ? 'officer' : 'officers'}, ${place.sendable} can be emailed`}>
        <Link to="/councils?tab=officers" className="text-[13px] text-[var(--link)] hover:underline">Open Councils</Link>
      </CardHeader>
      <OfficerList place={place} />
    </Card>
  );
}

/** The officers at one council, how each stands, their clients, and a call or email each. */
function OfficerList({ place }: { place: OfficerPlace }) {
  return (
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] px-4 py-0 sm:px-5">
        {place.officers.map((o) => (
          <li key={o.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <div className="min-w-0 flex-1 basis-[220px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-medium text-[var(--ink)]">{o.name}</span>
                <span className="rounded px-1.5 py-0.5 text-[12px] font-semibold"
                  style={o.sendable ? { background: 'var(--accent-soft)', color: 'var(--accent-ink)' } : { background: 'var(--chip-bg)', color: 'var(--chip-fg)' }}>
                  {o.words}
                </span>
              </div>
              <div className="text-[13px] text-[var(--ink-muted)]">
                {[
                  o.clients ? `${o.clients} ${o.clients === 1 ? 'client' : 'clients'} referred${o.active ? `, ${o.active} still being housed` : ''}` : 'No clients referred yet',
                  o.lastSent ? `last sent ${shortDate(o.lastSent)}` : null,
                ].filter(Boolean).join(' · ')}
              </div>
            </div>
            {/* nobody who left is called or written to; nor is a bounced address */}
            {o.phone && o.status !== 'left' && (
              <a href={`tel:${o.phone}`} aria-label={`Call ${o.name}`} title={`Call ${o.name} (${o.phone})`}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]">
                <Icon name="phone" size={15} />
              </a>
            )}
            {o.email && o.status !== 'left' && o.status !== 'bounced' && (
              <a href={`mailto:${o.email}`} aria-label={`Email ${o.name}`} title={`Email ${o.name} (${o.email})`}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]">
                <Icon name="mail" size={15} />
              </a>
            )}
          </li>
        ))}
      </ul>
  );
}
