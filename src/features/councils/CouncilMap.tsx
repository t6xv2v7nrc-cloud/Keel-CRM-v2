import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../map/map.css';
import './councils.css';
import { Icon } from '../../components/ui';
import { boroughShapes } from '../../lib/boroughShapes';
import { STATE_WORDS } from '../../lib/councilActivity';
import type { CouncilActivity } from '../../lib/councilActivity';
import { doubleTapZoom } from '../map/PropertyMap';
import { LENS, lensValue, stepOf } from './lens';
import type { Lens } from './lens';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const touchScreen = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches;
/** Names show beside the pins from here in: further out they would sit on top of each other. */
const NAMES_FROM = 11;
/** What a pin says on the activity view, besides its colour. */
const MARK: Record<CouncilActivity['state'], string> = { waiting: '!', talking: '✓', no_reply: '→', quiet: '·', none: '' };

/** Every council at its real main office, over a map. London boroughs are filled in; the colour is how things stand with
 *  them, or the figure picked (emails, clients, homes). Tap a council for its panel. */
export default function CouncilMap({ councils, lens, selected, onSelect, sheet, height = '62vh' }: {
  councils: CouncilActivity[]; lens: Lens; selected: string | null; onSelect: (name: string | null) => void; sheet?: ReactNode; height?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<{ shapes: L.LayerGroup; pins: L.LayerGroup } | null>(null);
  const [names, setNames] = useState(false);
  const [full, setFull] = useState(false);
  const select = useRef(onSelect);
  select.current = onSelect;
  const touch = useMemo(() => touchScreen(), []);

  const londonBounds = useMemo(() => L.latLngBounds(boroughShapes().flatMap((s) => s.polygons.flatMap((p) => p[0]))), []);

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { scrollWheelZoom: false, zoomSnap: 0.25, doubleClickZoom: !touch, minZoom: 7 }).fitBounds(londonBounds, { animate: false });
    const offTaps = touch ? doubleTapZoom(m) : () => {};
    m.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 17, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · Contains OS and ONS data &copy; Crown copyright',
    }).addTo(m);
    layers.current = { shapes: L.layerGroup().addTo(m), pins: L.layerGroup().addTo(m) };
    map.current = m;
    m.on('click', () => select.current(null));
    const zoomed = () => setNames(m.getZoom() >= NAMES_FROM);
    m.on('zoomend', zoomed);
    zoomed();
    let lastWidth = 0;
    const ro = new ResizeObserver(() => {
      const w = el.current?.clientWidth ?? 0;
      m.invalidateSize({ animate: false });
      if (!lastWidth && w) m.fitBounds(londonBounds, { animate: false });
      lastWidth = w;
    });
    ro.observe(el.current);
    return () => { offTaps(); ro.disconnect(); m.remove(); map.current = null; layers.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const max = useMemo(() => Math.max(1, ...councils.map((c) => lensValue(c, lens))), [councils, lens]);

  useEffect(() => {
    const ly = layers.current;
    if (!ly) return;
    ly.shapes.clearLayers();
    ly.pins.clearLayers();
    const byName = new Map(councils.map((c) => [c.council.name, c]));
    const cls = (c: CouncilActivity) => (lens === 'activity' ? `is-${c.state}` : `is-step-${stepOf(lensValue(c, lens), max)}`);
    const tip = (c: CouncilActivity) => `<strong>${esc(c.council.name)}</strong><div>${esc(lens === 'activity' ? STATE_WORDS[c.state] : `${lensValue(c, lens)} ${LENS[lens].unit(lensValue(c, lens))}`)}</div><div style="color:var(--ink-muted)">${esc(c.words)}</div>`;
    for (const s of boroughShapes()) {
      const c = byName.get(s.name);
      const poly = L.polygon(s.polygons, { className: `keel-borough ${c ? cls(c) : 'is-off'}${s.name === selected ? ' is-selected' : ''}`, interactive: !!c });
      if (c) {
        poly.on('click', (e) => { L.DomEvent.stopPropagation(e); select.current(c.council.name); });
        if (!touch) poly.bindTooltip(tip(c), { sticky: true, direction: 'top' });
      }
      poly.addTo(ly.shapes);
      if (s.name === selected) poly.bringToFront();
    }
    for (const c of councils) {
      const v = lensValue(c, lens);
      const face = lens === 'activity' ? MARK[c.state] : String(v);
      const label = c.council.name.replace(' upon Thames', '');
      L.marker([c.council.lat, c.council.lng], {
        icon: L.divIcon({ className: 'keel-marker', iconSize: [0, 0], iconAnchor: [0, 0],
          html: `<span class="keel-council ${cls(c)}${c.council.name === selected ? ' is-selected' : ''}"><b>${face}</b>${names || c.council.name === selected ? `<small>${esc(label)}</small>` : ''}</span>` }),
        title: touch ? undefined : '', alt: `${c.council.name}: ${lens === 'activity' ? STATE_WORDS[c.state] : `${v} ${LENS[lens].unit(v)}`}`, keyboard: true, riseOnHover: true,
        zIndexOffset: c.council.name === selected ? 2000 : c.state === 'waiting' ? 600 : c.focus === 0 ? 300 : 0,
      }).on('click', (e) => { L.DomEvent.stopPropagation(e); select.current(c.council.name); })
        .bindTooltip(touch ? '' : tip(c), { direction: 'top', offset: [0, -14], opacity: touch ? 0 : 1 }).addTo(ly.pins);
    }
  }, [councils, lens, max, selected, names, touch]);

  // Bring a council picked from the list into view, above the panel
  useEffect(() => {
    const m = map.current;
    const c = selected ? councils.find((x) => x.council.name === selected) : null;
    if (!m || !c) return;
    const at = L.latLng(c.council.lat, c.council.lng);
    if (!m.getBounds().pad(-0.12).contains(at)) m.setView(at, Math.max(m.getZoom(), 10), { animate: true });
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!full) return;
    document.body.classList.add('keel-map-full');
    const esc_ = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', esc_);
    return () => { document.body.classList.remove('keel-map-full'); window.removeEventListener('keydown', esc_); };
  }, [full]);

  const everyone = () => { if (councils.length) map.current?.fitBounds(L.latLngBounds(councils.map((c) => [c.council.lat, c.council.lng])).pad(0.08)); };
  const button = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--ink)] shadow-[var(--shadow-card)] sm:h-9';
  return (
    <div className={full ? 'fixed inset-0 z-[1200] bg-[var(--paper)]' : 'relative isolate'}>
      <div ref={el} className={`keel-map w-full ${full ? 'is-full' : ''}`} style={{ height: full ? '100dvh' : height, minHeight: full ? undefined : 380 }} aria-label="Map of councils" />
      <div className="absolute right-2 top-2 z-[600] flex flex-wrap justify-end gap-1.5">
        <button type="button" className={button} onClick={() => map.current?.fitBounds(londonBounds)}>London</button>
        {councils.some((c) => c.council.county !== null) && <button type="button" className={button} onClick={everyone}>All on the map</button>}
        <button type="button" className={button} aria-label={full ? 'Leave full screen' : 'Full screen'} onClick={() => setFull((v) => !v)}><Icon name={full ? 'shrink' : 'expand'} size={16} /></button>
      </div>
      {sheet && <div className="keel-panel keel-rise absolute inset-x-2 bottom-2 z-[700] max-h-[72%] overflow-y-auto rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] shadow-[var(--shadow-pop)] sm:bottom-3 sm:left-3 sm:right-auto sm:max-h-[86%] sm:w-[380px]">{sheet}</div>}
    </div>
  );
}
