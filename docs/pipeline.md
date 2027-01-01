# Pipeline and clients

Read this before you change the Pipeline, a client's page, tiers, triage, deals, viewings, tasks or outreach.

## House rules

### Active, new and on ice

- "Active" means still being housed (lead, referred, viewing, offer: `isActive`).
- Moved-in clients are housed (`isHoused`). Leads and referrals with nothing for `coldAfterDays` (no live property, no
  next step booked) have gone cold: Home offers one tap to move them to Lost, and they are left out of "Needs a push".
- Home counts properties with a strong match.
- Clients who got in touch in the last 7 days carry a New badge (`isFresh`).
- On ice (0017: `iced_at`, `iced_until`, `iced_reason`; `isIced` in search.ts): a paused client is not matched, never
  stuck or cold, has no next step due, and is out of the Pipeline's active list (Progress: On ice).
- On the return date they come back by themselves with "Back from ice: check in" as their next step.
- A client is dated (`created_at`) from when they got in touch (their Bin item arriving), never from when it was
  confirmed.

### A client's page

- Every card on a client's page (Triage, Profile, Notes and contact, Progress, Finances, Suitable properties, Client
  details, Next step, Timeline) starts folded (Ridwan's call, December 2026; `clientFold` in clientLayout.ts, names
  `client.v2.*`) with a `badge` like Home's (to ask or check, a message waiting for a reply, owed on Progress, late
  money, best few not sent, next step due).
- The summary stays in the header and opening one is remembered per device, for every client.
- Each person arranges the cards' order (Arrange, saved as their own setting).
- The call log is gone from the client page: notes cover calls.
- Share (under More) sends their details to a landlord or agent on WhatsApp, by email or copied, only once they
  agreed.
- It is logged (activity kind "shared"), not counted as contact.
- Notes: each client page has Notes and contact (how you were in touch, what was said, who, when).
- The Pipeline shows last contact per client and sorts by Recently contacted.

### Colours and stars

- Colours (December 2026): each person gives their own clients colours of their choosing on the Pipeline (personal,
  never shared, no migration), names them, and filters by them.
- A strip down the right of a row says how hot the referral is, or how new (Shade).
- Stars: each person stars their own clients (personal setting `starredClients`, saved by `useStarClient`, no
  migration).
- Starred ones sit at the top of their Pipeline under a Starred label (`starredFirst`), `?starred=1` shows only them,
  and the star is by the name on the Pipeline row and the client page (features/pipeline/Star.tsx).
- Each row and the client page say when the referral was received (`receivedAt`: nominated_at, else created_at;
  `receivedWords`), and the Pipeline sorts by Recently received.
- Rows carry no delete button (delete is on the client page).

### Calls and contacts

- Calls are kept quiet on request: not in the top bar, not on Home, not on the client page (the /calls page still
  exists but nothing links to it).
- Log a call as a note. Home shows next steps due instead. Do not make calls prominent again unasked.
- Contacts was removed on request.
- Do not bring it back unasked. Housing officers live on each client (officer_*) and, since Step 3, on the officer
  list (`officers`, the Councils page).
- The Pipeline's Housing officers box gathers them from clients, and its copies go through `mailingList` like every
  other officer export.

### Settings, not constants

- Rules that change behaviour (tiers, urgency, premium rent, call follow-ups) live in Settings (`lib/settings.ts`),
  not constants.
- Tiers are data (`tierLogic`: any number of tiers, conditions on client answers).
- Never assume 3 tiers, use `tierNumbers()`/`tierLabel()`. The database works tiers out too (0029, `keel_tier_for`,
  `keel_canonical_borough`): a change to tiering.ts FIELDS or london.ts BOROUGH_KEYS needs the same change in a new
  migration.
- `scripts/test-tier-sql.ts` checks the two agree. Only the owner (`profiles.role`, migration 0007) can change team
  settings.
- RLS enforces it. Team settings are shared (key `app`).
- Personal ones (`PERSONAL_KEYS`) are per person (key `user:<id>`).

### Replying to officers on time

- Response discipline (Step 5, 0022): an officer's nomination gets a first reply within 4 working hours (Mon to Fri, 9
  to 5:30, Team settings `responses`), a viewing's outcome goes back to the officer the same day.
- Once a viewing's time has passed, Progress asks how it went instead of offering the next step.
- Updates about an officer's own client still go to one who opted out of property emails.
- Never to one who left or bounced (their mailbox, else nothing).
- Nominations and viewings older than `watchDays` (14) are not chased, and an old nomination is never stamped
  "replied" with today's time.

## How the pages are laid out

### Pipeline (`src/features/pipeline/`)

- `PipelinePage.tsx`: the buckets first, then the search, stages, filters and Tools both views share.
- `Classic.tsx`, the list as it was.
- Duplicates, Emails to fix, Housing officers and the outreach paste box open from its Tools menu, one at a time.
- Awaiting reply is one line that opens, under the buckets.

### The top of a client's page (`src/features/applicants/ClientTop.tsx`)

- The top of a client's page: name, the next thing in its box, one filled button, and More: edit, share, ice, reject,
  colour, arrange, delete.
- Whatever is picked opens in the box, on ice and lost are said there too.

### Triage (`src/features/triage/`)

- `Triage.tsx`: TriageCard, a card on the client page (verdict, the line, why), MachineCard on Home (stations with
  counts and late, the Do next queue, "Ticked" from machine_ticks), ReplyButtons (the drafted reply to the officer,
  also in the Bin's last step), PriorityChip, Conveyor.
- `useTriage.ts` has the hooks and `goToCard`.
- Client page cards sit in `#card-<key>` wrappers so Go can scroll to them.

### What runs on the server

- `outreach-lost.ts`: 08:40 UTC daily: outreach with no reply to Lost, off until Team settings sets the days.
- `machine-tick.ts`: every 15 minutes: loads settings, the LHA rates and postcode corrections like the app, triages
  every client still being housed, keeps it in client_triage (0045), puts "Triaged on arrival" or "Turned hot" on the
  timeline (activity kind "triage", not on the first tick), logs the tick in machine_ticks (60 days).
- `push-send.ts` and the bell say a client who turned hot once, as notice kind 'hot'.

## The files in `src/lib`

### `settings.ts`

- Team rules + my settings, tier logic types.

### `tiering.ts`

- Tier engine.

### `followUp.ts`

- C1, 0037: `awaitingReply`: active clients whose last message (last_inbound_at, set by the Bin; before 0037 when they
  got in touch) has no reply (a contact note, call, WhatsApp send, last_contact_at).
- Red after 24 hours, nothing older than `responses.watchDays`.
- The card at the top of the Pipeline, features/pipeline/AwaitingReply.tsx.

### `clientProfile.ts`

- The Profile card, first on a client's page: household, age and age band (date of birth, else read), the rate they
  are paid (families by the bedrooms their household is paid for, `paidRoomsOf` in propertyMatch.ts; couples, 35 plus
  and SAR-exempt the 1 bed rate; other under-35s the shared rate), exemptions to check, benefits, wants ("Area:
  london" is London), council and incentive, where to place them (LHA areas of the homes matchRules offers them, by
  the page's own options, so the card and the list agree; London clients stay in London), what to ask next.
- One-tap fill-in of the notes reader's sure answers (never overwrites an answer).
- A family's size is `paidRoomsOf`: the bedroom standard (one for the parent or couple, one per other adult, children
  two to a room at the least, one each at the most), what they asked (recorded, else read) believed within it, up to
  4.
- `householdCheck`: "Check household: notes say ..." when the record and their words disagree.
- `needsInfo`/`tierNeeds`: the last tier with UC, age, household or council missing shows "Needs info" (TierBadge
  `needs`).

### `contacts.ts`

- Notes on a client and last contact: activities kind "contact" ("WhatsApp: ...") or "note".
- Calls and WhatsApp sends count as contact.
- No migration.

### `askInfo.ts`

- 28 December 2026, his ask: "when there's a need info give me the option to send an email or WhatsApp".
- `questionsFor` turns `needsInfo` and `matchingGaps` into questions in the client's words (missing ones ticked,
  others offered; what their notes already say, `sureAnswersOf`, is never asked but offered to save), `askText` from
  Team settings `askMessage` with `{questions}`.
- The sheet is features/applicants/AskInfo.tsx (`askForInfo(id)`, mounted once in Shell; `NeedsBadge` wherever a
  client's tier shows; GapsNote, Triage's Ask, the Profile card and the Bin's last step open it too), sent by
  ClientMessage.tsx: WhatsApp, email or Outlook.
- Logged as contact, "Asked for: ..." (what was asked, never the answers).
- It never counts as homes sent (last_outreach_at untouched).
- `askedState` until they write back: "Asked 2d ago" on the badge, triage waits 2 days then says ask again.
- Meta AI carrying on the chat is a WhatsApp Business setting, not Keel's.
- `scripts/test-ask-info.ts`.

### `progress.ts`

- Deals: each property a client is going for.
- 'added' (0054, "Not sent yet") is chosen by hand and not sent: use `wasSent` and `isGoing`, never `status !==
  'sent'`.
- Sending it makes it 'sent'.
- Stage follows deals, next steps, stuck, gone cold, the move-in checklist on accepted and moved-in deals
  (`deals.checklist`, items in Settings).

### `viewings.ts`

- 0022: how a viewing went (viewed, no_show, offered, declined, signed; `outcomeForMove` writes it as deals move), why
  a deal was lost (`LOST_REASONS` grouped by `reason_lost`; old ones read by `reasonLostOf`, never written back),
  working hours, the first reply to an officer's nomination (`replyState`, nominated_at else created_at) and the
  outcome back the same day (`outcomeBack`).
- `responsesDue` is Home's Waiting on us.
- `caseworkAddress` never writes to someone who left or bounced.
- UI in features/progress/Responses.tsx and features/dashboard/WaitingOnUs.tsx.

### `outreach.ts`

- 0043, refinement 7: WhatsApp outreach on each client, `last_outreach_at`, `outreach_status` sent / replied /
  no_reply / not_on_whatsapp / ai_locked.
- Every WhatsApp property send sets sent, the Bin or a call from them sets replied.
- `outreachOf` reads sent as No reply after `outreach.noReplyDays`.
- `outreachLostDue` (Team settings `outreach.lostAfterDays`, 0 = off, the standard) moves active clients to Lost each
  morning via netlify/functions/outreach-lost.ts, never iced, with a viewing or further, or with a note, call or
  message since.
- `readOutreachPaste` for the Pipeline's paste box.
- UI in features/pipeline/Outreach.tsx: chip on rows, row on Notes and contact, paste box.

### `duplicates.ts`

- Clients entered twice: same phone, email or name.
- A contact on more than 3 clients is shared, not a duplicate.
- Merging is the `merge_applicants` database function, 0014.

### `progressLine.ts`

- His ask: a progress bar on every Pipeline row and client page, features/triage/ProgressBar.tsx: triage's stations as
  pieces, where they are in words, what is next.
- Red is late, grey is on ice or lost.
- `scripts/test-progress-line.ts`.

### `closeReferral.ts`

- December 2026: Reject referral on a client's page (features/applicants/CloseReferral.tsx, active clients): rejected
  (Keel cannot help) or lost (went elsewhere), a reason from `CLOSE_REASONS`.
- Stage to lost, `closeLine` on the timeline ("Referral rejected (was referred): why", kind stage_change; no
  migration), the top of the client's page reads it back with Reopen (`reopenStage`).
- An officer's referral gets `rejectEmail` (first name only), which answers a first reply still owed.
- The client gets `clientRejectText` (Team settings `rejectMessage`; a kind sentence per reason, never the note
  typed).
- `scripts/test-close-referral.ts`.

### `shareClient.ts`

- A client described for a landlord or agent: first name, household, benefits, size, areas, budget, council.
- Never surname, phone, email or medical.
- Needs share_with_landlords.

### `clientLayout.ts`

- Order of the client page's cards: personal setting `clientPageOrder`, Arrange panel.

### `clientColours.ts`

- December 2026: colours each person gives their own clients (personal settings `clientColours`, `colourNames`:
  palette key or "#rrggbb"; nine in the palette, red (#e03b3b, Ridwan asked for it, kept apart from the brick delete
  red) among them), shown as a bar down the Pipeline row and on the initials (tap them: features/pipeline/Colour.tsx,
  also on the client page), the legend with counts filters `?colour=`.
- `pipelineShading` how hot (triage) / how new / off, a solid strip down the right (`shadeFor`, `shadeColour`).
- `scripts/test-colours.ts`.

### `triage.ts`

- December 2026, "a ticking machine": every client still being housed read by `triageOf`: priority Hot / Warm / Cool /
  Parked from a score of 0 to 100 (`factors`: homeless tonight, urgent, officer referral, reply or outcome owed,
  viewing, offer, fits in stock, money likely; missing answers, nothing fits, gone cold take off; anything late is
  Hot).
- `stations` received, details, replied (officer referrals), matched, sent, viewing, offer, housed, each done / now /
  late / to do / skip.
- `actions` in order with `next` first (reply, outcome, record, viewing, move-in, offer, the next step someone set,
  send the best few, ask what is missing, chase, find stock, check in).
- `draftReply` the first reply to the officer (client first name only, `signature`).
- `machineOf` adds everyone up for Home.
- `heatOf` sorts the Pipeline's Hottest first. Pure and server-safe: netlify/functions/machine-tick.ts runs it too.

### `email.ts`

- `isEmail`, `meantEmail` the likely right address, `emailProblem`: use these for every email typed or read.
- `EmailField.tsx`.

### `emailsToFix.ts`

- Emails to fix on the Pipeline, `?emails=1`.
- Keep as typed is an activity of kind "email_kept", read by `useKeptEmails`.
- A client's email that looks wrong is not saved until fixed or kept.

### `counts.ts`

- One meaning of active, on ice, housed and lost, adding up to everyone: `clientCounts`, `countWords`.
- `websiteReason`: why an available home is not on the website.
- 30 days unconfirmed takes it off.
- , OnWebsite on Properties.

### `newClient.ts`

- Where a client came from, `source`, and who new ones go to, `sourceOf`, `assigneeFor`.

### `tasks.ts`

- 0053 `tasks`, features/tasks: about a client, home, council or provider, for one person, by a day.

### `stageRules.ts`

- Which moves ask why: back a stage, and to Lost.
- `features/applicants/StageAsk.tsx`, `useStageChange`.
- `needsReason`, `lostReasons`.

### `pipelineView.ts`, `buckets.ts`

- 31 December 2026, his brief: the Pipeline opens as Buckets, with Classic (the list) one tap away.
- Personal setting `pipelineView`, ?view=.
- `bucketsOf`: everyone still being housed in exactly one of six, first match wins (On ice, Do today, Close to a home,
  Cooled off, Missing info, Ready to match), adding up to Active plus On ice (`addsUp`).
- Missing info is only for not knowing who is moving in (`holdsUp`, 1 January 2027, his rule): the other blanks never
  hold anyone up, they are said on the card to check before a viewing.
- Quiet is `quietOf` (last contact, their last message, last outreach, else received), never `coldDays`.
- "Quiet for 34 days" and "No reply from us logged, 34 days" are different things, never mix them up.
- Team setting `quietDays` (30). A link with filters opens Classic for that visit (`visitView`), so old links land on
  the same list.
- ?bucket=, ?warm=, ?pick= open a bucket, a client in Warm up, the people behind part of a picture.
- No kanban, no cream.
- A tier is its number (tierMark.ts).
- `scripts/test-buckets.ts`, test-pipeline-view.ts.

### `warmUp.ts`

- Warm up, features/pipeline/WarmUp.tsx: a cooled off client, one at a time.
- `warmUp` says where they stand (never answered, never OK to close; worth warming; one more try; OK to close) and
  what is needed.
- A try is a contact line opening "Warm-up 1 of 2: ..." (`tryNote`, `readTry`, no migration) and does not end the
  quiet by itself.
- Only a reply (kind "replied", `useTheyReplied`), a chat noted or a next step does.
- Drafts (`warmUpMessages`) and the tries and wait (`warmUp`) are Team settings, never health or notes.
- A home is mentioned only when the matching rules found one.
- `closeCheck`, `closedEarly`, `sureAbout` for closing. Never sends by itself, never several at once, no bulk closing.
- `scripts/test-warm-up.ts`.

### `pipelineCharts.ts`

- `features/pipeline/Pictures.tsx`: the bar, the bubble map (`pack`: no two dots touch, and the same people always
  land in the same places) and Numbers.
- Every part is a list of clients, so a tap (`pickOf`) opens exactly who it counted.
- `bulkOf` marks 15 or more within minutes of each other so an import is not a busy week.
- A week's Housed is Weekly numbers' (the day they moved in). First name, tier, council and days only.
- `scripts/test-pipeline-charts.ts`.
