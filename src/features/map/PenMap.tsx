// The map on Properties (2 January 2027, his brief): one pen drawing of London that says where the homes are, where clients want
// to live, and where Keel is short. Every number comes from lib/penMap.ts, and so does every list it opens, so they agree.
// The street map (MapView.tsx) is a tap away, and Leaflet is not fetched until then.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, MAIN_BUTTON, PenRule, WORD_LINK } from '../../components/ui';
import { useApplicants, useContactLines, useDeals, useSettings } from '../../lib/hooks';
import { clientAreas } from '../../lib/geo';
import { playsNow } from '../../lib/momentNow';
import { ANYWHERE, clientPlaces, clientsAt, clientsWord, gapWord, homesAt, homesWord, inPlace, isOutside, levelOf, linesUnder, lookingNow, MAP_VIEWS, mapSums, NOT_LONDON, NOWHERE, OUTSIDE, placeName, sentence, shownValue, SIZES,
  spoken, tableFor, TOP_HEADING, topFive, valueAt } from '../../lib/penMap';
import type { MapSums, MapView, SizePick } from '../../lib/penMap';
import { penBoroughs } from '../../lib/penDrawing';
import { realContacts, triesOf } from '../../lib/warmUp';
import type { Applicant, Property } from '../../lib/types';
import { AskForHomes } from '../requests/AskForHomes';
import { LondonDrawing } from './LondonDrawing';
import type { Drawn } from './LondonDrawing';

const NOBODY: Applicant[] = [];
/** Everyone the map counts (`lookingNow`), by the same records the Pipeline goes by. `waiting` until they have all come. */
function useLooking(): { looking: Applicant[]; waiting: boolean; failed: boolean } {
  const clients = useApplicants(), lines = useContactLines(), { deals, isLoading } = useDeals(), { settings, isLoading: setting } = useSettings();
  const waiting = clients.isLoading || lines.isLoading || isLoading || setting;
  const { data } = clients, { rows } = lines, { quietDays } = settings;
  const looking = useMemo(() => {
    if (waiting || !data) return NOBODY;
    const spoken = realContacts(rows);
    return lookingNow(data, { deals, contactAt: (id) => spoken.get(id)?.at ?? null, tries: triesOf(rows), quietDays });
  }, [waiting, data, rows, deals, quietDays]);
  return { looking, waiting, failed: !waiting && !data };
}

const KEY = 'keel-map-view';
const viewKept = (): MapView => { try { const v = localStorage.getItem(KEY); return MAP_VIEWS.find((x) => x.key === v)?.key ?? 'homes'; } catch { return 'homes'; } };
const INK: Record<MapView, Drawn['ink']> = { homes: 'action', clients: 'text', gaps: 'late' };
const SIZE_PICKS: ReadonlyArray<{ key: SizePick; label: string }> = [{ key: 'any', label: 'Any size' }, ...SIZES.map((s) => ({ key: s.key, label: s.short }))];
const OUTLINED = 'inline-flex min-h-[50px] items-center justify-center gap-2 rounded-md border border-[var(--edge)] bg-[var(--card)] px-4 text-[16px] font-semibold text-[var(--action)] hover:border-[var(--action)]';

export function PenMap({ homes, client, onClient, place: asked, onPlace, size, onSize, fresh, filtered, onHomes, onStreet }: {
  /** the homes the page's own search and filters leave, in every borough; for one client, only those that suit them */
  homes: Property[];
  /** Homes for one client (Filters): the map shows their homes, and where they asked for */
  client: Applicant | null; onClient: () => void;
  place: string | null; onPlace: (place: string | null) => void;
  size: SizePick; onSize: (s: SizePick) => void;
  /** just opened, so it draws itself; false when coming back to it */
  fresh: boolean;
  /** some homes are left out by the page's own filters */
  filtered: boolean;
  /** open the list on exactly the homes a number counts */
  onHomes: (place: string) => void;
  onStreet: (place: string | null) => void;
}) {
  const [kept, setKept] = useState<MapView>(viewKept);
  const view: MapView = client ? 'homes' : kept;
  // whether anything moves: My settings, and Reduce Motion on the device. The first drawing is a second long, and never again
  const [draw] = useState(() => playsNow('flow') === 'drawn');
  const [first, setFirst] = useState(draw && fresh);
  const [turn, setTurn] = useState(0); // the shading is drawn again when it is about something else
  const moved = () => { setFirst(false); setTurn((t) => t + 1); };
  const show = (v: MapView) => {
    if (v === view) return;
    moved();
    setKept(v);
    if (v === 'clients' && isOutside(asked)) onPlace(null); // the labels round the edge are for homes
    try { localStorage.setItem(KEY, v); } catch { /* fine */ }
  };
  const resize = (s: SizePick) => { if (s === size) return; moved(); onSize(s); };

  const { looking, waiting, failed } = useLooking();
  const sums = useMemo(() => mapSums(homes, looking), [homes, looking]);
  const place = view === 'clients' && isOutside(asked) ? null : asked;
  const ready = view === 'homes' || (!waiting && !failed);
  const theirs = useMemo(() => (client ? new Set(clientPlaces(client)) : null), [client]);

  const places = useMemo(() => new Map(penBoroughs().map(({ name }): [string, Drawn] => {
    const n = ready ? valueAt(sums, view, name, size) : 0;
    return [name, {
      shown: n ? shownValue(view, n) : null,
      // for one client the shading is where they asked to live, and the numbers are the homes that suit them
      level: theirs ? (theirs.has(name) ? 1 : 0) : levelOf(n),
      ink: theirs ? 'text' : view === 'gaps' && n > 0 ? 'good' : INK[view],
      words: `${ready ? spoken(view, name, n) : name}${theirs?.has(name) ? ', they asked for here' : ''}`,
    }];
  })), [sums, view, size, ready, theirs]);
  const labels = useMemo(() => new Map(view === 'clients' ? [] : OUTSIDE.filter((o) => homesAt(sums, o, size) > 0 || o === place).map((o): [string, Drawn] => {
    const n = ready ? valueAt(sums, view, o, size) : 0;
    return [o, { shown: ready ? shownValue(view, n) : '', level: 0, ink: 'text', words: spoken(view, o, n) }];
  })), [sums, view, size, ready, place]);

  // what was tapped is said under the map (beside it on a computer): on a phone, brought into view when it is off the foot
  const side = useRef<HTMLDivElement>(null);
  const tapped = useRef(false);
  const pick = (p: string | null) => { setFirst(false); tapped.current = !!p; onPlace(p); };
  useEffect(() => {
    if (!place || !tapped.current) return;
    tapped.current = false;
    side.current?.scrollIntoView({ block: 'nearest', behavior: playsNow('flow') === 'drawn' ? 'smooth' : 'auto' });
  }, [place]);
  const [asking, setAsking] = useState(false);

  const say = failed && view !== 'homes' ? 'The clients did not load, so nothing is counted here.' : !ready ? 'Counting the clients.'
    : client ? `${homesWord(sums.allHomes[size])} ${sums.allHomes[size] === 1 ? 'suits' : 'suit'} ${client.full_name}. ${clientAreas(client).label}${theirs?.size ? ', shaded' : ''}.`
    : sentence(sums, view, size);
  const lines = ready ? linesUnder(sums, view, size).filter((l) => !client || l.key === 'nowhere' || l.key === 'homesNoSize') : [];

  return (
    <div className="flex flex-col gap-3">
      {client ? (
        <div className="flex items-start gap-3">
          <p className="m-0 min-w-0 flex-1 text-[16px] text-[var(--text)]" aria-live="polite">{say}</p>
          <button type="button" onClick={onClient} className={`${WORD_LINK} -my-2 shrink-0`}>Every home<Icon name="x" size={15} /></button>
        </div>
      ) : (
        <div role="group" aria-label="What the map shows" className="keel-pen-tabs relative -mt-1 flex sm:max-w-[520px]">
          {MAP_VIEWS.map((v) => (
            <button key={v.key} type="button" aria-pressed={view === v.key} onClick={() => show(v.key)}
              className={`min-h-[46px] flex-1 text-[16px] font-semibold ${view === v.key ? 'text-[var(--text)]' : 'text-[var(--action)] hover:underline'}`}>{v.label}</button>
          ))}
          <svg aria-hidden viewBox="0 0 100 9" preserveAspectRatio="none" style={{ transform: `translateX(${MAP_VIEWS.findIndex((v) => v.key === view) * 100}%)` }}>
            <path d="M22 4.6C40 1.4 62 5.6 78 2.6C66 6.4 52 5.4 36 7.6" fill="none" stroke="var(--text)" strokeWidth={2.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      )}
      <div role="group" aria-label="Size" className="flex gap-[5px] sm:max-w-[520px]">
        {SIZE_PICKS.map((s) => (
          <button key={s.key} type="button" aria-pressed={size === s.key} onClick={() => resize(s.key)}
            className={`min-h-[44px] flex-auto whitespace-nowrap rounded border px-[clamp(3px,1.6vw,12px)] text-[14px] font-medium ${size === s.key ? 'border-[var(--text)] bg-[var(--text)] text-[var(--page)]' : 'border-[var(--edge)] bg-[var(--card)] text-[var(--text)] hover:border-[var(--text)]'}`}>{s.label}</button>
        ))}
      </div>
      {!client && <p className="m-0 min-h-[48px] text-[16px] leading-[1.5] text-[var(--text)] lg:min-h-0" aria-live="polite">{say}</p>}

      <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 lg:max-w-[660px]">
          <LondonDrawing places={places} labels={labels} picked={place} onPick={pick} draw={draw} first={first} turn={`${turn}/${ready}`} />
        </div>
        <div ref={side} className="min-w-0 scroll-mb-[calc(var(--dock)+16px)] scroll-mt-[var(--land)] self-start lg:sticky lg:top-[calc(var(--land)+8px)] lg:row-span-2">
          {place ? (
            <PlacePanel place={place} sums={sums} size={size} client={client} counted={!waiting && !failed} onClose={() => onPlace(null)} onHomes={() => onHomes(place)} onStreet={() => onStreet(place)} onAsk={() => setAsking(true)} />
          ) : !client && (
            <Top sums={sums} view={view} size={size} ready={ready} onPick={pick} />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1 self-start text-[15px] text-[var(--text)]">
          {lines.map((l) => (
            <p key={l.key} className="m-0 py-1">
              {l.words}{' '}
              {l.button && (l.key === 'nowhere' ? <button type="button" onClick={() => onHomes(NOWHERE)} className={WORD_IN}>{l.button}</button>
                : <Link to={toClients(l.key === 'anywhere' ? ANYWHERE : NOT_LONDON, size)} className={WORD_IN}>{l.button}</Link>)}
            </p>
          ))}
          {filtered && !client && <p className="m-0 py-1 text-[var(--quiet)]">Homes your search or filters leave out are not counted.</p>}
          <button type="button" onClick={() => onStreet(null)} className={`${WORD_LINK} self-start`}><Icon name="pin" size={16} />Street map, with rents</button>
          <p className="m-0 text-[13px] text-[var(--quiet)]">Borough outlines contain OS and ONS data &copy; Crown copyright.</p>
        </div>
      </div>
      {asking && place && <AskForHomes where={placeName(place)} size={size} onClose={() => setAsking(false)} />}
    </div>
  );
}

const WORD_IN = 'font-semibold text-[var(--action)] hover:underline';
/** The Pipeline, on exactly the people a number counts. */
const toClients = (place: string, size: SizePick) => `/pipeline?${new URLSearchParams({ wants: place, ...(size === 'any' ? {} : { size }) }).toString()}`;

/** With nothing tapped: the five boroughs to look at first. */
function Top({ sums, view, size, ready, onPick }: { sums: MapSums; view: MapView; size: SizePick; ready: boolean; onPick: (place: string) => void }) {
  const top = ready ? topFive(sums, view, size) : [];
  const none = view === 'homes' ? 'No homes in London to offer just now.' : view === 'clients' ? 'Nobody looking now has named a borough.' : 'No borough is short of homes.';
  return (
    <section className="flex flex-col">
      <h2 className="m-0 pb-2 text-[20px] font-semibold leading-tight text-[var(--text)]">{TOP_HEADING[view]}</h2>
      <PenRule />
      {ready && top.length === 0 && <p className="m-0 py-3 text-[15px] text-[var(--quiet)]">{none}</p>}
      <ol className="m-0 list-none p-0">
        {top.map((t) => (
          <li key={t.place} className="border-b border-[var(--line)]">
            <button type="button" onClick={() => onPick(t.place)} className="flex min-h-[46px] w-full items-center justify-between gap-3 text-left text-[16px] text-[var(--text)] hover:bg-[var(--soft)]">
              {t.place}<strong className={`tabular-nums ${view === 'gaps' ? 'text-[var(--late)]' : ''}`}>{view === 'gaps' ? gapWord(t.n) : t.n}</strong>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What was tapped: how many homes and clients, by size, and the lists behind them. */
function PlacePanel({ place, sums, size, client, counted, onClose, onHomes, onStreet, onAsk }: {
  place: string; sums: MapSums; size: SizePick; client: Applicant | null; counted: boolean;
  onClose: () => void; onHomes: () => void; onStreet: () => void; onAsk: () => void;
}) {
  const homes = homesAt(sums, place, size), people = clientsAt(sums, place, size);
  const rows = tableFor(sums, place, size).filter((r) => !client || r.homes > 0);
  const first = client?.full_name.split(' ')[0];
  const cell = 'py-2 text-right tabular-nums';
  let about: ReactNode = `${homesWord(homes)} to offer, ${counted ? `${clientsWord(people)} looking` : 'clients still being counted'}`;
  if (client) about = `${homesWord(homes)} that ${homes === 1 ? 'suits' : 'suit'} ${first}`;
  return (
    <section aria-label={placeName(place)} className="flex flex-col">
      <PenRule />
      <div className="flex items-start gap-2 pt-3">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[20px] font-semibold leading-tight text-[var(--text)]">{placeName(place)}</h2>
          <p className="m-0 text-[15px] text-[var(--quiet)]" aria-live="polite">{about}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={`Close ${placeName(place)}`} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-md text-[var(--quiet)] hover:bg-[var(--soft)] hover:text-[var(--text)]"><Icon name="x" size={18} /></button>
      </div>
      {rows.length > 0 && !client && (
        <table className="mt-2 w-full border-collapse text-[15px] text-[var(--text)]">
          <thead className="text-[14px] text-[var(--quiet)]">
            <tr className="border-b border-[var(--line)]"><th className="py-1.5 text-left font-normal">Size</th><th className={`${cell} font-normal`}>Homes</th><th className={`${cell} font-normal`}>Clients</th><th className={`${cell} font-normal`}>Gap</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.size} className="border-b border-[var(--line)]">
                <th scope="row" className="py-2 text-left font-normal">{r.label}</th><td className={cell}>{r.homes}</td><td className={cell}>{counted ? r.clients : ''}</td>
                <td className={`${cell} ${!counted || !r.gap ? '' : r.gap < 0 ? 'font-bold text-[var(--late)]' : 'font-bold text-[var(--good)]'}`}>{!counted ? '' : r.gap === null ? 'not known' : gapWord(r.gap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-4 flex flex-wrap gap-2.5 [&>*]:flex-auto sm:[&>*]:flex-none">
        {homes > 0 ? <button type="button" onClick={onHomes} className={MAIN_BUTTON}>{homes === 1 ? 'See the home' : `See the ${homes} homes`}</button>
          : place !== 'Further' && !client && <button type="button" onClick={onAsk} className={MAIN_BUTTON}>Ask providers for homes</button>}
        {!client && counted && people > 0 && <Link to={toClients(place, size)} className={OUTLINED}>{people === 1 ? 'See the client' : `See the ${people} clients`}</Link>}
        {homes > 0 && <button type="button" onClick={onStreet} className={OUTLINED}>Street map</button>}
      </div>
      {homes > 0 && !client && counted && people > homes && place !== 'Further' && (
        <button type="button" onClick={onAsk} className={`${WORD_LINK} mt-1 self-start`}>Ask providers for more {inPlace(place)}</button>
      )}
      {!client && <p className="m-0 mt-2 text-[14px] text-[var(--quiet)]">A guide to where to ask for homes, not a promise that each one suits each client.</p>}
    </section>
  );
}
