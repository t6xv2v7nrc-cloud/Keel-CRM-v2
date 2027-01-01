# Keel CRM

The CRM for Keel Lettings Ltd: clients on Universal Credit and other benefits, the homes that fit them, the councils that refer
them, and the money it brings in.

- How to work on it, and where everything lives: [CLAUDE.md](CLAUDE.md)
- The detail of each part: [docs/](docs)
- The plan it was first built from, for history: [docs/old/KEEL_CRM_PLAN.md](docs/old/KEEL_CRM_PLAN.md)

## Stack

React 18, Vite and TypeScript, Tailwind 4 with CSS tokens, Supabase (Postgres, Auth, Storage, RLS), Netlify Functions, the
Claude API, TanStack Query, React Router, Leaflet.

## Run locally

```sh
cp .env.example .env.local   # fill in Supabase URL + anon key
npm install
npm run dev
```
