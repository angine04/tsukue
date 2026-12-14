# Tsukue

A tactile, editorial blog template built with Astro, React, and Hono. Designed to feel like a physical desk with paper cards scattered across a wooden surface — warm, material, and distinctly personal.

**[Live Demo →](https://tsukue.angine.tech)**

---

## Features

### Working today

- **Tactile Desk Homepage** — Posts as paper cards scattered on a warm wood surface under soft, diffuse window light; one card focused at a time, with wheel, native touch scrolling, dot, and arrow-key navigation. The selected window lighting is the default for the homepage, localized desks and direct content routes.
  Fine wheel deltas retain their fractional remainder instead of losing it to native scrollbar rounding. The curve has no distance-based skip threshold, and wheel input queues pose and lighting work without waiting for native scroll dispatch. Within the native scroll bounds, input is not eased or snapped after the gesture; native touch snapping is unchanged.
- **Spring Edge Overscroll** — Beyond either native end, the homepage, localized desks and direct content desks use the selected B spring: k=64 s⁻², normalized mass 1 and critical damping (`c=16 s⁻¹`). Wheel/trackpad displacement remains immediate; continuous restoring acceleration increases with overscroll distance. The same spring position and velocity continue through manual input, native inertia and gesture end, without a release-time restart, fixed stretch cap or oscillation.
  Leaving the viewport does not clamp or rebase the rail, discard input or trigger an early return. Paper may travel fully offscreen and follows continuous spring dynamics back from its real position; inward input takes over immediately. The stationary rail viewport owns the wheel listener so input still reaches the desk after the translated scrollport leaves the pointer, and clipping prevents sideways document overflow. [wheel-gestures](https://github.com/xiel/wheel-gestures) supplies gesture ownership/end detection, with an adaptive idle fallback where native phase metadata is absent; ending a gesture does not reset spring velocity. `scrollend` is not used because input can continue while native `scrollLeft` is stationary at an edge.
  Position and shadow updates share the same Motion frame. Activation, keyboard navigation and history changes settle transient overflow before measuring card positions. Wheel mode disables competing native rubber-banding, reduced motion disables visual overscroll, and touch retains native scrolling and contained browser-provided boundary feedback.
- **Off-Desk Distance Record** — An easter egg appears only after the entire rail of paper travels beyond one side of the viewport. It measures the gap from the nearest rotated paper edge to the viewport in whole CSS pixels, not ordinary scrolling or the initial entry flight. The peak uses the existing post-render geometry cache; only the tiny readout updates during the throw, with no added layout reads, per-frame React renders or storage writes. Feedback appears while the paper is offscreen, remains through the return and hides three seconds after settling; another qualifying throw cancels the old dismissal. Improved personal bests are saved under `tsukue:desk-distance-record:v1` in same-origin `localStorage`, and page hiding also saves an in-progress peak. Reloads restore the best silently rather than showing a permanent badge; shorter throws do not overwrite it. Records stay on the device and can be reset by clearing that key. Blocked storage falls back to an in-memory record without affecting navigation; CSS-only lighting fallback still supports the record.
  The readout separates this throw's live maximum from the all-time best. Each qualifying throw starts its own score; outward movement can increase it, but spring retraction never counts it down. The final peak stays visible during the dismissal delay, even when it does not beat the independently persisted best.
- **Desk Arrival** — A fresh homepage load begins with an empty desk, then visible cards arrive from the right in a short staggered throw, with rotation and a shallow airborne arc. Flight elevation is explicit so shadows settle as the paper lands; normal dragging stays planar. Direct article/About landings and returns from a sheet do not replay the entrance. While pending or airborne, the hydrated page is inert: wheel, touch, pointer activation/dragging and keyboard navigation are discarded, not allowed to interrupt or queued for later. A wheel gesture begun during the lock is drained through its end so its inertia cannot leak into the newly unlocked rail; a fresh gesture works normally. Reduced motion skips the entrance and the lock. Slow hydration does not skip the flight: scheduling starts from client readiness rather than navigation time, and a background landing waits until visible. Fonts get a bounded head start; the animation watchdog starts only when the paper actually takes off. The finite CSS gate exposes working static links if hydration fails, while a hydrated pending desk stays hidden even after that gate has expired.
  Card layout measurement is keyed to sheet ownership, not hydration, focus or arrival updates. Flight and rail MotionValues own the paper pose; automatic layout projection must not add a competing position or scale animation. Shared card-to-article transitions remain enabled.
- **Free Card Placement** — Primary mouse drags place individual cards without inertia; touch and pen retain native gestures. Paper stays where released inside the desk. Dragging past an edge adds bounded resistance (at most 24px per axis), then returns only to that boundary in a short, non-oscillating motion, not to the original position. Reduced motion makes that return instant; new input interrupts it. Shift + arrow keys nudge the focused card. Reset desk appears only after a placement and restores the original layout with a non-bouncing, reduced-motion-aware transition without moving the rail. Light and shadows follow planar movement; hover and the initial flight supply elevation separately. Placements survive article overlays but reset on refresh or full-page navigation.
- **Lighting Comparison Lab** — `/design-lab/lighting/` compares the default window light with the previous baseline, afternoon window shadows and a fixed warm reading lamp. Use `?light=window`, `afternoon`, `lamp` or `original` for a direct selection. Switching preserves the desk and card placements; the A/B button returns to the previous candidate. These noindex previews retain the earlier designs for comparison and use demand-driven Shader + DOM lighting with CSS fallback, not ray-traced global illumination.
  The default window treatment uses one broad, low-contrast directional spill rather than detached glow pools or luminous borders. Paper stays matte and opaque; the room-light layer remains below it. Its soft shadow mask is capped at 0.75 pixels per CSS pixel and skips zero-contribution regions; DOM paper and text retain native resolution. The static treatment requires no continuous rendering or HDR bloom pass.
- **Edge Spring Comparison Lab** — `/design-lab/rebound/` compares `?spring=soft` (A, k=16 s⁻²), `medium` (B, k=64 s⁻², matching the selected homepage default), and `firm` (C, k=196 s⁻²). `free` retains the former unresisted overscroll and distance-scaled, rest-to-rest quintic return as a reference. Preview selection does not change the homepage default, lighting, layout or card placements.
  The elastic acceleration is `−k*x`, with normalized mass 1. All spring candidates use damping ratio 1 (`c=2*sqrt(k)`), so k is the only independent tuning parameter. Native wheel displacements still move the rail immediately; between packets, an exact critically damped solution integrates the spring's restoring motion without frame-rate-dependent Euler steps, compressed input deltas or a fixed stretch cap. The same spring position and velocity continue through momentum and gesture end: there is no release-time reset or competing return curve. Crossing viewport boundaries does not clamp, rebase, drain input or restart the spring; continuous spring dynamics, rather than visibility, determine deceleration and reversal. Inward travel consumes overflow before returning the remainder to native scrolling.
  Replay supplies identical time-based input at every refresh rate: 400px over 400ms, followed by 240px of smoothly decelerating inertia over 480ms. Selection changes and real input cancel replay; reduced motion disables replay and visual overscroll while preserving navigation. Motion's render/geometry phases keep paper and shadows aligned, and the spring loop stops at rest. The page is noindex and also works with CSS lighting fallback.
- **Static-First Architecture** — Cards are real links and articles are real semantic HTML, readable without JavaScript
- **Multilingual Content** — One MDX file per language, grouped by `translationKey`
- **Configurable Routing** — Flat or prefixed post routes, flat or prefixed locale routes
- **Article Partials** — Chrome-free fragments at `/partials/*` for in-app article expansion
- **Card-to-Article Expansion** — Clicking a fully visible unplaced article opens it; clipped unplaced cards only centre on the first click. Manually placed cards open from any visible portion, even at an edge, without recentering. Visibility is captured before browser focus can move the rail, and focus and URL update immediately. Pointer focus on placed paper does not scroll the rail; a touch tap does not turn snapping back on until an actual swipe begins. Once the article HTML is ready, unplaced cards centre with expansion, while manually placed cards grow from their actual pose. The Back control, Escape and browser Back collapse the sheet to the saved position and angle without a second layout correction or focus-driven rail move.
- **One Page Per URL** — Landing on an article or the About page directly gives the same desk with the same sheet open, adopted from the server-rendered markup rather than re-fetched
- **Comments API** — `GET /api/comments` returns approved comments only; `POST /api/comments` validates, verifies Turnstile, rate-limits, detects duplicates and stores everything as _pending_. Addresses are hashed for lookup and encrypted for sending; IPs are salted-hashed, never stored raw
- **Comment Thread** — A reader-facing thread and form at the foot of every article sheet, inside the same island, so it works the same whether the card was clicked or the URL was opened directly. Bodies render as plain text with only `http(s)` links linkified; nothing a reader types can become markup
- **Moderation Dashboard** — A queue at `/admin` for approving, hiding, deleting and marking comments as spam, plus replies published as the site author. Every action is written to an audit log, and the API behind it refuses anything unauthenticated
- **Newsletter** — Double opt-in requires an explicit confirmation form submission, not an email scanner's GET. Authenticated campaigns snapshot recipients atomically and continue in bounded batches, with persisted delivery outcomes
- **Reply Notifications** — Published author replies can notify the selected reader, with thread and all-mail unsubscribe links. Newsletter and notification delivery are implemented but **disabled on the live demo and Preview**
- **SEO** — Canonical URLs, `hreflang` alternates, RSS, sitemap, and robots.txt
- **Build-Time Content Validation** — Reserved slugs, generated-route collisions, duplicate translation pairs, and unsupported language tags fail the build. Drafts are available in development and excluded from production output.
- **CSS-Only Textures** — Paper grain and wood grain drawn with gradients; the site requests no texture images
- **Reduced Motion** — Desk scatter and sheet transitions respect `prefers-reduced-motion`

#### Reading navigation

- The URL selects the article or About sheet. Back and Forward restore either
  kind; closing a direct landing returns to the localized desk without assuming
  the preceding browser entry belongs to this site.
- Closing, traversing history, or choosing another article cancels pending
  loads. Stale responses cannot reopen a dismissed sheet or redirect the reader.
- Enhanced navigation also updates the title, description, canonical, language,
  alternate-language links and social metadata. Article fragments carry
  `X-Robots-Tag: noindex`; their metadata template is enhancement data, not a
  second indexed article.
- Enhanced sheets use a native modal `<dialog>` to make background controls
  inert. Closing restores focus to the trigger or its remounted card; the paper
  surface and shared-layout animation remain unchanged.
- Layout width does not select the input mode. Touch gestures settle on a card;
  wheel and mouse input do not snap, including on narrow windows and hybrid
  devices. Stable rail slots keep layout independent of card focus and scatter.

### Planned

- **Reader Replies** — The API and schema support replies one level deep and the dashboard publishes the author's; readers have no reply control yet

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

`title`, `description`, `date`, `lang`, `translationKey`, and `slug` are required.
`draft` defaults to `false`, `tags` defaults to an empty list, and `updated`,
`card`, and translation metadata are optional. Unknown frontmatter keys fail
validation. The file must live at `src/content/posts/<lang>/<slug>.mdx`.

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

`DEFAULT_ROUTE_CONFIG.defaultLang` also selects the default home, system-page
language, and RSS language. With `localeMode: "prefixed-all"`, `/` redirects to
that language's home rather than rendering a duplicate desk. Validation checks
the complete generated routes, including localized homes: an English flat slug
`ko` cannot replace the Korean home route.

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

### Desk lighting

The homepage uses Shader + DOM directly; run `pnpm dev` and open `/`.
The earlier technology-comparison pages, playback controls and Three.js dependency
have been removed. `/design-lab/lighting/` retains the isolated lighting candidates
for comparison. Articles remain build-time Astro/MDX HTML; cards remain real links.

`DeskApp` owns the mode, history and a transparent WebGL2 canvas.
`components/desk/lighting/geometry.ts` reads the native rail's cached layout
and current card matrices; `lighting/shader.ts` draws soft ground shadows
underneath the DOM. Card text and paper stay in HTML/CSS.
The original warm desk palette, wood/paper tiles, card proportions and
single-column article layout are retained; the concept-inspired redesign was
reverted. Texture tiles are rasterised once rather than filtered per frame.
A fixed upper-left light adds a subtle composited paper highlight; the pointer
never moves the lamp. This is a restrained lighting approximation, not a full
global-illumination renderer.

The rail retains wheel/trackpad input, arrow keys, focus dots and touch
scrolling. Desktop wheel input follows its delta without snapping, normalizes
line/page wheel units and leaves large off-screen gestures intact; touch keeps
native snapping. Home landings start at the first card; direct article/About
landings focus their own card. Perimeter props and decorative card/article
illustrations remain removed.

Hydrated cards use numeric MotionValues for translation, rotation and scale;
CSS retains the static/no-JS pose. This lets shared-layout projection measure
the unrotated paper and interpolate its actual angle, rather than treating a
tilted card's larger bounding rectangle as its starting shape. The rail uses
`layoutScroll` and the fixed dialog uses `layoutRoot`. Trusted article HTML is
present in the same React commit, before the destination sheet is measured.

Rendering is demand-driven: Motion's update phase batches rail poses, its render
phase writes card transforms, and post-render publishes geometry to the shader.
Fine-pointer hover uses a short 3px lift, followed only while that CSS transition
is active. First-load card flight has its own explicit height and uses the same
post-render geometry path; it stops completely after landing or interruption.
Bare-desk pointer movement and idle time do not draw frames. Paper-light transforms
are cached, GPU error queries run during setup/resize rather than every frame, and
the selected window-light shadow mask is capped at 0.75 pixels per CSS pixel
without downsampling DOM paper or text. Lighting makes no API requests and needs
no environment secrets.

CSS provides the complete baseline. The internal `data-desk-renderer="shader"`
attribute is set only after a successful draw; unavailable WebGL, initialization
failure or context loss leaves the normal CSS paper and shadows visible.
Every shader frame clears the transparent buffer before drawing, and the rail
owns one moving compositor layer rather than promoting every card; this avoids
stale shadow rasters in browsers with weaker transform compositing.
Context restoration uses current rail geometry without resetting scroll or
focus. GPU drawing pauses while a native article/About dialog is open and
through its shared-layout return animation; closing resamples the remounted
cards before resuming, so expanded cards leave no phantom shadows. Hidden
surfaces pause rendering, and reduced motion disables hover movement without
disabling navigation. Without JavaScript, canonical articles are still readable
and card links still navigate normally.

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

The `DB` binding is declared in `wrangler.toml`. Apply **all** numbered
migrations in order, including `0009` (atomic comment/report admission), `0010`
(newsletter campaigns), and `0011` (durable comment-notification consent).
Deploy application changes only after the database schema is ready. These
commands mutate the selected database; local verification does not apply remote
migrations automatically.

### Newsletter delivery and consent recovery

Mail remains **off for the demo and Preview**. Do not set `MAIL_PROVIDER`,
`MAIL_FROM`, `MAIL_ENDPOINT`, `MAIL_TOKEN`, or `ADMIN_EMAIL` there. Nothing needs
to be enabled to use static reading or comment moderation.

When intentionally enabling mail on another deployment:

- Confirmation links open a no-JavaScript form. Only its POST activates the
  current pending token; an old confirmation cannot reactivate an unsubscribed
  address.
- The dashboard sends one UUID-backed campaign in batches of at most six
  recipients per API invocation. It stores the UUID and message in this tab's
  `sessionStorage` before sending. After a network failure or reload, use
  **Continue campaign** in the same tab; do not create a new campaign as a retry.
  Closing the tab loses this local recovery handle, not the persisted server
  campaign. Preserve the ID and original message if continuing through the API.
- API callers repeat `POST /api/admin/newsletter/send` with the **same**
  `{ campaignId, subject, body }` until `data.complete`. A different message
  under the same ID returns `CAMPAIGN_CONFLICT`. Counts are cumulative; later
  subscribers never join an existing campaign.
- Already successful recipients are not sent again by continuation. Interrupted
  handoffs and provider errors become `uncertain` and are not automatically
  retried: a missing response cannot prove that a provider did not accept mail.
  Review provider records before any manual resend. A disabled provider creates
  no new campaign and preserves existing campaigns as `CAMPAIGN_PAUSED`.

Migration `0011` retains old notification opt-outs in a legacy table. While any
remain, **all comment-reply notifications stay disabled** rather than guessing
which reader consented. With an authenticated admin session, recover bounded
pages through:

```js
let cursor;
do {
  const response = await fetch("/api/admin/notifications/migrate-optouts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ limit: 10, ...(cursor ? { cursor } : {}) }),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(JSON.stringify(result));
  console.log(result.data); // Counts and cursor only; no plaintext addresses.
  cursor = result.data.nextCursor;
} while (cursor);
```

Run that from the protected site's browser console. Recovery matches the old
hash to retained encrypted copies in comments, subscribers or mail logs, then
records stable consent **before** deleting the old row. It can recover those
rows without the old `HASH_SALT`, but needs the original encryption key.
Unresolvable rows remain suppressed; do not delete them merely to enable mail.
Old signed links still require their original salt until their decisions have
been recorded. New notification links and consent no longer depend on it.

### Environment Variables

`PUBLIC_TURNSTILE_SITE_KEY` is a **build-time** variable, supplied by whoever
builds the site (in `.env`, which `astro.config.mjs` points Vite at). It is
public — the comment form embeds it — and no Function reads it, so it is not a
Pages secret. Without it the comment form is replaced by a notice and no request
is made to Cloudflare.

Keep private values as Pages encrypted secrets, not in source, MDX, or the admin
page. In **Workers & Pages → your Pages project → Settings → Variables and
Secrets**, select the **Production** or **Preview** scope deliberately:

| Value                       | Save in Pages as                                    | Purpose / current demo policy                                                          |
| --------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `PUBLIC_TURNSTILE_SITE_KEY` | Ordinary build variable, both scopes                | Public widget key; embedded in the static site                                         |
| `TURNSTILE_SECRET`          | Encrypted secret, both scopes                       | Server-side verification; submissions fail closed without it                           |
| `HASH_SALT`                 | Encrypted secret, both scopes                       | Salt for lookup pseudonyms and IP/user-agent hashes                                    |
| `EMAIL_ENCRYPTION_KEY`      | Encrypted secret, both scopes                       | Base64 32-byte AES-GCM key; also derives stable notification identity/signing material |
| `ACCESS_TEAM_DOMAIN`        | Ordinary runtime variable, each scope               | Access team domain, without scheme or path                                             |
| `ACCESS_AUD`                | Ordinary runtime variable, each scope               | Audience of the Access application protecting that environment; see the setup guide    |
| `ADMIN_TOKEN`               | Local `.dev.vars` only for this deployment          | Development bearer token; leave unset on deployed Access-protected environments        |
| `MAIL_PROVIDER`             | Ordinary runtime variable **only if enabling mail** | `http` or `resend`; leave absent on the demo and Preview                               |
| `MAIL_FROM`                 | Ordinary runtime variable **only if enabling mail** | Sender address; leave absent on the demo and Preview                                   |
| `MAIL_ENDPOINT`             | Encrypted secret if using `http` mail               | JSON endpoint; leave absent on the demo and Preview                                    |
| `MAIL_TOKEN`                | Encrypted secret if the provider needs one          | Provider credential; leave absent on the demo and Preview                              |
| `ADMIN_EMAIL`               | Encrypted secret if enabling moderation mail        | Notification recipient; leave absent on the demo and Preview                           |

The current demo intentionally shares D1, `HASH_SALT`, and
`EMAIL_ENCRYPTION_KEY` across Preview and Production. Configure both scopes with
the same two values, and restrict Preview using Access. Access dashboard setup
is still an operator step, not something this repository has applied.

**Redeploy after changing Pages variables or secrets.** They are deployment
configuration, but these private values are read through Function bindings and
are not embedded in browser JavaScript.

Save both `HASH_SALT` and `EMAIL_ENCRYPTION_KEY` in a password manager or an
encrypted backup as well as Pages. They are application data-protection values,
not per-password salts; the site stores no reader passwords. Losing the
encryption key makes retained addresses unreadable and prevents recovery of
their derived notification identities. A new key cannot decrypt old data.

Do not rotate either value by merely replacing it in Pages. `HASH_SALT`
rotation changes stored email lookups and can split one subscriber into two
identities unless those hashes are migrated; it does not erase data. Recover
legacy notification consent before changing its old lookup hashes. Encryption
key rotation needs coordinated re-encryption **and** consent-identity migration.
There is no automatic key-rotation command. Keep the existing values during an
ordinary upgrade; first-time generation, if needed, is:

```bash
openssl rand -hex 32    # HASH_SALT
openssl rand -base64 32 # EMAIL_ENCRYPTION_KEY
```

Mail is provider-agnostic: `MAIL_PROVIDER` selects an adapter, with
`MAIL_FROM` and any provider credential supplied at runtime. The `http` adapter
also needs `MAIL_ENDPOINT`, which accepts `{ to, from, subject, html, text,
headers }` as JSON. Adding another provider means an adapter beside the others
in `packages/mail/src/providers` plus a factory branch; unknown names fail
instead of pretending to send.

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
