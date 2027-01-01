# Who can see what: sign-in, access, privacy and secrets

Read this before you change sign-in, the team, access rules, the log, privacy, anything a signed-out or homes-only person
can reach, outside addresses, or keys.

## House rules

### Who uses Keel

- Ridwan (owner) is the only person using Keel today (1 January 2027), but it is built for a team. Ridwan invites
  people from Settings, Team (a link he sends himself).
- An account made any other way opens nothing until he lets it in there.
- Claude never creates accounts, makes invite links or enters passwords.

### New people see no clients

- New people see no clients and no figures (25 December 2026, Ridwan's ask): everyone invited or let in starts on
  "Homes only" (`limited`, 0050), and only he opens more, in Settings, Team.
- They get features/auth/HomesOnly.tsx (App.tsx `Inside`) instead of Shell, reading `keel_homes()` alone.
- Every table refuses them. Never make another level the start, never give that page client counts, supplier, notes,
  LHA or money, and give anything new for them its own safe function, never a table.

### Access and the log

- Access (24 December 2026, from an outside evaluation he asked to be built): owner, member (sees and changes), viewer
  (sees only) or limited (homes only), kept in `team_members`.
- Opening a client, changing, deleting, sharing and exporting are logged.
- Only the owner reads the log. Never put a client's answers in the log or in a function's logs.

### Outside addresses

- A page that needs a new outside address (map, font, script, API) must have it added to the Content-Security-Policy
  in netlify.toml, or the browser refuses it.
- Changing the theme script in index.html changes its fingerprint there (scripts/test-security.ts checks both).
- Check with a production build served with those headers, not the dev server.

## Keys

| Var | Where |
|---|---|
| `VITE_SUPABASE_URL` | client (.env.local + Netlify) |
| `VITE_SUPABASE_ANON_KEY` | client (.env.local + Netlify) |
| `SUPABASE_SERVICE_ROLE_KEY` | Netlify function env ONLY |
| `ANTHROPIC_API_KEY` | Netlify function env ONLY; turns on Claude reading Bin screenshots (off without it) |
| `INTAKE_SECRET` | Netlify function env ONLY; the key the website's form sends to /api/intake |
| `OWNER_EMAIL` | Netlify function env |

Never commit `.env.local`. Never expose the service role key or Anthropic key to the client.

## Invites (`netlify/functions/invite.ts`)

- The owner makes an invite link in Settings, Team and sends it by hand.
- The link lands on `/#join=...`.
- Supabase sends no email.

## The files in `src/lib`

### `security.ts`, `session.ts`

- `src/features/auth/`.
- 24 December 2026, the evaluation's fixes: `doorStep` from the database's `keel_door` (0047): in, not on the team,
  type the code, set up a code.
- Sign out after so many hours with nobody there (Team settings `security.signOutHours`, 24 as standard), which clears
  what Keel kept on the device (`forgetsOnSignOut`).
- `isWrite`: supabase.ts refuses every write for a look-only person before it is sent.

### `securityHooks.ts`

- Accounts, access, invite links, the log, one person's record, erase, giving clients to someone.
- Settings, Team is TeamTab.tsx, Settings, Security is SecurityTab.tsx, the code's own steps
  features/security/CodeSetup.tsx.
- Shared bits in features/settings/pieces.tsx.

### `privacy.ts`

- The log in words from `audit_log`, how long details are kept (it lists, never deletes by itself), one person's
  details as a page to save, the privacy notice wording.
