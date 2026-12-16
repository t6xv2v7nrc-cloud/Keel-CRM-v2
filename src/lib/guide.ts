// In-product guidance: the Getting started list on Home (worked out from what Keel already holds, so each step ticks
// itself), What's new (each change in a sentence or two, with where to find it), and the one-time tips on each page.
// What each person has seen is kept on their device.

export interface Step { id: string; title: string; why: string; href: string; done: boolean; owner?: boolean }

export interface StepInput {
  myName: string | null;
  lhaFromGovUk: boolean;
  businessMissing: number;
  properties: number;
  officers: number;
  outlookSetUp: boolean;
  outlookConnected: boolean;
  pushOn: boolean;
  people: number;
}

/** The setting-up steps, in order; `owner` ones are for the owner to do (Team settings). */
export function gettingStarted(x: StepInput): Step[] {
  return [
    { id: 'name', title: 'Put your name in', why: 'It signs your WhatsApp messages and emails, and shows who did what.', href: '/settings#you', done: !!x.myName?.trim() },
    { id: 'lha', title: 'Load the gov.uk LHA rates', why: 'Matching and the Mailer then use the real figures, with their source and date.', href: '/settings?tab=team#lha', done: x.lhaFromGovUk, owner: true },
    { id: 'business', title: 'Add your business details', why: 'Redress, client money protection and the rest print at the foot of every Mailer email.', href: '/settings?tab=team#business', done: x.businessMissing === 0, owner: true },
    { id: 'properties', title: 'Paste your first property list', why: 'Each property then shows the clients it suits, best first.', href: '/properties', done: x.properties > 0 },
    { id: 'officers', title: 'Fill the officer list', why: 'The Mailer only ever emails officers on it who may be emailed.', href: '/councils?tab=officers', done: x.officers > 0 },
    { id: 'outlook', title: 'Connect your Outlook', why: 'Send from Outlook in one click, and officers\' emails come in by themselves.', href: x.outlookSetUp ? '/settings#myoutlook' : '/settings?tab=team#outlook', done: x.outlookConnected },
    { id: 'push', title: 'Turn on notifications on this device', why: 'Hear about a nomination or a viewing even when Keel is closed.', href: '/settings#notifications', done: x.pushOn },
    { id: 'team', title: 'Bring your co-worker in', why: 'Invite them from the Supabase dashboard; Keel then shows who did what.', href: '/settings?tab=people', done: x.people > 1, owner: true },
  ];
}

export interface NewThing { id: string; date: string; title: string; body: string; href?: string; where?: string }

/** Newest first. An id is never reused: what someone has seen is remembered by it. */
export const WHATS_NEW: NewThing[] = [
  { id: '2026-12-16-client-folded', date: '2026-12-16', title: 'Folded client pages', body: 'A client\'s page now opens with every card folded, Triage included, each with a number by its title: questions to ask on Profile, a message waiting for a reply on Notes, viewings to record or outcomes owed on Progress, overdue money on Finances, best matches not sent yet on Suitable properties, a next step due. Gold means late. Folded, Triage still says what to do next.', where: 'Each client\'s page' },
  { id: '2026-12-16-home-folded', date: '2026-12-16', title: 'A tidier Home', body: 'Every card on Home now starts folded, with a number by its title saying how many things inside want you: blue when they are waiting, gold when one is late, overdue or urgent. Tap a title to open it; the ones you keep open stay open on that device.', href: '/', where: 'Home' },
  { id: '2026-12-16-councils', date: '2026-12-16', title: 'Mailer and Councils are one page', body: 'Councils now holds everything to do with housing officers: Alerts, Monthly digest and All properties to send properties, Officers for the list itself (who may be emailed, opt-outs, leavers, pasting new ones) and Schemes. Old Mailer links still land on the right tab.', href: '/councils', where: 'Councils, in the top bar' },
  { id: '2026-12-16-two-adults', date: '2026-12-16', title: 'No studios for two adults', body: 'Two or more adults moving in (a couple, or someone with a grown-up son or daughter) are never offered a studio or a room, whatever they asked for. Keel counts the adults from the record, or from their own words when the record does not say.', where: 'Suitable properties on each client' },
  { id: '2026-12-13-triage', date: '2026-12-13', title: 'Triage on every referral', body: 'Each client now shows how hot they are (Hot, Warm, Cool), where they are on the line from received to housed, and the one thing to do next. For an officer\'s referral, Keel drafts the first reply from what fits them; email it, send it from Outlook or copy it. Referrals in the Bin get a first read before you confirm them.', where: 'The top of each client\'s page, and the Bin' },
  { id: '2026-12-13-machine', date: '2026-12-13', title: 'The machine', body: 'Home shows everyone on one line: how many are at each station, how many are late, and what to do next for each, late and hottest first. Every 15 minutes Keel triages everyone again by itself and tells you when a client turns hot. The Pipeline can sort Hottest first.', href: '/', where: 'Home, The machine' },
  { id: '2026-12-13-look', date: '2026-12-13', title: 'The Keel Lettings look', body: 'Keel now wears the Keel Lettings logo and colours: navy, royal blue and gold, with a new icon for your browser and home screen. If the old icon stays on your phone, remove Keel from the home screen and add it again.' },
  { id: '2026-12-13-map', date: '2026-12-13', title: 'A map made for phones', body: 'Each pin shows its rent. Tap one and a panel opens with the property, how its rent sits against the LHA, its best clients and directions. Zoomed out, homes gather by postcode district. Full screen and Near me sit at the top right.', href: '/properties', where: 'Properties, Map' },
  { id: '2026-11-21-sar', date: '2026-11-21', title: 'Exempt from the shared rate', body: 'Mark an under-35 exempt from the shared rate (a hostel stay of 3 months or more, a care leaver under 25, domestic abuse, MAPPA) and they are matched at the 1 bed rate, so studios and 1 beds show. Keel suggests it when they are in a hostel or their notes mention an exemption.', where: 'Client details, Shared rate exemption' },
  { id: '2026-11-21-out-of-area', date: '2026-11-21', title: 'Out of borough for temporary accommodation', body: 'Clients in temporary accommodation or homeless tonight now see affordable places outside their areas too, marked as such. Every client\'s list puts what they can afford first, then the nearest, then the rest.', where: 'Suitable properties on each client' },
  { id: '2026-11-21-rent-rule', date: '2026-11-21', title: 'Rents that follow the LHA', body: 'Tick Rent follows the LHA on a provider and their rent is the lower of their maximum and the property\'s own LHA. Set rents shows every property that differs before changing any. Every London and home counties postcode district now has its LHA area.', href: '/settings?tab=providers', where: 'Settings, Providers' },
  { id: '2026-11-21-tiers', date: '2026-11-21', title: 'Suggested tiers', body: 'Tiers can now test an officer referral, their council\'s scheme, the shared rate exemption and the age band. Use the suggested tiers puts officer referrals first and gives families their own tier.', href: '/settings?tab=team', where: 'Team settings, Tier logic' },
  { id: '2026-11-21-finances', date: '2026-11-21', title: 'Sign-up and Invoiced', body: 'A client moving in opens the sign-up step on their Finances card: the partner, how Keel is paid, who it is split with and the share, who invoices. Raising an invoice marks it Invoiced, and the next number never repeats one already used.', href: '/finances?view=placements' },
  { id: '2026-11-21-outreach', date: '2026-11-21', title: 'WhatsApp outreach results', body: 'Each client shows what came of messaging them: Messaged, Replied, No reply, Not on WhatsApp or AI locked. Paste results from outside Keel on the Pipeline. Team settings can move clients with no reply to Lost after a number of days.', href: '/pipeline', where: 'Pipeline, WhatsApp outreach results' },
  { id: '2026-11-21-settings', date: '2026-11-21', title: 'Settings that agree', body: 'Targets say when the week, month and year disagree, focus boroughs suggest where your stock is, the limit on UC alone follows each client\'s LHA, and a property marked not ready carries a banner and is never sent.', href: '/settings?tab=team' },
  { id: '2026-10-28-awaiting', date: '2026-10-28', title: 'Awaiting reply', body: 'The top of the Pipeline lists everyone who messaged Keel and has not heard back, in red after 24 hours. Reply opens WhatsApp with them and takes them off the list.', href: '/pipeline' },
  { id: '2026-10-28-matching', date: '2026-10-28', title: 'Only places they would take', body: 'A client who asked for a 1 bed is no longer offered studios or rooms; anyone needing step-free only sees places known to be ground floor or with a lift; places too far from who they must live near, outside a landlord\'s rules or not women only are left out. Over their LHA is fine within the top-up they can pay. Their list now puts self-contained, nearest and with photos first, and suggests only the best 1 to 3.', where: 'Suitable properties on each client' },
  { id: '2026-10-28-home-needs', date: '2026-10-28', title: 'What the home must be', body: 'Each client now has a move-by date, the top-up they can pay, who they must live near and how far they will travel, women only and a garden or balcony. Keel fills them in from their first message where it can.', where: 'Client details, What the home must be' },
  { id: '2026-10-28-confirmed', date: '2026-10-28', title: 'Confirmed available', body: 'Tap Confirmed available on a property once the provider says it is still free. After 7 days without, every match on it says in red to check first. Properties also record photos or video, bills, women only and the landlord\'s own rules.', href: '/properties' },
  { id: '2026-10-28-client-data', date: '2026-10-28', title: 'Tidier client records', body: 'Who is moving in, their age band and the bedrooms they need are filled in from their own words when empty (never over what you typed), with Check household when the two disagree. Families are paid the LHA for the bedrooms they asked for. A tier with missing answers says Needs info and what is missing, and the Pipeline can show everyone missing their age.', href: '/settings?tab=team', where: 'Team settings, Fill in from their notes' },
  { id: '2026-10-27-old-referrals', date: '2026-10-27', title: 'Old referrals sit lower', body: 'On each property\'s list, clients referred more than 60 days ago go below newer ones and show how many days old they are, unless they are a Good or Strong match. Change the 60 days in Team settings, Old referrals.', href: '/properties' },
  { id: '2026-10-27-speed', date: '2026-10-27', title: 'Faster between pages', body: 'Properties, the Pipeline and Home now open in a fraction of a second: matches are worked out once and kept, and long lists draw their first rows straight away and the rest as you scroll.' },
  { id: '2026-10-27-lists', date: '2026-10-27', title: 'Remove single properties from a saved list', body: 'In Saved lists, Choose properties opens a list so you can tick the ones to remove and keep the rest. Each property card also says when it was added.', href: '/properties', where: 'Properties, Saved lists' },
  { id: '2026-10-22-prospects', date: '2026-10-22', title: 'Easy money or hard work', body: 'Every client a property suits now shows a fit score out of 100, the chance it ends in a placement, and what that is worth. Easy money and Hard work stand out, each property names its best bet, and the list puts the most money likely first. Tap the chance to see why.', href: '/properties', where: 'Properties, and Suitable properties on each client' },
  { id: '2026-10-22-buildings', date: '2026-10-22', title: 'Turned down once, not offered again', body: 'When a client turns a place down, no other flat in that building is offered to them. Clients who need step-free are never offered an upper floor with no lift, and families are steered towards lower floors.', href: '/properties' },
  { id: '2026-10-21-pipeline-stars', date: '2026-10-21', title: 'Star clients on the Pipeline', body: 'Tap the star by a client to pin them to the top of your Pipeline; your stars are your own. Each client also shows when their referral was received, and Sort by Recently received puts the newest first.', href: '/pipeline', where: 'Pipeline, or the star on a client\'s page' },
  { id: '2026-10-20-paste-officers', date: '2026-10-20', title: 'Paste officers onto the list', body: 'Paste a spreadsheet, the To line of an email, or signatures, and Keel reads out each officer\'s name, email, phone, job title and council for you to look over and add. Anyone already on the list just gets their blanks filled in.', href: '/councils?tab=officers', where: 'Councils, Officers, Paste officers' },
  { id: '2026-10-20-mailer', date: '2026-10-20', title: 'A tidier Mailer', body: 'Each property is one clear row with its rent against the LHA, and writing an email goes in three steps: who it goes to, the email, and sending it.', href: '/councils' },
  { id: '2026-10-20-notifications', date: '2026-10-20', title: 'Notifications', body: 'The bell at the top shows what needs you: replies due to officers, viewings coming up, new things in the Bin, payments overdue. New ones pop up while you work, and your phone can get them when Keel is closed.', href: '/settings#notifications', where: 'Settings, My settings, Notifications on this device' },
  { id: '2026-10-20-feel', date: '2026-10-20', title: 'A livelier Keel', body: 'Buttons give when you press them and spin while they work, folded cards open smoothly, messages slide in with a close button, and numbers count up on Home. Switched off if your device asks for less motion.' },
  { id: '2026-10-20-guide', date: '2026-10-20', title: 'Getting started and tips', body: 'Home lists the setting-up steps and ticks them off by itself, and each page has a one-time tip.' },
  { id: '2026-10-19-outlook', date: '2026-10-19', title: 'Outlook in Keel', body: 'Send Mailer emails, viewing outcomes and invoices from your own Outlook in one click. Officers\' emails come in by themselves: replies to the client\'s timeline, nominations to the Bin.', href: '/settings#myoutlook', where: 'Settings, My settings, Your Outlook' },
  { id: '2026-10-19-map', date: '2026-10-19', title: 'Housing officers on the map', body: 'Properties, Map shows a square per council with its officers; click one to see who can be emailed and their clients.', href: '/properties' },
  { id: '2026-10-19-all', date: '2026-10-19', title: 'Send all properties at once', body: 'Every property ready to send, by area, as one email, one WhatsApp or a spreadsheet.', href: '/councils?tab=all', where: 'Properties, Send all properties' },
  { id: '2026-10-19-fold', date: '2026-10-19', title: 'Cards fold away', body: 'Fold any card from its header, and the Properties list from Cards: Folded. Keel remembers it on each device.', href: '/properties' },
  { id: '2026-10-19-hmo', date: '2026-10-19', title: 'HMO studios count as 1 beds', body: 'An HMO studio is measured against the 1 bed LHA and offered like any studio. Only HMO rooms use the shared rate.' },
  { id: '2026-10-19-whatsapp', date: '2026-10-19', title: 'More on WhatsApp', body: 'Send a client\'s matches to their officer, a Mailer alert or digest, a client to a landlord, or ask a housed client to recommend Keel.' },
];

/** The one-time tip on each page: what to know first. */
export const TIPS = {
  properties: 'Each client shows a fit score, the chance it ends in a placement and what it is worth: tap the chance for why. The list puts the most money likely first; fold the cards (Cards: Folded) to scan it quickly.',
  mailer: 'Alerts send one property to the officers whose clients it suits; Monthly digest picks the best few for a borough; All properties sends the lot. With Outlook connected, Send from Outlook does it in one click.',
  bin: 'Paste a screenshot anywhere (Ctrl or Cmd and V), drop an image here, or paste an enquiry email. With Outlook connected, officers\' nominations land here by themselves.',
  pipeline: 'Star a client to pin them to the top. Sort by Recently received for the newest referrals, or Recently contacted to see who has gone quiet.',
  client: 'Every card starts folded: the number by a title is what wants you there, gold when it is late. Arrange, at the top, puts the cards in your own order. Share sends their details to a landlord once they have agreed.',
  councils: 'Paste officers adds a whole list at once, from a spreadsheet, an email or signatures. One click marks an officer opted out or left, and every email list keeps to it.',
  finances: 'The ghost total is everything owed plus a fee for every client with a viewing booked or further on: the whole pipeline, if it all came in.',
} as const;
export type TipId = keyof typeof TIPS;
