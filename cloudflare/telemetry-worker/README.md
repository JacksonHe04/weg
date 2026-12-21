# WEG Telemetry Worker (Cloudflare Workers + D1)

Non-anonymous internal beta telemetry collector & query API for WEG (`weg.inon.space`).

## Architecture

- `POST /api/events`: Accepts single events or event batches (`<= 50`), records `CF-Connecting-IP`, `request.cf.{country, region, city, colo, asOrganization}`, device/browser metadata, zone coordinates, FPS/DC heartbeats, actions, and runtime errors into D1 (`weg_events` + `weg_sessions` view).
- `GET /api/stats`: Bearer-protected (`ADMIN_TOKEN`) analytics endpoint returning visitors, sessions, region breakdown, device breakdown, hot zones, top actions, recent errors, and per-session chronological event traces.
- `GET /api/health`: Public health probe.

## Setup & Deploy

```bash
cd cloudflare/telemetry-worker

# 1. Initialize D1 schema (local & remote)
wrangler d1 execute weg-telemetry --local --file=./schema.sql
wrangler d1 execute weg-telemetry --remote --file=./schema.sql

# 2. Configure admin token secret (never commit tokens)
wrangler secret put ADMIN_TOKEN

# 3. Local dev & deploy
wrangler dev
wrangler deploy
```

## Query Stats

Set `WEG_TELEMETRY_URL` and `WEG_TELEMETRY_ADMIN_TOKEN` in environment or `.env.local`, then run:

```bash
node cloudflare/telemetry-worker/query-stats.mjs
```

Apply `traffic.sql` after `schema.sql` before deploying the collector and reporting worker. Both report APIs read the shared filtered views. Browser preferences affect historical metrics without removing raw events. Automated browser sessions and explicitly marked QA sessions are filtered separately. The opt-out page uses the WEG origin's stored visitor ID and never accepts a visitor ID from a link.
