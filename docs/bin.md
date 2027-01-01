# The Bin: screenshots, pasted words and website enquiries

Read this before you change the Bin, how notes and messages are read, or the website form. Setting up the website's form is
in [website-sync.md](website-sync.md).

## How the page is laid out (`src/features/bin/`)

- `FirstInBin`, who has waited longest, in its box, then `BinRow` lines.
- Paste a screenshot at the top, Add something lower down.

## The contract for what was read

- `src/types/extraction.ts`: shared contract, imported by netlify functions.
- Also EXTRACTION_SCHEMA for Claude's structured output and cleanExtraction(), run on every answer by the function and
  again by the Bin.

## On the server (`netlify/functions/`)

- `intake.ts`: website form to the Bin.
- The same words within a day are filed once.
- Organisations and landlords filed as such.
- `read-screenshot.ts`: Claude reads a Bin screenshot.
- Checks the caller is signed in and on the team (`caller` in lib/push.ts), answers 501 until ANTHROPIC_API_KEY is
  set.
- `lib/prompt.ts`: what Claude is told.

## The files in `src/lib`

### `binWords.ts`

- December 2026 Bin revamp, features/bin: one capture card for a screenshot or pasted words (a website enquiry field
  by field, `readPastedText`, else any message read like a screenshot's words).
- `BIN_STEPS` ticked off while reading.
- Each review card says the kind (`docTypeWords`), how sure (`confidenceWords`, never a bare %), received and from
  where, why it is the same person (`matchReasonWords`).
- The source folds away on a phone.
- `scripts/test-bin.ts`.

### `binProcess.ts`

- 25 December 2026, his ask: the Bin takes one client at a time through three steps, features/bin: BinRow.tsx waiting,
  Start.
- `ReviewCard.tsx` Details with Questions.tsx (`questionsOf`: the answers that decide homes as taps, `matchingGaps`
  behind them; "N homes fit so far" live).
- `BinSteps.tsx` Homes (matchRules, best few ticked; a home with no size recorded is only a maybe, `sizeKnown`, never
  counted or ticked) or Reason (Can't help them: saved, then Lost with why), then Message
  (applicants/ClientMessage.tsx: homes, `waitingMessage` or `clientRejectText`, WhatsApp, email or copy, logged like
  any other send; the officer's reply beside it).
- `readOpen`: which one is open is kept on the device, ids only, 12 hours, gone at sign out.
- One place builds a client from what was read, `asClient`.
- `scripts/test-bin-process.ts`.

### `claudeRead.ts`

- Bin screenshots read by Claude through /api/read-screenshot.
- Null means read on the device.

### `readNotes.ts`

- Form answers from free text.
- `readHouseholdText` reads who is moving in as a whole: any child, "my 13-year-old daughter", "single mum", twins, "I
  have a son", "me and my family", a note starting "Family, needs ..." makes a family ("near my family" does not).
- Grown-up children and relatives are extra adults.
- "2 adults".
- Writing as one person and asking only for a studio or 1 bed, nobody else mentioned, reads as single.
- `readAgeText` reads "I'm 28", "client is 40", "over 35".
- Also used for pasted enquiries.
- The old free-text LHA band is never read or suggested.

### `autoFill.ts`

- Brief A4, A9: empty household, adults, children, age band, bedrooms needed filled from their words, never a typed
  answer.
- When notes or must-haves are saved (useUpdateTriage) and when a client arrives from the Bin.
- `backfillPlan` is the one-off on Team settings, features/settings/Backfill.tsx: the full diff first, written only on
  Fill in.
- `scripts/backfill-dry-run.ts` runs it on supabase/seed.sql.

### `readWishes.ts`

- C2: move by, top-up, who they must live near (anchor) and its postcode, longest journey, women only, garden or
  balcony, from a message.
- Used by parseEnquiry and the Bin.

### `enquiryKind.ts`

- Client, partner or landlord, from a website message's words.
- Also used by intake.ts.

### `binDuplicates.ts`

- `binTwins`: the same words or the same person waiting twice.
- `clientMatches` against the clients as they are now.
- `holdBack`: why Confirm several at once leaves one out.
