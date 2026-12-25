/**
 * SAK PRIME TRAVEL CRM — Global Computer Date, Time & Time Zone Validation Service
 *
 * Architecture:
 *  - Obtains fresh trusted server time using same-origin server sources first:
 *      1. GET /api/system-time (JSON serverTimeMs with RTT midpoint compensation)
 *      2. HEAD /index.html & HEAD / (authoritative HTTP `Date` header from Vercel Edge / Express)
 *      3. HTTPS public time API fallback (only if same-origin server did not provide a Date header)
 *  - Compares Unix epoch timestamps (ms) rather than formatted date strings.
 *  - Validates business time zone against `Asia/Tashkent` (UTC+05:00, offset -300).
 *  - Strictly distinguishes network/server unavailability from actual workstation clock mismatches.
 *  - Exposes a single centralized reactive state + pre-write assertion guard used across all
 *    sensitive CRM mutations (clients, payments, stages, managers, expenses, payouts, settlements).
 */

export const EXPECTED_TIME_ZONE = 'Asia/Tashkent'
export const ACCEPTED_BUSINESS_TIME_ZONES = new Set<string>([
  'Asia/Tashkent',
  'Asia/Samarkand',
])
// JS Date.prototype.getTimezoneOffset() returns UTC - local in minutes (UTC+05:00 => -300)
export const EXPECTED_JS_TIMEZONE_OFFSET_MINUTES = -300
export const DEFAULT_CLOCK_TOLERANCE_SECONDS = 60
export const DEFAULT_CLOCK_TOLERANCE_MS = DEFAULT_CLOCK_TOLERANCE_SECONDS * 1000
export const PERIODIC_VALIDATION_INTERVAL_MS = 60_000
export const MIN_RECHECK_DEDUPE_MS = 1_500

export type SystemTimeStatus = 'checking' | 'valid' | 'invalid' | 'network_error'

export type SystemTimeFailureReason =
  | 'CLOCK_BEHIND'
  | 'CLOCK_AHEAD'
  | 'TIMEZONE_MISMATCH'
  | 'NETWORK_UNAVAILABLE'

export type TrustedTimeSource =
  | 'api_system_time'
  | 'same_origin_date_header'
  | 'external_time_api'
  | 'custom_test_provider'

export interface TrustedServerTimeSample {
  serverTimeMs: number
  source: TrustedTimeSource
  roundTripMs: number
}

export interface SystemTimeEvaluationInput {
  clientTimeMs: number
  serverTimeMs: number
  clientTimeZone: string | null
  clientTimezoneOffsetMinutes: number
  expectedTimeZone?: string
  expectedJsOffsetMinutes?: number
  toleranceMs?: number
  source?: TrustedTimeSource
}

export interface SystemTimeValidationResult {
  status: SystemTimeStatus
  isValid: boolean
  isBlocked: boolean
  clientTimeMs: number
  serverTimeMs: number | null
  driftMs: number | null
  absDriftMs: number | null
  toleranceMs: number
  isClockBehind: boolean
  isClockAhead: boolean
  hasClockDrift: boolean
  clientTimeZone: string | null
  clientTimezoneOffsetMinutes: number
  expectedTimeZone: string
  isTimeZoneMismatch: boolean
  reasons: SystemTimeFailureReason[]
  source: TrustedTimeSource | null
  checkedAtMs: number
  clientFormattedDateTime: string
  serverFormattedDateTime: string | null
  clientZoneDisplay: string
  serverZoneDisplay: string
  errorMessage: string | null
}

export class SystemTimeBlockedError extends Error {
  readonly code = 'SYSTEM_TIME_INVALID'
  readonly validation: SystemTimeValidationResult

  constructor(validation: SystemTimeValidationResult, operationName?: string) {
    const baseMsg = validation.isTimeZoneMismatch && !validation.hasClockDrift
      ? "Kompyuteringizning vaqt mintaqasi noto'g'ri (Asia/Tashkent talab qilinadi). Sana va vaqt to'g'rilanmaguncha amallar bloklangan."
      : "Kompyuteringizning sanasi yoki vaqti noto'g'ri. Sana va vaqt to'g'rilanmaguncha CRM amallari bloklangan."
    super(operationName ? `${baseMsg}` : baseMsg)
    this.name = 'SystemTimeBlockedError'
    this.validation = validation
  }
}

export class SystemTimeUnavailableError extends Error {
  readonly code = 'SERVER_TIME_UNAVAILABLE'
  readonly causeMessage: string

  constructor(causeMessage: string) {
    super(
      "Vaqt serveri bilan aloqa o'rnatilmadi. Internet ulanishini tekshirib, sahifani qayta tekshiring."
    )
    this.name = 'SystemTimeUnavailableError'
    this.causeMessage = causeMessage
  }
}

const UZBEK_MONTHS = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentabr',
  'Oktabr',
  'Noyabr',
  'Dekabr',
] as const

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0')
}

export function formatUtcOffset(jsOffsetMinutes: number): string {
  // JS offset is UTC - local; invert sign for UTC+HH:MM display
  const totalMinutes = -jsOffsetMinutes
  const sign = totalMinutes >= 0 ? '+' : '-'
  const abs = Math.abs(totalMinutes)
  const hours = Math.floor(abs / 60)
  const mins = abs % 60
  return `UTC${sign}${pad2(hours)}:${pad2(mins)}`
}

/**
 * Dynamically formats any epoch millisecond timestamp into Uzbek CRM format:
 * e.g. "24-Dekabr, 2026  16:40"
 * Never hardcodes dates. Uses Intl.DateTimeFormat when a specific IANA zone is requested.
 */
export function formatUzbekDateTime(timestampMs: number, timeZone?: string): string {
  if (!Number.isFinite(timestampMs)) return '—'
  const date = new Date(timestampMs)

  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(date)

      const lookup = (type: Intl.DateTimeFormatPartTypes) =>
        Number(parts.find((p) => p.type === type)?.value ?? NaN)

      const day = lookup('day')
      const month = lookup('month')
      const year = lookup('year')
      const hour = lookup('hour')
      const minute = lookup('minute')

      if (
        Number.isFinite(day) &&
        Number.isFinite(month) &&
        month >= 1 &&
        month <= 12 &&
        Number.isFinite(year) &&
        Number.isFinite(hour) &&
        Number.isFinite(minute)
      ) {
        const normalizedHour = hour === 24 ? 0 : hour
        return `${pad2(day)}-${UZBEK_MONTHS[month - 1]}, ${year} ${pad2(normalizedHour)}:${pad2(minute)}`
      }
    } catch {
      // Fallback below if browser Intl does not recognize the IANA zone
    }
  }

  const day = date.getDate()
  const monthIdx = date.getMonth()
  const year = date.getFullYear()
  const hour = date.getHours()
  const minute = date.getMinutes()
  return `${pad2(day)}-${UZBEK_MONTHS[monthIdx] || 'Yanvar'}, ${year} ${pad2(hour)}:${pad2(minute)}`
}

export function formatDriftSummaryUz(driftMs: number): string {
  const absSeconds = Math.max(1, Math.round(Math.abs(driftMs) / 1000))
  const direction = driftMs < 0 ? 'orqada' : 'oldinda'

  const days = Math.floor(absSeconds / 86400)
  const hours = Math.floor((absSeconds % 86400) / 3600)
  const minutes = Math.floor((absSeconds % 3600) / 60)
  const seconds = absSeconds % 60

  const segments: string[] = []
  if (days > 0) segments.push(`${days} kun`)
  if (hours > 0) segments.push(`${hours} soat`)
  if (minutes > 0 && days === 0) segments.push(`${minutes} daqiqa`)
  if (segments.length === 0) segments.push(`${seconds} soniya`)

  return `${segments.join(' ')} ${direction}`
}

export function detectBrowserTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return typeof tz === 'string' && tz.trim().length > 0 ? tz.trim() : null
  } catch {
    return null
  }
}

export function isAcceptedBusinessTimeZone(
  clientTimeZone: string | null,
  clientTimezoneOffsetMinutes: number,
  expectedTimeZone = EXPECTED_TIME_ZONE,
  expectedJsOffsetMinutes = EXPECTED_JS_TIMEZONE_OFFSET_MINUTES
): boolean {
  if (clientTimezoneOffsetMinutes !== expectedJsOffsetMinutes) {
    return false
  }
  if (!clientTimeZone) {
    return true
  }
  if (clientTimeZone === expectedTimeZone) {
    return true
  }
  if (expectedTimeZone === EXPECTED_TIME_ZONE && ACCEPTED_BUSINESS_TIME_ZONES.has(clientTimeZone)) {
    return true
  }
  return false
}

/**
 * Pure deterministic evaluation comparing workstation Unix timestamp + time zone
 * against trusted server Unix timestamp + expected business time zone.
 */
export function evaluateSystemTime(input: SystemTimeEvaluationInput): SystemTimeValidationResult {
  const expectedTimeZone = input.expectedTimeZone || EXPECTED_TIME_ZONE
  const expectedJsOffsetMinutes =
    typeof input.expectedJsOffsetMinutes === 'number'
      ? input.expectedJsOffsetMinutes
      : EXPECTED_JS_TIMEZONE_OFFSET_MINUTES
  const toleranceMs =
    typeof input.toleranceMs === 'number' && input.toleranceMs >= 0
      ? input.toleranceMs
      : DEFAULT_CLOCK_TOLERANCE_MS

  const driftMs = input.clientTimeMs - input.serverTimeMs
  const absDriftMs = Math.abs(driftMs)
  const isClockBehind = driftMs < -toleranceMs
  const isClockAhead = driftMs > toleranceMs
  const hasClockDrift = isClockBehind || isClockAhead

  const isZoneValid = isAcceptedBusinessTimeZone(
    input.clientTimeZone,
    input.clientTimezoneOffsetMinutes,
    expectedTimeZone,
    expectedJsOffsetMinutes
  )
  const isTimeZoneMismatch = !isZoneValid

  const reasons: SystemTimeFailureReason[] = []
  if (isClockBehind) reasons.push('CLOCK_BEHIND')
  if (isClockAhead) reasons.push('CLOCK_AHEAD')
  if (isTimeZoneMismatch) reasons.push('TIMEZONE_MISMATCH')

  const isValid = reasons.length === 0
  const clientOffsetLabel = formatUtcOffset(input.clientTimezoneOffsetMinutes)
  const clientZoneDisplay = input.clientTimeZone
    ? `${input.clientTimeZone} (${clientOffsetLabel})`
    : clientOffsetLabel
  const serverZoneDisplay = `${expectedTimeZone} (${formatUtcOffset(expectedJsOffsetMinutes)})`

  return {
    status: isValid ? 'valid' : 'invalid',
    isValid,
    isBlocked: !isValid,
    clientTimeMs: input.clientTimeMs,
    serverTimeMs: input.serverTimeMs,
    driftMs,
    absDriftMs,
    toleranceMs,
    isClockBehind,
    isClockAhead,
    hasClockDrift,
    clientTimeZone: input.clientTimeZone,
    clientTimezoneOffsetMinutes: input.clientTimezoneOffsetMinutes,
    expectedTimeZone,
    isTimeZoneMismatch,
    reasons,
    source: input.source || null,
    checkedAtMs: input.serverTimeMs,
    clientFormattedDateTime: formatUzbekDateTime(input.clientTimeMs),
    serverFormattedDateTime: formatUzbekDateTime(input.serverTimeMs, expectedTimeZone),
    clientZoneDisplay,
    serverZoneDisplay,
    errorMessage: null,
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    return await fetch(url, {
      ...init,
      cache: 'no-store',
      signal: controller?.signal,
    })
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function getMonotonicMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now()
  }
  return Date.now()
}

/**
 * Fetches fresh trusted server Unix timestamp in milliseconds from real server-side sources.
 * Never returns a browser-supplied clock value or cached stale timestamp.
 */
export async function fetchTrustedServerTime(options?: {
  timeoutMs?: number
}): Promise<TrustedServerTimeSample> {
  if (customServerTimeFetcher) {
    return customServerTimeFetcher()
  }

  const timeoutMs = options?.timeoutMs ?? 7_000
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  const errors: string[] = []

  // Source 1: Dedicated same-origin JSON endpoint (/api/system-time) on Node/Express server
  try {
    const t0 = getMonotonicMs()
    const res = await fetchWithTimeout(
      `/api/system-time?_st=${encodeURIComponent(nonce)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Cache-Control': 'no-cache, no-store',
          Pragma: 'no-cache',
        },
      },
      timeoutMs
    )
    const t1 = getMonotonicMs()
    const rtt = Math.max(0, Math.round(t1 - t0))
    const contentType = (res.headers.get('content-type') || '').toLowerCase()

    if (res.ok && contentType.includes('application/json')) {
      const payload = (await res.json()) as { serverTimeMs?: unknown }
      if (typeof payload?.serverTimeMs === 'number' && Number.isFinite(payload.serverTimeMs)) {
        return {
          serverTimeMs: payload.serverTimeMs + Math.round(rtt / 2),
          source: 'api_system_time',
          roundTripMs: rtt,
        }
      }
    }

    // Even if Vercel rewrote /api/system-time to HTML, the server HTTP Date header is still authoritative!
    const fallbackDateHeader = res.headers.get('date')
    if (fallbackDateHeader) {
      const parsedMs = Date.parse(fallbackDateHeader)
      if (Number.isFinite(parsedMs)) {
        return {
          serverTimeMs: parsedMs + 500 + Math.round(rtt / 2),
          source: 'same_origin_date_header',
          roundTripMs: rtt,
        }
      }
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err))
  }

  // Source 2: Same-origin HEAD request reading authoritative server HTTP `Date` header
  // (Works natively on Vercel static edge with Cache-Control: no-store and zero CORS restrictions)
  for (const path of ['/index.html', '/']) {
    try {
      const t0 = getMonotonicMs()
      const res = await fetchWithTimeout(
        `${path}?_st=${encodeURIComponent(nonce)}`,
        {
          method: 'HEAD',
          headers: {
            'Cache-Control': 'no-cache, no-store',
            Pragma: 'no-cache',
          },
        },
        timeoutMs
      )
      const t1 = getMonotonicMs()
      const rtt = Math.max(0, Math.round(t1 - t0))
      const dateHeader = res.headers.get('date')
      if (dateHeader) {
        const parsedMs = Date.parse(dateHeader)
        if (Number.isFinite(parsedMs)) {
          return {
            serverTimeMs: parsedMs + 500 + Math.round(rtt / 2),
            source: 'same_origin_date_header',
            roundTripMs: rtt,
          }
        }
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err))
    }
  }

  // Source 3: Public HTTPS trusted time fallback (only if same-origin server did not expose Date)
  try {
    const t0 = getMonotonicMs()
    const res = await fetchWithTimeout(
      `https://timeapi.io/api/time/current/zone?timeZone=${encodeURIComponent(EXPECTED_TIME_ZONE)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      timeoutMs
    )
    const t1 = getMonotonicMs()
    const rtt = Math.max(0, Math.round(t1 - t0))
    if (res.ok) {
      const data = (await res.json()) as {
        year?: number
        month?: number
        day?: number
        hour?: number
        minute?: number
        seconds?: number
        milliSeconds?: number
      }
      if (
        typeof data.year === 'number' &&
        typeof data.month === 'number' &&
        typeof data.day === 'number' &&
        typeof data.hour === 'number' &&
        typeof data.minute === 'number' &&
        typeof data.seconds === 'number'
      ) {
        // Asia/Tashkent is strictly UTC+05:00 with no DST
        const utcMs =
          Date.UTC(
            data.year,
            data.month - 1,
            data.day,
            data.hour,
            data.minute,
            data.seconds,
            typeof data.milliSeconds === 'number' ? data.milliSeconds : 0
          ) -
          5 * 60 * 60 * 1000
        if (Number.isFinite(utcMs)) {
          return {
            serverTimeMs: utcMs + Math.round(rtt / 2),
            source: 'external_time_api',
            roundTripMs: rtt,
          }
        }
      }
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err))
  }

  throw new SystemTimeUnavailableError(
    errors.filter(Boolean).join(' | ') || 'Server vaqtini olish imkoni bo‘lmadi.'
  )
}

// ============================================================================
// Centralized Reactive State & Pre-Write Security Guard
// ============================================================================

type ClientClockProvider = () => {
  clientTimeMs: number
  clientTimeZone: string | null
  clientTimezoneOffsetMinutes: number
}

let customServerTimeFetcher: (() => Promise<TrustedServerTimeSample>) | null = null
let customClientClockProvider: ClientClockProvider | null = null
let configuredToleranceMs = DEFAULT_CLOCK_TOLERANCE_MS

function readCurrentClientClock() {
  if (customClientClockProvider) {
    return customClientClockProvider()
  }
  const now = new Date()
  return {
    clientTimeMs: now.getTime(),
    clientTimeZone: detectBrowserTimeZone(),
    clientTimezoneOffsetMinutes: now.getTimezoneOffset(),
  }
}

function buildInitialState(): SystemTimeValidationResult {
  const clock = readCurrentClientClock()
  const clientOffsetLabel = formatUtcOffset(clock.clientTimezoneOffsetMinutes)
  return {
    status: 'checking',
    isValid: false,
    isBlocked: false,
    clientTimeMs: clock.clientTimeMs,
    serverTimeMs: null,
    driftMs: null,
    absDriftMs: null,
    toleranceMs: configuredToleranceMs,
    isClockBehind: false,
    isClockAhead: false,
    hasClockDrift: false,
    clientTimeZone: clock.clientTimeZone,
    clientTimezoneOffsetMinutes: clock.clientTimezoneOffsetMinutes,
    expectedTimeZone: EXPECTED_TIME_ZONE,
    isTimeZoneMismatch: false,
    reasons: [],
    source: null,
    checkedAtMs: 0,
    clientFormattedDateTime: formatUzbekDateTime(clock.clientTimeMs),
    serverFormattedDateTime: null,
    clientZoneDisplay: clock.clientTimeZone
      ? `${clock.clientTimeZone} (${clientOffsetLabel})`
      : clientOffsetLabel,
    serverZoneDisplay: `${EXPECTED_TIME_ZONE} (${formatUtcOffset(EXPECTED_JS_TIMEZONE_OFFSET_MINUTES)})`,
    errorMessage: null,
  }
}

let currentState: SystemTimeValidationResult = buildInitialState()
let inFlightValidation: Promise<SystemTimeValidationResult> | null = null
let lastCheckMonotonicMs = 0
const listeners = new Set<(state: SystemTimeValidationResult) => void>()

function emitState(next: SystemTimeValidationResult): void {
  currentState = next
  listeners.forEach((fn) => {
    try {
      fn(currentState)
    } catch {
      // Never break subscriber notifications
    }
  })
}

export function getSystemTimeState(): SystemTimeValidationResult {
  return currentState
}

export function subscribeSystemTimeState(
  listener: (state: SystemTimeValidationResult) => void
): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export async function validateSystemTimeNow(options?: {
  force?: boolean
  toleranceMs?: number
}): Promise<SystemTimeValidationResult> {
  const nowMono = getMonotonicMs()
  if (inFlightValidation) {
    return inFlightValidation
  }

  // Dedupe rapid duplicate triggers (e.g., focus + visibilitychange firing together)
  if (
    !options?.force &&
    currentState.status !== 'checking' &&
    lastCheckMonotonicMs > 0 &&
    nowMono - lastCheckMonotonicMs < MIN_RECHECK_DEDUPE_MS
  ) {
    return currentState
  }

  const run = (async (): Promise<SystemTimeValidationResult> => {
    try {
      const sample = await fetchTrustedServerTime()
      const clock = readCurrentClientClock()
      const evaluated = evaluateSystemTime({
        clientTimeMs: clock.clientTimeMs,
        serverTimeMs: sample.serverTimeMs,
        clientTimeZone: clock.clientTimeZone,
        clientTimezoneOffsetMinutes: clock.clientTimezoneOffsetMinutes,
        expectedTimeZone: EXPECTED_TIME_ZONE,
        expectedJsOffsetMinutes: EXPECTED_JS_TIMEZONE_OFFSET_MINUTES,
        toleranceMs: options?.toleranceMs ?? configuredToleranceMs,
        source: sample.source,
      })
      lastCheckMonotonicMs = getMonotonicMs()
      emitState(evaluated)
      return evaluated
    } catch (err) {
      const clock = readCurrentClientClock()
      const clientOffsetLabel = formatUtcOffset(clock.clientTimezoneOffsetMinutes)
      const msg =
        err instanceof Error
          ? err.message
          : "Vaqt serveri bilan aloqa o'rnatilmadi. Internet ulanishini tekshiring."

      // CRITICAL: Network/server failure is NEVER misclassified as a computer clock error!
      const networkState: SystemTimeValidationResult = {
        status: 'network_error',
        isValid: false,
        isBlocked: false,
        clientTimeMs: clock.clientTimeMs,
        serverTimeMs: null,
        driftMs: null,
        absDriftMs: null,
        toleranceMs: options?.toleranceMs ?? configuredToleranceMs,
        isClockBehind: false,
        isClockAhead: false,
        hasClockDrift: false,
        clientTimeZone: clock.clientTimeZone,
        clientTimezoneOffsetMinutes: clock.clientTimezoneOffsetMinutes,
        expectedTimeZone: EXPECTED_TIME_ZONE,
        isTimeZoneMismatch: false,
        reasons: ['NETWORK_UNAVAILABLE'],
        source: null,
        checkedAtMs: clock.clientTimeMs,
        clientFormattedDateTime: formatUzbekDateTime(clock.clientTimeMs),
        serverFormattedDateTime: null,
        clientZoneDisplay: clock.clientTimeZone
          ? `${clock.clientTimeZone} (${clientOffsetLabel})`
          : clientOffsetLabel,
        serverZoneDisplay: `${EXPECTED_TIME_ZONE} (${formatUtcOffset(EXPECTED_JS_TIMEZONE_OFFSET_MINUTES)})`,
        errorMessage: msg,
      }
      lastCheckMonotonicMs = getMonotonicMs()
      emitState(networkState)
      return networkState
    } finally {
      inFlightValidation = null
    }
  })()

  inFlightValidation = run
  return run
}

/**
 * Mandatory pre-write gate called before every sensitive CRM mutation
 * (client creation/editing, payment confirmation, stage advancement, manager updates, etc.).
 *
 * Always performs a fresh trusted server-time verification and returns the verified
 * server timestamp (`serverTimeMs` & `serverIso`) so callers can also use trusted time.
 * Rejects immediately with `SystemTimeBlockedError` when workstation date/time/timezone is invalid.
 */
export async function assertSystemTimeValidForWrite(
  operationName?: string
): Promise<{ serverTimeMs: number; serverIso: string }> {
  const result = await validateSystemTimeNow({ force: true })

  if (result.status === 'invalid') {
    throw new SystemTimeBlockedError(result, operationName)
  }

  if (result.status === 'network_error' || result.serverTimeMs === null) {
    throw new SystemTimeUnavailableError(
      result.errorMessage || 'Server vaqtini tasdiqlab bo‘lmadi.'
    )
  }

  return {
    serverTimeMs: result.serverTimeMs,
    serverIso: new Date(result.serverTimeMs).toISOString(),
  }
}

/**
 * Test-only hooks for deterministic unit testing of all clock drift, timezone,
 * network-failure, blocking, and recovery flows.
 */
export function __configureSystemTimeForTest(config: {
  serverTimeFetcher?: (() => Promise<TrustedServerTimeSample>) | null
  clientClockProvider?: ClientClockProvider | null
  toleranceMs?: number
  resetState?: boolean
}): void {
  if ('serverTimeFetcher' in config) {
    customServerTimeFetcher = config.serverTimeFetcher ?? null
  }
  if ('clientClockProvider' in config) {
    customClientClockProvider = config.clientClockProvider ?? null
  }
  if (typeof config.toleranceMs === 'number') {
    configuredToleranceMs = config.toleranceMs
  }
  if (config.resetState) {
    inFlightValidation = null
    lastCheckMonotonicMs = 0
    emitState(buildInitialState())
  }
}
