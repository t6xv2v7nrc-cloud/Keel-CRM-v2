# Keel CRM

The CRM for Keel Lettings Ltd, a small London lettings agency placing people on Universal Credit and other benefits. Ridwan
owns it and uses it all day, mostly on his phone. He is not a developer: say what changed in plain words, and give any step
he must do himself as numbered clicks.

This file holds the rules for every change. The detail of each area is in `docs/`. **Read the file for the area before you
change it:**

| Read | Before you change |
|---|---|
| [docs/pipeline.md](docs/pipeline.md) | The Pipeline, a client's page, tiers, triage, deals, viewings, tasks, outreach |
| [docs/properties-and-matching.md](docs/properties-and-matching.md) | Who is offered what, homes, providers, any message that sends a home |
| [docs/lha.md](docs/lha.md) | LHA rates, areas and sizes, who is paid which rate |
| [docs/maps.md](docs/maps.md) | The map on Properties, borough shapes, finding a place from a postcode |
| [docs/councils-and-mailer.md](docs/councils-and-mailer.md) | Councils, housing officers, the Mailer, Outlook |
| [docs/finances.md](docs/finances.md) | Finances, fees, incentives, placements, invoices |
| [docs/bin.md](docs/bin.md) | The Bin, reading notes and messages, the website form |
| [docs/home.md](docs/home.md) | Home, menus, notifications, targets, Weekly numbers, Data health, help, What's new |
| [docs/security.md](docs/security.md) | Sign-in, the team, access, the log, privacy, outside addresses, keys |
| [docs/pen-and-flow.md](docs/pen-and-flow.md) | How anything looks or moves, and how Keel sits on a phone |
| [docs/database.md](docs/database.md) | Tables, columns, database functions, anything run on the live data |

Read [docs/testing.md](docs/testing.md) before you check a page on screen. `docs/old/` is history: nothing in it is a rule.

When a rule changes, change it in its `docs/` file. Keep this file under 20 KB (`scripts/test-docs.ts` checks).

## How to work

- Start each piece of work on a branch from the latest `main`, push the branch and open a pull request. **Merging to `main`
  puts it live** (Netlify deploys keelcrm.netlify.app), so Ridwan merges it himself, unless he asks you to. Each pull
  request gets a test link, and that link uses the live database: test with made-up data only.
- Before any commit: `npm run build`, `npx eslint .` no worse than before, and every script in `scripts/`. Never switch a
  check off. Check pages on screen with the harness (docs/testing.md), 360px to desktop, light and dark.
- Commit messages read `Area: what changed`.
- Add a What's new entry (`src/lib/guide.ts`) for anything Ridwan would notice. It never says "incentive": anyone may see it.
- Claude never signs in, creates accounts, makes invite links or enters passwords.

## What must never happen

- **No real client details** (names, phone numbers, addresses, messages) or real figures in code, tests, docs, screenshots or
  commits: this repository is public. No real people's names in code, examples or placeholders either: use [Client],
  [Provider], [Your name], First Last, and previews fall back to them.
- Never commit `.env.local` or the harness. Never ask for, print or expose the service role key or the Anthropic key.
- Never delete or rewrite his clients' data in bulk without a preview he approves. Never delete or rename a column or table.
- Never type in or invent LHA figures: they come from the gov.uk file, with its source and start date.
- Messages to landlords and providers carry a client's first name, household, benefits and council only, never phone, surname
  or anything medical, and only once the client agreed (`share_with_landlords`).
- Property lists sent to councils never name clients or mention incentives (an email to an officer about their own client may
  name that client). Every export or send of officer addresses goes through `mailingList` (councils.ts).
- keellettings.com and the old Keel Mailer are separate projects: do not touch them. Nothing in Keel is exposed publicly, and
  the public website never mentions council incentives (tracking them inside Keel is fine).
- Nothing goes to a client, officer or provider by itself: every WhatsApp, email and request is opened for a person to send,
  and logged.
- An answer someone typed is never overwritten by what Keel read or guessed.
- Never hide something that needs him: anything put away that is late or waiting shows a count, and every old link and
  bookmark still lands.
- New people see no clients and no figures until he opens more (docs/security.md).

## Rules for every change

- TypeScript strict; no `any` in `matching.ts` or the extraction contract (`src/types/extraction.ts`, shared with the
  Netlify functions).
- British English in everything on screen, sentence case, plain words, no em dashes. Buttons say what they do ("Confirm and
  update [client]", not "Submit").
- Every write that changes state adds an `activities` row (the timeline), and shows who did it
  (`activities.actor`, `usePeople().whoOf`): more than one person can use Keel. Never put a client's answers in the log.
- Rules that change behaviour live in Settings (`src/lib/settings.ts`), not constants. Only the owner changes team settings.
- New features get words in `src/lib/help.ts` (`<Help topic=... />`).
- Stage moves go forward only by default; going back needs someone to choose it.
- Dates: `shortDate`, `shortDay`, `longDay`, `weekdayName`, `fullDate`, `clockTime` in `src/lib/format.ts`, never
  `toLocaleDateString`. Numbers and money: `grouped`, `groupedUpToTwo`, `poundsRounded`, `poundsAsGiven`, `money`, never
  `toLocaleString`, which froze Keel on iPhones.
- No kanban, no dragging, no endless lists. Contacts, the Calls page, stars, client colours and row shading were taken out: do
  not bring them back unasked. The page for fees is "Finances", never "Money".
- The live database has every migration, and the app counts on it: run a new one before merging the code that needs it. A read
  that fails is said out loud (`LoadProblem.tsx`), never shown as an empty page.
- No new packages or component libraries without asking.

## How it looks, in short

The pen look (docs/pen-and-flow.md has all of it): white paper, navy in the dark, a four-colour pen.

- Colours are named by their job in `src/styles/tokens.css`: `--action` blue only for what you can press, `--good` green going
  well, `--late` red late, `--danger` red Delete, `--text` and `--quiet` words. Never a colour of your own, never gold, cream
  or grey boxes, never colour as the only sign. Words need 4.5 to 1.
- Each page opens on one thing to do with one filled button; the rest is outlined, or under More. One "?" a page.
- Square corners (2px). Only real circles are round. No glass, glow, blur or sparkles.
- Things move once and stop. Nothing loops, nothing slows a tap, everything is still with Reduce Motion.
- Nothing scrolls sideways, nothing jumps while loading, and a thumb gets 44px.

## Where things live

`src/App.tsx` is only the door (a small first download), `Shell.tsx` is Keel once signed in, each page its own piece, and
`main.tsx` starts it all.

`src/features/`, one folder per page or part:

- `applicants`: a client's page
- `auth`: sign-in, and Homes only
- `bin`: the Bin
- `councils`: Councils
- `dashboard`: Home and Weekly numbers
- `flow`: lines between tabs, Money in
- `guide`: Getting started, What's new, tips
- `health`: Data health
- `mailer`: the Mailer, a tab of Councils
- `map`: London drawn in pen, and the street map (Leaflet)
- `money`: Finances and invoices
- `more`: the counts on More
- `notifications`: the bell, pop-ups, push
- `outlook`: everything from Outlook
- `pipeline`: buckets, list, warm up, charts
- `progress`: deals, replies to officers
- `properties`: Properties
- `requests`: messages to providers
- `search`: search everywhere
- `security`: the sign-in code
- `settings`: My settings and Team settings
- `tasks`: tasks
- `triage`: triage cards, progress bar

`src/components/`: `PageError.tsx`, `LoadProblem.tsx`, `Logo.tsx`, `ThemeToggle.tsx`, and the shared parts in `ui/` (buttons, cards, fields, tabs,
menus, toasts, badges, pen drawings). `src/data/`: LHA rates, councils, borough outlines, postcode places.

`netlify/functions/`: `intake` (website form), `invite`, `read-screenshot`, `machine-tick` (triage every 15 minutes),
`outreach-lost` (each morning), `push-key`, `push-send`, `push-test`. `tsconfig.functions.json` type-checks them strictly as
part of the build. `supabase/migrations/`: one file per database change.

`src/lib/`, the rules, with no screens in them:

- `appIcon`: the number on Keel's icon
- `askInfo`: asking a client for missing facts
- `autoFill`: blanks filled from their words
- `binDuplicates`: the same person in the Bin twice
- `binProcess`: the Bin's three steps
- `binWords`: the Bin's wording
- `boroughMap`: boroughs on the map
- `boroughShapes`: borough outlines as a drawing
- `buckets`: the Pipeline's six buckets
- `buildings`: homes in one building
- `business`: Keel's own details and signature
- `claudeRead`: screenshots read by Claude
- `clientLayout`: order of a client's cards
- `clientProfile`: who they are, what they are paid
- `clipboard`: copy
- `closeReferral`: rejecting or losing a referral
- `collapse`: cards folded on this device
- `contacts`: notes and last contact
- `councilActivity`: how each council stands
- `councilMail`: who wrote to whom, never what
- `councilPlaces`: a place to its council or county
- `councils`: the officer list, `mailingList`
- `counts`: active, on ice, housed, lost
- `dataHealth`: the checks and the score
- `days`: today, and days in words
- `digest`: the Today summary
- `drawings`: the pen drawings
- `duplicates`: clients entered twice
- `email`: checking an email address
- `emailsToFix`: clients' emails that look wrong
- `enquiryKind`: client, partner or landlord
- `extract`: fields from a screenshot's words
- `files`: save or share a file
- `financeCharts`: Finances' charts
- `financesToDo`: Finances' tasks and figures
- `flow`: sums for the lines between tabs
- `followUp`: clients waiting for a reply
- `format`: dates, money, phone numbers
- `funnel`: how far clients get
- `geo`: postcodes, distance, clients' areas
- `guide`: What's new and tips
- `healthHooks`: Data health's fixes
- `healthOk`: "That's right"
- `help`, `helpHere`: the "?" words
- `homePhoto`: a home's photo
- `hooks`: reading and writing the database
- `invoice`: invoice wording and numbers
- `kpis`: Weekly numbers
- `lha`: areas, sizes, rent against LHA
- `loadProblem`: what did not load, in words
- `loadingLines`: lines on loading screens
- `localProperties`: lists kept on this device
- `london`: boroughs, districts, next door
- `mailer`: what goes to whom
- `mailerFormat`: the one email layout
- `mapPins`: pins that never touch
- `matchRules`: **who is offered what**
- `matching`: the Bin's match to who we have
- `momentNow`, `moments`: which drawing plays
- `money`, `moneyIn`: what is owed, due and paid
- `names`: names he chose
- `newBadges`: red numbers for what is new
- `newClient`: where from, who gets them
- `nextStep`: next steps due, booked or none
- `nextThing`: the next step in words
- `notifications`: what the bell says
- `ocr`: reading a picture on the device
- `officerPaste`: pasted lists of officers
- `officers`: officers named on clients
- `outlook`, `outlookMail`: Outlook, sorting mail
- `outreach`: WhatsApp outreach
- `parseEnquiry`: a pasted enquiry
- `parseProperties`: a pasted list of homes
- `pen`: wobbly lines and shading
- `penDrawing`: London drawn in pen
- `penMap`: **what the map counts**
- `pipelineCharts`: the Pipeline's pictures
- `pipelineView`: buckets or list
- `placements`: a moved-in deal's record
- `places`: menus, and where old links land
- `privacy`: the log in words, privacy notice
- `progress`: deals and next steps
- `progressLine`: the progress bar
- `propertyChecks`: ready to send, safety papers
- `propertyEdit`: editing a home
- `propertyHealth`: homes to put right
- `propertyMatch`: scores, bedrooms, step-free
- `prospects`: chance and money on a match
- `providerColours`: providers' colours, offices
- `push`: notifications on this device
- `readNotes`, `readWishes`: answers from free text
- `recheck`: is it still available?
- `requests`: providers' rules and messages
- `search`: search, filters, `isActive`
- `security`, `securityHooks`: access and the team
- `sensitive`: numbers that should not be in notes
- `settings`: every setting and its standard
- `shareClient`: a client for a landlord
- `shareWhatsApp`: the other WhatsApp shares
- `stageRules`: moves that ask why
- `supabase`: the connection
- `targets`: targets and pace
- `tasks`: tasks
- `template`: {first name} in messages
- `tiering`: tiers
- `triage`: priority, stations, next action
- `types`: the shapes of records
- `viewings`: how a viewing went, reply times
- `warmUp`: cooled off clients
- `whatsapp`: sending homes by WhatsApp
- `workQueue`: Needs a push
- `workload`: who has what

## Commands

- `npm run dev`: local server. `npm run build`: type-check and production build.
- `npx tsc -b --noEmit`: type-check alone (plain `tsc -p .` checks nothing here).
- `npx tsx scripts/test-<name>.ts`: one script per area.
- `npx tsx scripts/test-inks.ts --table`: the colour names and their contrast.
- `node scripts/check-migrations.mjs`: every migration, twice, on a scratch database (docs/database.md).
- Stop a preview with `fuser -k 5173/tcp`, never `pkill -f vite`, which kills the shell running it.
- Never put code with backslashes in a bash heredoc: use the Edit and Write tools.
