# Wavjor

AI-powered trading and investment analytics platform. Next.js 15, TypeScript, Tailwind CSS, shadcn/ui, Supabase, Stripe, OpenAI.

## Getting started

```bash
pnpm install
cp .env.example .env.local   # already done locally; fill in real values as each phase adds them
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Script                              | Purpose                |
| ----------------------------------- | ---------------------- |
| `pnpm dev`                          | Start the dev server   |
| `pnpm build`                        | Production build       |
| `pnpm lint`                         | ESLint                 |
| `pnpm typecheck`                    | TypeScript, no emit    |
| `pnpm format` / `pnpm format:check` | Prettier write / check |

## Supabase (local development)

The Supabase CLI is a project dev dependency (`pnpm exec supabase ...`). Config lives in `supabase/config.toml`; migrations in `supabase/migrations/`.

Manual one-time steps (require your own Supabase account / local Docker — not run by CI):

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) — required for `supabase start` to run local Postgres/Auth/Storage.
2. `pnpm exec supabase login` — interactive browser login.
3. `pnpm exec supabase link --project-ref <your-project-ref>` — links this repo to a real Supabase project (create one at [supabase.com](https://supabase.com) first).
4. `pnpm exec supabase start` — starts the local stack.

## Dev preview mode

Set `NEXT_PUBLIC_DEV_PREVIEW=true` in `.env.local` to review the `(app)` shell (dashboard, sidebar, topbar, settings) with a fake signed-in user, without a real Supabase project. Visiting `/` goes straight to `/dashboard`; a "Preview mode" badge appears in the topbar; profile/password forms show a success toast but don't persist anything.

This only ever activates when `NODE_ENV=development` (i.e. `pnpm dev`) — it's structurally impossible for it to affect `pnpm build`/production, and it isn't set in CI.

## Project status

Implementation is being built phase by phase per the approved architecture plan. See task history for what's shipped.
