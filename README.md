# Webomize Daily Auto-Poster

Automated B2B content pipeline that aggregates live AI/SaaS/engineering signals, generates buyer-focused social copy and a bespoke `1080x1080` branded visual card via Groq + Puppeteer, and publishes to Facebook, Instagram, and LinkedIn on a daily GitHub Actions schedule.

## Architecture

- [`src/index.js`](src/index.js) — Pipeline orchestrator (CLI flags, dry-run mode, GitHub Step Summary, partial-failure-safe history updates)
- [`src/config.js`](src/config.js) — Centralized runtime flags, brand/layout constants, pillar rotation, and banned-term filters
- [`src/services/trends.js`](src/services/trends.js) — Concurrent trend fetcher (Google News RSS, Hacker News, Dev.to) with timeouts and XML entity decoding
- [`src/services/generator.js`](src/services/generator.js) — Groq model discovery & fallback, HTML sanitization, topic novelty guard, and copy validation
- [`src/services/renderer.js`](src/services/renderer.js) — Puppeteer `1080x1080` renderer with external-request blocking and automatic overflow scaling
- [`src/services/githubUpload.js`](src/services/githubUpload.js) — Dedicated `media` branch uploader so Instagram image hosting never clutters `main`
- [`src/services/publishers.js`](src/services/publishers.js) — Facebook, Instagram (with container status polling), and LinkedIn (supports both organization and personal URNs)
- [`src/services/history.js`](src/services/history.js) — `topics.json` / `layouts.json` persistence and Jaccard similarity deduplication

## Local Usage

```bash
npm install
cp .env.example .env
```

Run a safe local dry-run (generates `latest-post.jpg` and prints copy without publishing or modifying `topics.json`):

```bash
GROQ_API_KEY=gsk_... npm run dry-run
```

Optional CLI flags:

- `--dry-run` — Generate and render only
- `--topic="Custom Topic Title"` — Override topic selection
- `--skip-fb`, `--skip-ig`, `--skip-li` — Skip specific channels

Run syntax check & unit tests:

```bash
npm run check
npm test
```

## Required GitHub Secrets

Configure under **Settings → Secrets and variables → Actions**:

- `GROQ_API_KEY` — Required for post generation
- `META_ACCESS_TOKEN` — Required for Facebook / Instagram
- `FB_PAGE_ID` — Facebook Page ID
- `IG_USER_ID` — Instagram Business Account ID
- `LINKEDIN_ACCESS_TOKEN` — LinkedIn OAuth access token
- `LINKEDIN_ORG_URN` — Optional (`urn:li:organization:...` or `urn:li:person:...`; auto-detects personal URN if omitted)
