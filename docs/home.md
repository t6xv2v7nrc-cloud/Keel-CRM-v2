# Home, menus, notifications, weekly numbers and Data health

Read this before you change Home, the main menu or More, the bell, pop-ups, push notifications, targets, Weekly numbers,
Data health, the help words or What's new.

## House rules

### Cards that fold, and how each page opens

- Cards fold away: `<Card fold="page.name">` (startsFolded for Settings, which reads as a list of sections) folds from
  its CardHeader, remembered per device (collapse.ts).
- A link to a Settings card (#targets) opens it. A folded card opens from anywhere on its header row (its buttons and
  links still work), and an open one carries `data-open`.
- Every Home card starts folded (Ridwan's call, December 2026; fold names `home.v2.*`) with a CardHeader `badge`: how
  many things inside want someone, a quiet number, red when late or urgent, hidden at 0.
- Give a new Home card both, and a `sub` that says what is inside.
- Home: the one thing to do, Needs you now, four figures.
- From Keel (getting started, What's new), Money and targets and Your clients wait behind More on Home (/?more=1),
  which says when a payment is late (`Section` in DashboardPage.tsx), an empty section hidden.
- Homes fold too (Cards: Open or Folded in the Properties filters, remembered), the Mailer folds a long officer list
  to a line.
- The Pipeline and Properties each have one search bar with a Filters button (a count of filters in use; the rest in a
  panel with Clear and Done), and the Pipeline has its stages as buttons with counts.
- Properties always opens on the list, with search, Filters and a Map button and nothing else (Map is the drawing
  of London, and the street map is not fetched until it is tapped, docs/maps.md): status, a Type row (pick one or more, Any type clears, counts within the status shown), order
  and cards are inside Filters, what is on shows as chips that take it off, pasting stays a button and the rest is
  under Tools, and its two check cards are one line (ThingsToCheck.tsx) that opens.

### Targets on Home

- Home shows targets (Team settings): the week as its own card of progress bars, the month and year in a card that
  starts folded.
- Bars show an even-pace marker and say On track or Behind pace in words, not colour alone.

### Pop-ups

- Pop-ups: at most 2 at a time, gone after 5 seconds, held while the mouse is on them.
- Toasts at most 3. Outlook prompts show only where Outlook is being used, and a failed read says so
  (`useOutlookState`), never a green tick.

## How Home is laid out (`src/features/dashboard/`)

- Home: the one thing first, Needs you now, four figures, More on Home ?more=1.
- Weekly numbers.

## The files in `src/lib`

### `places.ts`

- 31 December 2026, his brief: "Every page should open on one thing, with everything else one tap away" and "Never
  hide something that needs me".
- The main menu (`MAIN`: Home, Bin, Pipeline, Properties) and what More holds (`MORE`), for the bar and the phone's
  dock alike.
- `menuTotal`: a menu's button carries the total of the counts inside, red when one is late (`counted`: already in
  another's, not added twice).
- `placeAt`, `councilsTab`, `financesView` land every old link.
- The counts on More are the page's own (features/more/useMoreItems.ts: Finances' Do next through `useFinanceTasks`,
  councils waiting through `councilsWaiting`).
- Anything newly put away needs its count there. scripts/test-put-away.ts also checks every link written in Keel.

### `notifications.ts`

- What needs someone, by Home's rules: Bin to review, replies and outcomes owed to officers, viewings in the next 3
  hours, next steps due, overdue money, officers' emails, back from ice.
- Ids stay the same while it is the same thing.
- First names and short addresses only.
- `pushPlan` picks what goes to phones: new things once each, a viewing within the hour, more than 3 as one, and a
  morning summary on working days 8:30 to 11 London time.
- The bell, panel and pop-ups are features/notifications/Notifications.tsx (read state per person per device).

### `push.ts`

- Notifications on this device: Web Push via sw.js.
- Turn on per device in My settings (features/notifications/PushCard.tsx).
- On iPhone only from the Home Screen.
- 0027 push_subscriptions.
- Server side netlify/functions/push-key.ts (public key; the key pair is made once into push_keys, which no policy
  opens), push-test.ts, and push-send.ts every 10 minutes (TZ London, the same rules as the bell, each sent once via
  push_log; the first run only notes what is already there).

### `guide.ts`

- In-product guidance: Getting started on Home (steps tick themselves from what Keel holds; owner steps say so; put
  away per device, back from the account menu), What's new (`WHATS_NEW`, newest first, ids never reused; card on Home
  while unseen, page at /whats-new), `TIPS` (one per page, Got it per device).
- UI in features/guide/Guide.tsx.
- Add a What's new entry for anything Ridwan would notice.

### `clipboard.ts`

- Copy with a fallback for older phones.

### `files.ts`

- Save a file, share sheet on phones.

### `digest.ts`

- The Today summary on Home: first names and short addresses only, as it goes to WhatsApp.

### `collapse.ts`

- `useFold`: cards folded away on this device.
- CardHeader takes open/onToggle and keeps its summary (sub) in view when folded.
- `openCard` opens one from elsewhere.
- Some start folded.

### `targets.ts`

- Weekly, monthly, annual targets: placements moved in and fees signed up, pace.
- Team settings `targets`.
- `targetClashes` says when week, month, year and `monthlyGoal` disagree, `targetsFromMonth` fixes them.

### `kpis.ts`

- Step 8, Weekly numbers at /numbers, features/dashboard/NumbersPage.tsx, linked from Home: placements by borough
  (focus first) and route, viewings per placement, reasons lost (moving in with Keel is no loss), incentive per
  placement and share split in writing, sign-up to cash (middle value), sent within LHA (target 100%), first replies
  and outcomes on time, list health.
- The month's goal from Team settings `monthlyGoal` (6 to 8 placements, 4 with an incentive).
- Read-only, no migration.

### `help.ts`

- Words behind the "?" help buttons.

### `workQueue.ts`

- Needs a push on Home: each active client once with every reason and one action.
- `PRESSING`.

### `funnel.ts`

- Weekly numbers: how far clients get by source, why clients were lost, FunnelCard.tsx.

### `dataHealth.ts`, `healthOk.ts`, `sensitive.ts`, `workload.ts`

- Data health at /data-health, under More, features/health.
- His brief of 31 December 2026.
- `healthChecks`, each check with the very records it is about, worked out by the same function as the list it opens,
  keep it so.
- Levels costing, slowing, tidying.
- `healthScore` out of 100 (`HOW_SCORED`), five bars.
- Every fix is made in place (ClientFixes, HomeFixes, MoneyFixes, CouncilFixes, healthHooks.ts), one by one with Skip
  and Next.
- "That's right" is a line on the timeline and lasts until that answer changes.
- `sensitiveIn` finds card, bank, passport and National Insurance numbers left in notes and says whose and what kind,
  never the number.
- A score kept week by week would need a table: ask him first. Who has what is each person's clients, overdue, tasks
  due.
- `scripts/test-data-health.ts`.
