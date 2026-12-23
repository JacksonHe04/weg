import { APP_VERSION } from './version'

import { VISITOR_STORAGE_KEY, OPT_OUT, TELEMETRY_ORIGIN } from './traffic'
export const DEFAULT_TELEMETRY_ENDPOINT = TELEMETRY_ORIGIN + '/api/events'
const USER_TAG_STORAGE_KEY = 'weg.telemetry.user_tag.v1'
const MAX_QUEUE = 50
const FLUSH_INTERVAL_MS = 4500

type EntryEvent = 'entry_view' | 'entry_submit' | 'scene_ready' | 'entry_reveal'

export type TelemetryEventType =
  | EntryEvent
  | 'page_boot'
  | 'assets_loaded'
  | 'first_frame_ready'
  | 'web_vital'
  | 'zone_enter'
  | 'heartbeat'
  | 'action'
  | 'runtime_error'
  | 'page_hide'

export interface TelemetryEventRecord {
  visitorId: string
  sessionId: string
  userTag?: string
  type: TelemetryEventType
  ts: number
  appVersion: string
  deviceType: string
  os: string
  browser: string
  orientation: 'portrait' | 'landscape'
  screenW: number
  screenH: number
  zoneName?: string
  x?: number
  y?: number
  z?: number
  activeSeconds: number
  fps?: number
  drawCalls?: number
  action?: string
  durationMs?: number
  errorMessage?: string
  payload?: Record<string, unknown>
}

export interface HeartbeatSample {
  zoneName?: string
  x?: number
  y?: number
  z?: number
  fps?: number
  drawCalls?: number
  fly?: boolean
  swimming?: boolean
  driving?: boolean
  boost?: boolean
  seated?: boolean
  cameraMode?: string
  timeline?: string
  momentId?: string
}

export interface TelemetryController {
  readonly visitorId: string
  readonly sessionId: string
  readonly userTag: string | undefined
  readonly endpoint: string | null
  trackEntry: (type: EntryEvent, data?: { durationMs?: number; avatar?: string; source?: string; entryYear?: number; graduationYear?: number }) => void
  trackBoot: (payload?: Record<string, unknown>) => void
  trackAssetsLoaded: (data: {
    durationMs: number
    outcome: 'ok' | 'timeout' | 'error'
    loadedTextures?: number
    loadedCharacters?: number
    networkExpired?: boolean
    deferredTextures?: number
    deferredCharacters?: number
    message?: string
  }) => void
  trackFirstFrame: (durationMs: number, payload?: Record<string, unknown>) => void
  trackZoneEnter: (data: {
    zoneName: string
    subtitle?: string
    x?: number
    y?: number
    z?: number
    planE?: number
    planV?: number
  }) => void
  trackHeartbeat: (sample: HeartbeatSample) => void
  trackAction: (action: string, payload?: Record<string, unknown>, coords?: { x?: number; y?: number; z?: number; zoneName?: string }) => void
  trackError: (kind: string, error: unknown, payload?: Record<string, unknown>) => void
  bindWindowErrors: (target: Window, scope: string, signal?: AbortSignal) => void
  flushPageHide: (sample?: HeartbeatSample) => void
  getActiveSeconds: () => number
  getDispatchedEvents: () => readonly TelemetryEventRecord[]
  destroy: () => void
}

function generateId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {
    /* fallback below */
  }
  const bytes = new Uint8Array(16)
  try {
    crypto.getRandomValues(bytes)
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_STORAGE_KEY)
    if (existing && existing.length >= 8) return existing
    const fresh = generateId()
    localStorage.setItem(VISITOR_STORAGE_KEY, fresh)
    return fresh
  } catch {
    return generateId()
  }
}

function resolveUserTag(): string | undefined {
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.has('u')) {
      const raw = (params.get('u') ?? '').trim().slice(0, 64)
      if (raw) {
        localStorage.setItem(USER_TAG_STORAGE_KEY, raw)
        return raw
      }
      localStorage.removeItem(USER_TAG_STORAGE_KEY)
      return undefined
    }
    const saved = localStorage.getItem(USER_TAG_STORAGE_KEY)
    return saved?.trim() || undefined
  } catch {
    return undefined
  }
}

function resolveEndpoint(): string | null {
  try {
    if (localStorage.getItem(OPT_OUT)) return null
  } catch { /* Storage may be unavailable. */ }
  const production = location.origin === 'https://weg.inon.space'
  if (navigator.webdriver) return null
  try {
    const params = new URLSearchParams(window.location.search)
    const override = params.get('telemetry')
    if (override === '0' || override === 'off') return null
    if (!production && override && /^https?:\/\//i.test(override)) return override
  } catch {
    /* ignore */
  }
  if (!production) return null
  const envEndpoint = (import.meta.env.VITE_TELEMETRY_ENDPOINT as string | undefined)?.trim()
  if (envEndpoint === 'off' || envEndpoint === '0') return null
  return envEndpoint || DEFAULT_TELEMETRY_ENDPOINT
}

function detectEnvContext() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  const isIPhone = /iPhone|iPod/i.test(ua)
  const isAndroid = /Android/i.test(ua)

  let deviceType = 'desktop'
  if (isIPad || (isAndroid && !/Mobile/i.test(ua))) deviceType = 'tablet'
  else if (isIPhone) deviceType = 'mobile_ios'
  else if (isAndroid) deviceType = 'mobile_android'

  let os = 'other'
  if (isIPhone || isIPad) os = 'iOS'
  else if (isAndroid) os = 'Android'
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS'
  else if (/Windows/i.test(ua)) os = 'Windows'
  else if (/Linux/i.test(ua)) os = 'Linux'

  let browser = 'other'
  if (/MicroMessenger/i.test(ua)) browser = 'wechat'
  else if (/QQ\/|MQQBrowser/i.test(ua)) browser = 'qq'
  else if (/Edg/i.test(ua)) browser = 'edge'
  else if (/Chrome|CriOS/i.test(ua)) browser = 'chrome'
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'firefox'
  else if (/Safari/i.test(ua)) browser = 'safari'

  return { deviceType, os, browser, ua: ua.slice(0, 512) }
}

function acquisitionChannel() {
  const source = new URLSearchParams(location.search).get('utm_source')?.toLowerCase()
  if (source && ['qq', 'wechat', 'douyin', 'xiaohongshu', 'bilibili', 'search'].includes(source)) return source
  if (!document.referrer) return 'direct'
  try {
    const ref = new URL(document.referrer)
    if (ref.origin === location.origin) return 'direct'
    const host = ref.hostname
    if (/(^|\.)weixin\.qq\.com$/.test(host)) return 'wechat'
    if (/(^|\.)(qq\.com|qzone\.com)$/.test(host)) return 'qq'
    for (const channel of ['douyin', 'xiaohongshu', 'bilibili']) {
      if (host === channel + '.com' || host.endsWith('.' + channel + '.com')) return channel
    }
    if (/(^|\.)(baidu\.com|bing\.com|google\.com|sogou\.com)$/.test(host)) return 'search'
  } catch { /* ignore unavailable browser referrers */ }
  return 'other'
}

function formatError(err: unknown): string {
  if (err instanceof Error) {
    return `${err.name}: ${err.message}${err.stack ? ' | ' + err.stack.slice(0, 320) : ''}`.slice(0, 580)
  }
  if (typeof err === 'string') return err.slice(0, 580)
  try {
    return JSON.stringify(err).slice(0, 580)
  } catch {
    return String(err).slice(0, 580)
  }
}

export function createTelemetry(): TelemetryController {
  const visitorId = getOrCreateVisitorId()
  const sessionId = generateId()
  const userTag = resolveUserTag()
  const endpoint = resolveEndpoint()
  const envCtx = detectEnvContext()

  const queue: TelemetryEventRecord[] = []
  const history: TelemetryEventRecord[] = []
  const recentErrors = new Map<string, number>()
  const recentActions = new Map<string, number>()

  let activeAccumMs = 0
  let visibleSince: number | null = document.visibilityState === 'visible' ? performance.now() : null
  let flushTimer = 0
  let destroyed = false
  let lastZoneName: string | undefined
  let lastCoords: { x?: number; y?: number; z?: number } = {}

  function settleForegroundTime() {
    if (visibleSince !== null) {
      const now = performance.now()
      activeAccumMs += Math.max(0, now - visibleSince)
      visibleSince = document.visibilityState === 'visible' ? now : null
    }
  }

  function getActiveSeconds(): number {
    const live = visibleSince !== null ? Math.max(0, performance.now() - visibleSince) : 0
    return Math.round((activeAccumMs + live) / 1000)
  }

  function buildEvent(
    type: TelemetryEventType,
    extras: Partial<Omit<TelemetryEventRecord, 'visitorId' | 'sessionId' | 'type' | 'ts' | 'appVersion' | 'deviceType' | 'os' | 'browser' | 'orientation' | 'screenW' | 'screenH' | 'activeSeconds'>> = {},
  ): TelemetryEventRecord {
    const w = Math.round(window.innerWidth || screen.width || 0)
    const h = Math.round(window.innerHeight || screen.height || 0)
    return {
      visitorId,
      sessionId,
      userTag,
      type,
      ts: Date.now(),
      appVersion: APP_VERSION,
      deviceType: envCtx.deviceType,
      os: envCtx.os,
      browser: envCtx.browser,
      orientation: w >= h ? 'landscape' : 'portrait',
      screenW: w,
      screenH: h,
      activeSeconds: getActiveSeconds(),
      ...extras,
    }
  }

  function sendBatch(events: TelemetryEventRecord[], useBeacon = false) {
    if (!endpoint || !events.length) return
    let body = ''
    try {
      body = JSON.stringify({ events })
    } catch {
      return
    }
    if (useBeacon && typeof navigator.sendBeacon === 'function') {
      try {
        const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' })
        if (navigator.sendBeacon(endpoint, blob)) return
      } catch {
        /* fall through to keepalive fetch */
      }
    }
    try {
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body,
        keepalive: true,
        mode: 'cors',
        credentials: 'omit',
      }).catch(() => {
        /* silently swallow telemetry network failures */
      })
    } catch {
      /* never disrupt main experience */
    }
  }

  function flush(useBeacon = false) {
    if (!queue.length) return
    const batch = queue.splice(0, 50)
    sendBatch(batch, useBeacon)
  }

  function enqueue(record: TelemetryEventRecord, immediate = false) {
    if (destroyed) return
    if (history.length >= 120) history.shift()
    history.push(record)
    if (!endpoint) return
    if (queue.length >= MAX_QUEUE) queue.shift()
    queue.push(record)
    if (immediate || queue.length >= 10) {
      flush(false)
    }
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      settleForegroundTime()
      visibleSince = null
      flush(true)
    } else if (visibleSince === null) {
      visibleSince = performance.now()
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  flushTimer = window.setInterval(() => flush(false), FLUSH_INTERVAL_MS)

  // The host document's Web Vitals do not represent a painted WebGL frame.
  // Never include performance entries, DOM selectors, or resource URLs.
  if (endpoint) {
    void import('web-vitals').then(({ onCLS, onINP, onLCP, onTTFB }) => {
      if (destroyed) return
      const report = ({ name, value, rating }: import('web-vitals').Metric) => {
        if (destroyed || !Number.isFinite(value)) return
        enqueue(buildEvent('web_vital', {
          action: name,
          payload: { value: +value.toFixed(4), rating },
        }))
        // Some final metrics arrive after the visibilitychange queue was drained.
        if (document.visibilityState === 'hidden') flush(true)
      }
      onCLS(report)
      onINP(report)
      onLCP(report)
      onTTFB(report)
    }).catch(() => { /* Diagnostics must not block the campus. */ })
  }

  const controller: TelemetryController = {
    visitorId,
    sessionId,
    userTag,
    endpoint,
    trackEntry(type, { durationMs, ...payload } = {}) {
      enqueue(buildEvent(type, { durationMs, payload }), true)
    },
    trackBoot(payload) {
      enqueue(
        buildEvent('page_boot', {
          payload: {
            ua: envCtx.ua,
            dpr: window.devicePixelRatio || 1,
            touch: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
            channel: acquisitionChannel(),
            ...payload,
          },
        }),
        true,
      )
    },
    trackAssetsLoaded(data) {
      enqueue(
        buildEvent('assets_loaded', {
          durationMs: Math.round(data.durationMs),
          errorMessage: data.outcome === 'ok' ? undefined : data.message,
          payload: {
            outcome: data.outcome,
            loadedTextures: data.loadedTextures,
            loadedCharacters: data.loadedCharacters,
            networkExpired: data.networkExpired,
            deferredTextures: data.deferredTextures,
            deferredCharacters: data.deferredCharacters,
          },
        }),
        true,
      )
    },
    trackFirstFrame(durationMs, payload) {
      enqueue(
        buildEvent('first_frame_ready', {
          durationMs: Math.round(durationMs),
          zoneName: lastZoneName,
          ...lastCoords,
          payload,
        }),
        true,
      )
    },
    trackZoneEnter(data) {
      lastZoneName = data.zoneName
      lastCoords = {
        x: typeof data.x === 'number' ? +data.x.toFixed(2) : undefined,
        y: typeof data.y === 'number' ? +data.y.toFixed(2) : undefined,
        z: typeof data.z === 'number' ? +data.z.toFixed(2) : undefined,
      }
      enqueue(
        buildEvent('zone_enter', {
          zoneName: data.zoneName,
          ...lastCoords,
          payload: {
            subtitle: data.subtitle,
            planE: data.planE,
            planV: data.planV,
          },
        }),
      )
    },
    trackHeartbeat(sample) {
      if (document.visibilityState !== 'visible') return
      if (sample.zoneName) lastZoneName = sample.zoneName
      if (typeof sample.x === 'number') {
        lastCoords = {
          x: +sample.x.toFixed(2),
          y: typeof sample.y === 'number' ? +sample.y.toFixed(2) : undefined,
          z: typeof sample.z === 'number' ? +sample.z.toFixed(2) : undefined,
        }
      }
      enqueue(
        buildEvent('heartbeat', {
          zoneName: sample.zoneName ?? lastZoneName,
          x: typeof sample.x === 'number' ? +sample.x.toFixed(2) : lastCoords.x,
          y: typeof sample.y === 'number' ? +sample.y.toFixed(2) : lastCoords.y,
          z: typeof sample.z === 'number' ? +sample.z.toFixed(2) : lastCoords.z,
          fps: typeof sample.fps === 'number' ? +sample.fps.toFixed(1) : undefined,
          drawCalls: sample.drawCalls,
          payload: {
            fly: Boolean(sample.fly),
            swimming: Boolean(sample.swimming),
            driving: Boolean(sample.driving),
            boost: Boolean(sample.boost),
            seated: Boolean(sample.seated),
            cameraMode: sample.cameraMode,
            timeline: sample.timeline,
            momentId: sample.momentId,
          },
        }),
      )
    },
    trackAction(action, payload, coords) {
      if (action === 'jump' || action === 'fly_vertical') {
        const now = Date.now()
        const prev = recentActions.get(action)
        if (prev && now - prev < 5000) return
        recentActions.set(action, now)
      }
      enqueue(
        buildEvent('action', {
          action,
          zoneName: coords?.zoneName ?? lastZoneName,
          x: typeof coords?.x === 'number' ? +coords.x.toFixed(2) : lastCoords.x,
          y: typeof coords?.y === 'number' ? +coords.y.toFixed(2) : lastCoords.y,
          z: typeof coords?.z === 'number' ? +coords.z.toFixed(2) : lastCoords.z,
          payload,
        }),
      )
    },
    trackError(kind, error, payload) {
      const msg = formatError(error)
      const key = `${kind}:${msg.slice(0, 120)}`
      const now = Date.now()
      const prev = recentErrors.get(key)
      if (prev && now - prev < 5000) return
      recentErrors.set(key, now)
      enqueue(
        buildEvent('runtime_error', {
          action: kind,
          zoneName: lastZoneName,
          ...lastCoords,
          errorMessage: msg,
          payload: { kind, ua: envCtx.ua, ...payload },
        }),
        true,
      )
    },
    bindWindowErrors(target, scope, signal) {
      target.addEventListener(
        'error',
        ev => {
          const errEvent = ev as ErrorEvent
          const detail = errEvent.error ?? `${errEvent.message || 'Script error'} (${errEvent.filename}:${errEvent.lineno}:${errEvent.colno})`
          controller.trackError(`${scope}_onerror`, detail, {
            filename: errEvent.filename,
            lineno: errEvent.lineno,
            colno: errEvent.colno,
          })
        },
        { signal },
      )
      target.addEventListener(
        'unhandledrejection',
        ev => {
          const rej = ev as PromiseRejectionEvent
          controller.trackError(`${scope}_unhandledrejection`, rej.reason)
        },
        { signal },
      )
    },
    flushPageHide(sample) {
      settleForegroundTime()
      enqueue(
        buildEvent('page_hide', {
          zoneName: sample?.zoneName ?? lastZoneName,
          x: typeof sample?.x === 'number' ? +sample.x.toFixed(2) : lastCoords.x,
          y: typeof sample?.y === 'number' ? +sample.y.toFixed(2) : lastCoords.y,
          z: typeof sample?.z === 'number' ? +sample.z.toFixed(2) : lastCoords.z,
          fps: sample?.fps,
          drawCalls: sample?.drawCalls,
          payload: sample ? { timeline: sample.timeline, momentId: sample.momentId } : undefined,
        }),
        false,
      )
      flush(true)
    },
    getActiveSeconds,
    getDispatchedEvents: () => history,
    destroy() {
      destroyed = true
      clearInterval(flushTimer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    },
  }

  try {
    ;(window as Window & { __wegTelemetry?: TelemetryController }).__wegTelemetry = controller
  } catch {
    /* ignore */
  }

  return controller
}
