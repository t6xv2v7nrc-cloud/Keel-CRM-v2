import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './map.css';
import { Icon } from '../../components/ui';
import { POSTCODE_PLACES } from '../../data/postcode-places';
import { clientAreas, councilKey, isLocated, locate, locateCouncils, placeKey, pointOf } from '../../lib/geo';
import type { OfficerPlace } from '../../lib/officerMap';
import { scoreMatch } from '../../lib/propertyMatch';
import type { Strength } from '../../lib/propertyMatch';
import type { Applicant, Property } from '../../lib/types';
import { lhaCheck, rentShown } from '../../lib/lha';
import { poundsRounded } from '../../lib/format';

const RANK: Record<Strength, number> = { strong: 0, good: 1, possible: 2 };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const pounds = poundsRounded;
/** Zoomed out further than this, the addresses in one postcode district gather into one bubble. */
const GATHER_BELOW = 13;
/** Phones and tablets: no hover, so no tooltips; a tap opens the panel instead. */
const touchScreen = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches;

/** The monthly rent to print on a pin: the rent, else an "LHA rate" rent worked out. */
export function pinRent(p: Property): number | null {
  if (p.rent_pcm != null) return p.rent_pcm;
  if (p.rent_text && /lha/i.test(p.rent_text)) return lhaCheck(p)?.rent ?? null;
  return null;
}

/** Two taps with one finger on the map itself (not a pin, a bubble or a button), close together in time and place,
 *  zoom in one step around where they landed, as on any phone map. A drag or a pinch is not a tap. */
export function doubleTapZoom(m: L.Map, { gap = 350, near = 40, still = 12 } = {}): () => void {
  const box = m.getContainer();
  let down: { x: number; y: number; t: number } | null = null;
  let fingers = 0;
  let pinched = false;
  let last: { x: number; y: number; t: number } | null = null;
  const onMap = (e: PointerEvent) => !(e.target as Element | null)?.closest?.('.leaflet-marker-icon, .leaflet-control, button, a, input, select, textarea');
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    fingers += 1;
    if (fingers > 1) { pinched = true; last = null; }
    if (e.isPrimary) { down = { x: e.clientX, y: e.clientY, t: e.timeStamp }; pinched = fingers > 1; }
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    fingers = Math.max(0, fingers - 1);
    if (!e.isPrimary || !down) return;
    const tap = !pinched && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= still && e.timeStamp - down.t < 400 && onMap(e);
    down = null;
    if (!tap) { last = null; return; }
    const now = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (last && now.t - last.t <= gap && Math.hypot(now.x - last.x, now.y - last.y) <= near) {
      last = null;
      m.setZoomAround(m.mouseEventToContainerPoint(e), Math.min(m.getMaxZoom(), m.getZoom() + 1));
      return;
    }
    last = now;
  };
  const onCancel = (e: PointerEvent) => { if (e.pointerType === 'touch') { fingers = Math.max(0, fingers - 1); down = null; last = null; } };
  box.addEventListener('pointerdown', onDown, true);
  box.addEventListener('pointerup', onUp, true);
  box.addEventListener('pointercancel', onCancel, true);
  return () => {
    box.removeEventListener('pointerdown', onDown, true);
    box.removeEventListener('pointerup', onUp, true);
    box.removeEventListener('pointercancel', onCancel, true);
  };
}

export interface MapControls { exitFullScreen: () => void }

export interface PropertyMapProps {
  properties: Property[];
  /** Shade this client's areas and colour each pin by how well it fits them. */
  focus?: Applicant | null;
  /** Without a client: the best match strength per property id, for the pin colour. */
  bestStrength?: Map<string, Strength | null>;
  /** The place (postcode) picked, and what happens on a tap. */
  selected?: string | null;
  onSelect?: (placeKey: string | null) => void;
  /** Pixels, or any CSS height ("60vh"). */
  height?: number | string;
  /** Housing officers by council, as squares; the council picked, and what happens on a tap. */
  officers?: OfficerPlace[];
  selectedCouncil?: string | null;
  onSelectCouncil?: (council: string | null) => void;
  /** What was tapped, shown over the foot of the map so a phone never has to scroll to find it. */
  sheet?: ReactNode | ((c: MapControls) => ReactNode);
}

/** Available properties on a map of London and around, placed by postcode. Each pin carries the rent; zoomed out,
 *  a district's addresses gather into one bubble that zooms in when tapped. Full screen and Near me for phones. */
export default function PropertyMap({ properties, focus = null, bestStrength, selected = null, onSelect, height = 480, officers = [], selectedCouncil = null, onSelectCouncil, sheet }: PropertyMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<{ areas: L.LayerGroup; officers: L.LayerGroup; pins: L.LayerGroup; me: L.LayerGroup } | null>(null);
  const selectCouncil = useRef(onSelectCouncil);
  selectCouncil.current = onSelectCouncil;
  const [version, setVersion] = useState(0); // bumps when new places arrive
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [gathered, setGathered] = useState(true); // zoomed out: districts gathered
  const [full, setFull] = useState(false);
  const [me, setMe] = useState<[number, number] | null>(null);
  const [meStatus, setMeStatus] = useState<'idle' | 'finding' | 'denied'>('idle');
  const select = useRef(onSelect);
  const framed = useRef<[number, number][]>([]); // what the view was last fitted to
  select.current = onSelect;
  const touch = useMemo(() => touchScreen(), []);

  const areas = useMemo(() => (focus ? clientAreas(focus) : null), [focus]);
  const groups = useMemo(() => {
    const g = new Map<string, Property[]>();
    for (const p of properties) {
      const k = placeKey(p);
      if (k) g.set(k, [...(g.get(k) ?? []), p]);
    }
    return g;
  }, [properties]);
  const fit = useMemo(() => new Map(properties.map((p) => [p.id,
    focus ? scoreMatch(p, focus)?.strength ?? null : bestStrength?.get(p.id) ?? null])), [properties, focus, bestStrength]);

  // Look up any places not known yet
  const missing = [...groups.keys(), ...(areas ? [...areas.exact, ...areas.broad] : [])].filter((k) => !isLocated(k)).sort().join('|');
  useEffect(() => {
    if (!missing) return;
    let live = true;
    setStatus('loading');
    locate(missing.split('|')).then(
      () => { if (live) { setStatus('idle'); setVersion((v) => v + 1); } },
      () => { if (live) setStatus('error'); },
    );
    return () => { live = false; };
  }, [missing]);

  // Place any councils with officers not placed yet
  const missingCouncils = officers.filter((c) => !isLocated(councilKey(c.council))).map((c) => c.council).sort().join('|');
  useEffect(() => {
    if (!missingCouncils) return;
    let live = true;
    setStatus('loading');
    locateCouncils(officers.filter((c) => !isLocated(councilKey(c.council)))).then(
      () => { if (live) { setStatus('idle'); setVersion((v) => v + 1); } },
      () => { if (live) setStatus('error'); },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingCouncils]);

  // The map itself, once
  useEffect(() => {
    if (!el.current) return;
    // Phones: Leaflet's own double tap wants both taps within 0.2 seconds, quicker than most thumbs, and iPhones send
    // no double click of their own, so a double tap is caught here instead (doubleTapZoom below)
    const m = L.map(el.current, { scrollWheelZoom: false, attributionControl: true, zoomSnap: 0.5, doubleClickZoom: !touch }).setView([51.51, -0.12], 10);
    const offTaps = touch ? doubleTapZoom(m) : () => {};
    m.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(m);
    layers.current = { areas: L.layerGroup().addTo(m), officers: L.layerGroup().addTo(m), pins: L.layerGroup().addTo(m), me: L.layerGroup().addTo(m) };
    map.current = m;
    m.on('click', () => { select.current?.(null); selectCouncil.current?.(null); });
    m.on('zoomend', () => setGathered(m.getZoom() < GATHER_BELOW));
    // A map drawn while hidden measures 0 pixels and zooms out to the world: re-measure, and re-frame only then
    // (going full screen keeps where you are)
    let lastWidth = 0;
    const ro = new ResizeObserver(() => {
      const w = el.current?.clientWidth ?? 0;
      m.invalidateSize({ animate: false });
      if (!lastWidth && w && framed.current.length) m.fitBounds(L.latLngBounds(framed.current).pad(0.12), { maxZoom: 14, animate: false });
      lastWidth = w;
    });
    ro.observe(el.current);
    return () => { offTaps(); ro.disconnect(); m.remove(); map.current = null; layers.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Areas, officers and pins
  useEffect(() => {
    const ly = layers.current;
    if (!ly) return;
    ly.areas.clearLayers();
    ly.pins.clearLayers();
    ly.officers.clearLayers();
    const marker = (html: string) => L.divIcon({ className: 'keel-marker', html, iconSize: [0, 0], iconAnchor: [0, 0] });
    // housing officers: a square per council, the number of officers on it; dark when someone there can be emailed
    for (const c of officers) {
      const pt = pointOf(councilKey(c.council));
      if (!pt) continue;
      const cls = `keel-officer${c.sendable ? '' : ' is-quiet'}${c.council === selectedCouncil ? ' is-selected' : ''}`;
      const mk = L.marker(pt, { icon: marker(`<span class="${cls}">${c.officers.length}</span>`), keyboard: true,
        title: `${c.council}: ${c.officers.length} housing ${c.officers.length === 1 ? 'officer' : 'officers'}`, zIndexOffset: -200, riseOnHover: true })
        .on('click', (e) => { L.DomEvent.stopPropagation(e); select.current?.(null); selectCouncil.current?.(c.council); });
      if (!touch) {
        const lines = c.officers.slice(0, 6).map((o) => `<div>${esc(o.name)} <span style="color:var(--ink-muted)">· ${esc(o.words)}</span></div>`);
        if (c.officers.length > 6) lines.push(`<div>and ${c.officers.length - 6} more</div>`);
        mk.bindTooltip(`<div><strong>${esc(c.council)}</strong> · ${c.officers.length} housing ${c.officers.length === 1 ? 'officer' : 'officers'}, ${c.sendable} can be emailed</div>${lines.join('')}`, { direction: 'top', offset: [0, -16] });
      }
      mk.addTo(ly.officers);
    }
    if (areas) {
      const draw = (ds: string[], cls: string) => ds.forEach((d) => {
        const pt = pointOf(d);
        if (!pt) return;
        const c = L.circle(pt, { radius: cls === 'keel-area-exact' ? 1200 : 1600, className: `keel-area ${cls}`, interactive: !touch });
        if (!touch) c.bindTooltip(`<strong>${esc(d)}</strong>${POSTCODE_PLACES[d] ? ` ${esc(POSTCODE_PLACES[d])}` : ''}`, { sticky: true });
        c.addTo(ly.areas);
      });
      draw(areas.broad, 'keel-area-broad');
      draw(areas.exact, 'keel-area-exact');
    }
    const bestOf = (ps: Property[]) => ps.map((p) => fit.get(p.id)).filter((s): s is Strength => !!s).sort((a, b) => RANK[a] - RANK[b])[0] ?? null;
    // zoomed out, a district's addresses gather into one bubble
    const places = [...groups].map(([key, ps]) => ({ key, ps, pt: pointOf(key) })).filter((x): x is { key: string; ps: Property[]; pt: [number, number] } => !!x.pt);
    const byDistrict = new Map<string, typeof places>();
    for (const x of places) {
      const d = gathered ? x.key.split(' ')[0] : x.key;
      byDistrict.set(d, [...(byDistrict.get(d) ?? []), x]);
    }
    for (const [district, members] of byDistrict) {
      if (members.length > 1) {
        const ps = members.flatMap((x) => x.ps);
        const best = bestOf(ps);
        const pt: [number, number] = [members.reduce((s, x) => s + x.pt[0], 0) / members.length, members.reduce((s, x) => s + x.pt[1], 0) / members.length];
        const picked = members.some((x) => x.key === selected);
        const mk = L.marker(pt, { icon: marker(`<span class="keel-pin keel-gather keel-pin-${best ?? 'none'}${picked ? ' is-selected' : ''}"><b>${ps.length}</b><small>${esc(district)}</small></span>`),
          title: `${district}: ${ps.length} properties. Tap to zoom in.`, zIndexOffset: best ? 300 - RANK[best] * 100 : 0, riseOnHover: true })
          .on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            map.current?.fitBounds(L.latLngBounds(members.map((x) => x.pt)).pad(0.3), { maxZoom: 15 });
          });
        mk.addTo(ly.pins);
        continue;
      }
      const { key, ps, pt } = members[0];
      const best = bestOf(ps);
      const rents = ps.map(pinRent).filter((r): r is number => r != null);
      const label = ps.length === 1
        ? (rents[0] != null ? pounds(rents[0]) : 'Rent?')
        : `${ps.length} · ${rents.length ? `${pounds(Math.min(...rents))}+` : 'homes'}`;
      const cls = `keel-pin keel-pin-${best ?? 'none'}${key === selected ? ' is-selected' : ''}`;
      const mk = L.marker(pt, { icon: marker(`<span class="${cls}">${esc(label)}</span>`), title: ps.map((p) => p.address_line).join('; '),
        zIndexOffset: (key === selected ? 1000 : 0) + (best ? 300 - RANK[best] * 100 : 0), riseOnHover: true })
        .on('click', (e) => { L.DomEvent.stopPropagation(e); selectCouncil.current?.(null); select.current?.(key); });
      if (!touch) {
        const lines = ps.slice(0, 4).map((p) =>
          `<div><strong>${esc(p.address_line)}</strong><br>${esc([p.property_type, rentShown(p)].filter(Boolean).join(' · '))}</div>`);
        if (ps.length > 4) lines.push(`<div>and ${ps.length - 4} more</div>`);
        mk.bindTooltip(lines.join('<hr style="border:0;border-top:1px solid var(--line);margin:4px 0">'), { direction: 'top', offset: [0, -18] });
      }
      mk.addTo(ly.pins);
    }
  }, [groups, areas, fit, selected, version, officers, selectedCouncil, gathered, touch]);

  // You are here
  useEffect(() => {
    const ly = layers.current;
    if (!ly) return;
    ly.me.clearLayers();
    if (me) L.marker(me, { icon: L.divIcon({ className: 'keel-marker', html: '<span class="keel-me" title="You are here"></span>', iconSize: [0, 0] }), interactive: false, zIndexOffset: 2000 }).addTo(ly.me);
  }, [me]);

  // Frame the pins and the client's areas when they change (not when a pin is picked)
  const frame = `${[...groups.keys()].sort().join('|')}#${areas ? `${areas.exact.join(',')}/${areas.broad.length}` : ''}#${version}#${groups.size ? '' : officers.map((c) => c.council).join(',')}`;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const pts = [
      ...[...groups.keys()].map(pointOf),
      ...(areas ? areas.exact.map(pointOf) : []),
      ...(areas && areas.exact.length === 0 ? areas.broad.map(pointOf) : []),
    ].filter((x): x is [number, number] => !!x);
    // no properties to frame: frame the officers instead
    if (!pts.length) pts.push(...officers.map((c) => pointOf(councilKey(c.council))).filter((x): x is [number, number] => !!x));
    framed.current = pts;
    if (pts.length && el.current?.clientWidth) m.fitBounds(L.latLngBounds(pts).pad(0.12), { maxZoom: 14, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame]);

  // Full screen: the page behind stops scrolling, Escape comes back
  useEffect(() => {
    if (!full) return;
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('keel-map-full'); // the top bar steps aside (index.css)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = was; document.body.classList.remove('keel-map-full'); window.removeEventListener('keydown', onKey); };
  }, [full]);

  const findMe = () => {
    if (!navigator.geolocation) { setMeStatus('denied'); return; }
    setMeStatus('finding');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setMe(pt);
        setMeStatus('idle');
        map.current?.setView(pt, 14);
      },
      () => setMeStatus('denied'),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };
  const controls: MapControls = { exitFullScreen: () => setFull(false) };
  const shown = typeof sheet === 'function' ? sheet(controls) : sheet;
  const note = status === 'loading' ? 'Placing on the map…'
    : status === 'error' ? 'Could not reach the postcode lookup. Check your connection and reopen the map.'
    : meStatus === 'finding' ? 'Finding where you are…'
    : meStatus === 'denied' ? 'Keel could not get your location. Allow location for Keel in your browser or phone settings.'
    : null;
  const ctl = 'grid h-11 w-11 place-items-center rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)] hover:border-[var(--accent)]';

  return (
    <div className={full ? 'fixed inset-0 z-[950] bg-[var(--paper)] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]' : 'relative'}>
      <div className="relative h-full">
        <div ref={el} className={`keel-map w-full${full ? ' is-full' : ''}`} style={{ height: full ? '100%' : height }} role="region" aria-label="Map of properties" />
        <div className="absolute right-2.5 top-2.5 z-[600] flex flex-col gap-2">
          <button type="button" onClick={() => setFull((f) => !f)} className={ctl}
            aria-label={full ? 'Leave full screen' : 'Full screen map'} title={full ? 'Leave full screen (Esc)' : 'Full screen'}>
            <Icon name={full ? 'shrink' : 'expand'} size={19} />
          </button>
          <button type="button" onClick={findMe} className={ctl} aria-label="Show where I am" title="Near me">
            <Icon name="locate" size={19} />
          </button>
        </div>
        {note && (
          <div className="pointer-events-none absolute left-14 right-16 top-3 z-[500] w-fit rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-[13px] text-[var(--ink-muted)] shadow-[var(--shadow-card)]">
            {note}
          </div>
        )}
        {shown && (
          <div className="keel-panel keel-rise absolute inset-x-2 bottom-2 z-[700] max-h-[62%] overflow-y-auto overscroll-contain rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] shadow-[var(--shadow-pop)] sm:bottom-2.5 sm:left-2.5 sm:right-auto sm:w-[380px] sm:max-h-[calc(100%-6.5rem)]">
            {shown}
          </div>
        )}
      </div>
    </div>
  );
}
