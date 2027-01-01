# Finances

Read this before you change the Finances page, fees, incentives, placements, claims or invoices.

## House rules

### Names and invoices

- The page for fees, incentives, potential income and invoices is called "Finances" (Ridwan renamed it from
  "Receivables", which had replaced "Money").
- /receivables and /money still land there. Never call it "Money".
- Invoices to providers or landlords name the client by first name only.
- A council incentive claim carries the full name.

### How the page reads

- Finances (December 2026 rework, after Ridwan called it "utter shit") leads with the first task in its box and the
  rest beside it, then four figures: Owed now, Coming, Came in this month (with what Keel keeps after a partner's
  share, `keelMoney` in financesToDo.ts) and If it all comes in (the old ghost total, `ghostTotal`).
- The tasks (`financeTasks`: late money longest late first, invoices to raise, claims, first rents to check, sign-ups
  from the last 60 days; older ones one line) come before Who owes what.
- The rest is in its menu. Each row leads with its one next step (`moneyStep` in money.ts: Mark signed up, Raise
  invoice, Mark claim submitted, Chase, First rent paid), then Mark paid, the invoice and the pencil.
- A split incentive says "Keel keeps [amount] (44%), [Partner] [amount]" (`keelPartOf` from its placement's
  `keel_share_pct` and `fee_splits`; letting fees are all Keel's; an incentive the partner invoices never asks Keel to
  raise one).
- Offers waiting for sign up sit under Potential, not Owed. The ghost total is everything owed plus a fee for every
  client with a viewing booked or further (viewing, viewed, offered, accepted; `ghostTotal` and `potentials` in
  money.ts).
- Properties only sent or "interested" never count. Several clients booked to view one property each count.
- Each client counts once (they move in once).

### What is owed, and when

- Clients referred directly by a housing officer (`fromHousingOfficer`: officer details on the client) often come with
  a council incentive attached: it is owed from sign up with nothing to claim (status Due, `officerIncentiveDue` in
  Team settings, on sign up as standard; `cameWithReferral`).
- Other incentives are claimed (To claim, then Claim submitted) and fall due on `incentiveDue`.
- Not every officer client has one, so it is not added by itself: once placed, their Finances card asks for it.
- Nothing is owed before the client signs up. A fee or incentive with no sign-up date (added at the offer stage), or
  one still to come, waits as "Waiting for sign up" (`awaitingSignUp`): not in Owed totals, never overdue, not in
  targets, counted under Potential and with the offers in the ghost total.
- Moving the client in on Progress dates it from the move-in day (`signingUpWith`, `signUpPatch`).
- So does the Signed up button on the row.

### Where the money is

- Money is in council incentives (£1,500 to £8,000), not fees: show expected Keel income per match, incentive-bearing
  first.
- Placements read amounts from `receivables` (never typed twice) and use `provider_id` for the partner.

## How the page is laid out (`src/features/money/`)

- The Finances page at /finances: opens on the first task in its box, Then these, four figures, Who owes what.
- At a glance (Charts.tsx), Potential, Paid, Placements and Calendar in its menu, ?view=.
- Invoice page at /finances/invoice/:id.
- Client card, Home summary.

## The files in `src/lib`

### `money.ts`

- Finances: receivables per placement (letting fees and incentives), fees worked out from the rent (£, % of a month's
  rent, weeks of rent; a week is pcm × 12 ÷ 52), due dates from sign up or from the first month's rent, overdue,
  potential fees from deals, by month, calendar and .ics file.
- The app says "Finances", files and the activity kind keep the name "money".
- Statuses Due, Invoiced (0042), Chased, Paid.
- Raising an invoice moves Due to Invoiced and To claim to Claim submitted, `statusOnInvoice`.

### `placements.ts`

- 0021: a placement is a client's moved-in deal.
- Its record (made at move-in) holds route, partner (provider_id), fee type, Keel's share %, who invoices the council,
  split agreed in writing and the link, Renters' Rights sheet date.
- Amounts, invoice and paid dates are read from receivables.
- Flags: red incentive with no written split.
- Panel on the client's Finances card and the Finances page's Placements (its menu), features/money/Placement.tsx.
- The sign-up step (refinement 5): `placementToDo` names what is missing (partner, how Keel is paid, with an incentive
  the split partner and share in `fee_splits` and `keel_share_pct`, who invoices, split in writing).
- It opens by itself on the client's card for 14 days after move-in, partner from the property's provider, route
  Housing officer for officer clients, fee type from Finances (`feeTypeFrom`).

### `financesToDo.ts`

- December 2026: Finances' Do next list `financeTasks` and the top figures `keelMoney`, with Keel's part of split
  incentives.
- `scripts/test-finances.ts`.

### `financeCharts.ts`

- December 2026: Finances' At a glance card, features/money/Charts.tsx: `keelByMonth` (Keel's part came in, late, due
  by month), `moneyStages` (viewing, offer, owed, came in since 6 April), `owedByPayer`, `splitSince` (Keel, partners,
  split not recorded).
- Colours are the --viz-* tokens, checked with the dataviz validator in light and dark.
- Figures shows each as a table.

### `invoice.ts`

- Invoice wording, numbering, VAT split, WhatsApp and email text.
- Client first name only to providers.
- Keel's PRS (redress) number and other credentials at the foot and under the email (business.ts).
- Numbers pad to 4, so the prefix is "KL-INV-" with 105 for KL-INV-0105.
- `nextInvoiceAtLeast` never gives a number already used with the prefix.
- Team settings says which bank details are blank.
