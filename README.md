# Weeks

A personal habit-tracking PWA. Full spec in [`spec/habit-tracker-dev-brief.md`](spec/habit-tracker-dev-brief.md) and [`spec/design-reference.html`](spec/design-reference.html); implementation decisions not covered by the spec are logged in [`DECISIONS.md`](DECISIONS.md).

## Setup

```bash
npm install
cp .env.local.example .env.local
# fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_TOKEN
```

Run the schema migration (`supabase/migrations/0001_init_schema.sql`) in the Supabase SQL editor — there's no migration runner wired up, that file is the source of truth and must be kept in sync manually with any schema change made directly in Supabase.

```bash
npm run dev     # dev server
npm run test    # unit tests (engine, sync, editor — no live DB needed)
npm run seed    # populate the 5 design-reference example habits with sample history
```

The app requires a running Supabase project and a valid `APP_TOKEN` to load past the token gate — there's no offline/mock mode in the shipped app (mock data exists only in tests).

## Deploying to Vercel

Exactly three environment variables, all server-only — set these as **Production** env vars in the Vercel project dashboard (Settings → Environment Variables). No `NEXT_PUBLIC_*` variable is needed for anything: the app never ships a Supabase key to the browser (see "No client-side Supabase key" below).

| Name | Where to get it |
|---|---|
| `SUPABASE_URL` | Supabase dashboard → Settings → API → Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase dashboard → Settings → API → `service_role` secret key |
| `APP_TOKEN` | Any secret string you choose (`openssl rand -hex 32`) — this is what gates the token screen and the Siri endpoint |

Before the first deploy, confirm `supabase/migrations/0001_init_schema.sql` has been run against whichever Supabase project these env vars point at (see "Setup" above) — there's no migration runner, so a fresh Supabase project needs this pasted into its SQL editor manually.

## Siri Shortcut endpoint

`POST /api/log` logs a habit by voice. Build two Shortcuts per person against this — one for tasks isn't a thing here, it's just "Add WAWAA-style" one-shot logging: dictate a habit name, optionally a count, and it increments that habit's current period.

Request body (all fields in the JSON body, not headers):

```json
{
  "token": "your-app-token",
  "habit": "Gym",
  "date": "2026-07-19",
  "count": 1
}
```

- `token` — required, must match `APP_TOKEN`.
- `habit` — required, case-insensitive fuzzy match against your habit names (forgives small dictation slips).
- `date` — optional, ISO `YYYY-MM-DD`, defaults to the server's own "today" if omitted. The Shortcut should always pass its own device-local date explicitly so logs land on the correct day regardless of server timezone.
- `count` — optional, defaults to `1`. This **increments** the period's current count (not "set to") and is capped at the requirement — you can't over-log past what's needed.

curl equivalent:

```bash
curl -X POST https://your-deployment.vercel.app/api/log \
  -H "Content-Type: application/json" \
  -d '{"token":"your-app-token","habit":"Gym"}'
```

Response:

```json
{
  "success": true,
  "habit": "Gym",
  "count": 2,
  "required": 3,
  "message": "Gym logged, 2 of 3 this week"
}
```

Speak `message` back via the Shortcut for the "Gym logged, 2 of 3 this week"-style confirmation. On failure (`"success": false`), `error` has a short, speakable reason (unknown habit, no schedule covering that date, etc.) — the response is always `200` for these expected/speakable failures so the Shortcut can read `error` aloud; only auth failures (`401`) and malformed requests (`400`) use non-200 status codes, and an actually unexpected server error returns `500` with a generic message (never a raw stack trace).

## Architecture

- **Stack**: Next.js (App Router) on Vercel, Supabase Postgres, deployed to Vercel.
- **Auth**: single shared token (`APP_TOKEN`), entered once at a gate screen and stored in `localStorage`, sent as `x-app-token` on the web app's own API calls (`/api/habits`, `/api/logs`) or as a body field on the Siri endpoint (`/api/log`) per the brief's literal request shape for that one.
- **No client-side Supabase key** — every read/write goes through this app's own server routes using the service-role admin client (`src/lib/supabase/admin.ts`); RLS is enabled on every table with no policies as a backstop.
- **Engine** (`src/lib/engine/`): pure functions turning schedule versions + logs into periods, status, streaks, and stats — unit-tested independent of any UI or backend. See `spec/habit-tracker-dev-brief.md` §3–4 and `DECISIONS.md` for the version-boundary/streak-freeze/rolling-rate rules this encodes.
- **Sync** (`src/lib/sync/`): optimistic local logging behind a `LogBackend` interface, tested against an in-memory fake (`InMemoryLogBackend`) and backed for real by `ApiLogBackend`.
- **Renderer** (`src/lib/render/`, `src/components/week-row/`): one shared component serves the main weekly view, the detail view's history, and the creation sheet's live preview.

## Known gaps

Notifications, a yearly view, elapsed-mode every-N, and multi-user auth are deliberately out of scope (brief §12).
