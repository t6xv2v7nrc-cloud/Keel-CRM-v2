# Keel CRM v2 — conventions

Read `KEEL_CRM_PLAN.md` for the full build plan. Work phase by phase; do not start a phase until the previous one's acceptance criteria pass.

## Repo structure

```
src/
  lib/        supabase.ts, matching.ts, format.ts (phone/E.164, money, dates),
              settings.ts (team rules + my settings, tier logic types), tiering.ts (tier engine),
              calls.ts, propertyMatch.ts (`readBeds`: "2/3 bed", "1 bed, 2 bed", "preferably a 2 bed"; where they live
                           now and "no studios" are not asks; `bedrooms_needed` (0028) wins; `placeFacts`, `accessOf`: step-free,
                           stairs or not known, "no lift" is not a lift; `typeOf`, `PROPERTY_TYPES`: the Properties page's Type buttons, room,
                           en-suite studio, studio, 1 to 3 bed, 4 bed or more, not stated), readNotes.ts (form answers from free text; `readHouseholdText` reads who is moving
                           in as a whole: any child, "my 13-year-old daughter", "single mum", twins, "I have a son", "me and my family", a note
                           starting "Family, needs ..." makes a family ("near my family" does not);
                           grown-up children and relatives are extra adults; "2 adults"; writing as one
                           person and asking only for a studio or 1 bed, nobody else mentioned, reads as single; `readAgeText`
                           reads "I'm 28", "client is 40", "over 35"; also used for pasted enquiries; the old free-text LHA band is never read or suggested),
              autoFill.ts (brief A4, A9: empty household, adults, children, age band, bedrooms needed filled from their words, never a typed
                           answer; when notes or must-haves are saved (useUpdateTriage) and when a client arrives from the Bin;
                           `backfillPlan` is the one-off on Team settings, features/settings/Backfill.tsx: the full diff first,
                           written only on Fill in; scripts/backfill-dry-run.ts runs it on supabase/seed.sql),
              readWishes.ts (C2: move by, top-up, who they must live near (anchor) and its postcode, longest journey, women
                           only, garden or balcony, from a message; used by parseEnquiry and the Bin),
              followUp.ts (C1, 0037: `awaitingReply`: active clients whose last message (last_inbound_at, set by the Bin; before
                           0037 when they got in touch) has no reply (a contact note, call, WhatsApp send, last_contact_at);
                           red after 24 hours, nothing older than `responses.watchDays`; the card at the top of the Pipeline,
                           features/pipeline/AwaitingReply.tsx),
              places.ts (31 December 2026, his brief: "Every page should open on one thing, with everything else one tap away" and "Never
                           hide something that needs me"): the main menu (`MAIN`: Home, Bin, Pipeline, Properties) and what More holds
                           (`MORE`), for the bar and the phone's dock alike; `menuTotal`: a menu's button carries the total of the counts
                           inside, red when one is late (`counted`: already in another's, not added twice); `placeAt`, `councilsTab`,
                           `financesView` land every old link. The counts on More are the page's own (features/more/useMoreItems.ts:
                           Finances' Do next through `useFinanceTasks`, councils waiting through `councilsWaiting`). Anything newly put away
                           needs its count there. scripts/test-put-away.ts also checks every link written in Keel,
              columns.ts (`writeDropping`: a write that names a column the database lacks yet is tried again without it),
              clientProfile.ts (the Profile card, first on a client's page: household, age and age band (date of birth,
                           else read), the rate they are paid (families by the bedrooms their household is paid for,
                           `paidRoomsOf` in propertyMatch.ts; couples, 35 plus and SAR-exempt the 1 bed
                           rate; other under-35s the shared rate), exemptions to check, benefits, wants ("Area: london" is
                           London), council and incentive, where to place them (LHA areas of the homes matchRules offers them, by the page's own
                           options, so the card and the list agree; London clients stay in London), what to ask next; one-tap fill-in of the
                           notes reader's sure answers (never overwrites an answer); a family's size is `paidRoomsOf`: the
                           bedroom standard (one for the parent or couple, one per other adult, children two to a room at
                           the least, one each at the most), what they asked (recorded, else read) believed within it, up
                           to 4; `householdCheck`: "Check household:
                           notes say ..." when the record and their words disagree; `needsInfo`/`tierNeeds`: the last tier with
                           UC, age, household or council missing shows "Needs info" (TierBadge `needs`)), contacts.ts (notes on a client and last contact: activities kind "contact"
                           ("WhatsApp: ...") or "note"; calls and WhatsApp sends count as contact; no migration),
              lha.ts (LHA area, size rules and rent-vs-LHA check; rates from the database (lha_rates, 0018, loaded from the
                      gov.uk CSV with source and start date), else the built-in src/data/lha-rates.ts, marked not checked;
                      postcode corrections in postcode_brma; `rentShown` shows "1-Bed LHA" rents as pounds; `overLha`:
                      over only when £1 or more above, so pennies over is at the LHA, used everywhere; areas nobody is sure of (1 January
                      2027, his ask: "LHA uncertainties should be highlighted so I can edit it to the correct one"): `areaDoubt` is open ("TBC:
                      one or the other" on the home, both read as choices), guess (only Keel's estimate) or missing, null once set on the home or
                      its postcode is corrected by hand; `AreaChoices` (features/properties/Lha.tsx) settles it with a tap, on the home, the Mailer,
                      Data health (`home_doubt`, `home_area_two`) and the list in Team settings (`areasToCheck` in propertyHealth.ts); every match
                      on such a home says so. Keep all of them on `areaDoubt`, never a guess shown as certain; scripts/test-capped-and-areas.ts),
              whatsapp.ts (wa.me links and message wording for sending properties: per property in short sentences, the rent
                      against the client's own LHA (`lhaFitOf`), the kitchen only when known (set by hand, or a flat), floor
                      and lift, `billsWords`, furnished, when free, a photo or video link),
              shareWhatsApp.ts (the other WhatsApp shares, buttons in features/properties/ShareLinks.tsx: the shown matches
                           to the referring officer (`officerMatchesText`: client's full name, their LHA there, why each
                           fits; not-ready left out, never to an officer who left); the Mailer's alert or digest on WhatsApp
                           (`alertWhatsApp`, `digestWhatsApp`, `whatsappRecipients`: the mailing list's people with a mobile,
                           not a team mailbox); a housed client asked to recommend Keel (`recommendText`, Team settings
                           `whatsappRecommend`, `{keel contact}` from the phone, else email, on Invoices; counts as contact;
                           never incentives); a client to a property's provider (`landlordShareText`: "Salam", first name,
                           household, benefits, council; needs share_with_landlords; logged as shared)),
              propertyEdit.ts (editing a saved property: typed rent, bedrooms from the type, what changed in words;
                               the Edit button on each property card, features/properties/EditProperty.tsx),
              propertyChecks.ts (0019, 0025: kind of place, who it suits, safety papers; LHA gap and shared-rate gap worked
                               out, never typed (the shared rate is never shown as a note); flags red over LHA, bold (`amber` in code) outside
                               Greater London or recorded papers lapsed, not ready marked by hand (`not_ready_at`, `not_ready_note`); `sendBlockers`
                               = grey only (over LHA is red but still sendable from the Mailer, marked red); card and Mark
                               not ready / Mark ready in features/properties/Checks.tsx),
              matchRules.ts (Step 6, 0023: the rules on top of propertyMatch's scores; every screen matches through it:
                           the benefit cap (1 January 2027, `over_cap`, `capFitOf`): recorded as capped, held to the lower of their LHA and
                           Team settings `cappedRent` (£1,100, one figure for singles, one for couples and families; `cappedRentFor`), plus a
                           top-up, whatever the switches say; not recorded, still offered with an amber "Ask if the benefit cap applies";
                           LHA at the rate the client is paid (`rateOf` in clientProfile.ts) in the property's BRMA, hidden
                           when over unless `showOverLha`; shared kitchen or HMO room never to couples or families;
                           `suitable_for` respected; families never under what they asked for (not asked: one fewer than
                           their household is paid for at most), fewer than they are paid for is amber "check they are
                           happy to share"; a 2+ bed never to a client whose household is not known (`household`); over
                           their LHA (`overTheirLha`) sorts after everyone it fits and is never in a best few (property
                           card, client page, triage); `isWorking` (search.ts) reads "employed" as working; BRMA must be one they want
                           (`targetsOf`: their areas, districts, postcode_area; "London"; else their council and next door);
                           London officers' clients see nothing outside Greater London unless `showOutsideLondon`;
                           one-line reason (`line`), expected income (`incomeFor`: provider fee + incentive on Finances, else
                           the scheme's max, else "likely" for an officer referral); on a property, incentive-bearing first;
                           `hiddenForApplicant` counts what the rules hid; UI bits in features/properties/MatchBits.tsx;
                           the matching brief (0028 to 0036): a single who asked for a 1 bed never gets a room, but gets studios after the 1 beds
                           (26 December 2026; not with `noStudio`, "no studios", or 2 beds; `wants_1bed`); two or more adults moving in (`rateOf(...).adults`: recorded above the standard 1, a couple, else
                           read from their words) never get a studio or room, whatever they asked (`one_room`); step-free clients never see an upper floor with no lift recorded, and a floor nobody
                           recorded shows with an amber "ask first" (`accessOf`, `floorOf` reads the notes and address; `askTheFloor` puts it in the message); over
                           LHA is fine within `max_top_up` ("£50 over LHA, within their £200 top-up") or, with PIP, LCWRA or work, their budget (`budgetReach`); `too_far` from their
                           anchor (geo.ts `minutesToAnchor`: district only, 10 min + 3.5 a km); `female_only`;
                           `landlord_criteria` (`landlordFit`); red `staleAvailability` after 7 days (Mark as still free on
                           the card, 0031); amber no photos or video (`hasMedia`); a client's list in `placeOrder`
                           (self-contained, en-suite, room; exempt housing association first for PIP/ESA; nearest; photos;
                           most room under LHA); a client's page suggests the best 1 to 3 (`bestForClient`, used by the client page, Bin and triage: made up to 3 for
                           `outOfArea` clients); `closeMatches`: when nothing fits, homes with one thing in the way and what to ask, never
                           counted or recommended; scripts/test-nothing-fits.ts; `bestForClient` always keeps one home their LHA covers
                           by itself when the rest need a top-up or budget; BACK-UPS (26 December 2026, his ask: "the rules shouldn't be deal
                           breakers"): with `everything` no rule stops, each is noted in `match.stops` (`scoreAnyway` for the scores'
                           own); `backupsForApplicant`, `backupsForProperty`, `letGo`; the panel is features/properties/Backups.tsx on the
                           client page, the Bin's Homes step and each property card, let go for that client and visit only; never counted,
                           recommended or sent in one go; a new rule needs `RULE_LABEL` and must go through `hide()` or `no()`, never a
                           bare return; scripts/test-backups.ts),
              buildings.ts (`buildingOf`, `sameBuilding`: flats at one address are one building; `turnedDown`: said no
                      at the viewing, or fell through over the place, landlord or money; not let to someone else, landlord
                      pulled out, client quiet or housed elsewhere); matchRules hides every unit in a building the client
                      turned down (`turned_down`, unless they are going for that very place) and upper floors with no lift
                      for clients who need step-free (`stairs`); propertyMatch uses `floor` and `lift` (families favour
                      lower floors),
              prospects.ts (per client and unit: `fit` 0 to 100 from the match score less warnings; `chance` of placing:
                      Keel's own rate (moved in of ended deals, smoothed from 20%) moved by named factors (fit, LHA room,
                      progress on this place, officer referral, new, urgent, contact, missing details, places turned
                      down, missed viewings, an offer elsewhere, provider's record, when it is free); `expected` = fee +
                      incentive (typical incentive for "likely") times chance; Easy money (55%+ and £1,000+) / Hard work
                      (under 20%); `whyWords`; `ranked` puts best bets first (`sinkOf`: Good and Strong, then Possible,
                      then a Possible whose referral is older than Team settings `staleReferralDays`, 60: an old
                      referral keeps its place only as a good match; `isStaleReferral`, `referralAgeDays` in search.ts;
                      "N days old" chip; also lowers the chance); `useProspectContext`; chips FitBadge,
                      ProspectTag, ProspectWhy in MatchBits.tsx; Properties' Order: Most money likely (standard)),
              mapPins.ts (26 December 2026, his brief: the Properties map is readable on a phone: two pins only, a circle with a count and,
                      from `RENTS_FROM` (zoom 11.5, about a borough), one home's rent; `gather` joins homes by how close they are on the
                      screen (60 pixels), afresh at every zoom, so no two pins ever touch: keep that true, sizes in map.css must match;
                      each provider its own colour (providerColours.ts), blue for the one picked; opens on `LONDON`, never fitted to every home (`frameOf`), with a live
                      "N outside London" button; a tap zooms (`zoomFor`), or lists homes at one address (`comesApart`); officers'
                      squares only where there is room (`clearOf`), off as standard; scripts/test-map-pins.ts),
              providerColours.ts (28 December 2026, his ask: "different providers different colours", "providers offices on the maps"; 0055
                      `providers.colour`, `office_address`, `office_postcode`): twelve colours in order (`PROVIDER_COLOURS`, the same list as
                      0055's SQL; the first eight are told apart by colour-blind people; white words read on all; none near gold), the
                      provider's own else the next nobody has (`colourOf`, before 0055 too); `lookOf` a home's, `sharesOf`, `ringOf`,
                      `barOf`; on the map a home or circle from one provider is in its colour, a mixed circle is ringed with shares, a
                      borough is shaded in the colour of whoever has the most there (grey when level) with a bar under its number, and the
                      key along the foot (`ProviderKey`, features/properties/ProviderTag.tsx) shows only one's homes on a tap (the page's own
                      Provider filter); London is framed clear of the key. Offices (`officesOf`: switched on, full postcode only) are white
                      signs; two too close share a sign with a 2 that zooms in; on as standard (Filters, `keel-map-offices`). Never guess an
                      office address, never show providers or offices to homes-only people; scripts/test-provider-colours.ts),
              askInfo.ts (28 December 2026, his ask: "when there's a need info give me the option to send an email or WhatsApp"): `questionsFor`
                      turns `needsInfo` and `matchingGaps` into questions in the client's words (missing ones ticked, others offered; what their
                      notes already say, `sureAnswersOf`, is never asked but offered to save),
                      `askText` from Team settings `askMessage` with `{questions}`; the sheet is features/applicants/AskInfo.tsx
                      (`askForInfo(id)`, mounted once in Shell; `NeedsBadge` wherever a client's tier shows; GapsNote, Triage's Ask, the Profile
                      card and the Bin's last step open it too), sent by ClientMessage.tsx: WhatsApp, email or Outlook. Logged as contact,
                      "Asked for: ..." (what was asked, never the answers); it never counts as homes sent (last_outreach_at untouched);
                      `askedState` until they write back: "Asked 2d ago" on the badge, triage waits 2 days then says ask again. Meta AI
                      carrying on the chat is a WhatsApp Business setting, not Keel's; scripts/test-ask-info.ts),
              boroughMap.ts (26 December 2026, his ask: "click on each borough and see the relevant units"): on the Properties map each
                      London borough is outlined, shaded by how many homes, with the number on it (`boroughNumbers`: all 33 fit, none
                      touch, inside their own; sizes in map.css must match) from `BOROUGHS_FROM` to `BOROUGHS_TO`, where only homes with
                      no outline are pins; a tap (`boroughAt`, forgiving for a thumb; held 0.3 seconds in case it is a double tap)
                      sets the page's own borough filter, so the map, the list and Filters always agree; `boxOf` fits it clear of its
                      list (BoroughSheet in MapView.tsx, cheapest first, As a list); an empty one names the nearest with homes; a home's
                      borough is always `boroughOf` (councilPlaces.ts: "Kingston" is Kingston upon Thames, "Thurrock (Essex)" is
                      Thurrock), never `p.borough`; /properties?borough=Harrow opens one; scripts/test-borough-map.ts),
              geo.ts (placing postcodes via postcodes.io, cached per device; a client's areas as districts; `locateCouncils`:
                      a council at the middle of its districts, else by name from postcodes.io places),
              officerMap.ts (housing officers on the Properties map: `officerPlaces` groups the officer list and officers
                      named only on clients by council, with send status from `mailingList`, clients referred; squares
                      on the map (features/map), a council's officers in a panel under it; no call or email to one who left),
              progress.ts (deals: each property a client is going for; 'added' (0054, "Not sent yet") is chosen by hand and not sent: use
                           `wasSent` and `isGoing`, never `status !== 'sent'`; sending it makes it 'sent'; stage follows deals, next steps, stuck, gone cold,
                           the move-in checklist on accepted and moved-in deals (`deals.checklist`, items in Settings)),
              viewings.ts (0022: how a viewing went (viewed, no_show, offered, declined, signed; `outcomeForMove` writes it as
                           deals move), why a deal was lost (`LOST_REASONS` grouped by `reason_lost`; old ones read by
                           `reasonLostOf`, never written back), working hours, the first reply to an officer's nomination
                           (`replyState`, nominated_at else created_at) and the outcome back the same day (`outcomeBack`);
                           `responsesDue` is Home's Waiting on us; `caseworkAddress` never writes to someone who left or bounced;
                           UI in features/progress/Responses.tsx and features/dashboard/WaitingOnUs.tsx),
              requests.ts (providers' rules, request messages to providers, follow-ups; never phone, surname or health;
                         `ruleRent`: with `rules.rent_follows_lha` a provider's rent is the lower of max_rent and the
                         property's own LHA for its size and BRMA, applied on paste and by Set rents (`rentRuleChanges`,
                         confirm first) on the provider card),
              outreach.ts (0043, refinement 7: WhatsApp outreach on each client, `last_outreach_at`, `outreach_status` sent /
                         replied / no_reply / not_on_whatsapp / ai_locked; every WhatsApp property send sets sent, the Bin or
                         a call from them sets replied; `outreachOf` reads sent as No reply after `outreach.noReplyDays`;
                         `outreachLostDue` (Team settings `outreach.lostAfterDays`, 0 = off, the standard) moves active
                         clients to Lost each morning via netlify/functions/outreach-lost.ts, never iced, with a viewing or
                         further, or with a note, call or message since; `readOutreachPaste` for the Pipeline's paste box;
                         UI in features/pipeline/Outreach.tsx: chip on rows, row on Notes and contact, paste box),
              template.ts (message placeholders: {first name} and {first_name} both work everywhere, `placeholder`,
                         `fillTemplate`; whatsapp.ts, shareWhatsApp.ts, requests.ts, invoice.ts, money.ts all go through it),
              money.ts (Finances: receivables per placement (letting fees and incentives), fees worked out from the rent
                        (£, % of a month's rent, weeks of rent; a week is pcm × 12 ÷ 52), due dates from sign up or from the
                        first month's rent, overdue, potential fees from deals, by month, calendar and .ics file;
                        the app says "Finances", files and the activity kind keep the name "money"; statuses Due, Invoiced
                        (0042), Chased, Paid; raising an invoice moves Due to Invoiced and To claim to Claim submitted,
                        `statusOnInvoice`),
              placements.ts (0021: a placement is a client's moved-in deal; its record (made at move-in) holds route,
                           partner (provider_id), fee type, Keel's share %, who invoices the council, split agreed in writing
                           and the link, Renters' Rights sheet date; amounts, invoice and paid dates are read from receivables;
                           flags: red incentive with no written split; panel on the client's Finances card and the
                           Finances page's Placements (its menu), features/money/Placement.tsx; the sign-up step (refinement 5):
                           `placementToDo` names what is missing (partner, how Keel is paid, with an incentive the split
                           partner and share in `fee_splits` and `keel_share_pct`, who invoices, split in writing); it opens
                           by itself on the client's card for 14 days after move-in, partner from the property's provider,
                           route Housing officer for officer clients, fee type from Finances (`feeTypeFrom`)),
              financesToDo.ts (December 2026: Finances' Do next list `financeTasks` and the top figures `keelMoney`, with
                           Keel's part of split incentives; scripts/test-finances.ts),
              financeCharts.ts (December 2026: Finances' At a glance card, features/money/Charts.tsx: `keelByMonth` (Keel's
                           part came in, late, due by month), `moneyStages` (viewing, offer, owed, came in since 6 April),
                           `owedByPayer`, `splitSince` (Keel, partners, split not recorded); colours are the --viz-* tokens,
                           checked with the dataviz validator in light and dark; Figures shows each as a table),
              invoice.ts (invoice wording, numbering, VAT split, WhatsApp and email text; client first name only to providers;
                         Keel's PRS (redress) number and other credentials at the foot and under the email (business.ts);
                         numbers pad to 4, so the prefix is "KL-INV-" with 105 for KL-INV-0105; `nextInvoiceAtLeast` never
                         gives a number already used with the prefix; Team settings says which bank details are blank),
              officers.ts (housing officers gathered from clients' details, joined on email, phone, name; copy formats),
              officerPaste.ts (Paste officers on Councils, features/councils/PasteOfficers.tsx: `readOfficerPaste` reads a
                           spreadsheet with headings, an email's To line, signatures or one a line into name, email, phone,
                           job title, council; checked against the list (`recordFor`, then name); one already on it only gets
                           its blanks filled (`fills`); `pastedRow` is never opted in unless "They asked" with how; a team
                           mailbox for properties (`mailboxKind`) is a procurement mailbox; the Bin hands a pasted officer
                           list over (`looksLikeOfficers`, `PASTE_HANDOFF` in sessionStorage); `useAddPastedOfficers`),
              councils.ts (0020: the officer list (HELM's `officers` table) with send status, sends log, council schemes;
                           THE HARD RULE `mailingList`: every export, mailer list and bulk action of officer addresses goes
                           through it: no left, on leave, opted out, bounced, or housing officer not opted in or nominated;
                           a shared mailbox (send_to_mailbox) replaces personal emails; list health; focus boroughs),
              mailer.ts (Step 7, 0024: the rules of the Mailer tab of Councils: `sendables` (available, no `sendBlockers`, kind of
                         home, LHA area and rent known, not marked confidential; over LHA sendable, `over`), nothing sent until
                         `mailerReady` (gov.uk rates loaded); what goes: `fullList` (kind 'bulk'), `boroughHomes` with the best 8 of
                         `digestPicks` ticked ('digest'), one home ('alert'); who: `digestRecipients` (flags a list in the last 30
                         days), `alertRecipients` (officers of nominated clients it fits); recipients only via `mailingList`;
                         out-of-London never to London officers unless included; never client names or incentives; every send
                         recorded (`useRecordMailerSend`: officer_sends with subject and property_ids, last_sent_at, histories;
                         `partner` for an agent); `fullListCsv`; `oldMailerBackup` for the separate Keel Mailer's Restore box, at the
                         foot of Officers (?tab=old)),
              mailerFormat.ts (December 2026: the one layout every properties email uses, Ridwan's own mailer (his keel-mailer
                         skill): `mailDoc` (areas: London A to Z, then counties; flats alike in a building on one row,
                         cheapest first) to `mailHtml` (Outlook-safe inline styles, tables 600 or 760 wide at least so phones
                         shrink instead of squashing), `mailText`, `mailWhatsApp`; every home within the LHA has a Benefits
                         column, any over swaps it for LHA rate; "at or below the LHA" and "no deposit or RIA"
                         (`noDepositProviders`, Team settings) are only claimed when true of every home; `mailAddress` never
                         prints TBC; en-suite studios say "(shared kitchen)"; `signatureHtml` with the logo
                         (public/email-logo.png, sent inline as cid:keel-logo) and each person's `jobTitle`;
                         scripts/test-mailer-format.ts),
                         the screen is features/mailer: MailerPage.tsx (`MailerView`: Full list, One borough, One home
                         (?mode=, &borough=, &home=; old ?tab=alerts, digest, all land there); What goes with bars by area
                         and homes to tick, Who gets it (councils on LondonMap.tsx, or a partner agent, kept in
                         `mailPartners`), Your words; the real email beside it, EmailPreview.tsx, computer or phone),
                         MailerCards.tsx (council mailboxes found in Outlook to add, LHA area to confirm, Held back with
                         the type set in one go, Past mailers: who wrote back, no answer, not delivered)),
              business.ts (Team settings `business`: redress, CMP, LLAS, ICO, fees,
                         unsubscribe email; blank ones left out; `signature` also signs the officer outcome email),
              councilMail.ts, councilActivity.ts (December 2026, 0046 `council_emails`: who wrote to whom at a council, when and the
                         subject, never the email itself, a year back, read from each person's Outlook by
                         `useCouncilMailSync` (only council, .gov.uk and officer addresses, `countsAsCouncil`; kinds mailer,
                         email, auto, bounce); `councilActivity` gives each council its state (waiting: they wrote last;
                         talking; no_reply; quiet after 30 days; none), 12 weeks of emails, clients, homes, contacts and
                         `next`; a list going out never counts as answering; `unlistedAddresses`, `mailerResults`;
                         scripts/test-council-activity.ts),
              councilPlaces.ts, boroughShapes.ts (106 councils at their real main offices, src/data/councils.ts, and London borough
                         outlines, src/data/london-boroughs.ts (ONS); an email, officer or property to its council;
                         `drawnBoroughs` for the small SVG map),
              outlook.ts (each person's work Outlook through Microsoft Graph, from the browser: MSAL sign-in in Microsoft's
                      window (popup; full page in the home-screen app), delegated User.Read, Mail.Read, Mail.Send, kept on
                      the device; app IDs in Team settings `outlook` (not secrets); `sendFromOutlook` (several in Bcc, sender
                      in To; HTML with inline images), `inboxSince`, `addressesSince`, `mailHeadersSince`; outlook-redirect.html + src/outlookRedirect.ts is the page
                      Microsoft returns to; `setOutlookTestDouble` is for the harness only),
              outlookMail.ts (sorting Outlook mail: only officers on the list, officers named on clients or .gov.uk
                      addresses come in, never anything else (`sortEmail`): reply about a client (their officer naming
                      them, or a client named in the subject) to the timeline (activity kind "email"), nomination to the
                      Bin (dated from arrival), other waits on the Bin (file, send to the Bin, ignore); `officerAddresses`
                      gathers council officers from sent and received headers to add, not opted in;
                      0026 `outlook_messages` claims each email once; UI in features/outlook/Outlook.tsx: Send from
                      Outlook (always asks first), Your Outlook (My settings), Outlook (Team settings, with Entra steps),
                      Officer emails from Outlook (Bin), Officers from your Outlook (Councils), checked every 5 minutes),
              notifications.ts (what needs someone, by Home's rules: Bin to review, replies and outcomes owed to officers,
                      viewings in the next 3 hours, next steps due, overdue money, officers' emails, back from ice; ids
                      stay the same while it is the same thing; first names and short addresses only; `pushPlan` picks
                      what goes to phones: new things once each, a viewing within the hour, more than 3 as one, and a
                      morning summary on working days 8:30 to 11 London time); the bell, panel and pop-ups are
                      features/notifications/Notifications.tsx (read state per person per device),
              newBadges.ts, moneyIn.ts, appIcon.ts (pen and flow, 1 January 2027: the red numbers for what is new): `TAB_OF` sends each notice to a
                      tab, `newCounts` counts the things inside that are not seen on the tab nor read in the bell, opening the tab's own page
                      clears it (kept per person per device). One list for the bell, pop-ups, badges and icon: NoticesProvider.tsx. `paidByOthers`:
                      what someone else marked paid, only for people who can see Finances, Keel's part. `iconNumber` puts the same total on
                      Keel's icon; sw.js adds each push's `n` while Keel is closed. scripts/test-new-badges.ts),
              flow.ts, moments.ts, drawings.ts, momentNow.ts (pen and flow: what moves). flow.ts is the sums of the lines drawn from a tapped tab
                      (features/flow: Pages.tsx keeps the old page under the new one for 450 ms, flowPlay.ts draws; View Transitions were tried and
                      lose taps); only a tap on a tab plays them, never back, a link or a notification, and the page is always there first.
                      moments.ts is the rule for the six drawings: what plays for whom (`howItPlays`: My settings Movement Full, Small, Off;
                      Reduce Motion shows them finished), the bigger one wins (`wins`), payments together (`together`), the boat once a day
                      (`allDone`, `clearedWell`), `momentOf`. Ask for one with `toast(words, 'success', { draw })`, `moneyIn(part)` or the bell's
                      `DRAWN`, after the save has worked; there is no name for bad news, never add one. scripts/test-flow.ts, test-moments.ts),
              push.ts (notifications on this device: Web Push via sw.js; turn on per device in My settings
                      (features/notifications/PushCard.tsx); on iPhone only from the Home Screen; 0027 push_subscriptions;
                      server side netlify/functions/push-key.ts (public key; the key pair is made once into push_keys,
                      which no policy opens), push-test.ts, and push-send.ts every 10 minutes (TZ London, the same rules
                      as the bell, each sent once via push_log; the first run only notes what is already there)),
              guide.ts (in-product guidance: Getting started on Home (steps tick themselves from what Keel holds; owner
                      steps say so; put away per device, back from the account menu), What's new (`WHATS_NEW`, newest
                      first, ids never reused; card on Home while unseen, page at /whats-new), `TIPS` (one per page, Got
                      it per device); UI in features/guide/Guide.tsx; add a What's new entry for anything Ridwan would notice),
              clipboard.ts (copy with a fallback for older phones), files.ts (save a file, share sheet on phones),
              duplicates.ts (clients entered twice: same phone, email or name; a contact on more than 3 clients is shared,
                             not a duplicate; merging is the `merge_applicants` database function, 0014),
              digest.ts (the Today summary on Home: first names and short addresses only, as it goes to WhatsApp),
              claudeRead.ts (Bin screenshots read by Claude through /api/read-screenshot; null means read on the device),
              binWords.ts (December 2026 Bin revamp, features/bin: one capture card for a screenshot or pasted words (a
                           website enquiry field by field, `readPastedText`, else any message read like a screenshot's words);
                           `BIN_STEPS` ticked off while reading; each review card says the kind (`docTypeWords`), how sure
                           (`confidenceWords`, never a bare %), received and from where, why it is the same person
                           (`matchReasonWords`); the source folds away on a phone; scripts/test-bin.ts),
              binProcess.ts (25 December 2026, his ask: the Bin takes one client at a time through three steps, features/bin:
                           BinRow.tsx waiting, Start; ReviewCard.tsx Details with Questions.tsx (`questionsOf`: the answers that decide
                           homes as taps, `matchingGaps` behind them; "N homes fit so far" live); BinSteps.tsx Homes (matchRules, best
                           few ticked; a home with no size recorded is only a maybe, `sizeKnown`, never counted or ticked) or Reason
                           (Can't help them: saved, then Lost with why), then Message (applicants/ClientMessage.tsx: homes, `waitingMessage`
                           or `clientRejectText`, WhatsApp, email or copy, logged like any other send; the officer's reply beside it);
                           `readOpen`: which one is open is kept on the device, ids only, 12 hours, gone at sign out; one place builds a
                           client from what was read, `asClient`; scripts/test-bin-process.ts),
              progressLine.ts (his ask: a progress bar on every Pipeline row and client page, features/triage/ProgressBar.tsx: triage's
                           stations as pieces, where they are in words, what is next; red is late, grey is on ice or lost;
                           scripts/test-progress-line.ts),
              closeReferral.ts (December 2026: Reject referral on a client's page (features/applicants/CloseReferral.tsx,
                           active clients): rejected (Keel cannot help) or lost (went elsewhere), a reason from `CLOSE_REASONS`;
                           stage to lost, `closeLine` on the timeline ("Referral rejected (was referred): why", kind
                           stage_change; no migration), `LostBand` reads it back with Reopen (`reopenStage`); an officer's
                           referral gets `rejectEmail` (first name only), which answers a first reply still owed; the client gets
                           `clientRejectText` (Team settings `rejectMessage`; a kind sentence per reason, never the note typed);
                           scripts/test-close-referral.ts),
              shareClient.ts (a client described for a landlord or agent: first name, household, benefits, size, areas,
                              budget, council; never surname, phone, email or medical; needs share_with_landlords),
              collapse.ts (`useFold`: cards folded away on this device; CardHeader takes open/onToggle and keeps its
                           summary (sub) in view when folded; `openCard` opens one from elsewhere; some start folded),
              clientLayout.ts (order of the client page's cards: personal setting `clientPageOrder`, Arrange panel),
              targets.ts (weekly, monthly, annual targets: placements moved in and fees signed up, pace; Team settings `targets`;
                         `targetClashes` says when week, month, year and `monthlyGoal` disagree, `targetsFromMonth` fixes them),
              kpis.ts (Step 8, Weekly numbers at /numbers, features/dashboard/NumbersPage.tsx, linked from Home: placements by
                       borough (focus first) and route, viewings per placement, reasons lost (moving in with Keel is no
                       loss), incentive per placement and share split in writing, sign-up to cash (middle value), sent
                       within LHA (target 100%), first replies and outcomes on time, list health; the month's goal from
                       Team settings `monthlyGoal` (6 to 8 placements, 4 with an incentive); read-only, no migration),
              help.ts (words behind the "?" help buttons),
              clientColours.ts (December 2026: colours each person gives their own clients (personal settings
                        `clientColours`, `colourNames`: palette key or "#rrggbb"; nine in the palette, red (#e03b3b, Ridwan asked for it,
                        kept apart from the brick delete red) among them), shown as a bar down the Pipeline row
                        and on the initials (tap them: features/pipeline/Colour.tsx, also on the client page), the legend
                        with counts filters `?colour=`; `pipelineShading` how hot (triage) / how new / off, a solid strip
                        down the right (`shadeFor`, `shadeColour`); scripts/test-colours.ts),
              triage.ts (December 2026, "a ticking machine": every client still being housed read by `triageOf`: priority Hot /
                        Warm / Cool / Parked from a score of 0 to 100 (`factors`: homeless tonight, urgent, officer referral,
                        reply or outcome owed, viewing, offer, fits in stock, money likely; missing answers, nothing fits,
                        gone cold take off; anything late is Hot); `stations` received, details, replied (officer referrals),
                        matched, sent, viewing, offer, housed, each done / now / late / to do / skip; `actions` in order with
                        `next` first (reply, outcome, record, viewing, move-in, offer, the next step someone set, send the
                        best few, ask what is missing, chase, find stock, check in); `draftReply` the first reply to the
                        officer (client first name only, `signature`); `machineOf` adds everyone up for Home; `heatOf` sorts
                        the Pipeline's Hottest first. Pure and server-safe: netlify/functions/machine-tick.ts runs it too)
              security.ts, session.ts (features/auth; 24 December 2026, the evaluation's fixes: `doorStep` from the database's
                        `keel_door` (0047): in, not on the team, type the code, set up a code; sign out after so many hours with
                        nobody there (Team settings `security.signOutHours`, 24 as standard), which clears what Keel kept on the device
                        (`forgetsOnSignOut`); `isWrite`: supabase.ts refuses every write for a look-only person before it is sent),
              securityHooks.ts (accounts, access, invite links, the log, one person's record, erase, giving clients to someone;
                        Settings, Team is TeamTab.tsx, Settings, Security is SecurityTab.tsx, the code's own steps
                        features/security/CodeSetup.tsx; shared bits in features/settings/pieces.tsx),
              privacy.ts (the log in words from `audit_log`, how long details are kept (it lists, never deletes by itself), one
                        person's details as a page to save, the privacy notice wording),
              email.ts (`isEmail`, `meantEmail` the likely right address, `emailProblem`: use these for every email typed or read;
                        EmailField.tsx), emailsToFix.ts (Emails to fix on the Pipeline, `?emails=1`; Keep as typed is an activity of kind "email_kept", read by `useKeptEmails`; a client's email that looks wrong is not saved until fixed or kept),
              enquiryKind.ts (client, partner or landlord, from a website message's words; also used by intake.ts),
              binDuplicates.ts (`binTwins`: the same words or the same person waiting twice; `clientMatches` against the clients
                        as they are now; `holdBack`: why Confirm several at once leaves one out),
              (25 December 2026, his feature list, built before the next publish:)
              counts.ts (one meaning of active, on ice, housed and lost, adding up to everyone: `clientCounts`, `countWords`; `websiteReason`:
                        why an available home is not on the website; 30 days unconfirmed takes it off), OnWebsite on Properties,
              newClient.ts (where a client came from, `source`, and who new ones go to, `sourceOf`, `assigneeFor`),
              workQueue.ts (Needs a push on Home: each active client once with every reason and one action; `PRESSING`),
              tasks.ts (0053 `tasks`, features/tasks: about a client, home, council or provider, for one person, by a day),
              stageRules.ts (which moves ask why: back a stage, and to Lost; features/applicants/StageAsk.tsx, `useStageChange`; `needsReason`, `lostReasons`),
              funnel.ts (Weekly numbers: how far clients get by source, why clients were lost, FunnelCard.tsx),
              propertyHealth.ts (`statusClashes`: a status that does not fit the home's deals, never changed by itself; `homesToFix`,
                        opened as /properties?fix=provider|type|rent|area|stale|long|status),
              dataHealth.ts, healthOk.ts, sensitive.ts, workload.ts (Data health at /data-health, under More, features/health; his brief of
                        31 December 2026): `healthChecks`, each check with the very records it is about, worked out by the same function as
                        the list it opens, keep it so; levels costing, slowing, tidying; `healthScore` out of 100 (`HOW_SCORED`), five bars;
                        every fix is made in place (ClientFixes, HomeFixes, MoneyFixes, CouncilFixes, healthHooks.ts), one by one with Skip
                        and Next; "That's right" is a line on the timeline and lasts until that answer changes; `sensitiveIn` finds card, bank,
                        passport and National Insurance numbers left in notes and says whose and what kind, never the number. A score kept week by week would need a
                        table: ask him first. Who has what is each person's clients, overdue, tasks due; scripts/test-data-health.ts),
              pipelineView.ts, buckets.ts (31 December 2026, his brief: the Pipeline opens as Buckets, with Classic (the list) one tap away;
                        personal setting `pipelineView`, ?view=). `bucketsOf`: everyone still being housed in exactly one of six, first match
                        wins (On ice, Do today, Close to a home, Cooled off, Missing info, Ready to match), adding up to Active plus On ice
                        (`addsUp`). Missing info is only for not knowing who is moving in (`holdsUp`, 1 January 2027, his rule): the
                        other blanks never hold anyone up, they are said on the card to check before a viewing. Quiet is `quietOf` (last contact, their last message, last outreach, else received), never `coldDays`;
                        "Quiet for 34 days" and "No reply from us logged, 34 days" are different things, never mix them up; Team setting
                        `quietDays` (30). A link with filters opens Classic for that visit (`visitView`), so old links land on the same list;
                        ?bucket=, ?warm=, ?pick= open a bucket, a client in Warm up, the people behind part of a picture. No kanban, no
                        cream; a tier is its number (tierMark.ts); scripts/test-buckets.ts, test-pipeline-view.ts),
              warmUp.ts (Warm up, features/pipeline/WarmUp.tsx: a cooled off client, one at a time): `warmUp` says where they stand (never
                        answered, never OK to close; worth warming; one more try; OK to close) and what is needed; a try is a contact line
                        opening "Warm-up 1 of 2: ..." (`tryNote`, `readTry`, no migration) and does not end the quiet by itself; only a reply
                        (kind "replied", `useTheyReplied`), a chat noted or a next step does; drafts (`warmUpMessages`) and the tries and wait (`warmUp`) are Team
                        settings, never health or notes; a home is mentioned only when the matching rules found one; `closeCheck`, `closedEarly`,
                        `sureAbout` for closing. Never sends by itself, never several at once, no bulk closing; scripts/test-warm-up.ts),
              pipelineCharts.ts (features/pipeline/Pictures.tsx: the bar, the bubble map (`pack`: no two dots touch, and the same people always
                        land in the same places) and Numbers). Every part is a list of clients, so a tap (`pickOf`) opens exactly who it
                        counted; `bulkOf` marks 15 or more within minutes of each other so an import is not a busy week; a week's Housed is
                        Weekly numbers' (the day they moved in). First name, tier, council and days only; scripts/test-pipeline-charts.ts),
              recheck.ts (Still available? on Properties: homes not confirmed for a week by supplier, one WhatsApp message
                        each, then tick the ones gone; `availabilityOf`: confirmed within 7 days, due a check, or too long (Team settings
                        `availability.longDays`, 30); `freshWords` per supplier; No answer adds a task; `availability.holdBack`, off as
                        standard, keeps too-long ones out of the Mailer; features/properties/Recheck.tsx, `useConfirmHomes`),
              Speed: matching is kept, not redone: `clientNeeds` per client, `propertyFacts` and `lhaCheck` per property,
              `ruledMatch` per pair (kept until the property, client, deals, providers, schemes, receivables, switches,
              day, settings or LHA rates change: `lhaVersion`), `prospectFor` per match, `readNotes` per client, and
              `keptProspectContext` / `keptLastContacts` shared across pages; long lists draw the first rows and the rest
              as you scroll (`useShowMore` in components/ui/showMore.ts: Pipeline 40, Properties 12). Keep it so: never
              rebuild an Intl formatter per call or reread notes inside a loop over properties. Never call
              `n.toLocaleString('en-GB')` (or any locale-taking toLocale*): Safari, so every iPhone, builds a new format on
              each call, about 30 times slower than Chrome, and that froze Home and the Pipeline on phones; use format.ts
              `grouped`, `groupedUpToTwo`, `poundsRounded`, `poundsAsGiven`, `money`. The Pipeline reads notes and search
              text only for the rows it draws or a search needs. Chrome tests miss Safari-only slowness: time hot code
              under JavaScriptCore too (bun runs it)
  App.tsx     only the door (AuthGate, small first download); Shell.tsx is Keel once signed in, each page its own piece,
              fetched ahead once the first page is up. vite writes `pieces.json` so sw.js can drop old pieces.
  components/ PageError.tsx (a page that throws shows "This page hit a problem" with Reload, Go to Home and Copy what
              went wrong, around the routes in App.tsx (cleared on moving page) and the whole app in main.tsx, never a
              blank screen; main.tsx also reloads once when an old copy asks for code a deploy removed, `vite:preloadError`),
              ui primitives on tokens (Button (lifts on hover, `busy` spinner; every button gives a little on press,
              index.css; a size given in className, "min-h-0 px-3 py-1.5 text-[13px]", replaces the standard 44px one,
              and such small buttons are 44px tall on touch screens), StageBadge, Card, Field, Toast (icon, slide in, close, countdown bar), Icon,
              Visuals: avatars, page headers, stat tiles (numbers count up), PageSkeleton, Empty (with `action`),
              SVG charts, UpdateNote for "run this migration"; Menu.tsx (`Menu`, `MenuButton`: one button for the things put away behind it, drawn at
              the end of the page so nothing sits over it) and CountBadge.tsx, the one square count, hidden at 0, red when late). Motion tokens (--ease-*, --dur-*) and keel-* animations
              in index.css (keel-page, keel-stagger, keel-rise, keel-pop, keel-skeleton); all off with reduced motion
  features/   councils/ (the Councils page at /councils, everything for councils; opens on the council that has waited longest in its box, then Then
              these (WhoNeedsYou.tsx, one opened in place; no map fetched; `StateFilter`, `StateWords`, `NextActions`); beside it Map (?tab=map,
              CouncilsMapView.tsx, pieces shared in parts.tsx; CouncilMap.tsx, Leaflet, lazy; `lens.ts`), Mailer (features/mailer: three steps, What
              goes, Who gets it, Your words, the email beside them, business details, mailboxes and past mailers folded at the foot), Officers
              (the list first; paste, Outlook and the old Mailer copy folded at the foot) and Schemes; `useCouncilActivity` once for the page;
              under More, with no separate Mailer)
              settings/ (SettingsPage.tsx: word tabs; Team settings under five headings, Who comes first, Matching homes, Messages and sharing,
              Money and the business, Following up; each card's `sub` says what is inside; `SaveBar` is a bar only once something changed;
              `Row`, `Switch`, `Toggle`, `WhoNote` in pieces.tsx)
              triage/ (Triage.tsx: TriageCard, a card on the client page (verdict, the line, why), MachineCard on Home (stations with
              counts and late, the Do next queue, "Ticked" from machine_ticks), ReplyButtons (the
              drafted reply to the officer, also in the Bin's last step), PriorityChip, Conveyor; useTriage.ts has the hooks and `goToCard`;
              client page cards sit in `#card-<key>` wrappers so Go can scroll to them)
              applicants/ClientTop.tsx (the top of a client's page: name, the next thing in its box, one filled button, and More: edit, share, ice, reject,
              colour, arrange, delete; whatever is picked opens in the box, on ice and lost are said there too)
              dashboard/ (Home: the one thing first, Needs you now, four figures, More on Home ?more=1; Weekly numbers) bin/ (`FirstInBin`, who has waited
              longest, in its box, then `BinRow` lines; Paste a screenshot at the top, Add something lower down) pipeline/ (PipelinePage.tsx: the buckets
              first, then the search, stages, filters and Tools both views share; Classic.tsx, the list as it was; Duplicates, Emails to fix, Housing officers and the outreach paste box open from its Tools menu, one at a time;
              Awaiting reply is one line that opens, under the buckets) calls/ properties/ (PropertyCard.tsx: a home as a row with room for a photo
              (homePhoto.ts, only from Keel's own storage, blurred while it loads), Share, and the rest under More) map/ (Leaflet, lazy-loaded;
              December 2026 rework for touch: pins from mapPins.ts, tapping a pin or council opens a card over the map
              (PlaceSheet: address, type, rent, LHA, provider, Directions, Open the home; CouncilSheet); in Map view on Properties
              the map sits right under the search box and fills the screen (`--map-h`), and status, type, borough, LHA, provider,
              Homes for one client (only what suits them) and Housing officers are behind Filters, the other cards under the map; Full screen (hides the top bar) and Near me (geolocation, kept
              on the device), 44px controls, no tooltips on touch; on touch screens a double tap zooms in (`doubleTapZoom` in
              PropertyMap.tsx: Leaflet's own wants both taps within 0.2 seconds and iPhones send no double click)) progress/ requests/ (request sheet, Awaiting providers) money/ (the Finances page at /finances: opens on the first task in its box, Then these, four figures, Who owes what; At a glance (Charts.tsx), Potential, Paid, Placements
              and Calendar in its menu, ?view=; invoice page at /finances/invoice/:id;
              client card, Home summary)
  types/      extraction.ts (shared contract, imported by netlify functions; also EXTRACTION_SCHEMA for Claude's
              structured output and cleanExtraction(), run on every answer by the function and again by the Bin)
netlify/functions/ intake.ts (website form to the Bin; the same words within a day are filed once; organisations and landlords filed as
              such), invite.ts (the owner makes an invite link in Settings, Team and sends it by hand; the link lands on
              `/#join=...`; Supabase sends no email), read-screenshot.ts (Claude reads a Bin screenshot; checks the
              caller is signed in and on the team (`caller` in lib/push.ts), answers 501 until ANTHROPIC_API_KEY is set), lib/prompt.ts (what Claude is told),
              outreach-lost.ts (08:40 UTC daily: outreach with no reply to Lost, off until Team settings sets the days),
              machine-tick.ts (every 15 minutes: loads settings, the LHA rates and postcode corrections like the app, triages
              every client still being housed, keeps it in client_triage (0045), puts "Triaged on arrival" or "Turned hot"
              on the timeline (activity kind "triage", not on the first tick), logs the tick in machine_ticks (60 days);
              push-send.ts and the bell say a client who turned hot once, as notice kind 'hot').
              Type-checked strictly by `tsconfig.functions.json` as part of `npm run build`.
supabase/migrations/
supabase/checks/live-vs-repo.sql  (read-only: which migrations the live database has had, and tables no migration made)
```

## Conventions

- TypeScript strict; no `any` in `matching.ts` or the extraction contract.
- Share extraction types via `src/types/extraction.ts`, imported by the Netlify function.
- British English in all UI copy; no em dashes in user-facing text.
- Every DB write that changes state creates an `activities` row.
- Commit per phase with `phase-N:` prefix; work since the phases finished reads `Area: what changed`.
- Styling: Tailwind utilities + CSS custom-property tokens from `src/styles/tokens.css`. No component libraries.
  THE PEN LOOK (1 January 2027, his design brief "give it its own look and make each page say one thing first"; he chose the pen
  version). White paper, navy in the dark, and a four-colour pen. Every colour is named by its job in `tokens.css`, light and dark in
  that one file (`npx tsx scripts/test-inks.ts --table` prints the names, colours and contrast scores; words need 4.5 to 1):
  - `--action` blue: only what you can press (and `--new`, a new client). `--good` green: going well, a viewing booked, paid. `--late`
    red: late or cooled off, always with words that say so. `--danger` red: Delete, always with the bin icon and the word Delete.
    `--text` black (white in the dark) and `--quiet`: words. `--picked` with a `--text` edge: the filter or tab chosen. `--chart-*` slate.
    Gold is in the logo only. Never tell things apart by colour alone. Before you use a colour, ask what it is for and use that name.
  - One thing first. Each page opens on the next thing to do, in `DoFirst` (ui/DoFirst.tsx, a blue pen box, what is late ringed in red),
    with the page's ONE filled button (`MAIN_BUTTON`). Every other button is outlined, or blue words (`WORD_LINK`) down a list. Save buttons
    inside forms and lists are outlined, Cancel is words. `nextThing.ts` puts the next step in words.
  - What opens and what does not: a blue chevron opens something here, a blue arrow (`FigureLink`, rows) goes to another page, a plain number
    is only a number. Everything you can do to a client or a home that is not the main thing is under More (`MenuButton`, `Beside`), Delete last.
  - One "?" a page (`PageHeader`, helpHere.ts): `<Help topic=... />` draws nothing, it adds its words to the page's own "?". The tip, one short
    sentence (`TIPS` in guide.ts), opens there too. No icon by a title: every title starts on the same line.
  - Lists, not boxes: `Ruled` is a heading over a pen line with rows under it. A fold card must sit in a `Ruled` or its title is indented.
    An editor opens with a 2px line down its side, never a grey panel. Tabs are words (`Tabs`, pen line under the one chosen), a choice in a
    sentence is `WordSelect`.
  - Pen shading (lib/pen.ts, ui/Pen.tsx) in four places only: the Pipeline's buckets (`Tubs`), the sign-in pages, the loading screen and
    empty pages (`Empty boat`). It draws once, then stops, and is still with Reduce motion. Lists, forms and client pages stay clean.
    Since his pen and flow brief (1 January 2027) the pen also draws in two more places and no others: the lines between the tabs, and
    the six moments of moments.ts (`Drawing`: on a pop-up, over the screen for Money in, the boat on the empty Do today bucket).
  - Warnings are words: `.keel-late` (red), `.keel-due` (black, bold), `.keel-note` (a sentence with a line down the margin), `.keel-flag` (a
    small tag), `.keel-mark`. `CountBadge` is a quiet number, red when late. `NewBadge` is the other one: a red circle with a white number
    (`--badge`), only on a tab and on Finances in More, and only for what is new since it was last opened. Never use it for late, or anywhere else.
  - Facts on a line are joined with commas and full stops (`asSentences`), never dots. "None" or words where there is no figure.
  - The plainer names he asked for are in lib/names.ts: `ALL_IN` "If it all comes in" (was Ghost total), `CLOSE_TO_A_HOME` "Close to a home"
    (was In play), `IS_KEEL_WORKING` "Is Keel working?" (was Keel itself). Change one there and it changes everywhere.
  - The top bar (`.keel-bar`) and the phone's bar (`.keel-dock`) are paper with a pen line; the strip under an iPhone's clock is navy (`--strip`).
    The logo is src/assets/brand (-white.webp in the dark), the app icon the house on a boat (public/, favicon.svg). Bump `?v=` on the icon
    links and `CACHE` in sw.js when they change. A shared link shows only "Keel CRM" and the icon.
  Still standing from his look brief (31 December 2026, scripts/test-look.ts fails when any comes back; an exception goes on its list there):
  - Solid surfaces: no blur, haze, grain or see-through; a flat page, no glow. `.keel-float` is for pop-ups, sheets and toasts. No cream, no
    pale yellow. No sparkles: what the computer read says so ("Read from their notes, please check"). Nothing pulses, flashes or loops: the lines, the drawings and a badge's pop each play once and stop.
  - One typeface for the page and one for headings; `tabular-nums` where figures sit in a column. Sentence case; capitals only where right.
  - One box deep. Tags only for what decides something: tier, stage, urgent, needs info, new, on ice (`pilled`, `inWords` in Classic.tsx).
  - Plain words: no full stop on a heading or button, no slogans, no cheer. An empty page says what is empty and what to press next.
  - A thumb gets 44px: on touch screens a smaller button is given room round it (the `::after` rule in index.css, base layer), so space
    small links apart; a row's `truncate` link clips it and needs its own padding.
  - Nothing jumps while a page loads: pictures have a fixed space (Bin screenshots 340px, a home's photo HomePhoto.tsx).
  The invoice, emails (mailerFormat.ts) and the logo keep their own look.
  Square corners (31 December 2026, his words: "I don't like rounded boxes"): one corner everywhere, 2px, set by the `--radius-*` values in
  `@theme` (index.css). Never a corner of your own (`rounded-[8px]`, `border-radius: 8px`, `rx={6}`), never `rounded-full` on a tag,
  badge, bar or button: only what is really a circle is round (the red `NewBadge`, initials, status dots, radio buttons, map pins, the bubble map).
  scripts/test-square.ts checks every file; add a real circle there. scripts/test-pen.ts checks the pen rules.
- Rules that change behaviour (tiers, urgency, premium rent, call follow-ups) live in Settings (`lib/settings.ts`), not constants.
  Tiers are data (`tierLogic`: any number of tiers, conditions on client answers); never assume 3 tiers, use `tierNumbers()`/`tierLabel()`.
  The database works tiers out too (0029, `keel_tier_for`, `keel_canonical_borough`): a change to tiering.ts FIELDS or
  london.ts BOROUGH_KEYS needs the same change in a new migration; `scripts/test-tier-sql.ts` checks the two agree.
  Only the owner (`profiles.role`, migration 0007) can change team settings; RLS enforces it.
  Team settings are shared (key `app`); personal ones (`PERSONAL_KEYS`) are per person (key `user:<id>`).
- What's new (`WHATS_NEW`) never says "incentive": it can be shown to anyone.
- Two or more people use Keel: show who did things (`calls.created_by`, `activities.actor`, `usePeople().whoOf`),
  and give new features a `<Help topic=... />` with its words in `lib/help.ts`.
- Buttons say what they do ("Confirm and update [client]", not "Submit"). Sentence case everywhere.
- No real people's names in code, examples or placeholders (December 2026, Ridwan's ask): sample text uses
  placeholders such as [Client], [Provider], [Your name], First Last, and previews fall back to them.
- Stage moves are monotonic by default; regressions need an explicit user toggle.

## House rules Ridwan has set (keep to these)

- Keel works in London and the home counties only; area lists show those first, the rest of England behind one option.
- Matching: anything over £1,300 pcm is always offered to clients on PIP or in full-time work (`premiumRent`). Clients on
  UC alone (no PIP or LCWRA, not working) are never matched above their own LHA where the property is, plus any top-up
  they said they can pay, even with Show over LHA (`ucOnlyCapFollowsLha`, the standard since the refinement spec, done in
  matchRules); `ucOnlyRentCap` (£1,100) is used only where a property's LHA area is not known, or everywhere with the
  switch off. Whatever budget they gave.
  Capped clients (1 January 2027, his words: "why is a capped client (capped at 1100) being offered a 1.4k unit ??"): never offered
  more than `cappedRent`, however high the LHA is there. A dearer home is a back-up with its reason, never a fit with a note on it.
  Two or more adults moving in are never offered a studio or a room, whatever they asked for (`one_room` in matchRules).
  Family homes (December 2026, Ridwan's ask: "a mess of clients that don't qualify"): a family is paid for the bedrooms
  their household needs, not only what they asked; a home with 2 bedrooms or more never goes to a client whose household
  is not recorded; only clients it fits within their LHA are recommended (scripts/test-family-matching.ts).
  Studios (HMO studios too: "HMO" alone never makes a studio shared) and en-suite rooms count as 1 bed for LHA; only HMO
  rooms and plain rooms use the shared rate. "Central" means the zone 1 districts (`CENTRAL_DISTRICTS`).
  "Self-contained only" (the client's Shared accommodation switch, stored as those words in their must-haves; the same
  wish in their own words counts) is never matched to anything shared: rooms, en-suite rooms and studios, HMO rooms, house
  shares, or notes saying shared kitchen or bathroom (`selfContainedFrom`, `withSelfContained`, `shared` in propertyMatch.ts).
  No "shared" notes on properties (Ridwan's call): no shared-rate line on cards or in emails, no "Suits not set" amber,
  and a guessed kind of place is never printed (only one set by hand shows, on the card and in Mailer wording), with one
  exception Ridwan's own mailer makes: an en-suite studio or room prints "(shared kitchen)" in Mailer emails.
- Every properties email uses the one layout in mailerFormat.ts (December 2026, his keel-mailer skill): never a numbered or
  nested list, never "LHA: the 1 bed rate in ..." sentences.
- Matching rules (Step 6, matchRules.ts) decide what anyone is offered: within the LHA the client is paid there (wins
  over the premium rule), in an LHA area they want, a kind of place that suits them; out-of-London never to a London
  officer's client by default. What the rules hold back waits in Back-up homes or clients under each list (personal settings
  Show over LHA and Show outside London start those two let go). Needed for matching (Profile): postcode area, age band, who is
  moving in, UC, benefit cap, PIP or LCWRA (`matchingGaps`).
- Properties are ready to send by default: the suppliers see to their safety checks. Missing papers or photos never hold
  one back (recorded ones that have lapsed show amber); only Ridwan's Mark not ready (0025, with a reason, logged) does:
  a banner across the card, a red "Not ready to send" on every match, never in a client's best 3 or any WhatsApp send.
  Do not make papers or photos block again unless he says. Over LHA (£1 or more, `overLha`) is a back-up for clients
  (or shown in red with Show over LHA on Properties), but Ridwan can send it from the Mailer: it shows red and the message says how far over.
- PIP exempts a client from every cap and the shared rate, whatever else is recorded (`benefitCapOf`, `sharedRateExempt`
  in search.ts, the one rule everywhere): no benefit cap, no UC-only limit, the 1 bed rate at any age (age not needed).
  LCWRA lifts the benefit cap and the UC-only limit, not the shared rate. PIP clients are still held to LHA (Step 6).
- Shared rate exemption (0039, refinement 1): `applicants.sar_exempt` and `sar_exempt_reason` (hostel 3 months+, care
  leaver under 25, domestic abuse, MAPPA, PIP, other), set on Client details; exempt is paid the 1 bed rate (`rateOf`).
  Keel suggests it (hostel, or notes naming an exemption, `sarSuggestion`) and never sets it by itself; marked not exempt,
  notes never override it.
- No matching rule is a deal breaker (26 December 2026, his ask: "let me remove them if I need to to see back up options"): what fits is the
  list and is all Keel recommends; everything else waits in Back-up homes with its reasons, one tap each to let go. Studios and 1 beds both go to
  anyone paid the 1 bed rate who asked for a 1 bed, 1 beds first. Keel never says a home was sent unless it was.
- Nobody sees nothing without being told why (25 December 2026, Ridwan: "nothing is recommended ... it's costing me sign ups").
  Missing facts about a home (its floor) are a check to make, never a reason to hide it: hardly any are recorded. A budget
  over the LHA counts as what they can add for PIP, LCWRA or work (`budgetOverLha`, Team settings, on as standard; a recorded
  top-up wins; never on UC alone). The council box is read for every place in it (`placesInCouncilBox` in london.ts), as the
  website form fills it with lists; one council on its own stays their council. A home with no size recorded is only ever
  Possible to someone who asked for a size.
- Clients in temporary accommodation or homeless tonight (`outOfArea` in propertyMatch.ts) see places outside their
  areas, marked "(shown as they are ...)", unless they said only there. Every client's list is affordable first
  (`placeOrder`'s first key), then the matching brief's order.
- Short lists, not endless ones: each property shows only its best few clients (`bestFew`), one line each. No kanban.
- Nothing scrolls sideways, on a phone especially.
- Keel should feel alive but quiet: things rise into place, buttons give and spin while busy, toasts slide in, a tapped tab draws
  the next page out and good news gets a pen drawing, once; nothing flashes or loops. It must never slow him down: a tap always goes
  through, a new tap drops what is playing, and each person can have less (My settings, Pen and movement). Notifications (the bell, pop-ups, push) are worked out from the
  data by notifications.ts, never typed in, and carry first names only. New features get a What's new entry, and a page's
  first-time tip if it needs one; empty pages say what to do next.
- Cards fold away: `<Card fold="page.name">` (startsFolded for Settings, which reads as a list of sections) folds from its
  CardHeader, remembered per device (collapse.ts); a link to a Settings card (#targets) opens it. A folded card opens from
  anywhere on its header row (its buttons and links still work), and an open one carries `data-open`. Every Home card starts
  folded (Ridwan's call, December 2026; fold names `home.v2.*`) with a CardHeader `badge`: how many things inside want
  someone, a quiet number, red when late or urgent, hidden at 0; give a new Home card both, and a `sub` that says what is inside. Home:
  the one thing to do, Needs you now, four figures; From Keel (getting started, What's new), Money and targets and Your clients wait
  behind More on Home (/?more=1), which says when a payment is late (`Section` in DashboardPage.tsx), an empty section hidden.
  Homes fold too (Cards: Open or Folded in the Properties filters, remembered), the Mailer folds a long officer list to a line. The Pipeline and Properties each have one search bar with a Filters
  button (a count of filters in use; the rest in a panel with Clear and Done), and the Pipeline has its stages as
  buttons with counts. Properties always opens on the list, with search, Filters and a Map button and nothing else
  (the map is not fetched until it is tapped): status, a Type row (pick one or more, Any type clears, counts within the
  status shown), order and cards are inside Filters, what is on shows as chips that take it off, pasting stays a button and
  the rest is under Tools, and its two check cards are one line (ThingsToCheck.tsx) that opens.
- Properties go to clients, and requests go to providers, as WhatsApp links (wa.me) the person sends by hand; every
  send is logged. Providers are greeted "Salam {name}". The same goes for the other shares (shareWhatsApp.ts): matches
  to a client's referring officer, Mailer alerts and digests on WhatsApp (recorded like an email), a housed client asked
  to recommend Keel, and a client to a property's provider (first name, household, benefits only, once they agreed).
- The page for fees, incentives, potential income and invoices is called "Finances" (Ridwan renamed it from "Receivables",
  which had replaced "Money"); /receivables and /money still land there. Never call it "Money".
- Invoices to providers or landlords name the client by first name only; a council incentive claim carries the full name.
- Outlook (each person's own work Outlook, connected under My settings): Send from Outlook always asks before sending and
  records the send like the email link; only officer and council emails are ever read in, nothing else from the mailbox
  is kept; officers added from Outlook (or pasted on Councils, unless ticked as having asked, with how) are not opted in,
  so `mailingList` never emails them in bulk until they opt in or refer a client. Claude never signs in to anyone's
  Microsoft account.
- Two people use Keel: Ridwan (owner) and a co-worker. Ridwan invites people from Settings, Team (a link he sends
  himself); an account made any other way opens nothing until he lets it in there. Claude never creates accounts, makes
  invite links or enters passwords.
- New people see no clients and no figures (25 December 2026, Ridwan's ask): everyone invited or let in starts on "Homes only"
  (`limited`, 0050), and only he opens more, in Settings, Team. They get features/auth/HomesOnly.tsx (App.tsx `Inside`) instead
  of Shell, reading `keel_homes()` alone; every table refuses them. Never make another level the start, never give that page
  client counts, supplier, notes, LHA or money, and give anything new for them its own safe function, never a table.
- Access (24 December 2026, from an outside evaluation he asked to be built): owner, member (sees and changes), viewer (sees only) or limited (homes only),
  kept in `team_members`. Opening a client, changing, deleting, sharing and exporting are logged; only the owner reads
  the log. Never put a client's answers in the log or in a function's logs.
- A page that needs a new outside address (map, font, script, API) must have it added to the Content-Security-Policy in
  netlify.toml, or the browser refuses it; changing the theme script in index.html changes its fingerprint there
  (scripts/test-security.ts checks both). Check with a production build served with those headers, not the dev server.
- Pop-ups: at most 2 at a time, gone after 5 seconds, held while the mouse is on them; toasts at most 3. Outlook prompts
  show only where Outlook is being used, and a failed read says so (`useOutlookState`), never a green tick.
- Chances and money on a match say what the money is ("with incentive" or "fee only", `brings` in prospects.ts).
- Contacts was removed on request; do not bring it back unasked. Housing officers live on each client (officer_*) and,
  since Step 3, on the officer list (`officers`, the Councils page). The Pipeline's Housing officers box gathers them
  from clients, and its copies go through `mailingList` like every other officer export.
- Switching a provider off withdraws its available properties (under offer and let stay); switching it back on brings back
  only those (`provider_off` / `provider_on` property activities, `withdrawnBySwitchOff` in requests.ts). Lists pasted
  while it is off come in withdrawn.
- "Active" means still being housed (lead, referred, viewing, offer: `isActive`); moved-in clients are housed (`isHoused`).
  Leads and referrals with nothing for `coldAfterDays` (no live property, no next step booked) have gone cold: Home offers
  one tap to move them to Lost, and they are left out of "Needs a push". Home counts properties with a strong match.
- Clients who got in touch in the last 7 days carry a New badge (`isFresh`).
- On ice (0017: `iced_at`, `iced_until`, `iced_reason`; `isIced` in search.ts): a paused client is not matched, never stuck
  or cold, has no next step due, and is out of the Pipeline's active list (Progress: On ice). On the return date they come
  back by themselves with "Back from ice: check in" as their next step.
- Home shows targets (Team settings): the week as its own card of progress bars, the month and year in a card that starts
  folded. Bars show an even-pace marker and say On track or Behind pace in words, not colour alone.
- A client is dated (`created_at`) from when they got in touch (their Bin item arriving), never from when it was confirmed.
- Every card on a client's page (Triage, Profile, Notes and contact, Progress, Finances, Suitable properties, Client details,
  Next step, Timeline) starts folded (Ridwan's call, December 2026; `clientFold` in clientLayout.ts, names `client.v2.*`)
  with a `badge` like Home's (to ask or check, a message waiting for a reply, owed on Progress, late money, best few
  not sent, next step due); the summary stays in the header and opening one is remembered per device, for every client. Each person arranges the
  cards' order (Arrange, saved as their own setting). The call log is gone from the client page: notes cover calls. Share (under More) sends their details to a landlord or agent
  on WhatsApp, by email or copied, only once they agreed; it is logged (activity kind "shared"), not counted as contact.
- Notes: each client page has Notes and contact (how you were in touch, what was said, who, when); the Pipeline shows
  last contact per client and sorts by Recently contacted.
- Colours (December 2026): each person gives their own clients colours of their choosing on the Pipeline (personal, never
  shared, no migration), names them, and filters by them; a strip down the right of a row says how hot the referral is, or how new (Shade).
- Stars: each person stars their own clients (personal setting `starredClients`, saved by `useStarClient`, no migration);
  starred ones sit at the top of their Pipeline under a Starred label (`starredFirst`), `?starred=1` shows only them, and
  the star is by the name on the Pipeline row and the client page (features/pipeline/Star.tsx). Each row and the client
  page say when the referral was received (`receivedAt`: nominated_at, else created_at; `receivedWords`), and the
  Pipeline sorts by Recently received. Rows carry no delete button (delete is on the client page).
- Calls are kept quiet on request: not in the top bar, not on Home, not on the client page (the /calls page still exists
  but nothing links to it); log a call as a note. Home shows next steps due instead. Do not make calls prominent again unasked.
- Finances (December 2026 rework, after Ridwan called it "utter shit") leads with the first task in its box and the rest beside it, then four figures: Owed now, Coming, Came in
  this month (with what Keel keeps after a partner's share, `keelMoney` in financesToDo.ts) and If it all comes in (the old ghost
  total, `ghostTotal`). The tasks (`financeTasks`: late money longest late first, invoices to raise, claims, first rents to
  check, sign-ups from the last 60 days; older ones one line) come before Who owes what; the rest is in its menu. Each row leads with its one next step
  (`moneyStep` in money.ts: Mark signed up, Raise invoice, Mark claim submitted, Chase, First rent paid), then Mark paid,
  the invoice and the pencil; a split incentive says "Keel keeps £2,200 (44%), SLE £2,800" (`keelPartOf` from its
  placement's `keel_share_pct` and `fee_splits`; letting fees are all Keel's; an incentive the partner invoices never asks
  Keel to raise one). Offers waiting for sign up sit under Potential, not Owed. The ghost total is everything owed plus a
  fee for every client with a viewing booked or further (viewing, viewed, offered, accepted; `ghostTotal` and `potentials`
  in money.ts). Properties only sent or "interested" never count. Several clients booked to view one property each count;
  each client counts once (they move in once).
- Clients referred directly by a housing officer (`fromHousingOfficer`: officer details on the client) often come with a council
  incentive attached: it is owed from sign up with nothing to claim (status Due, `officerIncentiveDue` in Team settings, on sign up
  as standard; `cameWithReferral`). Other incentives are claimed (To claim, then Claim submitted) and fall due on `incentiveDue`.
  Not every officer client has one, so it is not added by itself: once placed, their Finances card asks for it.
- Nothing is owed before the client signs up. A fee or incentive with no sign-up date (added at the offer stage), or one
  still to come, waits as "Waiting for sign up" (`awaitingSignUp`): not in Owed totals, never overdue, not in targets, counted
  under Potential and with the offers in the ghost total. Moving the client in on Progress dates it from the move-in day
  (`signingUpWith`, `signUpPatch`); so does the Signed up button on the row.

## Update brief (October 2026): ground rules and decisions

Ridwan's brief "make Keel stop bad matches and bad emails before they happen", worked step by step in this order: diff live
vs repo (done: live has had 0001 to 0017), LHA table (Step 1, done: 0018), property fields (Step 2, done: 0019), officers send status (Step 3, done: 0020) plus `council_schemes`, placements and
incentives (Step 4, done: 0021), viewings (Step 5, done: 0022), matching (Step 6, done: 0023), the Mailer with its "sendable" view (Step 7, done: 0024), KPI dashboard (Step 8, done: Weekly numbers). All steps done. After each step: run it, test it, say what changed in 3 lines.
- Do not ask Ridwan to run pending migrations until he says; `supabase/checks/live-vs-repo.sql` lists what is pending.
  Live has had every migration up to 0038 (Ridwan ran 0028 to 0038 on 29 October 2026 and checked them with
  live-vs-repo.sql), and the one-off Fill in from their notes has been run. Since 13 December 2026 Claude has the Supabase
  connection (project "Keel CRM") and Ridwan asked for changes to be made there directly: 0039 to 0045 were applied by
  Claude that day, each file also kept in the repo; Team settings got invoice prefix KL-INV- from 105, the suggested
  tiers (re-tiered, each change on the timeline) and AmPm's Rent follows the LHA (max £1,070), with backups in
  keel_backup (settings_before_2026_12_13, providers_before_2026_12_13). Still one migration file per change, applied
  after it passes check-migrations. 0046 was applied the same way on 22 December 2026, and 0047 to 0049
  on 24 December, 0050 on 25 December. Live also has `website_available_homes()`, a function made outside this repo for
  keellettings.com (safe property columns only, callable signed-out), and the triggers `keel_free_property` and `keel_close_expected_incentive`, also made outside
  this repo: leave them alone.
  Live also has tables from HELM (the old name and version of Keel CRM): `leads`, `officers` (108 rows: temp, score,
  last_contact_at, prefers_sms...), `activity_log`, `notifications`, `eod_reports`, all RLS on, unused by this app.
  Officer send status (Step 3) is on `officers`; a client arriving from the Bin with their officer's email stamps
  last_nominated_client_at (or adds the officer: sending a client counts as opting in).
- One migration per step, with a rollback note at the top. Back up any existing table a migration changes into a separate
  `keel_backup` schema first (never into `public`, which the API serves). Never delete or rename columns; add new ones.
  Keep RLS; new tables get RLS on, signed-in only. Nothing is ever exposed publicly.
- Never type in or invent LHA figures: they come from the gov.uk CSV (or one Ridwan supplies), with source and start date.
- keellettings.com and the Keel Mailer (a separate browser tool) are not in this repo: do not touch them. Officer emails
  are now sent from Keel's own Mailer page; the old tool only gets a clean list to paste into its Restore box.
- Decided for matching (Step 6): the LHA rule wins for everyone (over-LHA hidden unless the warning switch is on), the
  £1,100 UC-only cap stays (superseded 21 Nov 2026: it follows each client's LHA, see House rules). Out-of-London stock is
  never offered to London officers by default (marked when sent).
- Money is in council incentives (£1,500 to £8,000), not fees: show expected Keel income per match, incentive-bearing first.
  Placements read amounts from `receivables` (never typed twice) and use `provider_id` for the partner.
- Focus boroughs: Harrow, Hounslow, Hillingdon, Croydon, Haringey, Islington (wish-list Sutton, Kingston).
- Response discipline (Step 5, 0022): an officer's nomination gets a first reply within 4 working hours (Mon to Fri, 9 to
  5:30, Team settings `responses`), a viewing's outcome goes back to the officer the same day. Once a viewing's time has
  passed, Progress asks how it went instead of offering the next step. Updates about an officer's own client still go to
  one who opted out of property emails; never to one who left or bounced (their mailbox, else nothing). Nominations and
  viewings older than `watchDays` (14) are not chased, and an old nomination is never stamped "replied" with today's time.

## Refinement spec (21 November 2026): what was decided

Ridwan's audit after a placement in November 2026, seven items, done in order (0039 to 0043, applied to live on 13 Dec 2026):
1. Shared rate exemption (0039). 2. Out of borough for temporary accommodation, affordability first. 3. Rents follow the
LHA (provider rule); 0040 seeds every London and home counties postcode district's estimated BRMA into postcode_brma
(manual_override false, so corrections win; `useLhaDatabase` only takes manual rows as corrections); LHA rates that look
rounded to whole pounds are flagged on Team settings (`lhaLooksRounded`): never type rates in, Ridwan reloads the gov.uk
file. 4. Tiers: conditions officerReferral, incentive (their council's scheme pays one, `setIncentiveCouncils`),
sarExempt, ageBand, mirrored in SQL by 0041 (which re-tiers when council_schemes change); `SUGGESTED_TIER_LOGIC` behind
Use the suggested tiers. 5. Finances: Invoiced (0042), invoice numbers, the sign-up step. 6. Targets that agree, focus
boroughs from stock, UC-only limit by LHA, not-ready banner, placeholders either spelling. 7. Outreach (0043).

## Env vars

| Var | Where |
|---|---|
| `VITE_SUPABASE_URL` | client (.env.local + Netlify) |
| `VITE_SUPABASE_ANON_KEY` | client (.env.local + Netlify) |
| `SUPABASE_SERVICE_ROLE_KEY` | Netlify function env ONLY |
| `ANTHROPIC_API_KEY` | Netlify function env ONLY; turns on Claude reading Bin screenshots (off without it) |
| `INTAKE_SECRET` | Netlify function env ONLY; the key the website's form sends to /api/intake |
| `OWNER_EMAIL` | Netlify function env |

Never commit `.env.local`. Never expose the service role key or Anthropic key to the client.

## Commands

- `npm run dev` — local dev server
- `npx tsc -b --noEmit` — type-check alone (plain `tsc -p .` checks nothing here)
- `npm run build` — type-check + production build (must pass before any commit)
- `npx tsx scripts/test-<name>.ts` — checks for the pure logic in `src/lib` (one script per area; run them all before a commit)

## Shipping

- The local branch is `master`; GitHub's is `main`. Ship with `git push origin HEAD:main`, which deploys keelcrm.netlify.app by itself.
- Ridwan is not a developer: say what changed in plain words, and give any step he must do himself as numbered clicks.

## Database changes

- One new file per change in `supabase/migrations/` (next number up). Never edit an old one. Make it safe to run twice
  (`if not exists`, `on conflict do nothing`).
- Ridwan runs each file by hand in the Supabase SQL Editor, so the app may be ahead of the database. Every feature must
  keep working before its migration has been run: hooks return a `ready` flag (`missingTable()` / `isMissingColumn()` in
  `lib/hooks.ts`) and the page shows a note naming the file to run.
- Run order matters: 0009 (deals) before 0010 (providers, requests), then 0011 (sharing default), then 0012 (receivables),
  then 0013 (finances: fees from the rent, first-rent dates, invoice numbers), then 0014 (merge duplicate clients),
  then 0015 (move-in checklist), then 0016 (dates clients confirmed from the Bin from when the Bin received them; the
  app already does this for new ones, and the review card's "First got in touch" date can change it), then 0017 (on ice),
  then 0018 (LHA rates and postcode areas with their source), then 0019 (property kind, suits, safety papers; backs up
  properties into keel_backup first), then 0020 (officer send status, officer_sends, council_schemes; backs up officers),
  then 0021 (placements on moved-in deals: who invoices, split in writing; backs up placements, makes one per moved-in deal),
  then 0022 (viewing outcome, reason lost, outcome sent to the officer on deals; nominated_at and officer_replied_at on
  applicants; backs up deals and applicants, fills nothing in), then 0023 (postcode_area, age_band, benefit_cap on
  applicants for matching; backs up applicants), then 0024 (photo_urls on properties, property_ids and subject on
  officer_sends, for the Mailer; backs up both), then 0025 (not_ready_at and not_ready_note on properties: ready by
  default; backs up properties), then 0026 (outlook_messages: each Outlook email Keel has filed, once; a new table only),
  then 0027 (push_subscriptions, push_keys, push_log for notifications on devices; new tables only),
  then 0028 to 0038, the matching brief, one per item: 0028 bedrooms_needed; 0029 tiers worked out by the database
  (keel_tier_for and a trigger on applicants, re-tier when the tier rules are saved, tier_locked left alone; works every
  tier out once, each change on the timeline; scripts/test-tier-sql.ts checks it against tiering.ts); 0030 max_top_up;
  0031 availability_confirmed_at; 0032 has_media, media_url; 0033 anchor, anchor_postcode, max_travel_mins; 0034
  female_only on clients and properties; 0035 landlord_criteria; 0036 bills_status; 0037 last_contact_at,
  last_inbound_at (filled once from the timeline and the Bin); 0038 move_by, wants_outdoor. Each backs up first.
  Then the refinement spec: 0039 sar_exempt, sar_exempt_reason; 0040 postcode_brma seeded with every district's estimated
  BRMA (data only); 0041 tier fields for officer referral, incentive, shared rate exemption, age band, and re-tiering when
  council schemes change; 0042 the Invoiced status on receivables (invoices raised while Due move to it once, on the
  timeline); 0043 last_outreach_at, outreach_status. Then 0044 (search paths fixed on four functions; merge_applicants,
  match_applicants and match_contacts signed-in only; data only) and 0045 (client_triage and machine_ticks for the
  machine; new tables only, RLS on, read by signed-in people, written by the server only). Then 0046 (council_emails: who, when and the
  subject of emails with councils for the map and Past mailers; a new table only, RLS on, signed-in only).
  Then 0051 to 0053 (applied by Claude 25 December 2026): 0051 merges undone for 30 days (`client_merges`), 0052
  `not_duplicates` for the whole team, 0053 `tasks`. 0054 (deals can be 'added', not sent yet; merge knows it comes before sent; applied by Claude 26 December 2026). 0055 (colour and office on providers; gives each provider a colour once; backs up providers; applied by Claude 28 December 2026). Before those, 0047 (team_members and the rule on every table that only the team may open it: restrictive `keel_guard_*` policies
  beside the old ones; `keel_door`, `keel_accounts`, `keel_set_access`), 0048 (audit_log, `keel_note`) and 0049
  (`keel_person_record`, `keel_erase_client`, owner only), then 0050 (the limited level, where
  everyone new starts: `keel_on_team`, `keel_homes`; it replaces 0047's `keel_allowed`, `keel_door` and `keel_set_access`, so never
  run 0047 again without 0050 after it). **A later migration that makes a table must end with
  `select keel_guard();`**, or anyone signed in could open it.
- Check every migration runs, twice, on a scratch Postgres before committing one:
  `npm i --no-save @electric-sql/pglite && node scripts/check-migrations.mjs` (it also tests the merge and invoice numbers).

## Checking the screen without signing in

Sign-in is invite-only and Claude must not enter passwords, so the real app cannot be opened in a preview. Use the harness:
it answers every Supabase request from sample rows in memory.

1. Copy `.harness/harness.html` to the repo root and `.harness/__harness.tsx` to `src/`. (Both are git-ignored. If
   `.harness/` is missing, it has to be rebuilt: an entry file that stubs `window.fetch` for the Supabase URL, stores a
   fake session with `access_token: 'harness'`, then renders `<App />`. No `.env.local` is needed: without one the
   app uses `placeholder.supabase.co`, which the stub answers.) Extra query options: `&missing=receivables` makes a
   table look missing, `&nocols=1` makes the 0013 and 0015 columns look missing, `&theme=dark`, `&out=1` signed out, `&door=code|setup|out` the other sign-in steps, `&view=1`
   look only, `&homes=1` homes only, `&slow=2500` slow data, `&outlook=0`.
2. Start the preview (`keel-v2` in `.claude/launch.json`) and open `http://localhost:5173/harness.html?path=/pipeline`
   (any route after `path=`). A plain reload loads the real app, so always go back through `harness.html`.
3. New table or column? Add sample rows to `db` in the harness copy, and save the improved copy back to `.harness/`.
4. Afterwards: remove the `sb-…-auth-token` entry from the preview's localStorage, stop the preview, and delete the two
   copies. `npm run build` type-checks everything in `src/`, so a left-over harness can fail the build.
5. Never commit the harness: its sample rows may look like real clients.

Check pages at phone width (375px) as well as desktop. Nothing may scroll sideways: below `lg` the page links (four and More) sit in
a dock at the foot of the screen (`Dock` in Shell.tsx; `--dock` is its height, for anything else fixed at the bottom), and the Pipeline is a row list, not a wide table. `&big=1` loads a busy account (about
255 clients, long names) for layout checks; Google Fonts cannot load here, so measure with local copies of the real fonts.

Phones (index.css): the page clips sideways overflow, never rubber-bands sideways, and every typing box is 16px on touch
screens (an iPhone zooms in on smaller ones and stays zoomed, which is what let the page be dragged out of shape).
The strip under an iPhone's clock (iOS 26, home-screen app): never put `viewport-fit=cover` back in index.html. With
it WebKit has no top inset, so it lays its frosted "scroll pocket" blur over the top of the page (a ghosty haze over the
bar and logo); without it the page sits below the clock and WebKit fills the strip with the sticky top bar's colour and
hides the blur (WKWebView `_computedObscuredInset`, `_shouldHideTopScrollPocket`). `html` is navy (`--bar`) for anything
that shows the page background there; the app's frame in App.tsx paints the light page (`--paper`). theme-color is
ignored by iOS 26. The bar's top padding is in index.css.
Page containers are `p-4 sm:p-6`; a fixed width (`w-[220px]`) needs `max-w-full` and a wrapping parent. Keel opens
full screen from the home screen (manifest `display: standalone`); icons are in `public/` (apple-touch-icon 180, 192,
512 and a maskable 512). In the home-screen app, sign in with a password: an email link opens in Safari instead.
`public/sw.js` (registered in `main.tsx`, production only) keeps `/assets/` on the device and fetches the page
network first (3 seconds, then the kept copy); it never touches Supabase, `/api`, other sites or the Outlook sign-in page (/outlook-redirect.html).
It also shows push notifications and opens Keel at the right page when one is tapped. Bump `CACHE` if its
rules change.

## Pitfalls

- Never stop the preview with `pkill -f vite` or `pgrep -f "vite --port" | xargs kill`: the pattern matches the shell running
  the command and kills it. Use `fuser -k 5173/tcp`.
- Never put code containing backslashes in a bash heredoc: `\n` turns into a line break and `\b` into a stray control
  byte. Use the Edit and Write tools, or write a script file and run it.
- Dates must read the same everywhere: use `shortDate` / `shortDay` / `longDay` / `weekdayName` / `fullDate` / `clockTime`
  in `lib/format.ts`, never `toLocaleDateString` (browsers disagree on "Sep" and "Sept").
- Messages to providers carry a client's first name, household and benefits only: never phone, surname or anything
  medical. Sending details needs `applicants.share_with_landlords`.
- Keel's public website must never mention council incentives. Tracking them inside the CRM is fine.
