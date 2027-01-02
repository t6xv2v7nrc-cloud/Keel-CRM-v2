# Councils, housing officers, the Mailer and Outlook

Read this before you change the Councils page, the officer list, any email to officers, or anything that reads or sends
from Outlook.

## House rules

- Every properties email uses the one layout in mailerFormat.ts (December 2026, his keel-mailer skill): never a
  numbered or nested list, never "LHA: the 1 bed rate in ..." sentences.
- Outlook (each person's own work Outlook, connected under My settings): Send from Outlook always asks before sending
  and records the send like the email link.
- Only officer and council emails are ever read in, nothing else from the mailbox is kept.
- Officers added from Outlook (or pasted on Councils, unless ticked as having asked, with how) are not opted in, so
  `mailingList` never emails them in bulk until they opt in or refer a client.
- Claude never signs in to anyone's Microsoft account.
- Officer emails are sent from Keel's own Mailer page. The old Keel Mailer (a separate browser tool, not in this repo) only
  gets a clean list to paste into its Restore box.
- Focus boroughs: Harrow, Hounslow, Hillingdon, Croydon, Haringey, Islington (wish-list Sutton, Kingston).

## How the page is laid out (`src/features/councils/`, `src/features/mailer/`)

- The Councils page at /councils, everything for councils.
- Opens on the council that has waited longest in its box, then Then these (WhoNeedsYou.tsx, one opened in place; no
  map fetched; `StateFilter`, `StateWords`, `NextActions`).
- Beside it Map (?tab=map, CouncilsMapView.tsx, pieces shared in parts.tsx; CouncilMap.tsx, Leaflet, lazy; `lens.ts`),
  Mailer (features/mailer: three steps, What goes, Who gets it, Your words, the email beside them, business details,
  mailboxes and past mailers folded at the foot), Officers (the list first; paste, Outlook and the old Mailer copy
  folded at the foot) and Schemes.
- `useCouncilActivity` once for the page.
- Under More, with no separate Mailer.

## The files in `src/lib`

### `officers.ts`

- Housing officers gathered from clients' details, joined on email, phone, name.
- Copy formats.

### `officerPaste.ts`

- Paste officers on Councils, features/councils/PasteOfficers.tsx: `readOfficerPaste` reads a spreadsheet with
  headings, an email's To line, signatures or one a line into name, email, phone, job title, council.
- Checked against the list (`recordFor`, then name).
- One already on it only gets its blanks filled (`fills`).
- `pastedRow` is never opted in unless "They asked" with how.
- A team mailbox for properties (`mailboxKind`) is a procurement mailbox.
- The Bin hands a pasted officer list over (`looksLikeOfficers`, `PASTE_HANDOFF` in sessionStorage).
- `useAddPastedOfficers`.

### `councils.ts`

- 0020: the officer list (HELM's `officers` table) with send status, sends log, council schemes.
- THE HARD RULE `mailingList`: every export, mailer list and bulk action of officer addresses goes through it: no
  left, on leave, opted out, bounced, or housing officer not opted in or nominated.
- A shared mailbox (send_to_mailbox) replaces personal emails.
- List health.
- Focus boroughs.

### `mailer.ts`

- Step 7, 0024: the rules of the Mailer tab of Councils: `sendables` (available, no `sendBlockers`, kind of home, LHA
  area and rent known, not marked confidential; over LHA sendable, `over`), nothing sent until `mailerReady` (gov.uk
  rates loaded).
- What goes: `fullList` (kind 'bulk'), `boroughHomes` with the best 8 of `digestPicks` ticked ('digest'), one home
  ('alert').
- Who: `digestRecipients` (flags a list in the last 30 days), `alertRecipients` (officers of nominated clients it
  fits).
- Recipients only via `mailingList`.
- Out-of-London never to London officers unless included.
- Never client names or incentives.
- Every send recorded (`useRecordMailerSend`: officer_sends with subject and property_ids, last_sent_at, histories;
  `partner` for an agent).
- `fullListCsv`.
- `oldMailerBackup` for the separate Keel Mailer's Restore box, at the foot of Officers (?tab=old).

### `mailerFormat.ts`

- December 2026: the one layout every properties email uses, Ridwan's own mailer (his keel-mailer skill): `mailDoc`
  (areas: London A to Z, then counties; flats alike in a building on one row, cheapest first) to `mailHtml`
  (Outlook-safe inline styles, tables 600 or 760 wide at least so phones shrink instead of squashing), `mailText`,
  `mailWhatsApp`.
- Every home within the LHA has a Benefits column, any over swaps it for LHA rate.
- "at or below the LHA" and "no deposit or RIA" (`noDepositProviders`, Team settings) are only claimed when true of
  every home.
- `mailAddress` never prints TBC.
- En-suite studios say "(shared kitchen)".
- `signatureHtml` with the logo (public/email-logo.png, sent inline as cid:keel-logo) and each person's `jobTitle`.
- `scripts/test-mailer-format.ts`.
- The screen is `src/features/mailer/`: MailerPage.tsx (`MailerView`: Full list, One borough, One home (?mode=, &borough=,
  &home=; old ?tab=alerts, digest, all land there); What goes with bars by area and homes to tick, Who gets it
  (councils on LondonMap.tsx, or a partner agent, kept in `mailPartners`), Your words; the real email beside it,
  EmailPreview.tsx, computer or phone), MailerCards.tsx (council mailboxes found in Outlook to add, LHA area to
  confirm, Held back with the type set in one go, Past mailers: who wrote back, no answer, not delivered).
- LondonMap.tsx is London drawn in pen (`LondonDrawing`, docs/maps.md). Green strokes get the email, crossed out is left out
  by hand, black strokes leaning the other way have homes in it but nobody to send to, bare paper is not on the list: told
  apart by the strokes, never by colour alone. The number is homes in this email. A tap changes who gets it, so only the
  council right under the finger counts (`exact`), never the nearest.

### `business.ts`

- Team settings `business`: redress, CMP, LLAS, ICO, fees, unsubscribe email.
- Blank ones left out.
- `signature` also signs the officer outcome email.

### `councilMail.ts`, `councilActivity.ts`

- December 2026, 0046 `council_emails`: who wrote to whom at a council, when and the subject, never the email itself,
  a year back, read from each person's Outlook by `useCouncilMailSync` (only council, .gov.uk and officer addresses,
  `countsAsCouncil`; kinds mailer, email, auto, bounce).
- `councilActivity` gives each council its state (waiting: they wrote last; talking; no_reply; quiet after 30 days;
  none), 12 weeks of emails, clients, homes, contacts and `next`.
- A list going out never counts as answering.
- `unlistedAddresses`, `mailerResults`.
- `scripts/test-council-activity.ts`.

### `outlook.ts`

- Each person's work Outlook through Microsoft Graph, from the browser: MSAL sign-in in Microsoft's window (popup;
  full page in the home-screen app), delegated User.Read, Mail.Read, Mail.Send, kept on the device.
- App IDs in Team settings `outlook` (not secrets).
- `sendFromOutlook` (several in Bcc, sender in To; HTML with inline images), `inboxSince`, `addressesSince`,
  `mailHeadersSince`.
- `outlook-redirect.html` + src/outlookRedirect.ts is the page Microsoft returns to.
- `setOutlookTestDouble` is for the harness only.

### `outlookMail.ts`

- Sorting Outlook mail: only officers on the list, officers named on clients or .gov.uk addresses come in, never
  anything else (`sortEmail`): reply about a client (their officer naming them, or a client named in the subject) to
  the timeline (activity kind "email"), nomination to the Bin (dated from arrival), other waits on the Bin (file, send
  to the Bin, ignore).
- `officerAddresses` gathers council officers from sent and received headers to add, not opted in.
- 0026 `outlook_messages` claims each email once.
- UI in features/outlook/Outlook.tsx: Send from Outlook (always asks first), Your Outlook (My settings), Outlook (Team
  settings, with Entra steps), Officer emails from Outlook (Bin), Officers from your Outlook (Councils), checked every
  5 minutes.
