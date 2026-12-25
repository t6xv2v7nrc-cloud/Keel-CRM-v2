import { lazy, Suspense, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Help, Icon } from '../../components/ui';
import { useOfficers } from '../../lib/hooks';
import { officerPlaces } from '../../lib/officerMap';
import type { OfficerPlace } from '../../lib/officerMap';
import { shortDate } from '../../lib/format';
import { lhaCheck, lhaWords, rentShown } from '../../lib/lha';
import { POSTCODE_PLACES } from '../../data/postcode-places';
import { clientAreas, placeKey } from '../../lib/geo';
import { scoreMatch } from '../../lib/propertyMatch';
import type { Match, Strength } from '../../lib/propertyMatch';
import { isActive } from '../../lib/search';
import type { Applicant, Property } from '../../lib/types';
import type { MapControls, PropertyMapProps } from './PropertyMap';

// Leaflet only loads when a map is opened
const PropertyMap = lazy(() => import('./PropertyMap'));

export function LazyMap(props: PropertyMapProps) {
  return (
    <Suspense fallback={<div className="grid place-items-center rounded-[10px] bg-[var(--paper-2)] text-[13px] text-[var(--ink-muted)]" style={{ height: props.height ?? 480 }}>Loading the map…</div>}>
      <PropertyMap {...props} />
    </Suspense>
  );
}

/** What the pin colours and shading mean. */
export function MapKey({ client, officers = false }: { client: boolean; officers?: boolean }) {
  const dot = (cls: string) => <span className={`inline-block h-3 w-3 rounded-full border-2 ${cls}`} />;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--ink-muted)]">
      <span className="inline-flex items-center gap-1.5">{dot('border-[var(--surface)] bg-[var(--accent)]')} Strong</span>
      <span className="inline-flex items-center gap-1.5">{dot('border-[var(--accent)] bg-[var(--accent-soft)]')} Good</span>
      <span className="inline-flex items-center gap-1.5">{dot('border-[var(--ink-muted)] bg-[var(--surface)]')} Possible</span>
      <span className="inline-flex items-center gap-1.5">{dot('border-[var(--line-strong)] bg-[var(--paper-2)]')} {client ? 'Not a fit' : 'No clients yet'}</span>
      {client && <>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-4 rounded-sm bg-[var(--accent)] opacity-40" /> Places they named</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-4 rounded-sm bg-[var(--accent)] opacity-15" /> Wider area</span>
      </>}
      {officers && <>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3.5 w-3.5 rounded-[3px] bg-[var(--ink)]" /> Housing officers (number), some can be emailed</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3.5 w-3.5 rounded-[3px] border-2 border-[var(--ink-muted)] bg-[var(--surface)]" /> None can be emailed</span>
      </>}
    </div>
  );
}

/** Properties page, map view: every property in the list on a map; tap a price for the property and its best
 *  clients in a panel over the map; pick a client to see their areas. */
export function MapView({ properties, matches, applicants, renderCard }: {
  properties: Property[];
  matches: Map<string, Match[]>;
  applicants: Applicant[];
  renderCard: (p: Property) => ReactNode;
}) {
  const [clientName, setClientName] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  // housing officers by council, on or off (remembered on this device)
  const { officers: records } = useOfficers();
  const [showOfficers, setShowOfficersState] = useState(() => {
    try { return localStorage.getItem('keel-map-officers') !== '0'; } catch { return true; }
  });
  const setShowOfficers = (v: boolean) => { setShowOfficersState(v); if (!v) setCouncil(null); try { localStorage.setItem('keel-map-officers', v ? '1' : '0'); } catch { /* fine */ } };
  const [council, setCouncil] = useState<string | null>(null);
  const officers = useMemo(() => officerPlaces(records, applicants), [records, applicants]);
  const officerCount = officers.places.reduce((s, p) => s + p.officers.length, 0);
  const picked = council ? officers.places.find((p) => p.council === council) ?? null : null;
  const active = useMemo(() => applicants.filter((a) => isActive(a)).sort((a, b) => a.full_name.localeCompare(b.full_name)), [applicants]);
  const focus = active.find((a) => a.full_name.toLowerCase() === clientName.trim().toLowerCase()) ?? null;
  const best = useMemo(() => new Map(properties.map((p) => [p.id, (matches.get(p.id)?.[0]?.strength ?? null) as Strength | null])), [properties, matches]);
  const unplaced = properties.filter((p) => !placeKey(p));
  const here = selected ? properties.filter((p) => placeKey(p) === selected) : [];
  const fits = useMemo(() => {
    if (!focus) return null;
    const c = { strong: 0, good: 0, possible: 0 };
    for (const p of properties) { const s = scoreMatch(p, focus)?.strength; if (s) c[s] += 1; }
    return c;
  }, [focus, properties]);
  const close = () => { setSelected(null); setCouncil(null); };
  // the full card below the map, opened and brought into view
  const showCard = (id: string, c: MapControls) => {
    c.exitFullScreen();
    window.setTimeout(() => document.getElementById(`map-card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 min-w-0 flex-1 basis-[240px] items-center gap-2 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 focus-within:border-[var(--accent)] sm:max-w-[360px]">
          <Icon name="user" size={16} className="text-[var(--ink-muted)]" />
          <input list="keel-map-clients" value={clientName} onChange={(e) => { setClientName(e.target.value); setSelected(null); }}
            placeholder="Show a client's areas: type their name" aria-label="Show a client's areas"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--ink)] outline-none" />
          {clientName && <button type="button" onClick={() => setClientName('')} aria-label="Clear client" className="grid h-8 w-8 place-items-center text-[var(--ink-muted)] hover:text-[var(--ink)]"><Icon name="x" size={14} /></button>}
          <datalist id="keel-map-clients">{active.map((a) => <option key={a.id} value={a.full_name} />)}</datalist>
        </span>
        {officerCount > 0 && (
          <label className="flex min-h-[44px] items-center gap-2 text-[14px] text-[var(--ink)]">
            <input type="checkbox" checked={showOfficers} onChange={(e) => setShowOfficers(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
            Housing officers ({officerCount})
          </label>
        )}
        <Help topic="map" />
        <div className="ml-auto hidden sm:block"><MapKey client={!!focus} officers={showOfficers && officerCount > 0} /></div>
        <details className="w-full text-[13px] text-[var(--ink-muted)] sm:hidden">
          <summary className="min-h-[36px] cursor-pointer py-2">What the colours mean</summary>
          <MapKey client={!!focus} officers={showOfficers && officerCount > 0} />
        </details>
      </div>

      {focus && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-[var(--accent-soft)] px-3 py-2 text-[13px] text-[var(--accent-ink)]">
          <strong>{focus.full_name}</strong>
          <span>{clientAreas(focus).label}</span>
          {fits && <span className="text-[var(--ink)]">· {fits.strong} strong, {fits.good} good, {fits.possible} possible here</span>}
        </div>
      )}

      <LazyMap properties={properties} focus={focus} bestStrength={best} selected={selected} onSelect={(k) => { setSelected(k); if (k) setCouncil(null); }}
        height="min(64vh, 580px)" officers={showOfficers ? officers.places : []} selectedCouncil={council} onSelectCouncil={(c) => { setCouncil(c); if (c) setSelected(null); }}
        sheet={picked ? (c) => <CouncilSheet place={picked} onClose={close} onMore={() => { c.exitFullScreen(); window.setTimeout(() => document.getElementById('map-council')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }} />
          : here.length ? (c) => <PlaceSheet place={selected!} properties={here} matches={matches} focus={focus} onClose={close} onCard={(id) => showCard(id, c)} />
          : undefined} />

      {picked ? <div id="map-council" className="scroll-mt-[var(--land)]"><CouncilOfficers place={picked} /></div> : here.length > 0 ? (
        <div className="flex flex-col gap-4">{here.map((p) => <div key={p.id} id={`map-card-${p.id}`} className="scroll-mt-[var(--land)]">{renderCard(p)}</div>)}</div>
      ) : (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">
          Each pin shows the rent. Tap one for the property and its best clients; double tap the map to zoom in; zoomed out, a bubble gathers a postcode district's homes, tap it to zoom in.
          {showOfficers && officerCount > 0 && ' Tap a square for the housing officers at that council.'}
        </p>
      )}
      {showOfficers && officers.unplaced.length > 0 && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]" title={officers.unplaced.map((o) => o.name).join('\n')}>
          {officers.unplaced.length} housing {officers.unplaced.length === 1 ? 'officer has' : 'officers have'} no council recorded, so {officers.unplaced.length === 1 ? 'is' : 'are'} not on the map (add it on Councils).
        </p>
      )}
      {unplaced.length > 0 && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]" title={unplaced.map((p) => p.address_line).join('\n')}>
          {unplaced.length} {unplaced.length === 1 ? 'property has' : 'properties have'} no postcode, so {unplaced.length === 1 ? 'it is' : 'they are'} not on the map. Switch to the list to see {unplaced.length === 1 ? 'it' : 'them'}.
        </p>
      )}
    </div>
  );
}

const STRENGTH_WORD: Record<Strength, string> = { strong: 'Strong', good: 'Good', possible: 'Possible' };
const strengthStyle = (s: Strength) => ({ background: `var(--${s}-bg)`, color: `var(--${s}-fg)` });

/** Over the map, after a tap on a pin: each property there, what it costs against the LHA, its best clients, and
 *  the way there. */
function PlaceSheet({ place, properties, matches, focus, onClose, onCard }: {
  place: string; properties: Property[]; matches: Map<string, Match[]>; focus: Applicant | null;
  onClose: () => void; onCard: (id: string) => void;
}) {
  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2">
        <Icon name="pin" size={16} className="text-[var(--accent-ink)]" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--ink-muted)]">
          {place}{POSTCODE_PLACES[place.split(' ')[0]] ? ` · ${POSTCODE_PLACES[place.split(' ')[0]]}` : ''} · {properties.length} {properties.length === 1 ? 'property' : 'properties'}
        </span>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Icon name="x" size={18} /></button>
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {properties.map((p) => {
          const lha = lhaCheck(p);
          const all = matches.get(p.id) ?? [];
          const top = (focus ? all.filter((m) => m.applicant.id === focus.id) : all).slice(0, 3);
          const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([p.address_line, p.postcode].filter(Boolean).join(', '))}`;
          return (
            <li key={p.id} className="flex flex-col gap-2 px-4 py-3">
              <div>
                <div className="text-[15px] font-semibold leading-snug text-[var(--ink)]">{p.address_line}</div>
                <div className="mt-0.5 text-[13px] text-[var(--ink-muted)]">
                  {[p.property_type, rentShown(p), p.available_from ? `free ${shortDate(p.available_from)}` : null].filter(Boolean).join(' · ')}
                </div>
                {lha && <div className={`mt-1 inline-flex rounded px-1.5 py-0.5 text-[12px] font-semibold ${lha.status === 'over' ? 'bg-[var(--danger-soft)] text-[var(--danger)]' : 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'}`}>{lhaWords(lha)}</div>}
                {p.not_ready_at && <div className="mt-1 text-[12px] font-semibold text-[var(--danger)]">Not ready to send{p.not_ready_note ? `: ${p.not_ready_note}` : ''}</div>}
              </div>
              {top.length > 0 ? (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {top.map((m) => (
                    <li key={m.applicant.id}>
                      <Link to={`/applicants/${m.applicant.id}`} className="flex min-h-[40px] items-center gap-2 rounded-md px-2 hover:bg-[var(--surface-2)]">
                        <span className="w-[68px] shrink-0 rounded px-1.5 py-0.5 text-center text-[12px] font-semibold" style={strengthStyle(m.strength)}>{STRENGTH_WORD[m.strength]}</span>
                        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-[var(--ink)]">{m.applicant.full_name}</span>
                        <Icon name="chevronRight" size={15} className="text-[var(--ink-faint)]" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[13px] text-[var(--ink-muted)]">{focus ? `Not a fit for ${focus.full_name.split(' ')[0]}.` : 'No active client fits it yet.'}</div>
              )}
              <div className="flex flex-wrap gap-2">
                <a href={directions} target="_blank" rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--line-strong)] px-3 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--accent)]">
                  <Icon name="route" size={15} />Directions
                </a>
                <button type="button" onClick={() => onCard(p.id)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[13px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-strong)]">
                  Open the property<Icon name="arrowRight" size={15} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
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
