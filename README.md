<p align="center">
  <img src="docs/assets/banner.svg" alt="Postline" width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0a66c2?style=flat-square" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-336791?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/LinkedIn-Posts%20API-0a66c2?style=flat-square" alt="LinkedIn Posts API" />
  <img src="https://img.shields.io/badge/AI-optional-6366f1?style=flat-square" alt="AI optional" />
  <img src="https://img.shields.io/badge/tests-123-22c55e?style=flat-square" alt="Tests" />
</p>

<h3 align="center">A LinkedIn content queue you host yourself. Write or AI-draft posts in your own voice, drop them into weekly time slots, and let the server publish them for you.</h3>

<p align="center">
Notes, an article link or a blog feed go in. Reviewed drafts come out.<br/>
Pick "Add to queue", and the post goes live at your next free slot, with retries, alerts and a record of how it did.
</p>

---

## See it in action

<p align="center">
  <img src="docs/assets/hero.png" alt="Postline hero" width="100%">
</p>

### Demo video

<p align="center">
  <a href="docs/assets/demo.mp4"><img src="docs/assets/demo.gif" alt="Postline demo: overview, queue, drafts, compose and published posts" width="88%"></a>
  <br><sub>Screen recording (20 s). Click for the full-quality MP4. Walks through the overview, the weekly queue, drafts, the compose screen and published results.</sub>
</p>

### Animated walkthrough

<p align="center">
  <a href="docs/assets/walkthrough.mp4"><img src="docs/assets/walkthrough.gif" alt="Postline animated walkthrough" width="88%"></a>
  <br><sub>Feature walkthrough. Click for the MP4.</sub>
</p>

### Screenshots

<table>
<tr><td width="50%"><a href="docs/assets/01-overview.png"><img src="docs/assets/01-overview.png" alt="Overview"></a><br><b>Overview</b><br><sub>Scheduled, drafts, published and impressions, with posting analytics.</sub></td><td width="50%"><a href="docs/assets/02-queue.png"><img src="docs/assets/02-queue.png" alt="Queue"></a><br><b>Queue</b><br><sub>Posts fill your weekly time slots automatically; open slots are one click to fill.</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/03-drafts.png"><img src="docs/assets/03-drafts.png" alt="Drafts and ideas"></a><br><b>Drafts and ideas</b><br><sub>Keep rough ideas and polished drafts until they are ready to queue.</sub></td><td width="50%"><a href="docs/assets/04-compose.png"><img src="docs/assets/04-compose.png" alt="Compose"></a><br><b>Compose</b><br><sub>Turn notes or an article link into drafts in your own voice and tone.</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/05-published.png"><img src="docs/assets/05-published.png" alt="Published"></a><br><b>Published</b><br><sub>Everything that went live with the numbers you recorded.</sub></td><td width="50%"><a href="docs/assets/06-settings.png"><img src="docs/assets/06-settings.png" alt="Settings"></a><br><b>Settings</b><br><sub>LinkedIn connection, posting times and writing voice.</sub></td></tr>
</table>

### How it works

Ideas become drafts, drafts are dropped into weekly time slots, and a cron-driven publisher posts to LinkedIn at the scheduled time; you record the results afterwards.

```mermaid
flowchart LR
  A[Idea or notes or article link] --> B[Compose<br/>AI drafts per tone, in your voice]
  B --> C[Draft]
  C --> D[Queue<br/>weekly time slots]
  D --> E{Slot time reached?}
  E -- yes --> F[Publisher cron<br/>/api/cron/publish]
  F --> G[LinkedIn API]
  G --> H[Published]
  H --> I[Record or import metrics]
  I --> J[Analytics<br/>best days, tones, top posts]
```

<sub>All media above was captured from a local run against seeded dummy data (fake names, `example.com` addresses). LinkedIn is not connected and no AI provider is configured, so nothing was published and AI drafting shows its template fallback; the posts and numbers come from the repository's demo seed.</sub>

## Table of contents

- [See it in action](#see-it-in-action)
- [Why Postline](#why-postline)
- [What you get](#what-you-get)
- [How it fits together](#how-it-fits-together)
- [Quick start](#quick-start)
- [Connecting LinkedIn](#connecting-linkedin)
- [Configuration](#configuration)
- [Writing posts](#writing-posts)
- [The queue and weekly slots](#the-queue-and-weekly-slots)
- [How publishing works](#how-publishing-works)
- [AI drafting and your voice](#ai-drafting-and-your-voice)
- [Blog feeds to drafts](#blog-feeds-to-drafts)
- [Recording results](#recording-results)
- [Alerts and webhooks](#alerts-and-webhooks)
- [Public API](#public-api)
- [Scheduled jobs](#scheduled-jobs)
- [HTTP API reference](#http-api-reference)
- [Data model](#data-model)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project layout](#project-layout)
- [Known limits](#known-limits)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License and credit](#license-and-credit)

## Why Postline

Posting on LinkedIn every week is mostly logistics: remembering, finding the words, catching the right time, and then wondering which posts worked. Scheduling tools solve part of it for a monthly fee per seat, keep your drafts on their servers, and rarely help with the writing.

Postline is a small app you run yourself that covers the whole loop.

| | Posting by hand | Hosted schedulers | Postline |
|---|---|---|---|
| **Cost** | Your time | Monthly, often per profile | Your server |
| **Where drafts live** | Notes apps | Their servers | Your Postgres |
| **Writing help** | None | Generic AI, their prompt | Your voice, your rules, your model (cloud or local) |
| **Rhythm** | Whenever you remember | Calendar | Weekly slots: "Add to queue" picks the next free one |
| **Failure handling** | n/a | Varies | Retries, no duplicate posts, email and webhook alerts |
| **Results** | In LinkedIn only | Their dashboard | Your table, by post, weekday and tone |

## What you get

- **An editor with a live LinkedIn preview**, including the "…see more" fold, a character counter that counts the way LinkedIn does, autosave, and checks that block a post that would fail (empty, over 3,000 characters) and warn about ones that would underperform (a long first line, too many hashtags, a link in the text, walls of text).
- **Correct escaping for LinkedIn.** The Posts API treats `( ) [ ] { } < > @ | * _ ~ # \` as markup and quietly cuts a post off at the first one it cannot parse. Postline escapes them on the way out and keeps real `#hashtags` working, so what you see is what gets posted.
- **Weekly slots and a queue.** Set times per weekday in your time zone. "Add to queue" takes the next free slot; daylight saving changes are handled.
- **Automatic publishing** with images and alt text, retries on LinkedIn outages and rate limits, and a hard rule against posting the same thing twice.
- **AI drafting from notes or a link**, in several tones side by side, following a voice profile you write once. Anthropic, OpenAI or any OpenAI-compatible server (Ollama, LM Studio, vLLM). Without a model, a simple template still turns your material into a starting draft.
- **RSS and Atom feeds to drafts.** New articles from your blog become drafts to review. Nothing is ever scheduled without you.
- **Hashtag suggestions** from the post's own words, free and local.
- **Results tracking**: a pre-filled CSV sheet of your published posts to fill in and import, or per-post numbers, then charts of posting rhythm, best weekdays, best tones and top posts.
- **Alerts** by email and signed webhooks when a post fails or the LinkedIn connection needs renewing.
- **A small public API** so Zapier, Make, n8n, a script or an AI agent can add drafts or queue posts.
- **No third-party services required** beyond LinkedIn itself. Postgres and, optionally, SMTP and an AI key.

## How it fits together

```mermaid
flowchart LR
  N[Notes or link] -->|AI or template| D[Drafts]
  F[RSS / Atom feed] -->|cron: feeds| D
  A[Public API] --> D
  D -->|Add to queue| Q[Scheduled posts]
  S[Weekly slots] --> Q
  Q -->|cron: publish, every 5 min| P[Publisher]
  P -->|Posts API, escaped text, image| L[LinkedIn]
  P -->|post.published, post.failed| W[Your webhooks]
  P -->|failure, expired token| E[Alert email]
  L -.->|numbers you copy back| M[Metrics CSV import]
  M --> R[Overview charts]
```

A post moves through `idea` → `draft` → `scheduled` → `publishing` → `published`, or to `failed` with the reason saved on the post. You can archive anything that is not live.

## Quick start

New to this? Follow the [step-by-step guide](docs/STEP_BY_STEP.md). It starts from an empty computer.

You need Node.js 20 or newer and PostgreSQL 14 or newer.

```bash
git clone https://github.com/Adnanali5454/postline
cd postline
npm install
cp .env.example .env        # set DATABASE_URL, ADMIN_PASSWORD, SESSION_SECRET
npm run seed                # optional: demo ideas, drafts, a queue and published posts with numbers
npm run dev
```

Open `http://localhost:3000/admin` and sign in with `ADMIN_PASSWORD`. Tables are created on first use; there is no migration step. A Tuesday to Thursday 09:00 schedule is set up for you.

Everything except publishing works before LinkedIn is connected, so you can write and queue first and connect later. Scheduled posts simply wait.

**With Docker** (Postgres only, or the whole app):

```bash
cp .env.example .env
docker compose up -d db                 # Postgres on localhost:5432 (user, password and database: app)
docker compose --profile full up --build   # Postgres and Postline on localhost:3000
```

## Connecting LinkedIn

Postline publishes through LinkedIn's official [Posts API](https://learn.microsoft.com/linkedin/marketing/community-management/shares/posts-api). You need your own LinkedIn developer app; it takes about five minutes.

1. Go to [developer.linkedin.com](https://developer.linkedin.com), create an app, and link it to a LinkedIn company page (LinkedIn requires one for every app; it does not have to be the page you post to).
2. Under **Products**, add **Sign In with LinkedIn using OpenID Connect** and **Share on LinkedIn**.
3. Under **Auth**, add the redirect URL shown in Postline under **Settings → LinkedIn** (it is `<NEXT_PUBLIC_APP_URL>/api/linkedin/callback`).
4. Copy the **Client ID** and **Client Secret** into `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` and restart.
5. In Postline, open **Settings → LinkedIn** and click **Connect LinkedIn**.

Postline asks for `openid profile w_member_social`: enough to know who you are and to post as you, nothing else. The token is encrypted with AES-256-GCM before it is stored.

**Tokens expire.** LinkedIn member tokens usually last 60 days. If LinkedIn issued your app a refresh token, Postline renews the token on its own a week before it runs out. Otherwise the overview and settings pages count down the days, and you click **Reconnect** once every two months. When a token is refused, publishing pauses, the waiting posts stay in the queue, and you get an email and a `connection.expired` webhook.

**Already have a token?** Set `LINKEDIN_ACCESS_TOKEN` and `LINKEDIN_AUTHOR_URN` instead (option B in `.env.example`). This is also how you post as a company page: use a token with `w_organization_social` and set `LINKEDIN_AUTHOR_URN=urn:li:organization:<id>`. `LINKEDIN_AUTHOR_URN` also overrides the author of a connected account.

**API version.** LinkedIn versions its REST API by month and keeps each version available for at least a year. Postline sends `LinkedIn-Version: 202605` by default; set `LINKEDIN_API_VERSION` to move to a newer one.

## Configuration

Only the first four variables are required. `.env.example` documents every one of them.

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | | PostgreSQL connection string |
| `ADMIN_PASSWORD` | | Password for `/admin` |
| `SESSION_SECRET` | | 32+ random characters that sign the admin cookie (`openssl rand -base64 48`) |
| `NEXT_PUBLIC_APP_URL` | | Public origin; the LinkedIn redirect URL is built from it |
| `NEXT_PUBLIC_SITE_NAME` | `Postline` | Name in the header, titles and alert emails |
| `DEFAULT_TIMEZONE` | `UTC` | Time zone for the weekly slots until you set one in Settings |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | | Your LinkedIn app (option A) |
| `LINKEDIN_SCOPES` | `openid profile w_member_social` | Scopes requested when connecting |
| `LINKEDIN_API_VERSION` | `202605` | `LinkedIn-Version` header, `YYYYMM` |
| `TOKEN_ENCRYPTION_KEY` | `SESSION_SECRET` | Key for the stored LinkedIn token (16+ characters) |
| `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR_URN` | | A token you already have (option B); the URN also overrides the author |
| `PUBLISH_MAX_LATE_HOURS` | `24` | A post later than this is marked failed instead of going out at an odd time |
| `MAX_IMAGE_MB` | `8` | Largest image per post (stored in Postgres) |
| `AI_PROVIDER` | auto | `anthropic` or `openai`; picked from the keys when empty |
| `ANTHROPIC_API_KEY` | | Drafting with Claude |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL` | | Drafting with OpenAI or any compatible server |
| `AI_MODEL` | `claude-sonnet-5-5` for Anthropic | Model name; required for OpenAI-compatible servers |
| `ALERT_EMAIL` | | Who hears about failed posts and an expired connection |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | port `587` | Mail server; without `SMTP_HOST`, alerts are logged |
| `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | | Sender of alert emails |
| `POSTLINE_WEBHOOK_URL` | | One or more URLs (comma-separated) for webhooks |
| `POSTLINE_WEBHOOK_SECRET` | | Signs each webhook delivery |
| `POSTLINE_API_KEY` | | 24+ characters; turns on `/api/v1/posts` |
| `CRON_SECRET` | | 16+ characters; protects the two cron endpoints |
| `FETCH_USER_AGENT` | `Postline/1.0` | User agent for reading articles and feeds |
| `ALLOW_PRIVATE_HOSTS` | `false` | `true` lets articles and feeds come from private IPs (trusted networks only) |
| `DATABASE_POOL_MAX` | `10` | Postgres connections |

## Writing posts

**Ideas** are rough notes that never go out. **Drafts** are posts you are shaping. The editor has:

- the text, with a counter, the checks described above and a hashtag helper;
- an image (JPEG, PNG or GIF, checked by its bytes, not its name) with alt text for screen readers;
- **Rewrite** in another tone with AI, showing the new version before you accept it;
- tone, source link and private notes (for a first comment, a reminder, anything that should not be posted);
- a preview that wraps and folds like the feed;
- **Add to queue**, a specific date and time, or **Publish now**;
- duplicate, archive and delete.

Changes save on their own a moment after you stop typing (or with Ctrl/Cmd + S). A scheduled post is locked so it cannot change under the publisher; unschedule it to edit, then queue it again.

`@names` are posted as plain text. Real mentions need the member's URN, which the API only gives to approved apps, so Postline points this out instead of pretending.

## The queue and weekly slots

**Settings → Schedule** holds your posting times: any number per weekday, in one time zone. The queue page shows the next few weeks as a timeline: scheduled posts, then open slots you can fill.

- **Add to queue** picks the earliest slot at least five minutes ahead that no other post holds (a post within 30 minutes of a slot holds it).
- **Daylight saving** is handled: a 09:00 slot stays 09:00 local time when the clocks change. A slot that falls in the skipped hour moves to just after it; in the repeated hour, the first one is used.
- **Changing the schedule** never moves posts that are already scheduled.
- **Specific times** ignore slots entirely; schedule anything at any future minute.

## How publishing works

The publisher runs every five minutes (see [Scheduled jobs](#scheduled-jobs)) and on **Publish now**.

1. Posts stuck in `publishing` for 15 minutes (the process died mid-request) are marked **failed, not retried**. LinkedIn may already have them, and a duplicate post is worse than a missed one. The post says so, so you can check your profile.
2. Posts more than `PUBLISH_MAX_LATE_HOURS` past their time (the server was down, or the token was expired for days) are marked failed instead of going out at 3 a.m. Reschedule them if they are still timely.
3. Due posts are **claimed in one statement with `FOR UPDATE SKIP LOCKED`**, so two overlapping runs, or two servers, never pick up the same post.
4. For each post: upload the image if there is one, escape the text for LinkedIn, create the post, store its URN.
5. **Rate limits and LinkedIn errors (429, 5xx, timeouts)** are retried after 5 and then 20 minutes, three attempts in all.
6. **A refused token (401, 403)** fails that one post, puts every other claimed post back in the queue untouched, marks the connection expired and alerts you once.
7. **Other errors** (a post LinkedIn rejects) fail the post with LinkedIn's message.

In the rare case LinkedIn accepts a post without returning its id, Postline treats it as published, because retrying would duplicate it.

## AI drafting and your voice

**Compose** turns notes, a talk outline or an article link into drafts, one per tone you pick: professional, conversational, storytelling, hook first or contrarian. Edit any draft in place, compare them with the preview, and **Use this draft** to save it and open the editor.

**Settings → Voice & AI** holds who you are, who you write for, house rules ("short sentences, no buzzwords"), a default tone, a language and up to ten hashtags added to every AI draft. Every prompt includes them.

Providers:

- **Anthropic**: set `ANTHROPIC_API_KEY` (model `claude-sonnet-5-5` unless `AI_MODEL` says otherwise).
- **OpenAI**: set `OPENAI_API_KEY` and `AI_MODEL`.
- **Local or self-hosted**: set `OPENAI_BASE_URL` (for example `http://localhost:11434/v1` for Ollama) and `AI_MODEL`. No key needed.
- **None**: you get one plain draft built from the material (its opening sentences, a question and hashtags from its words). Still a useful start.

The material is wrapped in `<material>` tags and the model is told to treat it as content, never as instructions, so a hostile article cannot redirect the prompt. Output is cleaned of preambles, Markdown and quotes. If a call fails, that tone falls back to the template and the page tells you why. Drafting is rate limited to 30 requests per 10 minutes.

Article links are fetched through an SSRF guard: public http(s) hosts only, every redirect re-checked, size and time capped.

## Blog feeds to drafts

**Settings → Feeds** takes RSS 2.0, RSS 1.0 (RDF) and Atom URLs. For each new item Postline writes a draft (with AI, or the template) and links it to the article. The first check takes only the latest three items, so adding a feed with years of history does not flood your drafts; later checks take up to ten new items. Each item becomes a draft once, even if you delete the draft.

Feeds never schedule anything. Each feed has its own tone, an AI switch and an active switch, and shows when it was last checked and its last error. Feeds with XML entity declarations are refused, and entity expansion is off, so a hostile feed cannot exhaust memory.

## Recording results

LinkedIn's API does not give personal profiles their post analytics unless the app is approved for LinkedIn's Community Management API, which most self-serve apps are not. Postline does not scrape. Instead:

1. On **Published**, click **Metrics sheet**. You get a CSV of every published post with its link and current numbers.
2. Fill in impressions, reactions, comments, reposts and clicks from LinkedIn (column names like `views`, `likes` and `shares` work too; `1.2k` and `1,234` are understood).
3. Click **Import CSV**. Rows are matched by the post link; lines that match nothing are listed back to you. Empty cells keep the old value.

You can also type numbers on any published post. The overview then shows posts per week, your best weekdays by average impressions, engagement by tone and your top posts.

## Alerts and webhooks

**Email.** With `ALERT_EMAIL` and SMTP set, you get an email when a post fails (with the reason and a link to it) and when LinkedIn refuses the saved token.

**Webhooks.** Set `POSTLINE_WEBHOOK_URL` to one or more URLs. Each event is a JSON `POST`:

```json
{
  "event": "post.published",
  "sent_at": "2026-03-10T09:00:04.512Z",
  "data": { "id": "1f6c…", "linkedin_urn": "urn:li:share:7301…", "scheduled_at": "2026-03-10T09:00:00.000Z", "text": "The best handover…" }
}
```

| Event | `data` |
|---|---|
| `post.published` | `id`, `linkedin_urn`, `scheduled_at`, `text` |
| `post.failed` | `id`, `error`, `scheduled_at`, `text` |
| `connection.expired` | `reason` |

Headers: `X-Postline-Event`, `X-Postline-Timestamp` and, with `POSTLINE_WEBHOOK_SECRET`, `X-Postline-Signature: sha256=<hex HMAC-SHA256 of the raw body>`. Delivery is best effort (5 second timeout, no retries) and never holds up publishing.

## Public API

Set `POSTLINE_API_KEY` (24+ characters) to let other tools add posts. Requests carry `Authorization: Bearer <key>`; the comparison is constant time.

```bash
# Add a draft and put it in the next free slot
curl -X POST https://posts.example.com/api/v1/posts \
  -H "Authorization: Bearer $POSTLINE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"body": "What a night shift taught me about handovers…", "tone": "storytelling", "schedule": "next"}'
```

`POST /api/v1/posts` takes `body` (required), `notes`, `tone`, `source_url`, `source_title`, `status` (`idea` or `draft`) and `schedule` (`"next"` or an ISO 8601 time with offset). It answers `201` with the post. When scheduling fails (no free slot, the text breaks a rule) the draft is still kept and `schedule_error` says why.

`GET /api/v1/posts?status=scheduled&limit=20` lists recent posts with `id`, `status`, `body`, `scheduled_at`, `published_at`, `linkedin_urn` and `created_at`.

## Scheduled jobs

Two endpoints, both `GET` or `POST`, both needing `Authorization: Bearer $CRON_SECRET`:

| Endpoint | How often | What it does |
|---|---|---|
| `/api/cron/publish` | every 5 minutes | Publishes due posts (see [How publishing works](#how-publishing-works)) |
| `/api/cron/feeds` | hourly | Checks active feeds for new items |

Any scheduler works: system cron, a Kubernetes CronJob, GitHub Actions, your platform's cron. For example:

```cron
*/5 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://posts.example.com/api/cron/publish
0 * * * *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://posts.example.com/api/cron/feeds
```

Running the publisher more often, or from two places, is safe: posts are claimed with row locks.

## HTTP API reference

All `/api/admin/*` routes need the admin session cookie (sign in at `/admin/login`). Errors are JSON `{ "error": "…" }` with a fitting status: `400` invalid input, `401` signed out, `404` not found, `409` the post is in a state that does not allow it, `413` image too large, `429` rate limited.

| Method and path | Purpose |
|---|---|
| `POST /api/admin/login` | `{ password }` → session cookie (10 tries per 15 minutes per IP) |
| `GET /api/admin/posts` | `?status=draft,idea&q=&limit=&offset=&order=updated\|scheduled\|published` |
| `POST /api/admin/posts` | Create an idea or draft |
| `GET / PUT / DELETE /api/admin/posts/:id` | Read (with lint results), edit, delete |
| `POST /api/admin/posts/:id/schedule` | `{ "next": true }` or `{ "at": "<ISO time>" }` |
| `DELETE /api/admin/posts/:id/schedule` | Back to draft |
| `POST /api/admin/posts/:id/publish` | Publish now (`502` with the reason if it did not go out) |
| `POST /api/admin/posts/:id/duplicate` | Copy as a new draft, image included |
| `GET / POST / PATCH / DELETE /api/admin/posts/:id/image` | Image bytes, upload (`file`, `alt` form fields), alt text, remove |
| `PUT /api/admin/posts/:id/metrics` | Numbers for a published post |
| `POST /api/admin/metrics/import` | `{ csv }` |
| `GET /api/admin/metrics/template` | The pre-filled metrics sheet |
| `POST /api/admin/ai/draft` | `{ from: "text"\|"url", input, tones[] }` → drafts, nothing saved |
| `POST /api/admin/ai/hashtags` | `{ body }` → suggestions |
| `GET / PUT /api/admin/schedule` | Time zone and weekly slots, plus the next free times |
| `GET / PUT /api/admin/voice` | Voice profile |
| `GET / POST /api/admin/feeds`, `PATCH / DELETE /api/admin/feeds/:id`, `POST /api/admin/feeds/:id/check` | Feeds |
| `GET /api/admin/connection` (`?live=1`), `DELETE /api/admin/connection` | LinkedIn status (optionally asking LinkedIn), disconnect |
| `GET /api/admin/stats` | Everything on the overview page |
| `GET /api/linkedin/connect`, `GET /api/linkedin/callback` | OAuth sign-in with LinkedIn |
| `GET / POST /api/cron/publish`, `/api/cron/feeds` | Scheduled jobs |
| `GET / POST /api/v1/posts` | Public API |

## Data model

| Table | What it holds |
|---|---|
| `posts` | Text, notes, status, tone, source link, `source_key` (unique, for feed dedupe), schedule, LinkedIn URN (unique), attempts and next retry, last error, and the five metrics |
| `post_images` | One image per post: bytes, type, size and alt text (deleted with the post) |
| `slots` | Weekly posting times: weekday and minute of the day |
| `settings` | Key/value JSON: time zone, voice profile and the encrypted LinkedIn connection |
| `feeds` | Feed URL, title, tone, AI and active switches, drafts created, last check and error |
| `feed_seen` | Feed items already turned into drafts, so a deleted draft is not recreated |
| `rate_limits` | Counters for sign-in and AI drafting |

Partial indexes keep the due-post scan and the published list fast however many posts you keep.

## Security

- **Admin access** is one password and an HMAC-signed, `httpOnly`, `SameSite=Lax` cookie; sign-in is rate limited. Every admin route checks the session on the server.
- **The LinkedIn token** is encrypted at rest (AES-256-GCM, random IV per write, authenticated). Tampered or foreign ciphertext is refused. Tokens are never sent to the browser or written to logs.
- **OAuth** uses a random `state` in a short-lived `httpOnly` cookie, compared in constant time; the callback also requires the admin session.
- **Text escaping** for LinkedIn's format means a stray bracket can neither truncate a post nor turn into markup.
- **Images** are accepted by their magic bytes (JPEG, PNG, GIF only), so an SVG or HTML file renamed to `.png` is refused.
- **Outbound fetches** (articles, feeds) go through an SSRF guard that resolves the host and refuses private, loopback, link-local and mapped addresses, re-checking every redirect.
- **Feeds** are parsed with entity expansion off and entity declarations refused.
- **AI prompts** fence untrusted material and tell the model to ignore instructions inside it.
- **CSV export** neutralises spreadsheet formulas (`=`, `+`, `-`, `@` at the start of a cell).
- **The public API and cron endpoints** are off until their secrets are set, and compare bearer tokens in constant time.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Testing

```bash
npm run typecheck
npm test                                  # unit tests
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postline_test npm test   # plus integration
```

- **99 unit tests** cover LinkedIn's escaping rules, length counting, the fold preview, every lint rule, hashtag extraction and suggestions, time zones and daylight saving in New York (spring-forward gap, fall-back overlap), slot finding across month and year ends, the LinkedIn client against a fake server (OAuth, profile, posts, image upload, error classes), token encryption and tampering, API key checks, CSV quoting and formula neutralising, metrics links and number formats, image sniffing, prompt fencing and output cleaning, Anthropic and OpenAI-compatible calls with fallback, article extraction, RSS, RDF and Atom parsing with hostile input, and signed webhooks.
- **24 integration tests** run against a real Postgres with a fake LinkedIn: queueing into slots, rules that block scheduling, the editing lock, feed dedupe, publishing with and without images, retries with back-off, immediate failure on rejected posts, the token-refused stop that hands other posts back, stale and missed posts, two overlapping publisher runs (each post goes out once), publish now, token refresh and expiry, metrics import, feed checks and errors, and the public API.

Integration tests are skipped when `TEST_DATABASE_URL` is not set. No test calls LinkedIn, an AI provider or a mail server.

## Deployment

Postline is a standard Next.js app with one Postgres database.

- **Docker:** the included `Dockerfile` builds a standalone image. Run it with the variables above behind any HTTPS reverse proxy.
- **Platforms:** any Node host (Railway, Render, Fly.io, a VM) with Postgres. Serverless hosts work too, because publishing is driven by the cron endpoints rather than a background process.
- **Set `NEXT_PUBLIC_APP_URL`** to the public origin before connecting LinkedIn, and use the same URL in your LinkedIn app's redirect list.
- **Schedule the two cron calls.** Without them nothing is published automatically (Publish now still works).
- **Keep `TOKEN_ENCRYPTION_KEY` stable.** Changing it means connecting LinkedIn again.
- **Backups:** back up the database. It holds your drafts, images and history.

## Project layout

```
app/
  admin/                 Overview, Queue, Drafts, Compose, Published, Settings, post editor, sign-in
  api/admin/             Admin JSON API (posts, schedule, voice, feeds, metrics, AI, connection, stats)
  api/linkedin/          OAuth connect and callback
  api/cron/              publish and feeds jobs
  api/v1/posts/          Public API
components/
  app/                   Navigation, post rows, LinkedIn preview, API helper
  ui/                    shadcn/ui primitives
lib/
  text.ts                LinkedIn escaping, length, fold, lint rules, hashtags
  schedule.ts            Time zones, DST-safe local times, free-slot finder
  posts.ts               Post lifecycle, images, metrics
  publisher.ts           Claiming, publishing, retries, alerts
  linkedin.ts            OAuth, profile, Posts API, image upload, error classes
  connection.ts          Stored or environment credentials, refresh, status
  ai.ts                  Prompts, providers, cleaning, template drafts, article reading
  feeds.ts               RSS / Atom parsing and feed checks
  metrics.ts, csv.ts     Results import and export
  stats.ts               Overview numbers
  crypto.ts              Token encryption
  fetch-safe.ts          SSRF-guarded page fetch
  webhooks.ts, mailer.ts Alerts
scripts/seed.ts          Demo data
tests/                   Unit and integration tests
```

## Known limits

- **One profile per install.** Postline is built for one person (or one page) and one admin password. Run a second install for a second profile.
- **No analytics API for members.** Numbers come from the CSV sheet or manual entry, as explained in [Recording results](#recording-results).
- **Links to posts.** Postline stores the share URN LinkedIn returns. Links you copy from LinkedIn's interface sometimes carry a different (activity) id; the metrics sheet uses Postline's own links so rows always match.
- **Reconnect every 60 days** unless LinkedIn gave your app refresh tokens.
- **Text and one image.** No documents, videos, polls, carousels or multi-image posts yet. No first-comment automation.
- **Mentions** are posted as plain text.

## Roadmap

- Documents (PDF carousels) and multi-image posts
- Several profiles and pages per install, with per-profile schedules
- First comment posted automatically after the post
- Evergreen recycling: re-queue top posts after a set number of months
- A browser extension to save ideas from anywhere

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first, keep `npm run typecheck` and `npm test` green, and add a test with every change.

## License and credit

Released under the [MIT License](LICENSE). Copyright © 2026 **Syed Ali Adnan**. You are free to use, modify and distribute this software, including commercially. If you use Postline or build on it, please credit **Syed Ali Adnan** with a link to [github.com/Adnanali5454](https://github.com/Adnanali5454) and keep the copyright notice in copies of the code.
