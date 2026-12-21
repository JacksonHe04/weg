const MAX_BODY_BYTES = 64 * 1024
const MAX_BATCH_EVENTS = 50
const ALLOWED_EXACT_ORIGINS = new Set(['https://weg.inon.space'])

interface IncomingEvent {
  visitorId?: unknown
  sessionId?: unknown
  userTag?: unknown
  type?: unknown
  ts?: unknown
  appVersion?: unknown
  deviceType?: unknown
  os?: unknown
  browser?: unknown
  orientation?: unknown
  screenW?: unknown
  screenH?: unknown
  zoneName?: unknown
  x?: unknown
  y?: unknown
  z?: unknown
  activeSeconds?: unknown
  fps?: unknown
  drawCalls?: unknown
  action?: unknown
  durationMs?: unknown
  errorMessage?: unknown
  payload?: unknown
}

function isAllowedOrigin(origin: string | null): string | null {
  if (!origin) return null
  if (ALLOWED_EXACT_ORIGINS.has(origin)) return origin
  try {
    const parsed = new URL(origin)
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]')
    ) {
      return origin
    }
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.vercel.app') && parsed.hostname.startsWith('weg')) {
      return origin
    }
  } catch {
    return null
  }
  return null
}

function corsHeaders(request: Request): Headers {
  const headers = new Headers({
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  })
  const allowed = isAllowedOrigin(request.headers.get('Origin'))
  if (allowed) {
    headers.set('Access-Control-Allow-Origin', allowed)
  }
  return headers
}

function jsonResponse(request: Request, body: unknown, status = 200): Response {
  const headers = corsHeaders(request)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  headers.set('Cache-Control', 'no-store')
  return new Response(JSON.stringify(body), { status, headers })
}

function strOrNull(value: unknown, maxLen = 160): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, maxLen) : null
}

function numOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function intOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null
}

async function readBoundedText(request: Request, maxBytes: number): Promise<string | null> {
  const contentLength = Number(request.headers.get('content-length') || '0')
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return null
  }
  const reader = request.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(merged)
}

async function verifyBearerToken(request: Request, expectedToken: string | undefined): Promise<boolean> {
  if (!expectedToken) return false
  const auth = request.headers.get('Authorization')
  if (!auth || !auth.startsWith('Bearer ')) return false
  const provided = auth.slice(7).trim()
  if (!provided) return false
  const encoder = new TextEncoder()
  const [providedBuf, expectedBuf] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expectedToken)),
  ])
  const a = new Uint8Array(providedBuf)
  const b = new Uint8Array(expectedBuf)
  let diff = a.length ^ b.length
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i]
  }
  return diff === 0
}

function extractGeo(request: Request) {
  const cf = (request as Request & { cf?: Record<string, unknown> }).cf
  const ip =
    strOrNull(request.headers.get('CF-Connecting-IP'), 64) ??
    strOrNull(request.headers.get('X-Forwarded-For')?.split(',')[0], 64) ??
    '127.0.0.1'
  return {
    ip,
    country: strOrNull(cf?.country, 16) ?? 'LOCAL',
    region: strOrNull(cf?.region, 80) ?? strOrNull(cf?.regionCode, 32),
    city: strOrNull(cf?.city, 80),
    colo: strOrNull(cf?.colo, 16),
    isp: strOrNull(cf?.asOrganization, 120),
  }
}

async function handlePostEvents(request: Request, env: Env): Promise<Response> {
  const raw = await readBoundedText(request, MAX_BODY_BYTES)
  if (raw === null) {
    return jsonResponse(request, { ok: false, error: 'Payload too large' }, 413)
  }
  if (!raw.trim()) {
    return jsonResponse(request, { ok: false, error: 'Empty body' }, 400)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return jsonResponse(request, { ok: false, error: 'Invalid JSON' }, 400)
  }

  const rawEvents: unknown[] = Array.isArray((parsed as { events?: unknown }).events)
    ? (parsed as { events: unknown[] }).events
    : Array.isArray(parsed)
      ? parsed
      : [parsed]

  if (!rawEvents.length || rawEvents.length > MAX_BATCH_EVENTS) {
    return jsonResponse(request, { ok: false, error: 'Invalid event batch size' }, 400)
  }

  const geo = extractGeo(request)
  const receivedAt = new Date().toISOString()

  const insertStmt = env.DB.prepare(
    `INSERT INTO weg_events (
      visitor_id, session_id, user_tag, event_type, event_ts, received_at,
      app_version, device_type, os, browser, orientation, screen_w, screen_h,
      zone_name, pos_x, pos_y, pos_z, active_seconds, fps, draw_calls,
      action_name, duration_ms, error_message, ip, country, region, city, colo, isp, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )

  const statements: D1PreparedStatement[] = []
  for (const item of rawEvents) {
    if (!item || typeof item !== 'object') continue
    const ev = item as IncomingEvent
    const visitorId = strOrNull(ev.visitorId, 80)
    const sessionId = strOrNull(ev.sessionId, 80)
    const eventType = strOrNull(ev.type, 48)
    const eventTs = intOrNull(ev.ts) ?? Date.now()
    if (!visitorId || !sessionId || !eventType) continue

    let payloadJson: string | null = null
    if (ev.payload && typeof ev.payload === 'object') {
      try {
        payloadJson = JSON.stringify(ev.payload).slice(0, 4096)
      } catch {
        payloadJson = null
      }
    }

    statements.push(
      insertStmt.bind(
        visitorId,
        sessionId,
        strOrNull(ev.userTag, 64),
        eventType,
        eventTs,
        receivedAt,
        strOrNull(ev.appVersion, 32),
        strOrNull(ev.deviceType, 32),
        strOrNull(ev.os, 48),
        strOrNull(ev.browser, 32),
        strOrNull(ev.orientation, 16),
        intOrNull(ev.screenW),
        intOrNull(ev.screenH),
        strOrNull(ev.zoneName, 80),
        numOrNull(ev.x),
        numOrNull(ev.y),
        numOrNull(ev.z),
        intOrNull(ev.activeSeconds),
        numOrNull(ev.fps),
        intOrNull(ev.drawCalls),
        strOrNull(ev.action, 64),
        intOrNull(ev.durationMs),
        strOrNull(ev.errorMessage, 600),
        geo.ip,
        geo.country,
        geo.region,
        geo.city,
        geo.colo,
        geo.isp,
        payloadJson,
      ),
    )
  }

  if (!statements.length) {
    return jsonResponse(request, { ok: false, error: 'No valid events' }, 400)
  }

  await env.DB.batch(statements)
  console.log(
    JSON.stringify({
      message: 'telemetry_events_ingested',
      count: statements.length,
      country: geo.country,
      region: geo.region,
      city: geo.city,
    }),
  )
  return jsonResponse(request, { ok: true, accepted: statements.length }, 202)
}

async function updatePreference(request: Request, env: Env): Promise<Response> {
  // Never use a query parameter, shared IP or client-supplied display name.
  if (request.headers.get('Origin') !== 'https://weg.inon.space' ||
      request.headers.get('Content-Type') !== 'application/json') {
    return jsonResponse(request, { ok: false }, 403)
  }
  const raw = await readBoundedText(request, 256)
  let input
  try { input = JSON.parse(raw || '{}') } catch { input = null }
  if (typeof input?.visitorId !== 'string' || !/^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(input.visitorId)
      || typeof input.excluded !== 'boolean') {
    return jsonResponse(request, { ok: false }, 400)
  }
  if (input.excluded) {
    await env.DB.prepare(
      'INSERT OR IGNORE INTO weg_opt_out (visitor_id,changed_at) SELECT ?,? WHERE EXISTS (SELECT 1 FROM weg_events WHERE visitor_id=? LIMIT 1)',
    ).bind(input.visitorId,Date.now(),input.visitorId).run()
  } else {
    await env.DB.prepare('DELETE FROM weg_opt_out WHERE visitor_id=?').bind(input.visitorId).run()
  }
  return jsonResponse(request, { ok: true })
}

async function handleGetStats(request: Request, env: Env): Promise<Response> {
  const authorized = await verifyBearerToken(request, env.ADMIN_TOKEN)
  if (!authorized) {
    return jsonResponse(request, { ok: false, error: 'Unauthorized' }, 401)
  }

  const url = new URL(request.url)
  const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days')) || 7))
  const sessionLimit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 30))
  const filterSessionId = strOrNull(url.searchParams.get('sessionId'), 80)
  const sinceMs = Date.now() - days * 86_400_000

  const [overviewRes, regionsRes, devicesRes, zonesRes, actionsRes, errorsRes, sessionsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
        COUNT(DISTINCT visitor_id) AS total_visitors,
        COUNT(*) AS total_sessions,
        COALESCE(SUM(event_count), 0) AS total_events,
        ROUND(AVG(active_seconds), 1) AS avg_active_seconds,
        ROUND(AVG(CASE WHEN first_frame_ms > 0 THEN first_frame_ms END), 0) AS avg_first_frame_ms,
        SUM(reached_first_frame) AS first_frame_sessions,
        SUM(CASE WHEN error_count > 0 THEN 1 ELSE 0 END) AS error_sessions
      FROM weg_report_sessions
      WHERE last_event_at >= ?`,
    )
      .bind(sinceMs)
      .first(),

    env.DB.prepare(
      `SELECT
        COALESCE(country, 'UNKNOWN') AS country,
        COALESCE(region, 'UNKNOWN') AS region,
        COALESCE(city, 'UNKNOWN') AS city,
        COUNT(*) AS sessions,
        COUNT(DISTINCT visitor_id) AS visitors
      FROM weg_report_sessions
      WHERE last_event_at >= ?
      GROUP BY country, region, city
      ORDER BY sessions DESC
      LIMIT 40`,
    )
      .bind(sinceMs)
      .all(),

    env.DB.prepare(
      `SELECT
        COALESCE(device_type, 'unknown') AS device_type,
        COALESCE(browser, 'unknown') AS browser,
        COUNT(*) AS sessions
      FROM weg_report_sessions
      WHERE last_event_at >= ?
      GROUP BY device_type, browser
      ORDER BY sessions DESC
      LIMIT 20`,
    )
      .bind(sinceMs)
      .all(),

    env.DB.prepare(
      `SELECT
        zone_name,
        COUNT(*) AS entries,
        COUNT(DISTINCT session_id) AS unique_sessions
      FROM weg_report_events
      WHERE event_ts >= ? AND zone_name IS NOT NULL AND event_type IN ('zone_enter', 'heartbeat')
      GROUP BY zone_name
      ORDER BY unique_sessions DESC, entries DESC
      LIMIT 20`,
    )
      .bind(sinceMs)
      .all(),

    env.DB.prepare(
      `SELECT
        action_name,
        COUNT(*) AS count
      FROM weg_report_events
      WHERE event_ts >= ? AND event_type = 'action' AND action_name IS NOT NULL
      GROUP BY action_name
      ORDER BY count DESC
      LIMIT 25`,
    )
      .bind(sinceMs)
      .all(),

    env.DB.prepare(
      `SELECT
        session_id,
        user_tag,
        app_version,
        device_type,
        browser,
        error_message,
        received_at
      FROM weg_report_events
      WHERE event_ts >= ? AND event_type = 'runtime_error'
      ORDER BY event_ts DESC
      LIMIT 30`,
    )
      .bind(sinceMs)
      .all(),

    filterSessionId
      ? env.DB.prepare(`SELECT * FROM weg_report_sessions WHERE session_id = ? LIMIT 1`).bind(filterSessionId).all()
      : env.DB.prepare(
          `SELECT * FROM weg_report_sessions WHERE last_event_at >= ? ORDER BY last_event_at DESC LIMIT ?`,
        )
          .bind(sinceMs, sessionLimit)
          .all(),
  ])

  const sessions = sessionsRes.results as Array<Record<string, unknown>>
  const sessionIds = sessions.map(s => String(s.session_id)).filter(Boolean)
  const timelinesBySession = new Map<string, Array<Record<string, unknown>>>()

  if (sessionIds.length > 0) {
    const placeholders = sessionIds.map(() => '?').join(', ')
    const traceRes = await env.DB.prepare(
      `SELECT
        session_id, event_type, event_ts, zone_name, pos_x, pos_y, pos_z,
        active_seconds, fps, draw_calls, action_name, duration_ms, error_message, payload_json
      FROM weg_report_events
      WHERE session_id IN (${placeholders})
      ORDER BY event_ts ASC, id ASC`,
    )
      .bind(...sessionIds)
      .all()

    for (const row of traceRes.results as Array<Record<string, unknown>>) {
      const sid = String(row.session_id)
      let list = timelinesBySession.get(sid)
      if (!list) {
        list = []
        timelinesBySession.set(sid, list)
      }
      list.push(row)
    }
  }

  const totalSessions = Number(overviewRes?.total_sessions ?? 0)
  const firstFrameSessions = Number(overviewRes?.first_frame_sessions ?? 0)
  const errorSessions = Number(overviewRes?.error_sessions ?? 0)

  return jsonResponse(request, {
    ok: true,
    windowDays: days,
    overview: {
      totalVisitors: Number(overviewRes?.total_visitors ?? 0),
      totalSessions,
      totalEvents: Number(overviewRes?.total_events ?? 0),
      avgActiveSeconds: Number(overviewRes?.avg_active_seconds ?? 0),
      avgFirstFrameMs: Number(overviewRes?.avg_first_frame_ms ?? 0),
      firstFrameRate: totalSessions > 0 ? +(firstFrameSessions / totalSessions).toFixed(4) : 0,
      errorSessionRate: totalSessions > 0 ? +(errorSessions / totalSessions).toFixed(4) : 0,
    },
    regions: regionsRes.results,
    devices: devicesRes.results,
    hotZones: zonesRes.results,
    topActions: actionsRes.results,
    recentErrors: errorsRes.results,
    sessions: sessions.map(session => ({
      ...session,
      timeline: timelinesBySession.get(String(session.session_id)) ?? [],
    })),
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) })
    }

    try {
      if (url.pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse(request, { ok: true, service: 'weg-telemetry' })
      }
      if (url.pathname === '/api/preference' && request.method === 'POST') {
        return await updatePreference(request, env)
      }
      if (url.pathname === '/api/events' && request.method === 'POST') {
        return await handlePostEvents(request, env)
      }
      if (url.pathname === '/api/stats' && request.method === 'GET') {
        return await handleGetStats(request, env)
      }
      return jsonResponse(request, { ok: false, error: 'Not found' }, 404)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(JSON.stringify({ message: 'telemetry_worker_error', path: url.pathname, error: message }))
      return jsonResponse(request, { ok: false, error: 'Internal server error' }, 500)
    }
  },
} satisfies ExportedHandler<Env>
