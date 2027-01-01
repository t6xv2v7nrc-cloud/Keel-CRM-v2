# LHA: what a client is paid

Read this before you change LHA rates, areas, sizes, or who is paid which rate.

## House rules

- Never type in or invent LHA figures: they come from the gov.uk CSV (or one Ridwan supplies), with source and start
  date.
- PIP exempts a client from every cap and the shared rate, whatever else is recorded (`benefitCapOf`,
  `sharedRateExempt` in search.ts, the one rule everywhere): no benefit cap, no UC-only limit, the 1 bed rate at any
  age (age not needed).
- LCWRA lifts the benefit cap and the UC-only limit, not the shared rate.
- PIP clients are still held to LHA (Step 6).
- Shared rate exemption (0039, refinement 1): `applicants.sar_exempt` and `sar_exempt_reason` (hostel 3 months+, care
  leaver under 25, domestic abuse, MAPPA, PIP, other), set on Client details.
- Exempt is paid the 1 bed rate (`rateOf`). Keel suggests it (hostel, or notes naming an exemption, `sarSuggestion`)
  and never sets it by itself.
- Marked not exempt, notes never override it.

## The files in `src/lib`

### `lha.ts`

- LHA area, size rules and rent-vs-LHA check.
- Rates from the database (lha_rates, 0018, loaded from the gov.uk CSV with source and start date), else the built-in
  src/data/lha-rates.ts, marked not checked.
- Postcode corrections in postcode_brma.
- `rentShown` shows "1-Bed LHA" rents as pounds.
- `overLha`: over only when £1 or more above, so pennies over is at the LHA, used everywhere.
- Areas nobody is sure of (1 January 2027, his ask: "LHA uncertainties should be highlighted so I can edit it to the
  correct one"): `areaDoubt` is open ("TBC: one or the other" on the home, both read as choices), guess (only Keel's
  estimate) or missing, null once set on the home or its postcode is corrected by hand.
- `AreaChoices` (features/properties/Lha.tsx) settles it with a tap, on the home, the Mailer, Data health
  (`home_doubt`, `home_area_two`) and the list in Team settings (`areasToCheck` in propertyHealth.ts).
- Every match on such a home says so. Keep all of them on `areaDoubt`, never a guess shown as certain.
- `scripts/test-capped-and-areas.ts`.
