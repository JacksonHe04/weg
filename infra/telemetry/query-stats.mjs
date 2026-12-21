#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function loadEnvLocal() {
  const candidates = [resolve(process.cwd(), '.env.local'), resolve(import.meta.dirname, '../../.env.local')]
  for (const file of candidates) {
    try {
      const content = readFileSync(file, 'utf8')
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const eq = trimmed.indexOf('=')
        if (eq <= 0) continue
        const key = trimmed.slice(0, eq).trim()
        const rawVal = trimmed.slice(eq + 1).trim()
        const val = rawVal.replace(/^['"]|['"]$/g, '')
        if (!(key in process.env)) process.env[key] = val
      }
    } catch {
      /* ignore missing .env.local */
    }
  }
}

loadEnvLocal()

const baseUrl = (process.env.WEG_TELEMETRY_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '')
const token = process.env.WEG_TELEMETRY_ADMIN_TOKEN || ''
const days = process.argv.includes('--days')
  ? process.argv[process.argv.indexOf('--days') + 1] || '7'
  : '7'
const rawJson = process.argv.includes('--json')

if (!token) {
  console.error('Missing WEG_TELEMETRY_ADMIN_TOKEN (set env var or add to .env.local).')
  process.exit(1)
}

const res = await fetch(`${baseUrl}/api/stats?days=${encodeURIComponent(days)}`, {
  headers: { Authorization: `Bearer ${token}` },
})

if (!res.ok) {
  console.error(`Stats request failed: HTTP ${res.status} ${await res.text()}`)
  process.exit(1)
}

const data = await res.json()
if (rawJson) {
  console.log(JSON.stringify(data, null, 2))
  process.exit(0)
}

const ov = data.overview ?? {}
console.log(`=== WEG Telemetry Stats (${data.windowDays}d) ===`)
console.log(
  `Visitors: ${ov.totalVisitors} | Sessions: ${ov.totalSessions} | Events: ${ov.totalEvents} | Avg Dwell: ${ov.avgActiveSeconds}s | First Frame: ${ov.avgFirstFrameMs}ms (${Math.round((ov.firstFrameRate ?? 0) * 100)}%) | Error Rate: ${Math.round((ov.errorSessionRate ?? 0) * 100)}%`,
)
console.log('\nRegions:', data.regions)
console.log('\nDevices:', data.devices)
console.log('\nHot Zones:', data.hotZones)
console.log('\nTop Actions:', data.topActions)
console.log('\nRecent Errors:', data.recentErrors)
console.log(`\nRecent Sessions (${data.sessions?.length ?? 0}):`)
for (const s of data.sessions ?? []) {
  console.log(
    `- [${s.session_id}] tag=${s.user_tag ?? '-'} ${s.device_type}/${s.browser} ${s.country}/${s.region ?? '-'}/${s.city ?? '-'} dwell=${s.active_seconds}s events=${s.event_count} errors=${s.error_count} zones=${s.zones_visited ?? '-'}`,
  )
}
