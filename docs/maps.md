# The maps

Read this before you change the map on Properties, its pins, borough shapes, provider colours, or how a place is found from a
postcode or a council's name.

## How the map is laid out (`src/features/map/`)

- Leaflet, lazy-loaded.
- December 2026 rework for touch: pins from mapPins.ts, tapping a pin or council opens a card over the map
  (PlaceSheet: address, type, rent, LHA, provider, Directions, Open the home; CouncilSheet).
- In Map view on Properties the map sits right under the search box and fills the screen (`--map-h`), and status,
  type, borough, LHA, provider, Homes for one client (only what suits them) and Housing officers are behind Filters,
  the other cards under the map.
- Full screen (hides the top bar) and Near me (geolocation, kept on the device), 44px controls, no tooltips on touch.
- On touch screens a double tap zooms in (`doubleTapZoom` in PropertyMap.tsx: Leaflet's own wants both taps within 0.2
  seconds and iPhones send no double click).

## The files in `src/lib`

### `mapPins.ts`

- 26 December 2026, his brief: the Properties map is readable on a phone: two pins only, a circle with a count and,
  from `RENTS_FROM` (zoom 11.5, about a borough), one home's rent.
- `gather` joins homes by how close they are on the screen (60 pixels), afresh at every zoom, so no two pins ever
  touch: keep that true, sizes in map.css must match.
- Each provider its own colour (providerColours.ts), blue for the one picked.
- Opens on `LONDON`, never fitted to every home (`frameOf`), with a live "N outside London" button.
- A tap zooms (`zoomFor`), or lists homes at one address (`comesApart`).
- Officers' squares only where there is room (`clearOf`), off as standard.
- `scripts/test-map-pins.ts`.

### `providerColours.ts`

- 28 December 2026, his ask: "different providers different colours", "providers offices on the maps".
- 0055 `providers.colour`, `office_address`, `office_postcode`.
- Twelve colours in order (`PROVIDER_COLOURS`, the same list as 0055's SQL; the first eight are told apart by
  colour-blind people; white words read on all; none near gold), the provider's own else the next nobody has
  (`colourOf`, before 0055 too).
- `lookOf` a home's, `sharesOf`, `ringOf`, `barOf`.
- On the map a home or circle from one provider is in its colour, a mixed circle is ringed with shares, a borough is
  shaded in the colour of whoever has the most there (grey when level) with a bar under its number, and the key along
  the foot (`ProviderKey`, features/properties/ProviderTag.tsx) shows only one's homes on a tap (the page's own
  Provider filter).
- London is framed clear of the key. Offices (`officesOf`: switched on, full postcode only) are white signs.
- Two too close share a sign with a 2 that zooms in.
- On as standard (Filters, `keel-map-offices`). Never guess an office address, never show providers or offices to
  homes-only people.
- `scripts/test-provider-colours.ts`.

### `boroughMap.ts`

- 26 December 2026, his ask: "click on each borough and see the relevant units".
- On the Properties map each London borough is outlined, shaded by how many homes, with the number on it
  (`boroughNumbers`: all 33 fit, none touch, inside their own; sizes in map.css must match) from `BOROUGHS_FROM` to
  `BOROUGHS_TO`, where only homes with no outline are pins.
- A tap (`boroughAt`, forgiving for a thumb; held 0.3 seconds in case it is a double tap) sets the page's own borough
  filter, so the map, the list and Filters always agree.
- `boxOf` fits it clear of its list (BoroughSheet in MapView.tsx, cheapest first, As a list).
- An empty one names the nearest with homes.
- A home's borough is always `boroughOf` (councilPlaces.ts: "Kingston" is Kingston upon Thames, "Thurrock (Essex)" is
  Thurrock), never `p.borough`.
- /properties?borough=Harrow opens one.
- `scripts/test-borough-map.ts`.

### `geo.ts`

- Placing postcodes via postcodes.io, cached per device.
- A client's areas as districts.
- `locateCouncils`: a council at the middle of its districts, else by name from postcodes.io places.

### `officerMap.ts`

- Housing officers on the Properties map: `officerPlaces` groups the officer list and officers named only on clients
  by council, with send status from `mailingList`, clients referred.
- Squares on the map (features/map), a council's officers in a panel under it.
- No call or email to one who left.

### `councilPlaces.ts`, `boroughShapes.ts`

- 106 councils at their real main offices, src/data/councils.ts, and London borough outlines,
  src/data/london-boroughs.ts (ONS).
- An email, officer or property to its council.
- `drawnBoroughs` for the small SVG map.
