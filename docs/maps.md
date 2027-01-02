# The maps

Read this before you change the map on Properties, its pins, borough shapes, provider colours, or how a place is found from a
postcode or a council's name.

## The drawn map (`PenMap.tsx`, `LondonDrawing.tsx`)

- 2 January 2027, his brief: Map on Properties opens one pen drawing of London, not a street map. It says three things: where
  the homes are, where clients want to live, and where Keel is short.
- **Every number comes from `penMap.ts`, and so does every list it opens.** See the homes is `homesIn` on the list, See the
  clients is `/pipeline?wants=Lewisham&size=2` (`clientsIn`). Never count anything for the map anywhere else.
- Homes: available and not marked Not ready; under offer does not count. Clients: `lookingNow`, everyone in Ready to match or Do
  today who is not already going for a home (the buckets' own rule, `Placed.going`). Areas are `clientAreas`: somewhere they
  named, else anywhere, else their council. Someone who named three boroughs is in all three, so the numbers never add up
  to a total, and the page says so. Anywhere, outside London and size not known each get a line under the map.
- Gaps are homes less clients. Say "short" and "spare", never "needed". It is a guide to where to ask for homes.
- Outside London are seven labels round the edge (Herts, Essex, Kent, Surrey, Berks, Sussex, Further), only where there are
  homes. Every home to offer is in a borough, a label or the line for area not known: `scripts/test-pen-map.ts` adds them up.
- No zoom, drag or pinch: the page scrolls under a thumb. A near miss picks the nearest borough (`boroughUnder`).
- It draws itself once, from the Map button only, and is simply there with Reduce Motion or Movement on Small or Off.
- The page's search and filters apply to homes. A London borough in Filters is the one that opens; picking another on the map
  takes that filter off. Homes for one client shades where they asked for and counts only homes that suit them.
- The address keeps what is open (`/properties?map=Lewisham&size=2`), so Back from the clients lands on it again.
- The view (Homes, Clients, Gaps) is kept on the device (`keel-map-view`).
- Ask providers for homes opens `AskForHomes.tsx`: one provider, a WhatsApp a person sends, nothing about a client in it, its
  wording in Team settings (`requestTemplates.homes`), a line on the provider's timeline.
- The Mailer's small map (`features/mailer/LondonMap.tsx`) is the same drawing, his ask of 2 January 2027, without the views,
  sizes or labels: docs/councils-and-mailer.md.
- Nothing in these files may import Leaflet or PropertyMap.tsx: `scripts/test-put-away.ts` checks.

## The street map (`MapView.tsx`, `PropertyMap.tsx`)

- Leaflet, fetched only when someone taps Street map. It is for real streets: pins, rents, Directions, Near me, full screen.
- It opens on the borough the drawing had open, with the same homes, and says how many more are under offer or not ready.
- Pins are ink on paper with a small dot of each provider's colour; the one picked is filled in. Boroughs are outlined with a
  number: no shading, no colour fills and no bars, as how many is the drawing's job.
- A tap on a pin opens a card over the map (PlaceSheet: address, type, rent, LHA, provider, Directions, Open the home).
- Status, type, borough, LHA, provider, Homes for one client and providers' offices are behind Filters.
- Full screen (hides the top bar) and Near me (geolocation, kept on the device), 44px controls, no tooltips on touch.
- On touch screens a double tap zooms in (`doubleTapZoom` in PropertyMap.tsx: Leaflet's own wants both taps within 0.2
  seconds and iPhones send no double click).
- A client's page uses the same map (`LazyMap`) for their areas. Housing officers are on the Councils map only.

## The files in `src/lib`

### `penMap.ts`, `penDrawing.ts`

- `penMap.ts` is the counting: places, sizes (rooms, studios and 1 beds are one size), `mapSums`, and the words.
- `penDrawing.ts` is the drawing: borough outlines from `drawnBoroughs`, made wobbly point by point so shared corners move
  together, the Thames, biro shading at four levels (1 to 2, 3 to 4, 5 to 6, 7 or more), labels and the ring.
- Both are pure. `scripts/test-pen-map.ts`.

### `mapPins.ts`

- 26 December 2026, his brief: the Properties map is readable on a phone: two pins only, a circle with a count and,
  from `RENTS_FROM` (zoom 11.5, about a borough), one home's rent.
- `gather` joins homes by how close they are on the screen (60 pixels), afresh at every zoom, so no two pins ever
  touch: keep that true, sizes in map.css must match.
- Ink on paper with the providers' dots (providerColours.ts); room for the dot is in `pillWidth`.
- Opens on `LONDON`, never fitted to every home (`frameOf`), with a live "N outside London" button.
- A tap zooms (`zoomFor`), or lists homes at one address (`comesApart`).
- Offices only where there is room (`clearOf`).
- `scripts/test-map-pins.ts`.

### `providerColours.ts`

- 28 December 2026, his ask: "different providers different colours", "providers offices on the maps".
- 0055 `providers.colour`, `office_address`, `office_postcode`.
- Twelve colours in order (`PROVIDER_COLOURS`, the same list as 0055's SQL; the first eight are told apart by
  colour-blind people; white words read on all; none near gold), the provider's own else the next nobody has
  (`colourOf`, before 0055 too).
- `lookOf` a home's, `sharesOf` how many from each.
- A provider's colour is only ever a small dot: on pins, in lists and in the key along the foot of the street map
  (`ProviderKey`, features/properties/ProviderTag.tsx), where a tap shows only one's homes (the page's own Provider filter).
- London is framed clear of the key. Offices (`officesOf`: switched on, full postcode only) are square signs.
- Two too close share a sign with a 2 that zooms in.
- On as standard (Filters, `keel-map-offices`). Never guess an office address, never show providers or offices to
  homes-only people.
- `scripts/test-provider-colours.ts`.

### `boroughMap.ts`

- 26 December 2026, his ask: "click on each borough and see the relevant units".
- On the street map each London borough is outlined, with its number of homes on it
  (`boroughNumbers`: all 33 fit, none touch, inside their own; sizes in map.css must match) from `BOROUGHS_FROM` to
  `BOROUGHS_TO`, where only homes with no outline are pins.
- A tap (`boroughAt`, forgiving for a thumb; held 0.3 seconds in case it is a double tap) opens the borough,
  the same one the drawing has open.
- `boxOf` fits it clear of its list (BoroughSheet in MapView.tsx, cheapest first, As a list).
- An empty one names the nearest with homes.
- A home's borough is always `boroughOf` (councilPlaces.ts: "Kingston" is Kingston upon Thames, "Thurrock (Essex)" is
  Thurrock), never `p.borough`.
- /properties?borough=Harrow opens the list on one.
- `scripts/test-borough-map.ts`.

### `geo.ts`

- Placing postcodes via postcodes.io, cached per device.
- A client's areas as districts.
- `clientAreas` also gives the boroughs and counties they named, and how Keel knows (`said`).

### `councilPlaces.ts`, `boroughShapes.ts`

- 106 councils at their real main offices, src/data/councils.ts, and London borough outlines,
  src/data/london-boroughs.ts (ONS).
- An email, officer or property to its council.
- `drawnBoroughs` for the drawn map, on Properties and in the Mailer.
