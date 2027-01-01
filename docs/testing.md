# Checking a change

Read this before you check a page on screen. The quick checks (build, lint, scripts) are in `CLAUDE.md`.

## Checking the screen without signing in

Sign-in is invite-only and Claude must not enter passwords, so the real app cannot be opened in a preview. Use the harness: it answers every Supabase request from sample rows in memory.

1. Copy `.harness/harness.html` to the repo root and `.harness/__harness.tsx` to `src/`. (Both are git-ignored. If `.harness/` is missing, it has to be rebuilt: an entry file that stubs `window.fetch` for the Supabase URL, stores a fake session with `access_token: 'harness'`, then renders `<App />`. No `.env.local` is needed: without one the app uses `placeholder.supabase.co`, which the stub answers.) Extra query options: `&missing=receivables` makes a table look missing, `&theme=dark`, `&out=1` signed out, `&door=code|setup|out` the other sign-in steps, `&view=1` look only, `&homes=1` homes only, `&slow=2500` slow data, `&outlook=0`.
2. Start the preview (`keel-v2` in `.claude/launch.json`) and open `http://localhost:5173/harness.html?path=/pipeline` (any route after `path=`). A plain reload loads the real app, so always go back through `harness.html`.
3. New table or column? Add sample rows to `db` in the harness copy, and save the improved copy back to `.harness/`.
4. Afterwards: remove the `sb-…-auth-token` entry from the preview's localStorage, stop the preview, and delete the two copies. `npm run build` type-checks everything in `src/`, so a left-over harness can fail the build.
5. Never commit the harness: its sample rows may look like real clients.

Check pages at phone width (375px) as well as desktop. Nothing may scroll sideways: below `lg` the page links (four and More) sit in a dock at the foot of the screen (`Dock` in Shell.tsx; `--dock` is its height, for anything else fixed at the bottom), and the Pipeline is a row list, not a wide table. `&clients=255` loads a busy account for layout checks; Google Fonts cannot load here, so measure with local copies of the real fonts.

## Pitfalls

- Never stop the preview with `pkill -f vite` or `pgrep -f "vite --port" | xargs kill`: the pattern matches the shell
  running the command and kills it.
- Use `fuser -k 5173/tcp`.
- Never put code containing backslashes in a bash heredoc: `\n` turns into a line break and `\b` into a stray control
  byte.
- Use the Edit and Write tools, or write a script file and run it.
- Dates must read the same everywhere: use `shortDate` / `shortDay` / `longDay` / `weekdayName` / `fullDate` /
  `clockTime` in `lib/format.ts`, never `toLocaleDateString` (browsers disagree on "Sep" and "Sept").
