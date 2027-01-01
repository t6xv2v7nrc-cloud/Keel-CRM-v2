// Words behind the small "?" help buttons. Kept in one place so the
// explanations stay consistent and are easy to update. Plain British English.

export interface HelpEntry { title: string; body: string[] }

export const HELP = {
  home: {
    title: 'Home',
    body: [
      'The team\'s day at a glance: active clients, available properties, what is owed and what it comes to if it all comes in, this week\'s viewings, next steps due, how clients split across tiers, the pipeline and the latest activity.',
      'The box at the top is the next thing to do. A blue arrow goes to another page; a blue chevron opens something here.',
      'Every card starts folded, so Home reads as a short list. The number by a card\'s title is how many things inside want someone, red when one is late or urgent. Tap the title to open it; Keel remembers which ones you keep open on this device.',
    ],
  },
  bin: {
    title: 'The Bin',
    body: [
      'Where everyone new comes in: screenshots, website enquiries and officers\' emails. Press Start on one and Keel takes you through three steps.',
      '1. Details. Keel fills in what it read. Tap the answers that are missing: who is moving in, where, age, Universal Credit, PIP or LCWRA, the benefit cap. An empty black box is still to ask, a green tick is answered. The count of homes that fit changes as you answer.',
      '2. Homes. The homes they qualify for, by the same rules as everywhere else in Keel, with the best few ticked. Or press Can\'t help them and pick why.',
      '3. Message. Keel writes it: the homes, that you are looking, or a kind no. Read it, change it, then send it on WhatsApp or by email, or copy it. If an officer sent them, the reply to the officer is there too. Every send is noted on their timeline.',
      'Close a card at any point and it stays where you left it. The bin button throws one away, and Put it back undoes that.',
      'To add something yourself: paste a screenshot anywhere with Ctrl+V, drop a picture on the page, or paste the words. On an iPhone: take the screenshot, tap it, tap Copy, then open Keel and tap Paste a screenshot. Nothing is saved until you save a card.',
      'A new client is dated from when they got in touch, not when you save them. Change it under the line that starts In touch.',
      'Save several at once files the new clients who have an age and a name without the steps. They then wait in the Pipeline for their homes.',
    ],
  },
  binChoice: {
    title: 'Who is it?',
    body: [
      'Add to: this is someone Keel already has. It shows why it thinks so, for example the same phone number.',
      'New client: starts a new record with these details.',
      'Just keep it as a note: saves the text without changing any client. Notes stay at the foot of the Bin, and can become a client later.',
    ],
  },
  binNotes: {
    title: 'Notes',
    body: [
      'Everything filed with Just log a note, newest first, with the full text that was pasted or read from the screenshot.',
      'Search finds a name, phone number or area in any note. Open a note to read it all.',
      'Make a client from it, or add it to one: sends the note back to the review list at the top of the Bin, where you can choose New client or Add to.',
    ],
  },
  buckets: {
    title: 'Buckets',
    body: [
      'Everyone still being housed is in one bucket, the first that fits: On ice, Do today, Close to a home, Cooled off, Missing info, then Ready to match. So the six add up to everyone active or on ice.',
      'Do today is anything late, a reply owed to an officer, or a next step due. Cooled off is nobody in touch for 30 days (Team settings can change it) and no next step booked.',
      'Quiet for 34 days means you have been in touch and it has gone quiet. No reply from us logged means Keel has nothing from you at all, though you may have spoken on WhatsApp.',
      'The fuller the drawing, the more people are in that bucket beside the others. Show as figures gives the same as a table, with how many of each tier.',
      'On the dots, one is one client. The number is their tier, a red ring means something is late, and a bigger one was sent by a housing officer. Group them by bucket, tier, council or LHA area. A client\'s LHA area is the first one they asked for, or their council\'s.',
      'Classic is the list as it was. Keel remembers which you like, and links to a filtered list still open Classic.',
    ],
  },
  warmUp: {
    title: 'Warm up',
    body: [
      'For clients who have cooled off: what still needs doing before you let them go. Keel ticks off what it already knows, writes the message, and you press send. It never sends by itself, and never to more than one person at a time.',
      'Each message is noted as a try. After 2 tries on different days and 3 days with no answer, you have done your part. Both numbers, and the words of the messages, are in Team settings.',
      'They leave Cooled off when they reply, when you note a chat, or when you book a next step. A try on its own does not move them.',
      'You can close someone at any time. If something is still to do, Keel shows it first and notes that they were closed early. It asks once more for anyone homeless tonight or in temporary accommodation.',
    ],
  },
  pipelineNumbers: {
    title: 'Numbers',
    body: [
      'Every chart follows the search and filters, and tapping a part shows those clients under it. Figures shows the same numbers as tables.',
      'Quiet is counted from the last time either of you was in touch. Never contacted means nothing from us is logged, even if you spoke on WhatsApp.',
      'In and out: came in by the day they got in touch, housed by the day they moved in, closed by the day they were moved to Lost. A striped block is 15 or more within minutes of each other, such as a pasted list or a tidy-up, so it does not look like a busy week.',
      'Warm-ups: tried is everyone sent a warm-up. Replied and closed count what happened since their first one, so someone can be in both.',
    ],
  },
  pipeline: {
    title: 'Pipeline',
    body: [
      'Every client in one list. Search by name, phone, area or anything in their notes. Put words in quotes to match a phrase, like "north finchley".',
      'Filters add up: UC plus Tier 1 plus "Due a call now" shows only clients who are all three. Assigned lets you see just your own clients.',
      'Click a column heading to sort. Your search is kept in the web address, so you can bookmark it or send it to each other.',
      'Star a client (the star by their name, here or on their page) to pin them to the top of your Pipeline. Stars are your own: your co-worker keeps theirs. Tap "starred" above the list to see only them.',
      'Each client shows when their referral or enquiry was received: the officer\'s nomination if it was dated, else when they got in touch. Sort by Recently received for the newest first.',
    ],
  },
  financeCharts: {
    title: 'At a glance',
    body: [
      'Pictures of Keel\'s money, in Keel\'s part: what Keel keeps after a partner\'s share (one with no share recorded counts whole, as in the figures at the top).',
      'By month: green is what came in, by the month it was paid; red is money that fell due that month and is late; blue grey is due and not late yet. Tap a month for its figures.',
      'From a viewing to money in: fees for clients at a viewing, on an offer (and offers waiting for sign up), owed now, and what came in since 6 April. Who owes Keel: what each payer owes in full, red for the late part. Who gets what: everything signed up since 6 April, split between Keel and its partners; Split not recorded is money whose share is not on its placement yet.',
      'Figures shows every chart as a table.',
    ],
  },
  pipelineColours: {
    title: 'Colours and shading',
    body: [
      'Tap a client\'s initials to give them a colour of your choosing (blue, sky, teal, green, gold, orange, red, pink or purple), or pick your own colour. Say what each colour means to you in the same box (Gold could be "Ready to sign"). Only you see your colours; your co-worker keeps their own.',
      'The colours you use sit above the list with how many clients have each. Tap one to see only those clients, and again to see everyone.',
      'Shade (next to Sort by) puts a strip down the right of each row. How hot: the darker the strip, the hotter they are. How new: dark for referrals from the last few days, paler over a month, and grey once old. It is your own choice, and No shading turns it off.',
    ],
  },
  pipelineCalls: {
    title: 'Next step column',
    body: ['When the client\'s next step is due, and when they were last contacted and how (a note, a call or a property sent on WhatsApp). Sort by Recently contacted to see who you have been in touch with lately, or filter Next step by Never contacted.'],
  },
  tiers: {
    title: 'Tiers',
    body: [
      'Tier 1 is the highest priority. Tiers are worked out from each client\'s answers using the tier logic in Team settings, which only the owner can change.',
      'Tiers are checked from the top: a client gets the first tier whose conditions they meet, and the last tier is everyone else. Tiers can be added, renamed, reordered or removed, and each can test any answer (household, benefits, work, council, urgency, children, budget and more).',
      'A tier set by hand on a client is locked, so a change to the logic never moves that client.',
      'Conditions can also test: referred by a housing officer (officer details on the client, or they came from an officer), an incentive possible (their council\'s scheme pays one, from Councils), exempt from the shared rate (marked on Client details, or on PIP) and their age band (from the date of birth when there is one).',
      'Use the suggested tiers sets: Tier 1, an officer referral or an incentive possible; Tier 2, on UC (not a family) with PIP or LCWRA, 35 or over, or exempt from the shared rate; Tier 3, on UC and not a family (under 35, the shared rate); Tier 4, families; Tier 5, everyone else. Nothing is saved until you press Save.',
    ],
  },
  urgent: {
    title: 'Urgent',
    body: [
      'Clients whose situation is urgent get a dark Urgent tag, go to the top of lists and rank higher for properties.',
      'Which answers count as urgent (for example homeless tonight) is set in Team settings.',
    ],
  },
  calls: {
    title: 'Calls',
    body: [
      'The calls list: follow-ups due today or earlier, plus new clients nobody has called yet. It is out of the top bar; open it from Calls list on a client\'s Next step card.',
      'Logging a call records the outcome and books the next call, so the client leaves the list until then.',
      'Use Mine to see only clients assigned to you, or Unassigned to pick up new ones. Each call shows who made it.',
    ],
  },
  logCall: {
    title: 'Logging a call',
    body: [
      'Choose who called whom, tap the outcome, add a note and pick when to call again.',
      'The follow-up is suggested for you: after no answer and after a good call. Set your own gaps in My settings.',
      'The call goes on the client\'s timeline with your name, so your co-worker can see it.',
    ],
  },
  nextCall: {
    title: 'Next step',
    body: [
      'What to do next for this client and when: Call, Chase documents, Book a viewing. Leave it blank to mean a call.',
      'On the day, it appears in To do on Home for both of you, with the step written next to their name.',
      'Keel sets it for you as things move: logging a call sets the follow-up, booking a viewing sets the viewing day, an offer sets a chase two days later. It only replaces your own step if its date is sooner.',
    ],
  },
  assign: {
    title: 'Assigned to',
    body: [
      'Who is looking after this client. It does not hide the client from anyone.',
      'It lets each of you filter to your own clients with Mine on the Calls page and Assigned on the Pipeline.',
    ],
  },
  suitable: {
    title: 'Suitable properties',
    body: [
      'Available properties this client could suit, from your saved property lists. Only the best few show at first; Show all lists the rest.',
      'The rules come first. A property shows only when its rent is within the LHA the client is paid in that LHA area (under 35s the shared rate, couples, 35 plus and anyone exempt the 1 bed rate, families by bedrooms), it is in an LHA area they want, and its kind suits them (a shared kitchen or HMO room never goes to a couple or a family). A client sent by a London housing officer never sees anything outside Greater London.',
      'A family is paid for the bedrooms their household needs, not only the size they asked for: one for the parent or couple, one for each other adult, and the children two to a room at the least. A couple with three children who asked for a 2 bed is still paid the 3 bed rate, so a 2 bed up to that rate is offered, with "check they are happy to share". What they asked is believed within what their household can be paid for, up to 4 bedrooms. The Profile card says how it was worked out.',
      'A home with 2 bedrooms or more never goes to a client whose household is not recorded: fill in who is moving in on Client details and it comes back.',
      'Nothing is a deal breaker. Back-up homes, under the list, holds every other available home with what is in the way of each. Tap a rule to let it go (Over their LHA, Other areas, Too small and so on; the number is how many more homes it brings in), or Show all. Letting a rule go is for that client and that visit only. Back-ups are never counted as fits, never recommended and never in Send the best: send one yourself if you are happy with it. My settings can start with over LHA and outside London let go.',
      'Each property says in one line why it fits, and what Keel could expect: the provider\'s fee and the council incentive (on Finances, or the most the council\'s scheme pays). Hover for every reason.',
      'When every home in the best 3 needs money on top of their LHA, the last one is swapped for the best home their LHA covers by itself, if there is one.',
      'Someone who asked for a 1 bed is shown studios too, after the 1 beds: both are paid at the 1 bed rate, so their LHA, the benefit cap and the shared rate decide. Not when they say no studios, or need 2 bedrooms.',
      'Places they would not take are held back too: a room for someone who asked for a 1 bed; a studio or room for anyone with two or more adults moving in (a couple, or a parent with a grown-up son or daughter); for someone who needs ground floor or step-free, anywhere upstairs with no lift recorded (when nobody has recorded the floor it is offered, marked to ask first, and the message to them says it is being checked); anywhere further than the journey they will make to who or what they must live near; a place that is not women only for someone who needs one; and anything outside the landlord\'s own rules (ages, benefits).',
      'When the benefit cap applies to a client, they are only offered homes up to the limit in Team settings (£1,100 as standard, with its own figure for couples and families), or their LHA where that is lower, plus any top-up they said they can pay. PIP and LCWRA lift the cap. When nobody has asked yet, a home over the limit is still offered, marked to ask first.',
      'Over their LHA is hidden only when it is more than they can add. That is the top-up on their details or, with PIP, LCWRA or work, whatever their budget reaches: "£250 over LHA, within their £1,700 budget", marked to check they can pay it. On UC alone a budget never counts. Team settings has the switch.',
      'Where they want to live is read from their notes, the postcode area and the council box: "Harrow, Ealing, Greenford" counts all three. One council on its own is just the council they are with.',
      'When nothing fits, Keel lists the homes with one thing in the way and what to ask about each: how much over their LHA, who is moving in, whether they would live there. Fill in the answer and it looks again.',
      'The list is in this order: what they can afford; homes with the size recorded, when they asked for one; for someone who cannot do stairs, those known to be ground floor or with a lift; nearest to who or what they must live near (else their areas, then the nearest council to them); self-contained, then en-suite, then rooms; exempt housing association places first for clients on PIP or ESA; with photos or video; then the most room under their LHA.',
      'Strong: area, size and rent all fit. Good: a solid fit, perhaps in the borough next door. Possible: a looser fit, such as a different area or no area given, so check with the client.',
      'Anything to check is written under the home. Red means check before sending, such as a home nobody has confirmed is still free in the last 7 days. Tap the chance to see why.',
      'Send the best on WhatsApp sends only the best 1 to 3, never the whole list, each with its rent against their LHA, the kitchen, the floor and lift, the bills and a photo link. A tick shows what has already been sent, and by whom.',
      'For a client a housing officer referred, Send to (the officer) puts the same few in one WhatsApp to the officer, with the LHA the client is paid in each area and why each fits, asking whether to book viewings. Anything marked not ready is left out, and nothing goes to an officer who has left. It goes on the client\'s timeline and each property is tracked as sent.',
    ],
  },
  clientDetails: {
    title: 'Client details',
    body: [
      'Everything about the client in one place. Change any box and it saves when you click away (or press Enter); there is no separate edit mode.',
      'The tier updates on its own as the answers change. Click a tier to set it by hand, which locks it; Use the logic unlocks it.',
      'Every change goes on the timeline with the name of whoever made it.',
    ],
  },
  readNotes: {
    title: 'Read from their notes',
    body: [
      'Some clients write everything in the message box instead of the form. Keel reads what they wrote and suggests answers for the form.',
      'Each suggestion shows the words it came from and an accuracy rating: High (80% or more) is usually right, Medium is worth a quick check, Low is a guess.',
      'Nothing changes until you click Use this. Fill in all High only applies the High ones. Not right hides a suggestion.',
    ],
  },
  stage: {
    title: 'Stage',
    body: [
      'Where the client is: lead, referred, viewing, offer or placed, or lost.',
      'Moving forward happens at once. Moving back, or to Lost, asks why first, and the reason goes on the timeline with who did it and when.',
      'The days beside it are how long they have been at this stage. Sort the Pipeline by Longest at their stage, or use Filters to see only those there for a while.',
    ],
  },
  progress: {
    title: 'Progress',
    body: [
      'Each property the client is going for, and how far it has got: sent, interested, viewing booked, viewed, offer made, accepted, moved in. Sending a property on WhatsApp puts it here as sent. Add a property lines one up by hand: it says Not sent yet until you send it.',
      'The client\'s stage follows their furthest property, forwards only: a viewing booked makes them Viewing, an offer makes them Offer, a move-in makes them Placed. You can still change the stage by hand in Client details.',
      'When an offer is accepted the property goes under offer; when they move in it is marked as let, and anyone else going for it is told it was let to someone else.',
      'Stuck means nothing has moved for longer than Team settings allow at that stage. A viewing coming up always counts as moving.',
      'Gone cold means a lead or referral not going for any home, no next step booked and nothing moving for 30 days (Team settings). Home offers to move them all to Lost in one tap; each gets a line on their timeline, and you can set any back on their page.',
      'Active clients are the ones still being housed: lead, referred, viewing or offer. Clients who have moved in are counted as housed.',
      'Once a viewing\'s time has passed, Keel asks how it went: they viewed it, offer made, signed up, not going ahead (with why), or did not turn up (back to Interested, to rebook). Why a property was lost is kept in six groups (too far, too small, failed affordability or referencing, client dropped out, problem with the property, other) so the reasons can be counted.',
    ],
  },
  numbers: {
    title: 'Weekly numbers',
    body: [
      'How Keel is doing, a week at a time (Monday to Sunday), or a month. Everything comes from what Keel already holds: nothing here is typed in.',
      'Placements are clients who moved in, by the council that placed them (focus boroughs first) and by route. Viewings per placement counts viewings that took place (no-shows left out). Why properties were lost uses the six reason groups; a client\'s other properties closing when they move in with Keel is not counted as a loss.',
      'Incentive per placement is the incentive on Finances for each placement that has one; Split in writing is how many of those have the split agreed in writing. Sign up to cash is the middle number of days from sign up to paid, for fees and incentives paid in the period.',
      'Sent within LHA is the share of properties sent in the period (to clients, or in the Mailer) whose rent was within LHA: the target is 100%. First replies and outcomes back follow the targets in Team settings.',
      'The month\'s goal (Team settings, Targets) shows placements against a range, and how many carry a council incentive, with an even-pace marker.',
    ],
  },
  mailer: {
    title: 'Mailer',
    body: [
      'Writes your list of homes in the Keel layout: a short intro, one table for each area (London first, then by county), one closing line and your signature. The real email is beside you the whole time, as it looks on a computer or a phone.',
      'What goes: the Full list, One borough (its own homes and the ones next door, the best 8 ticked), or One home (to the officers whose clients it suits). The bars show how many homes are in each area and what they rent for: untick an area, or open it to pick homes one by one.',
      'Who gets it: only contacts the rules allow. Never anyone who left, is on leave, opted out or bounced, and never a housing officer who has not opted in or sent you a client. A council\'s lettings or procurement mailbox can always be sent lists. Tap a council on the small map to leave it out. Anyone who had a list in the last 30 days starts unticked.',
      'A partner agent gets every home with its LHA rate beside the rent. Type their name and email; Keel remembers them for next time.',
      'Homes over the LHA, or outside Greater London, stay out of a council list until you tick them in. Homes marked not ready, or missing their type, rent or LHA area, are under Held back with what each one needs.',
      'Send from Outlook always asks first, sends it with your logo and signature, and records it. Copy the email keeps the layout for pasting into Outlook yourself. WhatsApp and a spreadsheet are there too. Clients are never named.',
    ],
  },
  mailerLayout: {
    title: 'What the email says',
    body: [
      'When every home is at or under the LHA, the table has a Benefits column and the intro says so. As soon as one is over, the table shows each LHA rate instead, with how far over or under each rent is.',
      'Flats in one building with the same type, rent and bills share a row. An address with no door number yet says it will follow. An en-suite studio always says its kitchen is shared.',
      '"No deposit or RIA" is only written when you have ticked every supplier in the email as never asking for one.',
      'The signature uses your job title here, and the phone, address and company details in Team settings.',
    ],
  },
  pastMailers: {
    title: 'Past mailers',
    body: [
      'Every list you sent from Outlook, with who wrote back, who has not answered and which addresses failed. A reply counts for the last list before it, by its thread or its subject, within 30 days.',
      'Automatic replies are counted apart, never as an answer. Mark as bounced stops Keel using an address that failed.',
    ],
  },
  responses: {
    title: 'Waiting on us',
    body: [
      'How fast Keel answers housing officers. When an officer sends a client, the first reply is due within 4 working hours (Monday to Friday, 9am to 5:30pm). Record it with Replied once you have answered them.',
      'After a viewing, the officer should hear how it went the same day. Email them from the client\'s Progress (the email is written for you, and sending it is recorded), or press Told them another way if you phoned or messaged.',
      'Updates about an officer\'s own client still go to an officer who opted out of property emails. Nothing goes to someone who has left or whose email bounced: their team mailbox if one is saved on Councils, else Keel asks you to find who has the case now.',
      'Viewings whose time has passed with nothing recorded are listed too. Anything older than 14 days drops off the list. The targets and working hours are in Team settings, under Client progress.',
    ],
  },
  arrange: {
    title: 'Arrange this page',
    body: [
      'Move the cards on a client\'s page up or down, say Timeline nearer the top. The order is yours: it is the same for every client, follows you from phone to computer, and does not change your co-worker\'s page.',
      'Every card starts folded, with a number by its title saying how many things in it want you, red when one is late. Tap a title to open it; the cards you open stay open on that device, for every client.',
    ],
  },
  ice: {
    title: 'On ice',
    body: [
      'For a client who is not ready yet: they want to think about it, are waiting on a job, or asked you to come back later. While on ice they are not matched to properties, not flagged as stuck or gone cold, and are left out of the Pipeline\'s main list (find them under Progress: On ice).',
      'Give a date and they come back by themselves that day, with a next step to check in. Without a date they stay on ice until someone takes them off.',
    ],
  },
  closeReferral: {
    title: 'Reject a referral or move to Lost',
    body: [
      'Reject referral (on the client\'s page, for anyone still being housed) closes them in two taps. Reject the referral when Keel cannot help them: outside the areas you cover, nothing fits their size, rents above what they are paid. Move to Lost when they went elsewhere or stopped replying.',
      'Either way they move to Lost: no longer matched to properties, chased or counted as active. Why, and who did it, goes on their timeline, and the reason shows across the top of their page.',
      'For a housing officer\'s referral, Keel then drafts a short email to the officer (the client by first name only). Sending it counts as the first reply if one was still owed.',
      'Reopen, on the same page, puts them back at the stage they were at.',
    ],
  },
  targets: {
    title: 'Targets',
    body: [
      'How the team is doing against its targets: placements are clients who moved in during the week, month or year (Monday to Sunday for the week); fees are letting fees and incentives with a sign-up date in that time, paid or not.',
      'The marker on each bar shows where you would be if you kept an even pace. The owner sets the targets under Settings, Team rules. A target of 0 is left out.',
      'If the week, month, year and the month\'s goal on Weekly numbers do not agree (5 a week is about 22 a month), Team settings says so, and can work the week and year out from the month.',
    ],
  },
  shareClient: {
    title: 'Share a client',
    body: [
      'Sends a short description of the client to a landlord or agent who might have something: their first name, household, benefits, the size and areas they want, their budget and council. Never their surname, phone number, email or anything medical.',
      'It only sends once the client has agreed to their details going to landlords (the same agreement requests to providers use). You can change the wording before sending. Each share goes on their timeline, but does not count as contacting the client.',
    ],
  },
  nothingShared: {
    title: 'Shared accommodation',
    body: [
      'Self-contained only means the client is never matched to anything shared: rooms, en-suite rooms and en-suite studios (an en-suite still shares a kitchen), HMO rooms, house shares, or a studio whose notes say the kitchen or bathroom is shared. Plain studios, HMO studios and flats still match.',
      'It adds "Self-contained only" to their must-haves; Fine takes it out again. If the client wrote "self-contained", "no shared house" or "own kitchen" in their own words, it is already on.',
    ],
  },
  outreach: {
    title: 'WhatsApp outreach',
    body: [
      'What came of messaging a client on WhatsApp: Messaged, Replied, No reply, Not on WhatsApp or AI locked. Sending them properties from Keel marks them Messaged by itself; a message from them in the Bin, or a call from them, marks them Replied.',
      'Messaged with nothing back for the days in Team settings shows as No reply on the Pipeline and their page. Set it by hand on their Notes and contact card.',
      'Outreach done outside Keel: paste the results on the Pipeline, one client a line (a mobile number, a name, or both), pick what happened and mark them all in one go. A line that fits nobody, or more than one client, is listed so you can check it.',
      'Move to Lost after (Team settings, off as standard): each morning, an active client with no reply for that many days moves to Lost, with a line on their timeline. Never one on ice, with a viewing booked or further, or with a note, call or message since.',
    ],
  },
  notes: {
    title: 'Notes and contact',
    body: [
      'Keep a note each time you are in touch: pick how (a call, WhatsApp, a text, an email, in person, or just a note), write what was said, and save it. Each note is dated and signed with your name, and both of you see it here and on the timeline.',
      'The latest contact shows at the top, so you know what you last spoke to them about. Calls logged on the Calls page and properties sent on WhatsApp count as contact too. The Pipeline shows when each client was last contacted and can be sorted by it.',
    ],
  },
  timeline: {
    title: 'Timeline',
    body: ['Everything that has happened with this client, newest first, and who did it. Website referrals show no name because they arrived on their own.'],
  },
  properties: {
    title: 'Properties',
    body: [
      'Paste a list of available properties (a WhatsApp message, an email or rows from a spreadsheet). Keel reads each one and matches it to your clients.',
      'Lists are saved to the account, so you both see them on every device. Mark a property as let when it goes, or delete old lists under Tools, Saved lists.',
      'Each property shows the best few clients it fits within their LHA. Anyone it is over the LHA for (shown only with Show over LHA) waits under Show all, after everyone else. Back-up clients, under the list, holds everyone the rules hold back: tap a rule to let it go and see them, each with what is in the way.',
      'Type, under what to show, picks out rooms, en-suite studios, studios or a number of bedrooms. Tap more than one to see them together (Studio and 1 bed, say); Any type shows them all again. The number on each is how many are in the list you are showing. Not stated is a property whose type or bedrooms were never written down: Edit it to say.',
    ],
  },
  awaitingReply: {
    title: 'Awaiting reply',
    body: [
      'Everyone who messaged Keel, or was handed over by the WhatsApp AI, and has not heard back. A message counts from when it arrived in the Bin (a screenshot, a pasted message or a website enquiry).',
      'Waiting 24 hours or more shows in red: people who hear nothing for a day go elsewhere.',
      'Replying takes them off: Reply opens WhatsApp with them and notes it on their timeline. A note of contact, a call or a property sent on WhatsApp counts too. A plain note does not.',
      'Nobody drops off by themselves. A message older than 14 days (Team settings, responses) with no reply on file moves to No reply recorded, and stays there until someone answers or ticks it off.',
      'Answered is for people you replied to outside Keel. It is noted on their timeline and nothing is sent. Tick several under No reply recorded to clear them together: Keel names them all and asks first. If they message again they come back.',
      'Clients on ice, housed or lost are not listed.',
    ],
  },
  dataHealth: {
    title: 'Data health',
    body: [
      'Everything wrong or missing in Keel, how much it matters, and putting it right without leaving the page. Costing you stops a match, a send or a payment. Slowing you down is work you do twice. Tidying can wait.',
      'Tap a line to see who or what it is about. Type the answer, pick it from a list or take Keel\'s suggestion, and the count drops. Fix them one by one goes through them, with Skip and Next.',
      'Keel never changes a record by itself. If it has got something wrong, press That\'s right and it stops asking until that answer changes. Every fix goes on the timeline.',
      'The score looks at each record that could be wrong. Clients still being housed and available homes count the most, clients you have closed barely count.',
      'More shows a count beside Data health only when something Keel runs on needs a look: the LHA rates, the website or the automatic checks.',
    ],
  },
  workload: {
    title: 'Who has what',
    body: [
      'Each person\'s active clients, how many of those have something late (an officer or client waiting, or a next step past its day) and their tasks due by today. With Nobody yet, the figures add up to every active client.',
      'Tap a name to see their clients. Someone who has left keeps a line until their clients are given to someone else, in Settings, Team.',
    ],
  },
  councilContacts: {
    title: 'Homes with nobody to tell',
    body: [
      'Councils where Keel has homes available but nobody on the officer list who may be sent them.',
      'No contact yet: nobody from there is on the list. Add an officer or, better, the team\'s lettings mailbox.',
      'Nobody you may email: officers are listed, but none has opted in, sent a client or given a team mailbox. Ask one if they would like the lists, or add the team\'s mailbox. Property emails are never sent to anyone who has not agreed.',
    ],
  },
  lostReasons: {
    title: 'Why they were lost',
    body: [
      'Every client moved to Lost now needs a reason. Pick one of these to see only those clients: found somewhere else, stopped replying, Keel cannot help, changed their mind, a duplicate, or other.',
      'No reason recorded is mostly clients closed before Keel asked. Nothing has been guessed for them.',
      'Reopen, on their page, puts a client back where they were. They are matched, chased and counted again from then.',
    ],
  },
  funnel: {
    title: 'From referral to moved in',
    body: [
      'The clients who came in during the period, and how many of them got as far as each step. A client counts at every step up to the furthest they reached, whatever happened after.',
      'The percentage is the share of the step before. The days are the middle number of days from coming in: half took less, half took more.',
      'Where they are now uses the same four groups as the Pipeline: active, on ice, housed and lost.',
      'Where they came from is set when a client is confirmed from the Bin, and can be put right under Client details.',
    ],
  },
  needsPush: {
    title: 'Needs a push',
    body: [
      'Every client still being housed who needs someone, once each, with all the reasons and the one thing to do first. Tap a row to go straight to where it is done.',
      'The order: an officer waiting on you, a client waiting over 24 hours, a next step that is late, never contacted, stuck, then gone cold. The longest waits come first. Red words say who has been waiting too long, or which date has passed.',
      'Stuck and gone cold use the number of days in Team settings. The buttons show one reason at a time, and the list can show only one person\'s clients.',
      'Missing answers are the questions matching needs. They have a button of their own, as nobody has to be chased for them today.',
      'Under Gone cold you can move the ones left to Lost together. Keel names them and asks first.',
    ],
  },
  tasks: {
    title: 'To do',
    body: [
      'Tasks due today or late, with your clients\' next steps, in one list. Late ones stay until they are done or moved to another day.',
      'Add a task here, or on a client, a property, a council or a provider, and it says what it is about. Give it to someone and it shows on their Home; leave it with Anyone and it shows for everybody.',
      'Tick a task when it is done: Keel keeps who did it and when. Tap its words to change the day, hand it over or delete it.',
      'With notifications on, each person hears once in the morning that they have tasks due. The message says how many, never what they are.',
    ],
  },
  propertyMatchDetails: {
    title: 'Who it suits and what comes with it',
    body: [
      'What matching reads about a property, beyond its rent and size.',
      'Bills: included, not included or some. It shows on every match and in the WhatsApp message to a client; the detail stays in the Bills note.',
      'Women only: a client who needs a women-only place is only offered these; anyone else offered one sees "Women only: check it suits them".',
      'Photos or video in hand: places with them go first on a client\'s list, and the link goes in the WhatsApp message. Without them a match says "No photos or video: get them before sending". They never stop a property being sent.',
      'The landlord\'s rules: the ages they take and the benefits they accept (none ticked means anyone). A client outside them is not offered it; where their age or benefits are not known it says to check.',
      'Mark as still free, on the home\'s card, says the provider has just told you it is still free. After 7 days without one, every match on it says in red to check it is still available.',
    ],
  },
  homeNeeds: {
    title: 'What the home must be',
    body: [
      'Answers from the client that decide which places they would really take.',
      'Must move by: the date they need to be in by. Top-up: how much they can pay each month on top of their LHA; a place over their LHA by no more than that is still offered, and says so.',
      'Must live near: someone or something they need to stay close to (a parent they care for, a hospital, school), its postcode, and the longest journey they will make. Places further than that, by a rough bus or train time worked out from the distance, are not offered; the rest are listed nearest first. Only the postcode district is ever looked up, never the full postcode.',
      'Women only: only women-only places are offered. Garden or balcony: noted for when you choose what to send.',
      'Keel fills these in from their first message where it can; you can change any of them here.',
    ],
  },
  backfill: {
    title: 'Fill in from their notes',
    body: [
      'A one-off tidy-up. For every client who is not lost, Keel reads their notes and must-haves for who is moving in (household, adults, children), their age band and the bedrooms they need.',
      'Only empty answers are filled. Anything someone typed stays as it is; where their words disagree with what is recorded, the client\'s Profile says "Check household" instead.',
      'Nothing is written until you press Fill in. The list shows each client, each answer, what it is now and what it would become, and the words it was read from. Copy the list to keep it. Each change goes on the client\'s timeline.',
      'New clients are filled in the same way when they arrive from the Bin, and a client\'s empty answers are filled whenever their notes are saved.',
    ],
  },
  profile: {
    title: 'Profile',
    body: [
      'Everything Keel knows or can work out about a client, put together to say where they can be placed. Each answer says where it came from: recorded on the form, read from their message, or worked out.',
      'Needed for matching lists what is still missing: the postcode area they want, their age band, who is moving in, UC, the benefit cap, and PIP or LCWRA. Until those are in, matches are a best guess.',
      'Who is moving in comes from the form, or from what they wrote: someone writing as one person who only asks for a studio or a 1 bed reads as a single adult. Their age comes from their date of birth, or an age they gave.',
      'The rate they are paid: families by the bedrooms they need (as recorded, or as they asked, up to 4), else by their children; couples, people 35 or over, and under-35s exempt from the shared rate, the 1 bed rate; other under-35s, the shared accommodation rate. PIP exempts them outright, whatever their age: never the shared rate, no benefit cap and no limit for UC alone. LCWRA lifts the benefit cap and that limit too. Other exemptions (3 months or more in a homeless hostel, a care leaver under 25, domestic abuse, MAPPA) are recorded under Client details, Shared rate exemption: once marked exempt, they are paid the 1 bed rate, so studios and 1 beds match. Keel suggests it when they are in a hostel or their notes mention an exemption, and never marks it by itself.',
      'Where to place them: the LHA areas of the available properties that match them, counting those whose rent is within the LHA they would be paid there. When the benefit cap applies, only homes up to the limit in Team settings count, and it says where the LHA is higher than that. Focus boroughs are starred. Ask next lists the answers that would change where they can go.',
      'Fill them in applies only the answers Keel is sure of from their notes, and never changes an answer already given. Every change goes on their timeline.',
      'Check household shows when the household recorded and their own words disagree ("notes say a family with 3 children"). Matching keeps to what is recorded until someone changes it.',
    ],
  },
  councilMap: {
    title: 'Who needs you first',
    body: [
      'Every council in the order it needs you: a reply owed, homes in an area where you may email nobody, then a list worth sending. Tap one to open it: its emails lately, who you know there, your homes in its area and the next thing worth doing.',
      'The Map puts every council at its main office, London boroughs filled in. The colour is how things stand: red when they wrote last and nobody has answered, green when you are talking, blue-grey when you wrote and are waiting, grey when nothing has happened for 30 days, and empty when there has never been any contact. Switch the colour to emails, clients sent or homes there.',
      'The buttons with a coloured dot count each kind: tap one to see only those.',
      'It is fed by your Outlook, once connected (Settings, My settings), and looks back a year. Keel keeps only who, when and the subject of emails with councils: never the email itself, and nothing from anyone else. A mailer going out does not count as answering them.',
    ],
  },
  councils: {
    title: 'Councils',
    body: [
      'Everything to do with councils and their housing officers. It opens on who needs you first. The rest is beside it: Map is where things stand with each; Mailer sends them homes; Officers is the list of who may be emailed; Schemes is each council\'s scheme.',
      'Officers: your housing officer list. Each officer is active, left, on leave, opted out or bounced. Mark as opted out and Mark as left are one click; More has on leave (until a day), bounced, the route, a shared mailbox and how they came to be on the list.',
      'The mailing list leaves out everyone who has left, is on leave, opted out or bounced, and any housing officer who has not opted in or sent you a client. When a shared mailbox is set (rental.alert@islington.gov.uk, say), that is the only address used. Every list Keel copies for officers follows this rule.',
      'Record a bulk email after you send one: Keel keeps who was sent what and when, and warns when someone would get a second bulk email or digest inside 30 days.',
      'The buttons over the list are its health: who can be emailed, who has not opted in, bounces, leavers, leave, opt-outs, and anyone sent to twice in 30 days. Tap one to see who.',
      'Schemes: each council\'s procurement or landlord scheme, registered once per council, with its route mailbox, incentive terms, the most it pays and the documents it wants. Focus boroughs (Team settings) come first, marked with a star.',
    ],
  },
  pasteOfficers: {
    title: 'Paste officers',
    body: [
      'Paste housing officers in however you have them: a spreadsheet copied with its headings (Name, Email, Council, Phone, Job title), the To or Cc line of an email, email signatures one after another, or one officer a line.',
      'Keel reads each one into a name, email, phone, job title and council (from what you pasted, else from a .gov.uk address), and shows them for you to look over first. Edit fixes a name, council or route; untick anyone you do not want.',
      'Anyone already on the list (the same email or phone) is not added twice: if the paste has their phone or job title and the list does not, Keel fills in just those blanks and changes nothing else.',
      'Housing officers are added as not opted in, so the Mailer never emails them until they opt in or refer a client. Tick They asked for property emails only when they did, and say how. A team mailbox for properties (lettings@, rental.alert@ and the like) can be written to straight away.',
      'Pasted a list of officers into the Bin by mistake? The Bin offers to bring it here.',
    ],
  },
  prospects: {
    title: 'Fit, chance and money',
    body: [
      'Every client a property suits shows three things. Fit: how well they match, out of 100 (area, size, rent against their LHA, needs such as a ground floor, and priority). The chance it ends in a placement. And what that is worth: the fee and incentive it could bring, times the chance.',
      'Easy money means likely (55% or more) and worth at least £1,000. Hard work means under 20%. Tap the chance to see why: what moved it up (a strong fit, room under their LHA, a housing officer referral, a viewing booked, recent contact) and down (details missing, places turned down, missed viewings, an offer elsewhere, over LHA).',
      'The chance starts from Keel\'s own record: of the properties sent that have ended, how many became a placement. Until there are enough of those it starts at about 20%, and it sharpens as more deals end. A provider whose properties often (or rarely) place moves it too.',
      'Each property shows its best bet, and the list puts the most money likely first (Order, in the filters). A client who turned a place down is never offered another flat in the same building, and someone who needs step-free is never offered an upper floor with no lift.',
    ],
  },
  propertyChecks: {
    title: 'Ready to send?',
    body: [
      'Each property shows its BRMA, the monthly LHA rate for its size, and the gap: the rent minus that rate. An HMO room is measured against the shared rate; an HMO studio is a studio, so the 1 bed rate.',
      'Over LHA, in red: the rent is at least £1 above it, so a client on benefits would have a shortfall to make up. It says so everywhere; clients only see it as a back-up, or with Show over LHA on. You can still send it from the Mailer.',
      'Every property is ready to send as standard: the suppliers make sure their safety checks are done. Mark not ready, under More on the home, holds one back with your reason until you mark it ready again.',
      'Worth a look, in bold: a property outside Greater London (not offered to London councils by default), or safety papers you recorded that have run out or an EPC below E (worth a word with the supplier). These never stop a home being sent.',
      'Not ready to send: marked by hand, and the only thing that stops a property going out.',
      'Papers and photos are optional: fill them in with Edit, under More on the home, under Letting details and safety papers, and the Mailer prints their dates. Who it suits: UC 35 plus, SAR-exempt, under 35 standard, couples, families. Every change goes on the property\'s history.',
    ],
  },
  lha: {
    title: 'LHA check',
    body: [
      'Compares the rent with the Local Housing Allowance for the property\'s size in its area (Broad Rental Market Area), using the rates in Team settings.',
      'The owner loads the rates from the gov.uk CSV, with the page it came from and the day they apply from; weekly figures become the monthly Universal Credit amount (× 52 ÷ 12). Until then Keel uses built-in rates that are not checked against gov.uk, and says so next to every rate.',
      'A rent written as "1-Bed LHA" is shown as the pounds it means for that property\'s area, never as the label.',
      'Studios (HMO studios too) and en-suite rooms count as 1 bed. Other rooms, HMO rooms among them, use the shared rate. LHA stops at 4 bed. A rent written as "1-Bed LHA" counts as exactly that rate.',
      'The area is estimated from the postcode, which is usually right but not always. A home whose area is only an estimate, or is marked to be confirmed, says LHA area not certain. Open it and tap the right one: each shows the LHA there. Change area does the same for any home, and the owner can apply it to every property in that postcode district.',
      'Every home with an area to check is in one list at the top of LHA rates in Team settings. Look the postcode up on LHA Direct first. Homes at the same postcode are settled together.',
      'When matching, clients on UC or housing benefit with no budget are judged on their own LHA: 1 bed for singles and couples, and by bedrooms needed for families.',
      'To look up a postcode, type it (NW11, or HA8 7AB) or a place (Golders Green) in the search box, or in LHA rates in Team settings. It shows where it is, its LHA area and the rates.',
      'Area lists show London and the home counties. Pick Show the rest of England for anywhere else.',
      'Every London and home counties postcode district has its estimated LHA area on file (0040). The ones checked by hand, and changed with Change area, are kept as they are.',
      'gov.uk publishes the rates weekly, to the penny (Outer West London 1 bed, £230.14 a week, is £997.27 a month). If the rates in use are all whole pounds, Team settings says so: load the gov.uk file again so the figures are exact.',
    ],
  },
  map: {
    title: 'Map',
    body: [
      'The map opens on London, each borough with how many homes it has, in the colour of the provider with the most there: darker means more, grey means two are level. The bar under a number shows each one\'s share. Tap a borough and it fills the map, with its homes listed, cheapest first, and pinned. Tap one for its card; tap the next borough to move on, or Back to London. A borough with none names the nearest that have some. As a list shows the same homes on the Properties list.',
      'Outside London, and closer in, homes near each other are one circle with how many there are: tap it to zoom in. From about a borough across, each home on its own shows its rent. The button at the top says how many of the homes shown are outside London; tap it to see them all, and again to come back.',
      'Each provider has its own colour: a home on its own is in it, and a circle of several is ringed with each one\'s share. The key along the foot says whose is whose; tap one to see only their homes, and again for everyone\'s. Colours are chosen in Settings, Providers.',
      'The small white signs with a building are the providers\' offices, edged in their colour. Tap one for the address, directions and a message to them. A sign with a 2 is two offices close together: tap it to zoom in. An office shows once its full postcode is filled in under Settings, Providers; turn them off in Filters.',
      'Tap a home for its address, type, rent, LHA and provider, with directions and a way to its full card. Homes at one address stay one circle, and a tap lists them. The one you picked turns black, or white in dark mode.',
      'What to show, the type, borough, LHA and provider are behind Filters, which counts how many are on.',
      'Full screen (the square button) gives the map the whole screen, for a phone; Near me (the target button) shows where you are, handy between viewings. Your location stays on your device.',
      'Homes for one client, in Filters: type their name to see only the homes that suit them, with the places they asked for shaded (darker) and the wider borough or region (lighter). "Somewhere central" counts as central London.',
      'Housing officers, in Filters, show as squares, one per council, with how many officers work there: dark when at least one can be emailed under the mailing list rules, light when none can. Where there is no room beside the homes, zoom in and they appear. Click a square for its officers, how each stands, the clients they referred and how to reach them. A council sits at the middle of its postcode districts; one outside London is found by its name. Officers named only on clients show as not on the officer list.',
      'Postcodes are placed using postcodes.io, a free public lookup; only property postcodes, postcode districts and council names are sent, never anything about a client or an officer. The map is from OpenStreetMap.',
    ],
  },
  money: {
    title: 'Finances',
    body: [
      'What Keel is owed and what could come in. It opens on the first thing to do (money to chase, an invoice to raise, a claim, a first rent to check, a sign-up to finish) with the rest beside it. Then four figures: Owed now (every letting fee and council incentive for clients who have signed up, still to come in; anything past its due date is late), Coming (offers waiting for sign up, and fees from clients at a viewing or offer), Came in this month, and If it all comes in. Tap one to open its list.',
      'Keel\'s share: an incentive split with a partner shows what Keel keeps ("Keel keeps £2,200 (44%), SLE £2,800"), from the placement\'s split. Set the split under Placements or the client\'s Finances card. While an incentive has no split recorded it counts whole, so the figure says "up to" with the amount still to record beside it. Placements, Record them one by one, goes through each.',
      'Each row leads with the one thing to do next (Mark signed up, Raise invoice, Mark claim submitted, Chase, First rent paid), then Mark paid and the invoice. The pencil changes anything, the status included.',
      'When a client is marked as moved in on their Progress, the letting fee is added by itself: from the property\'s provider (Watermint, Zuber...) at their usual fee, or from the landlord. Add an incentive from the client\'s page if the council pays one.',
      'An incentive that came with a housing officer\'s referral is owed from sign up, with nothing to claim: Keel sets that up for clients who came through a housing officer, and asks for it once they are placed. Any other incentive is claimed from the council and falls due on the rule in Settings. Change which it is with How it is paid when you edit it.',
      'Placements: every client who has moved in is a placement. Councils pay whoever is on the paperwork, so each one records who invoices the council, whether the split with the partner is agreed in writing (with a link to the agreement), Keel\'s share and the day the tenant was given the Renters\' Rights information sheet. Amounts, invoices and payments are read from the fees and incentives here, never typed twice. An incentive with no split in writing is flagged red.',
      'Anything added before the client has signed up (an incentive at the offer, say) has no sign-up date yet and waits as Waiting for sign up: it is not counted as owed and never shows as late, though it is in If it all comes in with the offers. When they are marked as moved in on Progress, or you tap Signed up, it is dated and falls due.',
      'An amount can be typed in, or worked out from the property\'s rent: a percentage of a month\'s rent, or a number of weeks\' rent (a week is the monthly rent times 12, divided by 52). Change the rent if the listing was wrong.',
      'The due date is worked out from the sign-up date: the provider\'s own rule if it has one (say 1 month after sign up), otherwise the standard in Team settings. Some providers only pay once the client\'s first month\'s rent is in: those fees wait for it, with the date it is expected on the calendar. Press First rent paid when it arrives and the fee falls due. You can change any date by hand.',
      'Sign-up: when a client moves in, their Finances card opens the sign-up step: the partner, how Keel is paid, the incentive, who it is split with and Keel\'s share, who invoices the council, and the split in writing. Until those are in, the placement says what is missing. If a partner has a usual split (Settings, Providers), Use the usual split fills it in; nothing is saved until you press Save.',
      'Letting fees go Due, Invoiced, Chased, Paid. Incentives go To claim, Claim submitted (or Due for an officer referral), Invoiced, Chased, Paid (or Declined). Chase opens WhatsApp to the provider with the message written; Paid takes it off the list. Each step is on the client\'s timeline.',
    ],
  },
  moneyNext: {
    title: 'What to do first',
    body: [
      'Everything on Finances that needs you: the first thing in the box, the rest beside it, most pressing first: anything late (longest late first), then invoices to raise, incentives to claim, a first month\'s rent to check, and placements from the last 60 days whose sign-up details are missing. Older placements still missing details are one line that opens them.',
      'An incentive the partner invoices (set on its placement) never asks you to raise an invoice: Keel is paid through the partner.',
      'The box has the button that does it, and a line in the list opens where it is done or has its button under it. Chase opens WhatsApp to the provider with the message written; for a council, Mark chased records that you chased them.',
    ],
  },
  accountant: {
    title: 'For your accountant',
    body: [
      'Downloads every letting fee and incentive in the period as a spreadsheet that Excel or Numbers opens: date, invoice number, type, who pays, client, property, amount, status, paid, due and signed-up dates, and how the fee was worked out. Totals paid and still owed are underneath.',
      'Each fee falls in a period by the day it was paid, or if not yet paid, the day it is due. Tax years run 6 April to 5 April.',
    ],
  },
  potential: {
    title: 'Potential',
    body: [
      'Letting fees that could come in from clients with a viewing booked, viewed, an offer made or accepted. Offers made and accepted are counted as likely. Properties only sent, or clients only interested, do not count.',
      'Several clients can be booked to view the same property, and each of them counts. Each client is counted once, at the property they have got furthest with, as they only move in once. Clients who have moved in are on Owed instead.',
      'The fee is the provider\'s usual fee from Settings, Providers, worked out from the rent if they pay a percentage or weeks of rent. Fees from landlords, or from providers with no usual fee, show as not known.',
    ],
  },
  ghost: {
    title: 'If it all comes in',
    body: [
      'The size of the whole pipeline as one number: everything still owed, plus a fee for every client with a viewing booked or further (viewed, an offer made or accepted). Properties only sent do not count. It is what would come in if every one of them came good, so it is not money in the bank. Paid money is not in it.',
      'It is the last of the four figures on Finances, after Owed now, Coming (offers and viewings) and Came in this month.',
      'Several clients booked to view the same property each count. Each client counts once, at the property they have got furthest with. Fees are the provider\'s usual fee, worked out from the rent where they pay that way; fees nobody can work out yet (a landlord, or no rent) are counted as not known.',
    ],
  },
  moneyCalendar: {
    title: 'Calendar',
    body: [
      'Every date that matters for money: when each fee or incentive is due, when a client\'s first month\'s rent is expected (for providers who pay after it), and when money came in. Pick a day to see what is on it.',
      'Add to my calendar saves a calendar file. Open it on your phone and it goes into your own calendar (Apple, Google or Outlook) with a reminder at 9am on the day. Dates change as things move, so add them again after big changes.',
    ],
  },
  invoices: {
    title: 'Invoices',
    body: [
      'Raise invoice gives a fee or incentive the next invoice number and today\'s date, and keeps it with the fee. The number comes from the database, so two of you can never get the same one.',
      'Print or save as PDF opens your browser\'s print window: choose Save as PDF to keep a copy or attach it to an email. Send on WhatsApp writes the message with the amount, due date and bank details; the PDF is attached by hand.',
      'An invoice to a provider or landlord names the client by first name only. An incentive claim to a council carries their full name, so the council can match it.',
      'Keel\'s address, bank details and VAT number come from Team settings, Invoices; only the owner can change them. Until the bank details are in, an invoice goes out with none, so Team settings says what is still blank.',
      'Numbers: the prefix and the number to start from are in Team settings, Invoices. Keel never gives out a number already used with that prefix, so after KL-INV-0102 to 0104 the next is KL-INV-0105.',
      'Raising an invoice moves the fee or incentive to Invoiced (an incentive still to claim to Claim submitted), with the invoice number and date.',
    ],
  },
  requests: {
    title: 'Requests to providers',
    body: [
      'Ask the provider of a property to check it is available, book a viewing (offer up to 3 times), or send a client\'s details. Keel writes the message; Open in WhatsApp opens a chat with the provider with it typed in, and nothing is sent until you press send.',
      'Messages only ever carry a client\'s first name, household and benefits: never their phone, surname or anything medical. Several clients go in one message, one line each.',
      'If a client does not meet the provider\'s rules (say they need PIP or LCWRA), Keel warns you. You can still send it with a reason, which is kept on the client\'s timeline.',
      'Sending details needs the client to have agreed: OK to share with landlords, in their details. Checking availability does not.',
      'Every request is logged. If the provider has not replied in time (24 hours as standard, set in Team settings) it moves to the top of Awaiting providers on Home, with one tap to confirm, decline or chase.',
      'If a booked viewing moves or is cancelled, use Move or cancel on the client\'s Progress (or the calendar button on Home). Keel saves it, then writes the message for the client and for the provider.',
    ],
  },
  duplicates: {
    title: 'Possible duplicates',
    body: [
      'Clients who look like the same person entered twice: the same phone number (07700 900123 and +44 7700 900123 count as the same), the same email, the same name in any order, or a similar name with the same date of birth. A shared phone or email is very likely one person; a name is only a question, as two people can have the same one.',
      'Merge keeps the record you pick (Keel suggests the one furthest along) and moves everything from the other onto it: calls, homes and their progress, fees and incentives, requests to providers, tasks and the timeline. Details the kept record is missing are filled in, notes are joined, and the other record goes.',
      'A phone number or email on more than three clients is taken to be shared (a support worker\'s, or an office line) and is left out.',
      'The owner can undo a merge for 30 days, from the list at the foot of this card: both records go back as they were, except anything changed since. After that the copy is cleared, and it goes straight away if the client is erased.',
      'Not the same person keeps the pair apart for everyone on the team, on every device, and goes on both timelines.',
    ],
  },
  summary: {
    title: 'Today',
    body: [
      'Today in a few lines: viewings, next steps due, providers to chase, money late or due this week, first rents to check, move-in checks still open, and who has stopped moving. Tap a line to open the list behind it.',
      'Send to WhatsApp opens WhatsApp with the summary written out: pick your own chat (Message yourself) or your co-worker\'s. It carries first names and short addresses only, never phone numbers.',
    ],
  },
  checklist: {
    title: 'Move-in checklist',
    body: [
      'Once an offer is accepted, each property shows the checks to tick off before and at the move-in: right to rent, the tenancy signed, the deposit protected, the gas safety certificate, EPC and electrical report given, and so on. Each tick is dated and goes on the client\'s timeline, so you can show it was done.',
      'The list is the same for every move-in. The owner can change it under Settings, Team rules: one check per line.',
    ],
  },
  officers: {
    title: 'Housing officers',
    body: [
      'Every housing officer named on a client\'s details, once each. Keel joins the same person across referrals by their email, then their phone, then their name, and fills in whatever one referral missed.',
      'Copy emails puts them all on the clipboard, ready to paste into the To or Bcc box of an email (semicolons between, which Outlook, Gmail and Apple Mail all take). Email them (Bcc) opens a new email with them all in Bcc, so they cannot see each other.',
      'Copy details as text gives a block per officer (name, council, email, phone) for the body of an email or a note. Search, the council choice and Only with active clients narrow what is copied.',
      'Where they work comes from their email address. To correct an officer\'s details, change them on their client\'s page.',
    ],
  },
  providers: {
    title: 'Providers',
    body: [
      'Who supplies your properties, by the tag on their stock lists (BP, SR, ZUB...). Properties from a list with that tag belong to them.',
      'Each has a colour, for their homes on the map and the dot by their name. Keel gave everyone one to start with; pick another under Edit. Fill in their office address and postcode and the office shows on the Properties map.',
      'Rules are what they will take: benefits (any of those ticked), household, the councils they take clients from, a maximum rent and furnished or not. Requests warn you when a client does not fit.',
      'Switching a provider off keeps their history but stops new requests, and withdraws their available properties so they stop matching and cannot be sent (ones under offer or let are left alone). A list of theirs pasted while they are off comes in withdrawn. Switching them back on brings back the properties that switching off withdrew, but not ones you withdrew by hand. Only the owner can change providers.',
      'A property belongs to the provider whose tag is on its list. To change it, pick the provider on the property card, or tick several properties and use Set provider. The Provider filter on Properties shows who supplies what.',
      'Letting fee they pay Keel: a set amount, a percentage of a month\'s rent, or weeks of rent (say 1 week\'s rent). When their fee is due counts from sign up, or from when the client\'s first month\'s rent is paid if they only pay after it.',
      'Rent follows the LHA: their rent is the lower of their maximum rent and the property\'s own LHA for its size and area (AmPm: £1,070 or the 1 bed LHA). Lists pasted from them get that rent by themselves; Set rents shows every available property of theirs whose rent differs, and changes them only when you confirm.',
    ],
  },
  notifications: {
    title: 'Notifications',
    body: [
      'The bell at the top shows what needs you, worked out by the same rules as Home: something new in the Bin, a nomination waiting on its first reply (with its 4 working hours), a viewing in the next 3 hours, how a viewing went and telling the officer, next steps due, payments late, officers\' emails from Outlook, and clients back from ice. Urgent ones come first. Something new pops up at the top right while you are in Keel.',
      'Marking one read (opening it, or Mark all as read) is remembered on this device. Anything new, like another item in the Bin or a viewing moved, comes back unread.',
      'Notifications on this device (Settings, My settings) send the same to your phone or computer when Keel is closed: something new in the Bin, a reply waiting, a viewing within the hour, officers\' emails, and a short summary each working morning. Each is sent once. Turn them on for each device you use; on an iPhone, open Keel from your Home Screen first.',
      'They carry first names and short addresses only, as they can show on a locked screen.',
      'A red circle with a number on a tab is how many things there are new since you last opened it. Opening the tab clears it. Nothing is marked done by that, and the bell keeps its list. Red words still mean late. On More, the red number stands in for the quiet count until you open Finances, then the quiet count comes back.',
      'Keel\'s icon shows the same total. On an iPhone that needs Keel on the Home Screen with notifications on. While Keel is closed each notification adds to it, and opening Keel puts the exact number back.',
    ],
  },
  movement: {
    title: 'Pen and movement',
    body: [
      'Full draws lines from the tab you tap to the next page, and a pen drawing when something good or new happens. Small keeps only the red numbers and the drawings on pop-ups. Off draws nothing. It is your own setting: your co-worker has theirs.',
      'Each drawing plays once and stops. Money in covers the screen for about two seconds, with Keel\'s part of what was paid; tap anywhere to close it. Two never play at once: the bigger one is drawn and the other is an ordinary pop-up.',
      'Nothing is drawn when a home falls through, a client is lost or put on ice, or money is late, and nothing old plays again when you open Keel.',
      'Show me plays a drawing without changing anything. If your phone or computer has Reduce Motion on, pages change straight away and the drawings are simply there, finished.',
    ],
  },
  outlook: {
    title: 'Outlook',
    body: [
      'Connect your work Outlook under Settings, My settings: you sign in with Microsoft in Microsoft\'s own window, and Keel never sees your password. Each of you connects your own; it stays connected on that device until you disconnect.',
      'Send from Outlook: the Mailer, officer replies and outcomes, and invoices get a Send from Outlook button. It asks first, then sends from your mailbox (kept in your Sent Items) and records the send, just like the email links. Several officers go in Bcc with you in To.',
      'Officer emails come in by themselves while Keel is open (every 5 minutes, or Check Outlook now): only emails from officers on the list, officers named on clients, or council (.gov.uk) addresses, never anything else in your mailbox. One about a client (from their officer, or naming them) goes on that client\'s timeline. A nomination goes to the Bin to review, dated from when it arrived. Any other officer email waits on the Bin for you to send to the Bin, file on a client, or ignore.',
      'Officers from your Outlook (Councils): finds the council officers you emailed, or who emailed you, over the last year (addresses and dates only) and adds the ones you tick to the officer list. They are added as not opted in, so they are never sent property emails until they opt in or refer a client.',
      'The owner sets Outlook up once in Team settings, Outlook, by registering Keel in Microsoft Entra (the steps are on that card).',
    ],
  },
  whatsapp: {
    title: 'Sending on WhatsApp',
    body: [
      'The chat button next to a client opens WhatsApp with the property typed in, ready to send to them. Share on a property lets you pick anyone, such as a landlord or a group.',
      'Landlord, next to a client on a property, sends that client to the property\'s provider ("Salam ..."): first name, household, benefits and council only, never a surname, phone number or anything medical. It only works once the client agreed to their details going to landlords.',
      'Once a client has moved in, their Progress card can ask them to recommend Keel: a message for them to forward to friends who need a home, with Keel\'s WhatsApp link (the phone under Invoices) and website (Business details). It counts as contact.',
      'Nothing is sent until you press send in WhatsApp. Every send goes on the client\'s timeline, so you can both see who has been sent what.',
      'The owner sets the wording in Team settings.',
    ],
  },
  savedLists: {
    title: 'Saved lists',
    body: [
      'Each paste is kept as a list with the date and where it came from. Deleting a list removes it for everyone.',
      'To take out just some of a list, press Choose properties on it, tick the ones to go (or Tick all), then Remove. The rest of the list stays.',
      'Each property card says when it was added: today, yesterday, or the date.',
    ],
  },
  matchStrength: {
    title: 'Matching clients',
    body: [
      'Each property shows only its best few clients: every Strong one, topped up with Good ones, or the top two Possible ones when nothing fits better. Show all lists everyone.',
      'The same rules as a client\'s Suitable properties decide who can be offered it (their LHA, their area, the kind of place). Clients whose council pays an incentive come first, looser fits last; each line says why they fit and what Keel could expect.',
      'A client referred more than 60 days ago (Team settings, Old referrals) sits below newer ones, marked with how many days old, unless they are a Good or Strong match. An old referral also lowers the chance it ends in a placement.',
      'Strong: area, size and rent all fit. Good: a solid fit, perhaps in the borough next door. Possible: a looser fit, so check with the client first.',
      'Anything to check is written under the client. Tap the chance to see why.',
      'Properties over the premium rent in Team settings are always offered to clients on PIP or in full-time work.',
      'A client on UC alone (no PIP or LCWRA, not working) is never matched above their own LHA where the home is. One the benefit cap applies to is held to the limit for capped clients in Team settings too, £1,100 as standard.',
    ],
  },
  mySettings: {
    title: 'My settings',
    body: ['These only change Keel for you. Your co-worker keeps their own.'],
  },
  teamSettings: {
    title: 'Team settings',
    body: [
      'These rules apply to everyone. Changing them updates tiers, urgent flags and property matches for all of you straight away.',
      'Only the owner can change them. Everyone else can see them.',
    ],
  },
  team: {
    title: 'Team',
    body: [
      'Everyone who can sign in to Keel. Names come from each person\'s My settings.',
      'Only people on the team can open anything. Everyone new starts with homes only: the homes available now, and no clients, officers or figures.',
      'The owner opens more to them when ready: Sees everything (they look, and change nothing) or Sees and changes everything. Set it back to Homes only at any time.',
      'Shut out stops someone seeing Keel straight away. What they did stays, and they can be let back in.',
    ],
  },
  signInCode: {
    title: 'Your sign-in code',
    body: [
      'A second lock on your account. After your password, Keel asks for six figures from an app on your phone, which change every 30 seconds.',
      'The database checks it too, so without the code a password opens nothing at all.',
    ],
  },
  recheck: {
    title: 'Still available?',
    body: [
      'Homes nobody has confirmed for over 7 days, by supplier. Ask on WhatsApp writes one message listing all of theirs, with the rents and nothing about any client.',
      'When they answer, tick the ones that have gone. Those are withdrawn (never deleted) and the rest are marked as confirmed today.',
      'A supplier with no WhatsApp number saved still works: WhatsApp asks who to send it to. Add their number in Settings, Providers.',
    ],
  },
  website: {
    title: 'On the website',
    body: [
      'How many homes keellettings.com is showing now. It shows an available home only when it is ready to send, has a borough and its supplier has confirmed it in the last 30 days, so homes nobody has checked drop off by themselves.',
      'Open the card to see why the others are not there. Confirming a home (Still available? above, or Mark as still free on its card) puts it back.',
      'The website is given the type, area, rent and bills only: never the address, the supplier, notes or anything about a client.',
    ],
  },
  counts: {
    title: 'What the numbers mean',
    body: [
      'Every client is in one group, and the groups add up to All. Active: a lead, referred, at a viewing or on an offer, and not on ice. On ice: the same, but paused until they are ready. Housed: moved in (Placed, and the older Fee invoiced and Fee paid). Lost: closed.',
      'The stages (Lead, Referred, Viewing, Offer) count active clients only, so together they make Active.',
      'Properties: Available, Under offer, Let and Withdrawn add up to All. On the website counts the available homes keellettings.com is showing.',
      'Money: Owed is everything signed up and not paid yet. Coming is offers and viewings. If it all comes in is both together, if every one of them goes ahead.',
      'These mean the same on Home, the Pipeline, Properties, Finances and Weekly numbers.',
    ],
  },
  emailsToFix: {
    title: 'Emails to fix',
    body: [
      'Addresses saved on active clients, their officers or the officer list that would not arrive, such as one with a comma or a missing dot.',
      'Where Keel can tell what was meant it fills it in for you to accept. Nothing changes until you press the button.',
    ],
  },
  auditLog: {
    title: 'Who did what',
    body: [
      'A line each time someone opens a client, or adds, changes or deletes anything. It says which answers changed, never what they said.',
      'Only the owner sees it. Nobody can change or delete a line, and lines go after two years.',
    ],
  },
  personData: {
    title: 'One person\'s details',
    body: [
      'Save a copy makes one page with everything Keel holds about them, to answer a request.',
      'Delete them for good removes them everywhere in Keel. Fees and incentives stay, without their name, because accounts must be kept.',
    ],
  },
  triage: {
    title: 'Triage',
    body: [
      'Keel reads every referral and says how much it needs someone now: Hot (act now), Warm (today), Cool (keep warm) or Parked (on ice, housed or lost), with a score out of 100.',
      'The score goes up for being homeless tonight or urgent, an officer\'s referral, a reply or viewing outcome owed to the officer, a viewing or offer under way, good fits in stock and the money likely. It goes down for missing answers, nothing in stock that fits, and going quiet. Anything late makes a client Hot. Tap "Why" to see the reasons.',
      'The line shows where they are: received, details, replied (officer referrals), matched, sent, viewing, offer, housed. Do next is the one thing to do now; Go opens the card it is done on.',
      'Needs info means answers are missing. Tap it (or Ask) and Keel writes the client a message with only those questions (what their notes already say is offered to save, not asked), to send on WhatsApp, by email or from your Outlook. It then says when you asked, so nobody is asked twice, and suggests asking again after 2 days. When they answer, put the chat or email in the Bin and Keel fills in their answers. The wording is in Team settings, WhatsApp message.',
      'If Meta AI is switched on in your WhatsApp Business app, it can carry on the chat after your message. That is set in WhatsApp, not in Keel.',
      'For an officer\'s referral, Keel drafts the first reply from what fits them and what is missing, with the client\'s first name only. Email it, send it from Outlook or copy it; it is marked as replied when you do.',
    ],
  },
  machine: {
    title: 'The machine',
    body: [
      'Everyone still being housed, on one line: how many are at each station, and how many are late. Tap a station to see who is there.',
      'Do next lists the next thing to do for each client, late first, then the hottest.',
      'Every 15 minutes Keel triages everyone again on its own, even with nobody signed in. A new referral that comes in hot, or a client who turns hot, gets a line on their timeline and a notification. "Checked" says when it last ran.',
    ],
  },
} satisfies Record<string, HelpEntry>;

export type HelpTopic = keyof typeof HELP;
