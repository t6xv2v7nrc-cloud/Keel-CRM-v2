import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './map.css';
import { Icon } from '../../components/ui';
import { POSTCODE_PLACES } from '../../data/postcode-places';
import { clientAreas, councilKey, isLocated, locate, locateCouncils, placeKey, pointOf } from '../../lib/geo';
import type { OfficerPlace } from '../../lib/officerMap';
import { BAR_WIDTH, BOROUGHS_FROM, BOROUGHS_TO, boroughAt, boroughNumbers, boxOf, hasOutline, OUTLINES_TO, shadeOf, shortBorough } from '../../lib/boroughMap';
import type { BoroughNumber } from '../../lib/boroughMap';
import { boroughShapes } from '../../lib/boroughShapes';
import { boroughOf } from '../../lib/councilPlaces';
import { clearOf, comesApart, frameOf, gather, LONDON, outsideLondon, project, unproject, zoomFor } from '../../lib/mapPins';
import type { Box, Pin } from '../../lib/mapPins';
import { barOf, ringOf, sharesOf } from '../../lib/providerColours';
import type { Look, Office, Share } from '../../lib/providerColours';
import type { Applicant, Property } from '../../lib/types';
import { rentShown } from '../../lib/lha';
import { poundsRounded } from '../../lib/format';
import { homeRent } from './rent';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const pounds = poundsRounded;
/** Room left round what the map is framed on: pins at its edge are whole, and on a phone London sits clear of the buttons
 *  along the top (it is wider than it is tall, so there is height to spare). `foot` is what the key takes at the foot. */
const room = (m: L.Map, london: boolean, foot: number): L.FitBoundsOptions => {
  const top = m.getSize().x < 640 ? 84 : london ? 0 : 56;
  return london ? { paddingTopLeft: [0, top], paddingBottomRight: [0, foot] } : { paddingTopLeft: [40, top], paddingBottomRight: [40, Math.max(34, foot + 24)], maxZoom: 14 };
};
/** Phones and tablets: no hover, so no tooltips; a tap opens the panel instead. */
const touchScreen = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches;

/** Two taps with one finger on the map itself (not a pin, a bubble or a button), close together in time and place,
 *  zoom in one step around where they landed, as on any phone map. A drag or a pinch is not a tap. */
export function doubleTapZoom(m: L.Map, { gap = 350, near = 40, still = 12 } = {}): () => void {
  const box = m.getContainer();
  let down: { x: number; y: number; t: number } | null = null;
  let fingers = 0;
  let pinched = false;
  let last: { x: number; y: number; t: number } | null = null;
  // a borough's number is part of the ground, not a pin
  const onMap = (e: PointerEvent) => { const t = e.target as Element | null; return !!t?.closest?.('.keel-number') || !t?.closest?.('.leaflet-marker-icon, .leaflet-control, button, a, input, select, textarea'); };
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

/** London's boroughs on the map: how many homes in each (by lib/councilPlaces `boroughOf`), the one picked, and a tap. Once
 *  one is picked, `properties` holds only its homes. */
export interface MapBoroughs {
  counts: ReadonlyMap<string, number>; picked: string | null; onPick: (name: string | null) => void;
  /** who each borough's homes are from, for the bar under its number; left out when they are all from one */
  shares?: ReadonlyMap<string, Share[]> | null;
}
/** A tap on a borough waits this long, in case it is the first of a double tap (which zooms in). */
const DOUBLE_TAP = 300;
/** The office's sign: the same building as the app's own icon (components/ui/Icon.tsx). */
const BUILDING = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V6.5L12 3l8 3.5V21"/><path d="M2.5 21h19"/><path d="M9.5 21v-4.5h5V21"/><path d="M9 9.5h.01M15 9.5h.01M9 13h.01M15 13h.01" stroke-width="2.8"/></svg>';
/** An office is drawn this big: its sign alone from far out, its tag beside it from about a borough across. */
const officeBox = (tag: string, named: boolean) => (named ? { w: 36 + tag.length * 8.6, h: 30 } : { w: 28, h: 28 });
const sharesWords = (shares: Share[]) => shares.map((s) => `${s.n} from ${s.key === 'none' ? 'nobody set' : s.name}`).join(', ');

const calm = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export interface MapControls { exitFullScreen: () => void }

export interface PropertyMapProps {
  properties: Property[];
  /** Shade this client's areas (give the map only the homes that suit them). */
  focus?: Applicant | null;
  /** The place or places (postcodes) picked, and what happens on a tap. */
  selected?: string[] | null;
  onSelect?: (placeKeys: string[] | null) => void;
  /** Pixels, or any CSS height ("60vh"). */
  height?: number | string;
  /** Housing officers by council, as squares; the council picked, and what happens on a tap. */
  officers?: OfficerPlace[];
  selectedCouncil?: string | null;
  onSelectCouncil?: (council: string | null) => void;
  boroughs?: MapBoroughs;
  /** Who a home is from: its pin is their colour, and a circle of several is ringed with each one's share. */
  look?: (p: Property) => Look;
  /** The colour every borough is shaded in, when every home shown is from one provider. */
  shade?: string | null;
  /** Providers' offices, the one picked (a provider's id), and what happens on a tap. */
  offices?: Office[];
  selectedOffice?: string | null;
  onSelectOffice?: (providerId: string | null) => void;
  /** Whose colour is whose, over the foot of the map. */
  legend?: ReactNode;
  /** What was tapped, shown over the foot of the map so a phone never has to scroll to find it. */
  sheet?: ReactNode | ((c: MapControls) => ReactNode);
}

const NO_OFFICERS: OfficerPlace[] = [];
const NO_OFFICES: Office[] = [];

/** Homes on a map, placed by postcode. It opens on London, with each borough shaded and its number of homes on it when
 *  `boroughs` is given: a tap opens that borough. Homes close together on the screen are one circle with a count,
 *  which a tap zooms into (or lists, when they are at one address), and from about a borough across each home on its own
 *  shows its rent (lib/mapPins.ts). Each provider's homes are its own colour (lib/providerColours.ts); gold is only ever
 *  the one picked. Full screen and Near me for phones. */
export default function PropertyMap({ properties, focus = null, selected = null, onSelect, height = 480, officers = NO_OFFICERS, selectedCouncil = null, onSelectCouncil, boroughs,
  look, shade = null, offices = NO_OFFICES, selectedOffice = null, onSelectOffice, legend, sheet }: PropertyMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<{ boroughs: L.LayerGroup; areas: L.LayerGroup; officers: L.LayerGroup; offices: L.LayerGroup; pins: L.LayerGroup; me: L.LayerGroup } | null>(null);
  const selectCouncil = useRef(onSelectCouncil);
  selectCouncil.current = onSelectCouncil;
  const selectOffice = useRef(onSelectOffice);
  selectOffice.current = onSelectOffice;
  const [version, setVersion] = useState(0); // bumps when new places arrive
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [zoom, setZoom] = useState<number | null>(null); // homes are gathered afresh at each zoom
  const [away, setAway] = useState(false); // looking further out than London, or somewhere else
  const [crowded, setCrowded] = useState<string | null>(null); // what has no room until you zoom in
  const sheetBox = useRef<HTMLDivElement>(null);
  const legendBox = useRef<HTMLDivElement>(null);
  const foot = () => { const k = legendBox.current; return k?.offsetHeight ? (map.current?.getSize().y ?? 0) - k.offsetTop : 0; };
  const [full, setFull] = useState(false);
  const [me, setMe] = useState<[number, number] | null>(null);
  const [meStatus, setMeStatus] = useState<'idle' | 'finding' | 'denied'>('idle');
  const select = useRef(onSelect);
  const fitAgain = useRef<(() => void) | null>(null); // puts the view back on what it was last fitted to
  const [pressed, setPressed] = useState<string | null>(null); // the borough just tapped, shown at once
  const numbers = useRef<BoroughNumber[]>([]);
  const tapMap = useRef<(at: L.LatLng) => void>(() => {});
  const dropTap = useRef(() => {});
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
  // Look up any places not known yet
  const missing = [...groups.keys(), ...offices.map((o) => o.place), ...(areas ? [...areas.exact, ...areas.broad] : [])].filter((k) => !isLocated(k)).sort().join('|');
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
    const m = L.map(el.current, { scrollWheelZoom: false, attributionControl: true, zoomSnap: 0.125, doubleClickZoom: !touch }).fitBounds(LONDON, { animate: false });
    const offTaps = touch ? doubleTapZoom(m) : () => {};
    m.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(m);
    layers.current = { boroughs: L.layerGroup().addTo(m), areas: L.layerGroup().addTo(m), officers: L.layerGroup().addTo(m), offices: L.layerGroup().addTo(m), pins: L.layerGroup().addTo(m), me: L.layerGroup().addTo(m) };
    map.current = m;
    m.on('click', (e) => tapMap.current(e.latlng));
    m.on('dblclick', () => dropTap.current());
    const london = L.latLngBounds(LONDON);
    const looked = () => { setZoom(m.getZoom()); setAway(m.getZoom() < m.getBoundsZoom(london) - 0.3 || !london.contains(m.getCenter())); };
    m.on('zoomend moveend', looked);
    looked();
    // A map drawn while hidden measures 0 pixels and zooms out to the world: re-measure, and re-frame only then
    // (going full screen keeps where you are)
    let lastWidth = 0;
    const ro = new ResizeObserver(() => {
      const w = el.current?.clientWidth ?? 0;
      m.invalidateSize({ animate: false });
      if (!lastWidth && w) fitAgain.current?.();
      lastWidth = w;
    });
    ro.observe(el.current);
    return () => { offTaps(); ro.disconnect(); m.remove(); map.current = null; layers.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A client's areas, shaded
  useEffect(() => {
    const ly = layers.current;
    if (!ly) return;
    ly.areas.clearLayers();
    if (!areas) return;
    const draw = (ds: string[], cls: string) => ds.forEach((d) => {
      const pt = pointOf(d);
      if (!pt) return;
      const c = L.circle(pt, { radius: cls === 'keel-area-exact' ? 1200 : 1600, className: `keel-area ${cls}`, interactive: !touch });
      if (!touch) c.bindTooltip(`<strong>${esc(d)}</strong>${POSTCODE_PLACES[d] ? ` ${esc(POSTCODE_PLACES[d])}` : ''}`, { sticky: true });
      c.addTo(ly.areas);
    });
    draw(areas.broad, 'keel-area-broad');
    draw(areas.exact, 'keel-area-exact');
  }, [areas, version, touch]);

  // Where each home is, and whether that is outside London
  const placed = useMemo(() => [...groups].map(([key, homes]) => ({ key, homes, pt: pointOf(key) }))
    .filter((x): x is { key: string; homes: Property[]; pt: [number, number] } => !!x.pt)
    .map((x) => ({ ...x, outside: outsideLondon(x.homes[0], x.pt) })), [groups, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const beyond = placed.filter((x) => x.outside).reduce((n, x) => n + x.homes.length, 0);
  // A few boroughs or more across: each borough carries its own number, and only homes outside them are pins. One picked:
  // its homes, with their rents, and the numbers on the others so it is one tap to the next
  const picked = boroughs?.picked ?? null;
  const counts = boroughs?.counts;
  const byBorough = !!counts && !picked && zoom !== null && zoom >= BOROUGHS_FROM && zoom < BOROUGHS_TO;
  const pins = useMemo(() => {
    if (zoom === null) return [];
    const spots = byBorough ? placed.map((x) => ({ ...x, homes: x.homes.filter((p) => !hasOutline(boroughOf(p))) })) : placed;
    return gather(spots, zoom, (p) => { const r = homeRent(p); return r == null ? 'Rent?' : pounds(r); }, picked ? 0 : undefined);
  }, [placed, zoom, byBorough, picked]);

  // The boroughs, shaded by how many homes (not while a client's own areas are shaded)
  const outlines = !!counts && zoom !== null && zoom >= BOROUGHS_FROM && zoom < OUTLINES_TO;
  const shaded = byBorough && !focus;
  const whose = boroughs?.shares ?? null;
  useEffect(() => {
    const ly = layers.current;
    if (!ly) return;
    ly.boroughs.clearLayers();
    if (!outlines || !counts) return;
    const max = Math.max(0, ...boroughShapes().map((s) => counts.get(s.name) ?? 0));
    for (const s of boroughShapes()) {
      const n = counts.get(s.name) ?? 0;
      const on = s.name === picked || s.name === pressed;
      // in the colour of whoever has the most homes there; two level at the top, and it stays plain
      const [most, next] = whose?.get(s.name) ?? [];
      const hue = shade ?? (most && most.n > (next?.n ?? 0) ? most.hex : null);
      const poly = L.polygon(s.polygons, { className: `keel-patch${hue ? ' is-tinted' : whose ? ' is-plain' : ''} is-shade-${shaded ? shadeOf(n, max) : 0}${on ? ' is-on' : ''}` });
      if (!touch && s.name !== picked) poly.bindTooltip(`<strong>${esc(s.name)}</strong> · ${n === 0 ? 'no homes' : `${n} ${n === 1 ? 'home' : 'homes'}`}`, { sticky: true, direction: 'top', offset: [0, -6] });
      poly.addTo(ly.boroughs);
      if (hue) (poly.getElement() as SVGElement | undefined)?.style.setProperty('--shade', hue);
      if (on) poly.bringToFront();
    }
  }, [outlines, shaded, counts, picked, pressed, touch, shade, whose]);

  // A tap on the map itself: the borough under it, unless the map is already closer in than that borough, when it only
  // closes what is open. Shown pressed at once; opened a moment later, in case it is a double tap
  const waiting = useRef<number | null>(null);
  useEffect(() => () => { if (waiting.current) window.clearTimeout(waiting.current); }, []);
  const letGo = () => { select.current?.(null); selectCouncil.current?.(null); selectOffice.current?.(null); };
  const openBorough = (name: string) => { setPressed(null); letGo(); boroughs?.onPick(name); };
  dropTap.current = () => { if (waiting.current) window.clearTimeout(waiting.current); waiting.current = null; setPressed(null); };
  tapMap.current = (at) => {
    const m = map.current;
    if (waiting.current) { dropTap.current(); return; }
    const name = m && counts && outlines ? boroughAt([at.lat, at.lng], m.getZoom(), numbers.current, counts) : null;
    const box = name ? boxOf(name) : null;
    if (!m || !name || !box || name === picked || m.getZoom() > m.getBoundsZoom(box) + 0.5) { letGo(); return; }
    setPressed(name);
    waiting.current = window.setTimeout(() => { waiting.current = null; openBorough(name); }, DOUBLE_TAP);
  };

  // The pins, the providers' offices, and the councils' squares where there is room for them
  useEffect(() => {
    const ly = layers.current;
    const m = map.current;
    if (!ly || !m || zoom === null) return;
    ly.pins.clearLayers();
    ly.officers.clearLayers();
    ly.offices.clearLayers();
    const marker = (html: string) => L.divIcon({ className: 'keel-marker', html, iconSize: [0, 0], iconAnchor: [0, 0] });
    const add = (pt: [number, number], html: string, label: string, to: L.LayerGroup, tap: () => void, tip: string | null, onKey = tap) => {
      const mk = L.marker(pt, { icon: marker(html), keyboard: true, riseOnHover: true }).on('click', (e) => { L.DomEvent.stopPropagation(e); tap(); })
        .on('keydown', (e) => { const k = (e as L.LeafletKeyboardEvent).originalEvent; if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); onKey(); } });
      if (!touch && tip) mk.bindTooltip(tip, { direction: 'top', offset: [0, -20] });
      mk.addTo(to);
      mk.getElement()?.setAttribute('aria-label', label);
    };
    const one = (p: Property) => `<div><strong>${esc(p.address_line)}</strong><br>${esc([p.property_type, rentShown(p), look ? look(p).name : null].filter(Boolean).join(' · '))}</div>`;
    const list = (pin: Pin<Property>) => {
      const lines = pin.homes.slice(0, 4).map(one);
      if (pin.homes.length > 4) lines.push(`<div>and ${pin.homes.length - 4} more</div>`);
      return lines.join('<hr style="border:0;border-top:1px solid var(--line);margin:4px 0">');
    };
    for (const pin of pins) {
      const n = pin.homes.length;
      const isPicked = pin.spots.some((s) => selected?.includes(s.key));
      const opens = n > 1 && comesApart(pin);
      // whose homes these are: one provider's colour, or a ring of each one's
      const from = look ? sharesOf(pin.homes.map(look)) : [];
      const paint = !from.length ? '' : from.length === 1 ? `;--p:${from[0].hex}` : `;--ring:${ringOf(from)}`;
      add(pin.pt, `<span class="keel-pin is-${pin.kind}${from.length === 1 ? ' is-theirs' : from.length ? ' is-mixed' : ''}${pin.label.length > 2 ? ' is-long' : ''}${isPicked ? ' is-selected' : ''}" style="width:${pin.w}px${paint}">${esc(pin.label)}</span>`,
        n === 1 ? `${pin.homes[0].address_line}, ${rentShown(pin.homes[0])}${from.length ? `, from ${from[0].name}` : ''}` : `${n} homes${from.length ? `, ${sharesWords(from)}` : ''}: ${opens ? 'zoom in' : 'list them'}`, ly.pins,
        () => {
          selectCouncil.current?.(null);
          selectOffice.current?.(null);
          if (!opens) { select.current?.(pin.spots.map((s) => s.key)); return; }
          select.current?.(null);
          const box = L.latLngBounds(pin.spots.map((s) => s.pt));
          m.setView(box.getCenter(), zoomFor(pin, m.getZoom(), m.getBoundsZoom(box, false, L.point(110, 130))));
        }, list(pin));
    }
    // housing officers: a square per council, the number of officers on it; dark when someone there can be emailed. The
    // councils gather as the homes do, and stand clear of them
    const taken: Box[] = [...pins];
    // the boroughs' numbers: all of them with none picked, the others' with one
    const others = !counts || !(byBorough || (picked && outlines)) ? null : picked ? new Map([...counts].filter(([name]) => name !== picked)) : counts;
    const shares = boroughs?.shares ?? null;
    numbers.current = others ? boroughNumbers(others, zoom, taken, !!shares) : [];
    for (const b of numbers.current) {
      const from = shares?.get(b.name);
      const bar = from?.length ? `<i style="width:${BAR_WIDTH}px;background:${barOf(from, BAR_WIDTH)}"></i>` : '';
      add(b.pt, `<span class="keel-number">${b.n}${bar}${b.named ? `<small>${esc(shortBorough(b.name))}</small>` : ''}</span>`,
        `${b.name}: ${b.n} ${b.n === 1 ? 'home' : 'homes'}${from?.length ? `, ${sharesWords(from)}` : ''}`, ly.pins, () => tapMap.current(L.latLng(b.pt)), null, () => openBorough(b.name));
      taken.push(b);
    }
    // the providers' offices, as near where they are as there is room. Two too close for a sign each share one with a 2 on it
    let shut = 0;
    const named = zoom >= BOROUGHS_TO;
    const signs: Array<{ at: { x: number; y: number }; box: { x: number; y: number; w: number; h: number }; here: Array<{ o: Office; pt: [number, number] }> }> = [];
    for (const o of offices) {
      const pt = pointOf(o.place);
      if (!pt) continue;
      const [x, y] = project(pt, zoom);
      const box = { x, y, ...officeBox(o.look.tag, named) };
      const at = clearOf(box, taken, 60);
      if (at) { taken.push({ ...box, ...at }); signs.push({ at, box, here: [{ o, pt }] }); continue; }
      const near = signs.map((s) => ({ s, far: Math.hypot(s.at.x - x, s.at.y - y) })).sort((a, b) => a.far - b.far)[0];
      if (near && near.far < 60 && !named) near.s.here.push({ o, pt }); else shut += 1;
    }
    for (const { at, box, here } of signs) {
      const { o } = here[0];
      if (here.length > 1) {
        const of = here.map((h) => h.o.look.name).join(' and ');
        add(unproject(at.x, at.y, zoom), `<span class="keel-office is-several${here.some((h) => h.o.provider.id === selectedOffice) ? ' is-selected' : ''}" style="width:${box.w}px;--ring:${ringOf(here.map((h) => ({ ...h.o.look, n: 1 })))}">${here.length}</span>`,
          `Offices of ${of}: zoom in`, ly.offices, () => {
            letGo();
            m.fitBounds(L.latLngBounds(here.map((h) => h.pt)), { maxZoom: 15, animate: !calm(), paddingTopLeft: [90, 124], paddingBottomRight: [90, foot() + 44] });
          }, `<div><strong>${esc(of)}</strong> · their offices</div>`);
        continue;
      }
      add(unproject(at.x, at.y, zoom), `<span class="keel-office${named ? ' is-named' : ''}${o.provider.id === selectedOffice ? ' is-selected' : ''}" style="width:${box.w}px;--p:${o.look.hex}">${BUILDING}${named ? `<b>${esc(o.look.tag)}</b>` : ''}</span>`,
        `${o.look.name}: their office`, ly.offices, () => { select.current?.(null); selectCouncil.current?.(null); selectOffice.current?.(o.provider.id); },
        `<div><strong>${esc(o.look.name)}</strong> · their office<br>${esc(o.address)}</div>`);
    }
    let noRoom = 0;
    const squares = gather(officers.map((c) => ({ key: c.council, pt: pointOf(councilKey(c.council)), homes: [c] })).filter((x): x is { key: string; pt: [number, number]; homes: OfficerPlace[] } => !!x.pt), zoom, () => '');
    for (const sq of squares) {
      const box = { x: project(sq.pt, zoom)[0], y: project(sq.pt, zoom)[1], w: 34, h: 34 };
      const at = clearOf(box, taken);
      if (!at) { noRoom += sq.homes.length; continue; }
      taken.push({ ...box, ...at });
      const people = sq.homes.reduce((n, c) => n + c.officers.length, 0);
      const can = sq.homes.reduce((n, c) => n + c.sendable, 0);
      const names = sq.homes.map((c) => c.council).join(', ');
      const words = `${people} housing ${people === 1 ? 'officer' : 'officers'}`;
      add(unproject(at.x, at.y, zoom), `<span class="keel-officer${can ? '' : ' is-quiet'}${sq.homes.some((c) => c.council === selectedCouncil) ? ' is-selected' : ''}">${people}</span>`,
        `${names}: ${words}`, ly.officers, () => {
          select.current?.(null);
          selectOffice.current?.(null);
          if (sq.homes.length === 1) { selectCouncil.current?.(sq.homes[0].council); return; }
          m.setView(sq.pt, zoomFor(sq, m.getZoom(), m.getBoundsZoom(L.latLngBounds(sq.spots.map((s) => s.pt)), false, L.point(110, 130))));
        }, `<div><strong>${esc(names)}</strong> · ${words}, ${can} can be emailed</div>`);
    }
    setCrowded([shut ? `${shut} ${shut === 1 ? 'office' : 'offices'}` : null, noRoom ? `the officers at ${noRoom} more ${noRoom === 1 ? 'council' : 'councils'}` : null].filter(Boolean).join(' and ') || null);
  }, [pins, zoom, selected, officers, selectedCouncil, offices, selectedOffice, look, boroughs?.shares, version, touch, counts, byBorough, picked, outlines]); // eslint-disable-line react-hooks/exhaustive-deps

  // What is picked stays in sight: the map moves over when the panel would cover it
  const pickedKey = selected?.join('|') ?? '';
  useEffect(() => {
    const m = map.current;
    const box = sheetBox.current;
    const pt = pointOf(pickedKey.split('|')[0] || null);
    if (!m || !box || !pt) return;
    const at = m.latLngToContainerPoint(pt);
    const covers = { left: box.offsetLeft, right: box.offsetLeft + box.offsetWidth, top: box.offsetTop };
    if (at.x < covers.left - 40 || at.x > covers.right + 40 || at.y < covers.top - 34) return;
    if (box.offsetWidth > m.getSize().x * 0.6) m.panBy([0, at.y - covers.top / 2], { animate: true });
    else m.panBy([at.x - (covers.right + m.getSize().x) / 2, 0], { animate: true });
  }, [pickedKey]);

  // You are here
  useEffect(() => {
    const ly = layers.current;
    if (!ly) return;
    ly.me.clearLayers();
    if (me) L.marker(me, { icon: L.divIcon({ className: 'keel-marker', html: '<span class="keel-me" title="You are here"></span>', iconSize: [0, 0] }), interactive: false, zIndexOffset: 2000 }).addTo(ly.me);
  }, [me]);

  // Frame what is shown when it changes (not when a pin is picked): the borough picked, clear of its list; else London, or
  // closer in when it is all in one part of it
  const was = useRef<string | null>(null);
  const frame = `${[...groups.keys()].sort().join('|')}#${areas ? `${areas.exact.join(',')}/${areas.broad.length}` : ''}#${version}#${groups.size ? '' : officers.map((c) => c.council).join(',')}#${picked ?? ''}`;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const left = was.current;
    was.current = picked;
    const homesBox = placed.length ? L.latLngBounds(placed.map((x) => x.pt)) : null;
    const box = picked ? boxOf(picked, placed.map((x) => x.pt)) ?? homesBox : null;
    if (box) {
      fitAgain.current = () => {
        const list = sheetBox.current, { x, y } = m.getSize();
        const over = !!list && list.offsetWidth > x * 0.6; // across the foot of a phone; beside the map on a computer
        m.fitBounds(box, { maxZoom: 14, animate: !calm(),
          paddingTopLeft: [list && !over ? list.offsetLeft + list.offsetWidth + 24 : 24, 64], paddingBottomRight: [over ? 24 : 64, over ? y - list.offsetTop + 10 : foot() + 28] });
      };
      if (el.current?.clientWidth) fitAgain.current();
      return;
    }
    const named = areas ? (areas.exact.length ? areas.exact : areas.broad).map((d) => ({ pt: pointOf(d), outside: false })) : [];
    const pts = [...placed, ...named].filter((x): x is { pt: [number, number]; outside: boolean } => !!x.pt);
    // no homes to frame: frame the officers instead
    if (!pts.length) pts.push(...officers.map((c) => ({ pt: pointOf(councilKey(c.council)), outside: false })).filter((x): x is { pt: [number, number]; outside: boolean } => !!x.pt));
    const f = left && placed.some((x) => !x.outside) ? { box: LONDON, london: true } : frameOf(pts); // back from a borough: London
    fitAgain.current = f ? () => m.fitBounds(f.box, { ...room(m, f.london, foot()), animate: !!left && !calm() }) : null;
    if (el.current?.clientWidth) fitAgain.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame]);
  const toLondon = () => { letGo(); if (picked) { boroughs?.onPick(null); return; } if (map.current) map.current.fitBounds(LONDON, room(map.current, true, foot())); };
  const toAll = () => { letGo(); if (map.current && placed.length) map.current.fitBounds(L.latLngBounds(placed.map((x) => x.pt)), room(map.current, false, foot())); };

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
        <div className="pointer-events-none absolute left-[62px] right-[62px] top-2.5 z-[600] flex flex-col items-center gap-1.5">
          {(beyond > 0 || away || picked) && (
            <button type="button" onClick={away || picked ? toLondon : toAll} title={away || picked ? 'Show London again' : 'Zoom out to every home'}
              className="pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 text-[14px] font-medium text-[var(--ink)] shadow-[var(--shadow-card)] hover:border-[var(--accent)]">
              {away || picked ? 'Back to London' : <><strong>{beyond}</strong> outside London</>}
            </button>
          )}
          {(note || crowded) && (
            <div className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-center text-[13px] text-[var(--ink-muted)] shadow-[var(--shadow-card)]">
              {note ?? `Zoom in for ${crowded}`}
            </div>
          )}
        </div>
        {/* whose colour is whose: steps aside for the panel on a phone, sits beside it on a computer */}
        {legend && (
          <div ref={legendBox} className={`pointer-events-none absolute inset-x-2 bottom-6 z-[600] flex-wrap items-end gap-1.5 ${shown ? 'hidden sm:flex sm:left-[402px]' : 'flex'}`}>{legend}</div>
        )}
        {shown && (
          <div ref={sheetBox} className={`keel-panel keel-rise absolute inset-x-2 bottom-2 z-[700] overflow-y-auto overscroll-contain keel-glass rounded-xl sm:bottom-2.5 sm:left-2.5 sm:right-auto sm:w-[380px] sm:max-h-[calc(100%-6.5rem)] ${picked && !selected ? 'max-h-[44%]' : 'max-h-[62%]'}`}>
            {shown}
          </div>
        )}
      </div>
    </div>
  );
}
