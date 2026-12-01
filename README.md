# Tsukue

A tactile, editorial blog template built with Astro, React, and Hono. Designed to feel like a physical desk with paper cards scattered across a wooden surface — warm, material, and distinctly personal.

**[Live Demo →](https://tsukue.angine.tech)**

---

## Features

### Working today

- **Tactile Desk Homepage** — Posts as paper cards scattered on a warm wood surface; one card focused at a time, with wheel, drag, dot, and arrow-key navigation that all agree
- **Static-First Architecture** — Cards are real links and articles are real semantic HTML, readable without JavaScript
- **Multilingual Content** — One MDX file per language, grouped by `translationKey`
- **Configurable Routing** — Flat or prefixed post routes, flat or prefixed locale routes
- **Article Partials** — Chrome-free fragments at `/partials/*` for in-app article expansion
- **Card-to-Article Expansion** — Clicking a fully visible article card centres and opens it together; clipped cards only centre on the first click. Visibility is captured before browser focus can move the rail. Focus and URL update immediately; centring starts with expansion once the article HTML is ready, not as a separate first stage. The card grows into the article sheet as one shared-layout transition, and collapses back on Escape or browser Back
- **One Page Per URL** — Landing on an article or the About page directly gives the same desk with the same sheet open, adopted from the server-rendered markup rather than re-fetched
- **Comments API** — `GET /api/comments` returns approved comments only; `POST /api/comments` validates, verifies Turnstile, rate-limits, detects duplicates and stores everything as _pending_. Addresses are hashed for lookup and encrypted for sending; IPs are salted-hashed, never stored raw
- **Comment Thread** — A reader-facing thread and form at the foot of every article sheet, inside the same island, so it works the same whether the card was clicked or the URL was opened directly. Bodies render as plain text with only `http(s)` links linkified; nothing a reader types can become markup
- **Moderation Dashboard** — A queue at `/admin` for approving, hiding, deleting and marking comments as spam, plus replies published as the site author. Every action is written to an audit log, and the API behind it refuses anything unauthenticated
- **Newsletter** — Double opt-in requires an explicit confirmation form submission, not an email scanner's GET. Authenticated campaigns snapshot recipients atomically and continue in bounded batches, with persisted delivery outcomes
- **SEO** — Canonical URLs, `hreflang` alternates, RSS, sitemap, and robots.txt
- **Build-Time Content Validation** — Reserved slugs, conflicting routes, duplicate translation pairs, unsupported language tags, and drafts fail the build
- **CSS-Only Textures** — Paper grain and wood grain drawn with gradients; the site requests no texture images
- **Reduced Motion** — Desk scatter and sheet transitions respect `prefers-reduced-motion`

### Planned

- **Reader Replies** — The API and schema support replies one level deep and the dashboard publishes the author's; readers have no reply control yet
- **Reply notifications** — A reply is stored and displayed, but nobody is emailed about it yet

## Tech Stack

| Layer       | Technology                                        |
| ----------- | ------------------------------------------------- |
| **Site**    | Astro 6, React 19, Tailwind CSS v4, Framer Motion |
| **Backend** | Hono, Cloudflare Pages Functions, D1              |
| **Content** | MDX, Astro Content Collections                    |
| **Mail**    | Provider-agnostic adapter (pluggable)             |
| **Spam**    | Cloudflare Turnstile                              |
| **Package** | pnpm workspaces                                   |

---

## Quick Start

### Prerequisites

- Node.js `>=22.13.0` (Node 24 LTS recommended; SQL regressions use built-in `node:sqlite`)
- pnpm (`npm install -g pnpm`)

### 1. Use this template

```bash
# Clone the template
git clone https://github.com/angine04/tsukue.git my-blog
cd my-blog

# Install dependencies
pnpm install
```

**If you are forking this for your own site**, change the two resource names in
`wrangler.toml` before deploying. They are the template's, and deploying with
them unchanged would target the template's own Pages project and database:

```toml
name = "your-project-name"          # also your *.pages.dev subdomain
[[d1_databases]]
database_name = "your-db-name"
database_id = "<your database id>"  # from `wrangler d1 create`
```

Create your own with `wrangler pages project create` and `wrangler d1 create`.
The project name is permanent — it becomes your `*.pages.dev` subdomain and
Cloudflare cannot rename it, so pick it deliberately.

### 2. Configure your site

Edit `packages/config/src/site.ts`:

```typescript
export const SITE_NAME = "Your Blog";
export const SITE_DESCRIPTION = "Your tagline.";
export const SITE_URL = "https://yourdomain.com"; // must match the deployed domain
export const AUTHOR_NAME = "Your Name";
export const AUTHOR_ROLE = "Writer & Engineer";
```

These constants feed the wordmark, About card, page titles, canonical URLs,
sitemap and RSS. A fork must also change the Pages/D1 identifiers in
`wrangler.toml` and the `--project-name` argument in the root `deploy:cf` script.

### 3. Add your content

Create MDX files in `apps/web/src/content/posts/en/` (or other language folders):

```yaml
---
title: "On Slowness in a Fast World"
description: "A short essay about speed, attention, and deliberate work."
date: 2026-05-28
lang: en
translationKey: on-slowness-in-a-fast-world
slug: on-slowness

draft: false
tags: [essays, attention]

card:
  kind: article
  color: ivory
  variant: wide
  rotation: -0.8
  accent: brown
---
Your article content here.
```

Everything except the `card` block is required. The schema is strict, so an
unrecognised key fails the build rather than being ignored — a typo in
`translationKey` or `card.color` is an error, not a silently defaulted card.
The file must also live at `src/content/posts/<lang>/<slug>.mdx`.

### 4. Run locally

Copy the committed local examples and prepare local D1 before starting the API:

```bash
cp .env.example .env
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
```

Keep all mail settings absent unless deliberately testing a local mail sink.

Two processes, because Cloudflare Pages Functions are not part of the Astro dev
server — `astro dev` renders pages, `wrangler pages dev` runs `/api/*` against
your local D1.

```bash
# Terminal 1 — pages, with fast refresh
pnpm dev

# Terminal 2 — the API and local D1 on :8788
pnpm dev:api
```

`pnpm dev` proxies `/api/*` to `:8788` (see `astro.config.mjs`), so the browser
only ever talks to the Astro origin and comments work in development. Override
the port with `API_DEV_PORT` if you move it.

Running `pnpm dev` alone is fine for layout and content work: `/api/*` will fail
to connect, which the comment section tolerates rather than breaking the page.

### 5. Build for production

```bash
# Build and validate the static site; Pages/Wrangler bundles Functions at deploy
pnpm build
```

---

## Project Structure

```
tsukue/
├── apps/
│   └── web/              # Astro frontend (desk UI, articles, admin)
├── functions/            # Hono API functions (Cloudflare Pages)
│   └── api/
│       └── [[path]].ts
├── packages/             # Shared packages
│   ├── config/           # Routes, i18n, site metadata
│   ├── schemas/          # Zod validation schemas
│   ├── types/            # TypeScript types
│   ├── api/              # Comment/admin/newsletter APIs, D1, validation, crypto
│   └── mail/             # Mail provider abstraction
├── migrations/           # D1 database migrations
└── wrangler.toml         # Cloudflare Pages configuration
```

`functions/` holds one file because every file there becomes a route. The
comment API lives in `packages/api` and is mounted by that entry point,
which also keeps it testable without a running Worker.

---

## Customization

### Route Modes

The template supports configurable article URLs:

- **Flat**: `/on-slowness`
- **Prefixed**: `/posts/on-slowness`

Edit `packages/config/src/routes.ts` to change the default.

### Languages

Add new language folders in `apps/web/src/content/posts/`:

```
posts/
├── en/
├── zh-Hans/
├── zh-Hant/
├── ja/
└── ko/
```

### Cards

Each post can specify card metadata in frontmatter:

```yaml
card:
  kind: article # article | about | note
  color: ivory # ivory | sand | olive | terracotta | warm-paper
  variant: wide # wide | compact | name-card
  rotation: -0.8 # degrees (-5 to +5)
  accent: brown # brown | rust | forest | slate
```

### Styling

Design tokens are declared in `apps/web/src/styles/tokens.css` as a Tailwind
`@theme` block, so each one is both a CSS variable and a utility:

```css
@theme {
  --color-desk-base: #8a5f3e;
  --color-paper-ivory: #f2eadc;
  --color-ink: #231b16;
  --shadow-card-rest: …;
}
```

That means `bg-paper-ivory` in markup and `var(--color-paper-ivory)` in a
stylesheet are the same value. Add a token once, there, and use it either way.
Layout, spacing, type and form controls are utilities on the markup; paper,
texture, shadow, rotation and motion stay in `desk.css`, `cards.css`,
`article.css` and `mdx.css`.

### Desk gestures

The desk contains horizontal overscroll at both the rail and the viewport.
Outward horizontal wheel gestures are cancelled even at the first or last
card, instead of escaping into browser Back/Forward navigation. Pure vertical
wheel input at an edge, pinch zoom and navigation shortcuts remain available.
Viewport protection is released while a reading sheet is open and does not
apply to ordinary pages. OS/browser-chrome edge gestures outside the page are
not controlled by this policy.

### Card transitions

Shared-layout article openings keep the paper opaque while a separate backdrop
layer fades in. Fading the modal container would also hide the arriving paper
after its source card unmounts, leaving blank frames during the handoff.
About sheets retain their own fade, and direct article landings remain instant.
Static/no-JS article routes keep a fully painted backdrop without animation.

### Fonts

Fonts are self-hosted via [fontsource](https://fontsource.org/) packages:

- **Newsreader** (serif) — `@fontsource/newsreader`
- **Cabin** (sans) — `@fontsource/cabin`
- **Monaspace Argon** (code) — `@fontsource/monaspace-argon`

CJK text falls back to each language's own system stack. To customize, edit the
stacks and their `:lang()` blocks in `apps/web/src/styles/global.css`.

---

## Deployment

### Cloudflare (Recommended)

The project deploys as a single Cloudflare Pages site with API functions running at `/api/*`.

#### Option 1: Dashboard Git Connection (Default)

Connect your repository in the Cloudflare Pages dashboard. The project will auto-deploy on every push to `main`.

| Setting                    | Value                                     |
| -------------------------- | ----------------------------------------- |
| **Build command**          | `pnpm install && pnpm --filter web build` |
| **Build output directory** | `apps/web/dist`                           |

The `functions/` directory at the repo root is automatically detected by Cloudflare Pages.

#### Option 2: GitHub Actions (Optional)

A deploy workflow is included at `.github/workflows/deploy.yml` but disabled by default. To enable it:

1. Set these secrets in your repository settings:
   ```
   CLOUDFLARE_API_TOKEN
   CLOUDFLARE_ACCOUNT_ID
   ```
2. Uncomment the `push` trigger in `.github/workflows/deploy.yml`
3. Comment out or remove the `workflow_dispatch` trigger

**Note:** Don't enable both dashboard git connection and GitHub Actions — they will conflict.

#### Manual Deployment (CLI)

```bash
# Deploy everything (static site + API functions)
pnpm deploy:cf
```

### Protecting the admin dashboard

`/admin` and `/api/admin/*` must both be covered. Covering only the page leaves
the API reachable — the dashboard is just a client for it:

See [Cloudflare Access setup](./CLOUDFLARE_ACCESS.md) for the dashboard checklist
covering private previews, production admin routes, Pages variables, and
verification. Access setup is pending and does not block local development;
deployed admin operations remain unavailable until authentication is configured.

The API verifies Access JWTs with `jose`, restricting the algorithm to RS256 and
checking the signature, issuer, audience, required expiry, and any `nbf` claim.
It does not trust an identity merely because a request reached the Function.

Authentication is a replaceable boundary: `admin/identity.ts` defines the
provider-neutral result, `admin/cloudflare-access.ts` owns Access headers and
verification, and `admin/auth.ts` selects the configured authentication method.
Moderation handlers consume only the authorised actor, not Cloudflare claims.
Replacing Access later also requires an explicit admin admission policy and
review of session/CSRF handling; a valid login alone must not grant admin access.

Configuring either Access variable requires **both** `ACCESS_TEAM_DOMAIN` and
`ACCESS_AUD`. Incomplete configuration or failed verification never falls back
to `ADMIN_TOKEN`. With neither Access variable set, the shared token remains
available for local development. With no authentication configured, the API
**refuses every admin request**.

### Database Setup

```bash
# Apply D1 migrations to your local development database
wrangler d1 migrations apply DB --local

# Apply them to the deployed database
wrangler d1 migrations apply DB --remote
```

The `DB` binding is declared in `wrangler.toml`. Comment storage needs migrations
`0001`, `0004`; newsletter needs `0002`; the admin audit log needs `0003`.

### Environment Variables

`PUBLIC_TURNSTILE_SITE_KEY` is a **build-time** variable, supplied by whoever
builds the site (in `.env`, which `astro.config.mjs` points Vite at). It is
public — the comment form embeds it — and no Function reads it, so it is not a
Pages secret. Without it the comment form is replaced by a notice and no request
is made to Cloudflare.

Everything else is a runtime secret:

```bash
wrangler pages secret put TURNSTILE_SECRET --project-name=tsukue
wrangler pages secret put HASH_SALT --project-name=tsukue
wrangler pages secret put EMAIL_ENCRYPTION_KEY --project-name=tsukue
wrangler pages secret put ADMIN_EMAIL --project-name=tsukue
# If using Cloudflare Access instead of a shared token:
wrangler pages secret put ACCESS_TEAM_DOMAIN --project-name=tsukue
wrangler pages secret put ACCESS_AUD --project-name=tsukue
wrangler pages secret put MAIL_ENDPOINT --project-name=tsukue   # if sending mail
wrangler pages secret put MAIL_TOKEN --project-name=tsukue      # if the endpoint needs one
wrangler pages secret put MAIL_FROM --project-name=tsukue       # if sending mail
```

| Variable               | Required                  | Purpose                                                                                                                                                                                  |
| ---------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TURNSTILE_SECRET`     | For comments              | Server-side verification. Without it **every submission is refused** — the check fails closed rather than open.                                                                          |
| `HASH_SALT`            | For comments              | Salt for the IP / user-agent / address lookup hashes. Without it submissions are refused, so a deployment cannot silently skip rate limiting. Rotating it invalidates every stored hash. |
| `EMAIL_ENCRYPTION_KEY` | For notifications         | Base64 32-byte AES-GCM key. Addresses are hashed for lookup and encrypted for sending; without this key addresses are not stored at all.                                                 |
| `ACCESS_TEAM_DOMAIN`   | For `/admin`              | Your Access team domain, e.g. `yourteam.cloudflareaccess.com`. With `ACCESS_AUD`, the admin API verifies Cloudflare Access JWTs itself.                                                  |
| `ACCESS_AUD`           | For `/admin`              | The Access application's Audience tag.                                                                                                                                                   |
| `ADMIN_TOKEN`          | For `/admin`              | Shared secret accepted as a bearer token. The fallback when Access is not used, and how you reach the admin API locally. Without either, `/api/admin/*` refuses everything.              |
| `ADMIN_EMAIL`          | For notifications         | Where "a comment is waiting" is sent. Unset means no notification, not a failure.                                                                                                        |
| `MAIL_PROVIDER`        | For mail                  | Which adapter sends: `http` (any JSON endpoint) or `resend`. Unset means no mail is sent, which is a valid state.                                                                        |
| `MAIL_FROM`            | For mail                  | The sender every provider needs, e.g. `Tsukue <comments@notify.example.com>`.                                                                                                            |
| `MAIL_TOKEN`           | For mail                  | The credential, whatever the provider calls it — bearer token for `http`, API key (`re_…`) for `resend`.                                                                                 |
| `MAIL_ENDPOINT`        | With `MAIL_PROVIDER=http` | The URL that accepts `{ to, from, subject, html, text, headers }` as JSON.                                                                                                               |

Mail is provider-agnostic: all the adapters read the same three variables, so
choosing a provider is a configuration change and not a code change. Adding one
that is not listed is an adapter beside the others in `packages/mail/src/providers`
plus a branch in the factory — the factory refuses an unknown name rather than
quietly sending nothing.

For local development the two halves come from different files, because they are
read at different times. Both have committed examples holding Turnstile's test
pair and placeholders — no real credential — so a clone can run the API and the
test suite without an account:

```bash
cp .env.example .env           # PUBLIC_TURNSTILE_SITE_KEY, read by the build
cp .dev.vars.example .dev.vars # runtime secrets, read by Wrangler
```

- **`.dev.vars`** (gitignored) for the runtime secrets above — Wrangler reads it
  in place of the deployed ones.
- **`.env`** (gitignored) for `PUBLIC_TURNSTILE_SITE_KEY` — the Astro build reads
  it, and no Function can see it.

Turnstile publishes a test pair that needs no account: site key
`1x00000000000000000000AA` with secret
`1x0000000000000000000000000000000AA` always passes, and secret `2x…` always
fails, which is how the rejection path is exercised without a real widget.

---

## Commands

| Command          | Description                                              |
| ---------------- | -------------------------------------------------------- |
| `pnpm dev`       | Start Astro dev server                                   |
| `pnpm dev:api`   | Build, then serve static + Functions + local D1 on :8788 |
| `pnpm build`     | Build static site                                        |
| `pnpm deploy:cf` | Deploy to Cloudflare Pages (from root)                   |
| `pnpm check`     | Type-check all packages                                  |
| `pnpm test`      | Run unit tests across the monorepo                       |
| `pnpm lint`      | Lint all packages                                        |
| `pnpm format`    | Format all packages                                      |

### Browser tests

`apps/web` has a Playwright suite (`pnpm --filter web test:e2e`) covering the
desk, the article routes, the comment form and admin protection. It needs two
things beyond a checkout:

```bash
pnpm --filter web exec playwright install chromium   # once per machine
# and a .dev.vars, which the API reads for Turnstile, HASH_SALT and ADMIN_TOKEN
```

It builds the site and serves it through `wrangler pages dev`, so the Functions
and a local D1 are in the request path — the same shape as a deployment, which a
dev server would not be.

Apply local migrations before running the suite. Use dummy keys, keep mail
disabled, and do not point verification at a shared or remote database.
Duplicate/rate admission can reject repeated runs against existing local data;
use isolated local state for repeatability rather than weakening the API.

After changing generated `_headers`, rebuild and restart `wrangler pages dev`
so it reparses the static response rules.

---

## Development Workflow

### Branches

| Branch    | Purpose                                                  |
| --------- | -------------------------------------------------------- |
| `main`    | Production — deployed automatically via Cloudflare Pages |
| `develop` | Integration — merge features here first                  |
| `feat/*`  | Feature work                                             |
| `fix/*`   | Bug fixes                                                |

### Workflow

1. Create a branch from `develop`: `git checkout -b feat/my-feature`
2. Make changes, commit with conventional commits (`feat:`, `fix:`, etc.)
3. Push the branch and open a PR to `develop`
4. Merge strategy:
   - **Small fixes** (typo, one-liner, simple bug): squash or rebase for linear history
   - **Major features** (multi-commit, architectural): regular merge to preserve history
5. When ready to release, open a PR from `develop` → `main` and merge with regular merge

**Never commit directly to `main`.** Branch protection requires all changes go through PRs.

---

## Philosophy

This template is designed for writers who want:

- A site that feels **personal** and **craft-like**, not corporate
- **Content-first** architecture with real static HTML
- One **deliberate interactive surface** (the desk) rather than SPA complexity
- **Future-proof** configurability (routes, i18n, mail provider)

The desk metaphor is a metaphor for **slow, deliberate curation** — your blog is a physical workspace, not a feed.

---

## License

[MIT](LICENSE)

---

## Acknowledgments

Built with [Astro](https://astro.build), [Hono](https://hono.dev), and [Framer Motion](https://www.framer.com/motion/). Desk concept inspired by physical editorial design.
