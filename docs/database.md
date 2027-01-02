# The database

Read this before you add or change a table, a column, a database function or an access rule, or before you run anything
against the live data.

## Rules

- One new file per change in `supabase/migrations/` (next number up). Never edit an old one.
- Put a rollback note at the top, and make it safe to run twice (`if not exists`, `on conflict do nothing`).
- Back up any existing table a migration changes into the separate `keel_backup` schema first (never into `public`,
  which the API serves).
- Never delete or rename columns. Add new ones. Keep RLS. New tables get RLS on, signed-in only. Nothing is ever exposed
  publicly.
- **A later migration that makes a table must end with `select keel_guard();`**, or anyone signed in could open it.
- Check every migration runs, twice, on a scratch Postgres before committing one:
  `npm i --no-save @electric-sql/pglite && node scripts/check-migrations.mjs` (it also tests the merge and invoice
  numbers).
- Claude has the Supabase connection (project "Keel CRM") and applies a migration to the live database only when Ridwan has
  asked for that change, and only after it passes the check above. The file is always kept in the repo too. Until he says,
  do not ask him to run anything.
- **The app expects every migration in the repo to be live.** Run a new one on the live database before the code that needs
  it is merged. (Until January 2027 Keel coped with a database that was behind, and asked on screen for one-off updates.)
- A read that fails is never an empty list: every query in `src/lib/hooks.ts` throws, and `src/components/LoadProblem.tsx`
  says over the page what did not load, with Try again (words in `src/lib/loadProblem.ts`). A page waits on `isLoading`,
  never on "no data yet", so a failed read never waits for ever.

## What the live database has

- Every migration up to 0055. `supabase/checks/live-vs-repo.sql` (read-only) lists which ones the live database has had, and
  tables no migration made.
- Ridwan ran 0001 to 0038 by hand in the SQL Editor (0028 to 0038 on 29 October 2026). Claude applied the rest: 0039 to
  0045 on 13 December 2026, 0046 on 22 December, 0047 to 0049 on 24 December, 0050 to 0053 on 25 December, 0054 on 26
  December and 0055 on 28 December.
- On 13 December 2026 Team settings also got the invoice prefix KL-INV- from 105, the suggested tiers (re-tiered, each
  change on the timeline) and one provider's Rent follows the LHA, with backups in `keel_backup`
  (`settings_before_2026_12_13`, `providers_before_2026_12_13`). The one-off Fill in from their notes has been run.
- Made outside this repo, so leave them alone: `website_available_homes()` for keellettings.com (safe property columns only,
  callable signed-out), and the triggers `keel_free_property` and `keel_close_expected_incentive`.
- Tables from HELM (the old name and version of Keel CRM): `leads`, `officers`, `activity_log`, `notifications`,
  `eod_reports`, all RLS on. This app uses only `officers` (the officer list, with send status since 0020).
- A client arriving from the Bin with their officer's email stamps `last_nominated_client_at` (or adds the officer: sending a
  client counts as opting in).

## The migrations, in order

Run them in number order. Never run 0047 again without 0050 after it.

| No. | What it does |
|---|---|
| 0001 | The first tables, `activities` and the private `bin` store for screenshots |
| 0002 | Tiers on clients |
| 0003 | Filled in old notes, once |
| 0004 | Properties brought in from a list |
| 0005 | Calls and settings. The call log left the app in January 2027; the `calls` table stays, and a merge still moves its rows |
| 0006 | The team |
| 0007 | The owner (`profiles.role`): only the owner can change team settings |
| 0008 | LHA area on properties |
| 0009 | Deals |
| 0010 | Providers and requests (needs 0009) |
| 0011 | Sharing default |
| 0012 | Receivables |
| 0013 | Finances: fees from the rent, first-rent dates, invoice numbers |
| 0014 | Merge duplicate clients |
| 0015 | Move-in checklist |
| 0016 | Dates clients confirmed from the Bin from when the Bin received them. The app already does this for new ones, and the review card's "First got in touch" date can change it |
| 0017 | On ice |
| 0018 | LHA rates and postcode areas with their source |
| 0019 | Property kind, suits, safety papers. Backs up properties |
| 0020 | Officer send status, `officer_sends`, `council_schemes`. Backs up officers |
| 0021 | Placements on moved-in deals: who invoices, split in writing. Backs up placements, makes one per moved-in deal |
| 0022 | Viewing outcome, reason lost, outcome sent to the officer on deals; `nominated_at` and `officer_replied_at` on applicants. Backs up both, fills nothing in |
| 0023 | `postcode_area`, `age_band`, `benefit_cap` on applicants for matching. Backs up applicants |
| 0024 | `photo_urls` on properties, `property_ids` and `subject` on `officer_sends`, for the Mailer. Backs up both |
| 0025 | `not_ready_at` and `not_ready_note` on properties: ready by default. Backs up properties |
| 0026 | `outlook_messages`: each Outlook email Keel has filed, once. New table only |
| 0027 | `push_subscriptions`, `push_keys`, `push_log` for notifications on devices. New tables only |
| 0028 | `bedrooms_needed` (0028 to 0038 are the matching brief, one per item; each backs up first) |
| 0029 | Tiers worked out by the database: `keel_tier_for` and a trigger on applicants, re-tier when the tier rules are saved, `tier_locked` left alone. Works every tier out once, each change on the timeline. `scripts/test-tier-sql.ts` checks it against tiering.ts |
| 0030 | `max_top_up` |
| 0031 | `availability_confirmed_at` |
| 0032 | `has_media`, `media_url` |
| 0033 | `anchor`, `anchor_postcode`, `max_travel_mins` |
| 0034 | `female_only` on clients and properties |
| 0035 | `landlord_criteria` |
| 0036 | `bills_status` |
| 0037 | `last_contact_at`, `last_inbound_at` (filled once from the timeline and the Bin) |
| 0038 | `move_by`, `wants_outdoor` |
| 0039 | `sar_exempt`, `sar_exempt_reason` (0039 to 0043 are the refinement spec) |
| 0040 | `postcode_brma` seeded with every London and home counties postcode district's estimated BRMA. Data only; `manual_override` false, so corrections win, and `useLhaDatabase` only takes manual rows as corrections |
| 0041 | Tier fields for officer referral, incentive, shared rate exemption, age band, and re-tiering when council schemes change |
| 0042 | The Invoiced status on receivables (invoices raised while Due move to it once, on the timeline) |
| 0043 | `last_outreach_at`, `outreach_status` |
| 0044 | Search paths fixed on four functions; `merge_applicants`, `match_applicants` and `match_contacts` signed-in only |
| 0045 | `client_triage` and `machine_ticks` for the machine. New tables, RLS on, read by signed-in people, written by the server only |
| 0046 | `council_emails`: who, when and the subject of emails with councils, for the map and Past mailers. New table, RLS on, signed-in only |
| 0047 | `team_members` and the rule on every table that only the team may open it: restrictive `keel_guard_*` policies beside the old ones; `keel_door`, `keel_accounts`, `keel_set_access` |
| 0048 | `audit_log`, `keel_note` |
| 0049 | `keel_person_record`, `keel_erase_client`, owner only |
| 0050 | The limited level, where everyone new starts: `keel_on_team`, `keel_homes`. Replaces 0047's `keel_allowed`, `keel_door` and `keel_set_access` |
| 0051 | Merges undone for 30 days (`client_merges`) |
| 0052 | `not_duplicates` for the whole team |
| 0053 | `tasks` |
| 0054 | Deals can be 'added', not sent yet; merge knows it comes before sent |
| 0055 | Colour and office on providers. Gives each provider a colour once. Backs up providers |

## The two briefs most of it came from

Both are finished. They are here because the code's comments name their steps.

**October 2026, "make Keel stop bad matches and bad emails before they happen".** Step 1 the LHA table (0018), step 2 property
fields (0019), step 3 officers' send status and `council_schemes` (0020), step 4 placements and incentives (0021), step 5
viewings (0022), step 6 matching (0023), step 7 the Mailer and what it may send (0024), step 8 Weekly numbers.

**21 November 2026, the refinement spec**, after an audit of a placement:

1. Shared rate exemption (0039).
2. Out of borough for temporary accommodation, affordability first.
3. Rents follow the LHA (provider rule), with the estimated areas (0040). LHA rates that look rounded to whole pounds are
   flagged on Team settings (`lhaLooksRounded`): never type rates in, Ridwan reloads the gov.uk file.
4. Tiers: conditions `officerReferral`, `incentive` (their council's scheme pays one, `setIncentiveCouncils`), `sarExempt`,
   `ageBand`, mirrored in SQL by 0041. `SUGGESTED_TIER_LOGIC` is behind Use the suggested tiers.
5. Finances: Invoiced (0042), invoice numbers, the sign-up step.
6. Targets that agree, focus boroughs from stock, the UC-only limit by LHA, the not-ready banner, placeholders either
   spelling.
7. Outreach (0043).
