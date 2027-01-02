# The pen look, and what moves

Read this before you change how anything looks or moves: colours, buttons, titles, lists, tabs, drawings, the lines between
tabs, the red numbers, or anything about how Keel sits on a phone.

## The look

Styling: Tailwind utilities + CSS custom-property tokens from `src/styles/tokens.css`. No component libraries.

THE PEN LOOK (1 January 2027, his design brief "give it its own look and make each page say one thing first"; he chose
the pen version). White paper, navy in the dark, and a four-colour pen. Every colour is named by its job in
`tokens.css`, light and dark in that one file (`npx tsx scripts/test-inks.ts --table` prints the names, colours and
contrast scores; words need 4.5 to 1):

- `--action` blue: only what you can press (and `--new`, a new client). `--good` green: going well, a viewing booked,
  paid. `--late` red: late or cooled off, always with words that say so. `--danger` red: Delete, always with the bin
  icon and the word Delete. `--text` black (white in the dark) and `--quiet`: words. `--picked` with a `--text` edge:
  the filter or tab chosen. `--chart-*` slate. Gold is in the logo only. Never tell things apart by colour alone.
  Before you use a colour, ask what it is for and use that name.
- One thing first. Each page opens on the next thing to do, in `DoFirst` (ui/DoFirst.tsx, a blue pen box, what is late
  ringed in red), with the page's ONE filled button (`MAIN_BUTTON`). Every other button is outlined, or blue words
  (`WORD_LINK`) down a list. Save buttons inside forms and lists are outlined, Cancel is words. `nextThing.ts` puts
  the next step in words.
- What opens and what does not: a blue chevron opens something here, a blue arrow (`FigureLink`, rows) goes to another
  page, a plain number is only a number. Everything you can do to a client or a home that is not the main thing is
  under More (`MenuButton`, `Beside`), Delete last.
- One "?" a page (`PageHeader`, helpHere.ts): `<Help topic=... />` draws nothing, it adds its words to the page's own
  "?". The tip, one short sentence (`TIPS` in guide.ts), opens there too. No icon by a title: every title starts on
  the same line.
- Lists, not boxes: `Ruled` is a heading over a pen line with rows under it. A fold card must sit in a `Ruled` or its
  title is indented. An editor opens with a 2px line down its side, never a grey panel. Tabs are words (`Tabs`, pen
  line under the one chosen), a choice in a sentence is `WordSelect`.
- Pen shading (lib/pen.ts, ui/Pen.tsx) in five places only: the Pipeline's buckets (`Tubs`), the sign-in pages, the
  loading screen, empty pages (`Empty boat`) and the map of London (penDrawing.ts, docs/maps.md: on Properties, and small in the Mailer, where it is simply there). It draws once, then
  stops, and is still with Reduce motion. Lists, forms and client pages stay clean. The pen also draws in three more
  places and no others: the lines between the tabs, the six moments of moments.ts (`Drawing`: on a pop-up, over
  the screen for Money in, the boat on the empty Do today bucket), and the same lines on a loading screen.
- The lines on a loading screen (2 January 2027, his ask; ui/FlowLines.tsx, in `PageSkeleton` and Keel opening) are drawn
  once round the plain bars. Nothing waits for them, a page that is quick never shows them, and one loading screen after
  another carries on from where they were. loadingLines.ts keeps the person's Movement on the device, as the setting
  itself is not there yet: none on Small or Off, or with Reduce Motion.
- Warnings are words: `.keel-late` (red), `.keel-due` (black, bold), `.keel-note` (a sentence with a line down the
  margin), `.keel-flag` (a small tag), `.keel-mark`. `CountBadge` is a quiet number, red when late. `NewBadge` is the
  other one: a red circle with a white number (`--badge`), only on a tab and on Finances in More, and only for what is
  new since it was last opened. Never use it for late, or anywhere else.
- Facts on a line are joined with commas and full stops (`asSentences`), never dots. "None" or words where there is no
  figure.
- The plainer names he asked for are in lib/names.ts: `ALL_IN` "If it all comes in" (was Ghost total),
  `CLOSE_TO_A_HOME` "Close to a home" (was In play), `IS_KEEL_WORKING` "Is Keel working?" (was Keel itself). Change
  one there and it changes everywhere.
- The top bar (`.keel-bar`) and the phone's bar (`.keel-dock`) are paper with a pen line; the strip under an iPhone's
  clock is navy (`--strip`). The logo is src/assets/brand (-white.webp in the dark), the app icon the house on a boat
  (public/, favicon.svg). Bump `?v=` on the icon links and `CACHE` in sw.js when they change. A shared link shows only
  "Keel CRM" and the icon.

Still standing from his look brief (31 December 2026, scripts/test-look.ts fails when any comes back; an exception
goes on its list there):

- Solid surfaces: no blur, haze, grain or see-through; a flat page, no glow. `.keel-float` is for pop-ups, sheets and
  toasts. No cream, no pale yellow. No sparkles: what the computer read says so ("Read from their notes, please
  check"). Nothing pulses, flashes or loops: the lines, the drawings and a badge's pop each play once and stop.
- One typeface for the page and one for headings; `tabular-nums` where figures sit in a column. Sentence case;
  capitals only where right.
- One box deep. Tags only for what decides something: tier, stage, urgent, needs info, new, on ice (`pilled`,
  `inWords` in Classic.tsx).
- Plain words: no full stop on a heading or button, no slogans, no cheer. An empty page says what is empty and what to
  press next.
- A thumb gets 44px: on touch screens a smaller button is given room round it (the `::after` rule in index.css, base
  layer), so space small links apart; a row's `truncate` link clips it and needs its own padding.
- Nothing jumps while a page loads: pictures have a fixed space (Bin screenshots 340px, a home's photo HomePhoto.tsx).

The invoice, emails (mailerFormat.ts) and the logo keep their own look.

Square corners (31 December 2026, his words: "I don't like rounded boxes"): one corner everywhere, 2px, set by the
`--radius-*` values in `@theme` (index.css). Never a corner of your own (`rounded-[8px]`, `border-radius: 8px`,
`rx={6}`), never `rounded-full` on a tag, badge, bar or button: only what is really a circle is round (the red
`NewBadge`, initials, status dots, radio buttons, map pins, the bubble map). scripts/test-square.ts checks every file;
add a real circle there. scripts/test-pen.ts checks the pen rules.

## Motion

- Keel should feel alive but quiet: things rise into place, buttons give and spin while busy, toasts slide in, a
  tapped tab draws the next page out and good news gets a pen drawing, once.
- Nothing flashes or loops. It must never slow him down: a tap always goes through, a new tap drops what is playing,
  and each person can have less (My settings, Pen and movement).
- Notifications (the bell, pop-ups, push) are worked out from the data by notifications.ts, never typed in, and carry
  first names only.
- New features get a What's new entry, and a page's first-time tip if it needs one.
- Empty pages say what to do next.

## Shared parts (`src/components/`)

- `PageError.tsx` (a page that throws shows "This page hit a problem" with Reload, Go to Home and Copy what went
  wrong, around the routes in App.tsx (cleared on moving page) and the whole app in main.tsx, never a blank screen;
  main.tsx also reloads once when an old copy asks for code a deploy removed, `vite:preloadError`), ui primitives on
  tokens (Button (lifts on hover, `busy` spinner; every button gives a little on press, index.css; a size given in
  className, "min-h-0 px-3 py-1.5 text-[13px]", replaces the standard 44px one, and such small buttons are 44px tall
  on touch screens), StageBadge, Card, Field, Toast (icon, slide in, close, countdown bar), Icon, Visuals: avatars,
  page headers, stat tiles (numbers count up), PageSkeleton, Empty (with `action`), SVG charts, UpdateNote for "run
  this migration"; Menu.tsx (`Menu`, `MenuButton`: one button for the things put away behind it, drawn at the end of
  the page so nothing sits over it) and CountBadge.tsx, the one square count, hidden at 0, red when late).
- Motion tokens (--ease-*, --dur-*) and keel-* animations in index.css (keel-page, keel-stagger, keel-rise, keel-pop,
  keel-skeleton).
- All off with reduced motion.

### Settings screens (`src/features/settings/`)

- `SettingsPage.tsx`: word tabs.
- Team settings under five headings, Who comes first, Matching homes, Messages and sharing, Money and the business,
  Following up.
- Each card's `sub` says what is inside.
- `SaveBar` is a bar only once something changed.
- `Row`, `Switch`, `Toggle`, `WhoNote` in pieces.tsx.

## Phones

- Phones (index.css): the page clips sideways overflow, never rubber-bands sideways, and every typing box is 16px on
  touch screens (an iPhone zooms in on smaller ones and stays zoomed, which is what let the page be dragged out of
  shape).
- The strip under an iPhone's clock (iOS 26, home-screen app): never put `viewport-fit=cover` back in index.html.
- With it WebKit has no top inset, so it lays its frosted "scroll pocket" blur over the top of the page (a ghosty haze
  over the bar and logo).
- Without it the page sits below the clock and WebKit fills the strip with the sticky top bar's colour and hides the
  blur (WKWebView `_computedObscuredInset`, `_shouldHideTopScrollPocket`).
- `html` is navy (`--bar`) for anything that shows the page background there.
- The app's frame in App.tsx paints the light page (`--paper`). theme-color is ignored by iOS 26.
- The bar's top padding is in index.css. Page containers are `p-4 sm:p-6`.
- A fixed width (`w-[220px]`) needs `max-w-full` and a wrapping parent.
- Keel opens full screen from the home screen (manifest `display: standalone`).
- Icons are in `public/` (apple-touch-icon 180, 192, 512 and a maskable 512).
- In the home-screen app, sign in with a password: an email link opens in Safari instead.
- `public/sw.js` (registered in `main.tsx`, production only) keeps `/assets/` on the device and fetches the page
  network first (3 seconds, then the kept copy).
- Each page is its own piece, fetched ahead once the first page is up. vite writes `pieces.json` so sw.js can drop old
  pieces.
- It never touches Supabase, `/api`, other sites or the Outlook sign-in page (/outlook-redirect.html).
- It also shows push notifications and opens Keel at the right page when one is tapped.
- Bump `CACHE` if its rules change.

## The files in `src/lib`

### `newBadges.ts`, `moneyIn.ts`, `appIcon.ts`

- Pen and flow, 1 January 2027: the red numbers for what is new.
- `TAB_OF` sends each notice to a tab, `newCounts` counts the things inside that are not seen on the tab nor read in
  the bell, opening the tab's own page clears it (kept per person per device).
- One list for the bell, pop-ups, badges and icon: NoticesProvider.tsx.
- `paidByOthers`: what someone else marked paid, only for people who can see Finances, Keel's part.
- `iconNumber` puts the same total on Keel's icon.
- `sw.js` adds each push's `n` while Keel is closed. scripts/test-new-badges.ts.

### `flow.ts`, `moments.ts`, `drawings.ts`, `momentNow.ts`

- Pen and flow: what moves.
- `flow.ts` is the sums of the lines drawn from a tapped tab (features/flow: Pages.tsx keeps the old page under the
  new one for 450 ms, flowPlay.ts draws; View Transitions were tried and lose taps).
- Only a tap on a tab plays them, never back, a link or a notification, and the page is always there first. moments.ts
  is the rule for the six drawings: what plays for whom (`howItPlays`: My settings Movement Full, Small, Off; Reduce
  Motion shows them finished), the bigger one wins (`wins`), payments together (`together`), the boat once a day
  (`allDone`, `clearedWell`), `momentOf`.
- Ask for one with `toast(words, 'success', { draw })`, `moneyIn(part)` or the bell's `DRAWN`, after the save has
  worked.
- There is no name for bad news, never add one. scripts/test-flow.ts, test-moments.ts.
