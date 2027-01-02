# Properties and matching

Read this before you change who is offered what, the Properties page, a home's card, providers, requests to
providers, or any message that sends a home. What a client is paid is in [lha.md](lha.md), and the map is in
[maps.md](maps.md).

## House rules

### Where Keel works

- Keel works in London and the home counties only.
- Area lists show those first, the rest of England behind one option.

### Who is offered what

- Matching: anything over £1,300 pcm is always offered to clients on PIP or in full-time work (`premiumRent`).
- Clients on UC alone (no PIP or LCWRA, not working) are never matched above their own LHA where the property is, plus
  any top-up they said they can pay, even with Show over LHA (`ucOnlyCapFollowsLha`, the standard since the refinement
  spec, done in matchRules).
- `ucOnlyRentCap` (£1,100) is used only where a property's LHA area is not known, or everywhere with the switch off.
- All of that whatever budget they gave.
- Capped clients (1 January 2027, his words: "why is a capped client (capped at 1100) being
  offered a 1.4k unit ??"): never offered more than `cappedRent`, however high the LHA is there.
- A dearer home is a back-up with its reason, never a fit with a note on it.
- Two or more adults moving in are never offered a studio or a room, whatever they asked for (`one_room` in
  matchRules).
- Family homes (December 2026, Ridwan's ask: "a mess of clients that don't qualify"): a family is paid for the
  bedrooms their household needs, not only what they asked.
- A home with 2 bedrooms or more never goes to a client whose household is not recorded.
- Only clients it fits within their LHA are recommended (scripts/test-family-matching.ts).
- Studios (HMO studios too: "HMO" alone never makes a studio shared) and en-suite rooms count as 1 bed for LHA.
- Only HMO rooms and plain rooms use the shared rate. "Central" means the zone 1 districts (`CENTRAL_DISTRICTS`).
  "Self-contained only" (the client's Shared accommodation switch, stored as those words in their must-haves; the same
  wish in their own words counts) is never matched to anything shared: rooms, en-suite rooms and studios, HMO rooms,
  house shares, or notes saying shared kitchen or bathroom (`selfContainedFrom`, `withSelfContained`, `shared` in
  propertyMatch.ts).
- No "shared" notes on properties (Ridwan's call): no shared-rate line on cards or in emails, no "Suits not set"
  amber, and a guessed kind of place is never printed (only one set by hand shows, on the card and in Mailer wording),
  with one exception Ridwan's own mailer makes: an en-suite studio or room prints "(shared kitchen)" in Mailer emails.

### What the rules hold back, and back-ups

- Matching rules (Step 6, matchRules.ts) decide what anyone is offered: within the LHA the client is paid there (wins
  over the premium rule), in an LHA area they want, a kind of place that suits them.
- Out-of-London never to a London officer's client by default. What the rules hold back waits in Back-up homes or
  clients under each list (personal settings Show over LHA and Show outside London start those two let go).
- Needed for matching (Profile): postcode area, age band, who is moving in, UC, benefit cap, PIP or LCWRA
  (`matchingGaps`).
- No matching rule is a deal breaker (26 December 2026, his ask: "let me remove them if I need to to see back up
  options"): what fits is the list and is all Keel recommends.
- Everything else waits in Back-up homes with its reasons, one tap each to let go.
- Studios and 1 beds both go to anyone paid the 1 bed rate who asked for a 1 bed, 1 beds first.
- Keel never says a home was sent unless it was.
- Nobody sees nothing without being told why (25 December 2026, Ridwan: "nothing is recommended ... it's costing me
  sign ups").
- Missing facts about a home (its floor) are a check to make, never a reason to hide it: hardly any are recorded.
- A budget over the LHA counts as what they can add for PIP, LCWRA or work (`budgetOverLha`, Team settings, on as
  standard; a recorded top-up wins; never on UC alone).
- The council box is read for every place in it (`placesInCouncilBox` in london.ts), as the website form fills it with
  lists.
- One council on its own stays their council. A home with no size recorded is only ever Possible to someone who asked
  for a size.
- Clients in temporary accommodation or homeless tonight (`outOfArea` in propertyMatch.ts) see places outside their
  areas, marked "(shown as they are ...)", unless they said only there.
- Every client's list is affordable first (`placeOrder`'s first key), then the matching brief's order.
- The LHA rule wins for everyone: over LHA is hidden unless the warning switch is on.
- Out-of-London stock is never offered to London officers by default (marked when sent).

### Lists and money on a match

- Short lists, not endless ones: each property shows only its best few clients (`bestFew`), one line each.
- No kanban.
- Chances and money on a match say what the money is ("with incentive" or "fee only", `brings` in prospects.ts).

### Ready to send, or not

- Properties are ready to send by default: the suppliers see to their safety checks.
- Missing papers or photos never hold one back (recorded ones that have lapsed show amber).
- Only Ridwan's Mark not ready (0025, with a reason, logged) does: a banner across the card, a red "Not ready to send"
  on every match, never in a client's best 3 or any WhatsApp send.
- Do not make papers or photos block again unless he says. Over LHA (£1 or more, `overLha`) is a back-up for clients
  (or shown in red with Show over LHA on Properties), but Ridwan can send it from the Mailer: it shows red and the
  message says how far over.

### Sending homes and asking providers

- Properties go to clients, and requests go to providers, as WhatsApp links (wa.me) the person sends by hand.
- Every send is logged. Providers are greeted "Salam {name}". The same goes for the other shares (shareWhatsApp.ts):
  matches to a client's referring officer, Mailer alerts and digests on WhatsApp (recorded like an email), a housed
  client asked to recommend Keel, and a client to a property's provider (first name, household, benefits only, once
  they agreed).
- Messages to providers carry a client's first name, household and benefits only: never phone, surname or anything
  medical.
- Sending details needs `applicants.share_with_landlords`.
- Switching a provider off withdraws its available properties (under offer and let stay).
- Switching it back on brings back only those (`provider_off` / `provider_on` property activities,
  `withdrawnBySwitchOff` in requests.ts).
- Lists pasted while it is off come in withdrawn.

## How the pages are laid out

### Properties (`src/features/properties/`)

- `PropertyCard.tsx`: a home as a row with room for a photo (homePhoto.ts, only from Keel's own storage, blurred while
  it loads), Share, and the rest under More.

### Requests and progress

- `src/features/progress/`: deals on a client, and replies owed to officers.
- `src/features/requests/`: request sheet, Awaiting providers.

## The files in `src/lib`

### `propertyMatch.ts`

- `readBeds`: "2/3 bed", "1 bed, 2 bed", "preferably a 2 bed".
- Where they live now and "no studios" are not asks.
- `bedrooms_needed` (0028) wins.
- `placeFacts`, `accessOf`: step-free, stairs or not known, "no lift" is not a lift.
- `typeOf`, `PROPERTY_TYPES`: the Properties page's Type buttons, room, en-suite studio, studio, 1 to 3 bed, 4 bed or
  more, not stated.

### `matchRules.ts`

- Step 6, 0023: the rules on top of propertyMatch's scores.
- Every screen matches through it: the benefit cap (1 January 2027, `over_cap`, `capFitOf`): recorded as capped, held
  to the lower of their LHA and Team settings `cappedRent` (£1,100, one figure for singles, one for couples and
  families; `cappedRentFor`), plus a top-up, whatever the switches say.
- Not recorded, still offered with an amber "Ask if the benefit cap applies".
- LHA at the rate the client is paid (`rateOf` in clientProfile.ts) in the property's BRMA, hidden when over unless
  `showOverLha`.
- Shared kitchen or HMO room never to couples or families.
- `suitable_for` respected.
- Families never under what they asked for (not asked: one fewer than their household is paid for at most), fewer than
  they are paid for is amber "check they are happy to share".
- A 2+ bed never to a client whose household is not known (`household`).
- Over their LHA (`overTheirLha`) sorts after everyone it fits and is never in a best few (property card, client page,
  triage).
- `isWorking` (search.ts) reads "employed" as working.
- BRMA must be one they want (`targetsOf`: their areas, districts, postcode_area; "London"; else their council and
  next door).
- London officers' clients see nothing outside Greater London unless `showOutsideLondon`.
- One-line reason (`line`), expected income (`incomeFor`: provider fee + incentive on Finances, else the scheme's max,
  else "likely" for an officer referral).
- On a property, incentive-bearing first.
- `hiddenForApplicant` counts what the rules hid.
- UI bits in features/properties/MatchBits.tsx.
- The matching brief (0028 to 0036): a single who asked for a 1 bed never gets a room, but gets studios after the 1
  beds (26 December 2026; not with `noStudio`, "no studios", or 2 beds; `wants_1bed`).
- Two or more adults moving in (`rateOf(...).adults`: recorded above the standard 1, a couple, else read from their
  words) never get a studio or room, whatever they asked (`one_room`).
- Step-free clients never see an upper floor with no lift recorded, and a floor nobody recorded shows with an amber
  "ask first" (`accessOf`, `floorOf` reads the notes and address; `askTheFloor` puts it in the message).
- Over LHA is fine within `max_top_up` ("£50 over LHA, within their £200 top-up") or, with PIP, LCWRA or work, their
  budget (`budgetReach`).
- `too_far` from their anchor (geo.ts `minutesToAnchor`: district only, 10 min + 3.5 a km).
- `female_only`.
- `landlord_criteria` (`landlordFit`).
- Red `staleAvailability` after 7 days (Mark as still free on the card, 0031).
- Amber no photos or video (`hasMedia`).
- A client's list in `placeOrder` (self-contained, en-suite, room; exempt housing association first for PIP/ESA;
  nearest; photos; most room under LHA).
- A client's page suggests the best 1 to 3 (`bestForClient`, used by the client page, Bin and triage: made up to 3 for
  `outOfArea` clients).
- `closeMatches`: when nothing fits, homes with one thing in the way and what to ask, never counted or recommended.
- `scripts/test-nothing-fits.ts`.
- `bestForClient` always keeps one home their LHA covers by itself when the rest need a top-up or budget.
- Back-ups (26 December 2026, his ask: "the rules shouldn't be deal breakers"): with `everything` no rule stops, each
  is noted in `match.stops` (`scoreAnyway` for the scores' own).
- `backupsForApplicant`, `backupsForProperty`, `letGo`.
- The panel is features/properties/Backups.tsx on the client page, the Bin's Homes step and each property card, let go
  for that client and visit only.
- Never counted, recommended or sent in one go.
- A new rule needs `RULE_LABEL` and must go through `hide()` or `no()`, never a bare return.
- `scripts/test-backups.ts`.

### `buildings.ts`

- `buildingOf`, `sameBuilding`: flats at one address are one building.
- `turnedDown`: said no at the viewing, or fell through over the place, landlord or money.
- Not let to someone else, landlord pulled out, client quiet or housed elsewhere.
- `matchRules.ts` hides every unit in a building the client turned down (`turned_down`, unless they are going for that very
  place) and upper floors with no lift for clients who need step-free (`stairs`).
- `propertyMatch.ts` uses `floor` and `lift` (families favour lower floors).

### `prospects.ts`

- Per client and unit: `fit` 0 to 100 from the match score less warnings.
- `chance` of placing: Keel's own rate (moved in of ended deals, smoothed from 20%) moved by named factors (fit, LHA
  room, progress on this place, officer referral, new, urgent, contact, missing details, places turned down, missed
  viewings, an offer elsewhere, provider's record, when it is free).
- `expected` = fee + incentive (typical incentive for "likely") times chance.
- Easy money (55%+ and £1,000+) / Hard work (under 20%).
- `whyWords`.
- `ranked` puts best bets first (`sinkOf`: Good and Strong, then Possible, then a Possible whose referral is older
  than Team settings `staleReferralDays`, 60: an old referral keeps its place only as a good match; `isStaleReferral`,
  `referralAgeDays` in search.ts; "N days old" chip; also lowers the chance).
- `useProspectContext`.
- Chips FitBadge, ProspectTag, ProspectWhy in MatchBits.tsx.
- Properties' Order: Most money likely (standard).

### `propertyChecks.ts`

- 0019, 0025: kind of place, who it suits, safety papers.
- LHA gap and shared-rate gap worked out, never typed (the shared rate is never shown as a note).
- Flags red over LHA, bold (`amber` in code) outside Greater London or recorded papers lapsed, not ready marked by
  hand (`not_ready_at`, `not_ready_note`).
- `sendBlockers` = grey only (over LHA is red but still sendable from the Mailer, marked red).
- Card and Mark not ready / Mark ready in features/properties/Checks.tsx.

### `propertyEdit.ts`

- Editing a saved property: typed rent, bedrooms from the type, what changed in words.
- The Edit button on each property card, features/properties/EditProperty.tsx.

### `whatsapp.ts`

- `wa.me` links and message wording for sending properties: per property in short sentences, the rent against the
  client's own LHA (`lhaFitOf`), the kitchen only when known (set by hand, or a flat), floor and lift, `billsWords`,
  furnished, when free, a photo or video link.

### `shareWhatsApp.ts`

- The other WhatsApp shares, buttons in features/properties/ShareLinks.tsx: the shown matches to the referring officer
  (`officerMatchesText`: client's full name, their LHA there, why each fits; not-ready left out, never to an officer
  who left).
- the Mailer's email on WhatsApp (`mailWhatsApp` in mailerFormat.ts, `whatsappRecipients`: the mailing list's people
  with a mobile, not a team mailbox).
- A housed client asked to recommend Keel (`recommendText`, Team settings `whatsappRecommend`, `{keel contact}` from
  the phone, else email, on Invoices; counts as contact; never incentives).
- A client to a property's provider (`landlordShareText`: "Salam", first name, household, benefits, council; needs
  share_with_landlords; logged as shared).

### `requests.ts`

- Providers' rules, request messages to providers, follow-ups.
- Never phone, surname or health.
- `askForHomes` asks a provider for homes somewhere Keel is short, from the map: no client in it at all. It is not on the
  list of requests to chase, only on the provider's timeline.
- `ruleRent`: with `rules.rent_follows_lha` a provider's rent is the lower of max_rent and the property's own LHA for
  its size and BRMA, applied on paste and by Set rents (`rentRuleChanges`, confirm first) on the provider card.

### `template.ts`

- Message placeholders: {first name} and {first_name} both work everywhere, `placeholder`, `fillTemplate`.
- `whatsapp.ts`, shareWhatsApp.ts, requests.ts, invoice.ts, money.ts all go through it.

### `propertyHealth.ts`

- `statusClashes`: a status that does not fit the home's deals, never changed by itself.
- `homesToFix`, opened as /properties?fix=provider|type|rent|area|stale|long|status.

### `recheck.ts`

- Still available? on Properties: homes not confirmed for a week by supplier, one WhatsApp message each, then tick the
  ones gone.
- `availabilityOf`: confirmed within 7 days, due a check, or too long (Team settings `availability.longDays`, 30).
- `freshWords` per supplier.
- No answer adds a task.
- `availability.holdBack`, off as standard, keeps too-long ones out of the Mailer.
- `features/properties/Recheck.tsx`, `useConfirmHomes`.

## Speed

- Matching is kept, not redone: `clientNeeds` per client, `propertyFacts` and `lhaCheck` per property, `ruledMatch`
  per pair (kept until the property, client, deals, providers, schemes, receivables, switches, day, settings or LHA
  rates change: `lhaVersion`), `prospectFor` per match, `readNotes` per client, and `keptProspectContext` /
  `keptLastContacts` shared across pages.
- Long lists draw the first rows and the rest as you scroll (`useShowMore` in components/ui/showMore.ts: Pipeline 40,
  Properties 12).
- Keep it so: never rebuild an Intl formatter per call or reread notes inside a loop over properties.
- Never call `n.toLocaleString('en-GB')` (or any locale-taking toLocale*): Safari, so every iPhone, builds a new
  format on each call, about 30 times slower than Chrome, and that froze Home and the Pipeline on phones.
- Use format.ts `grouped`, `groupedUpToTwo`, `poundsRounded`, `poundsAsGiven`, `money`.
- The Pipeline reads notes and search text only for the rows it draws or a search needs.
- Chrome tests miss Safari-only slowness: time hot code under JavaScriptCore too (bun runs it).
