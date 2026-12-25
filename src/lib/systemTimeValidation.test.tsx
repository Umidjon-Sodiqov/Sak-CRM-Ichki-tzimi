import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  __configureSystemTimeForTest,
  assertSystemTimeValidForWrite,
  DEFAULT_CLOCK_TOLERANCE_MS,
  evaluateSystemTime,
  EXPECTED_JS_TIMEZONE_OFFSET_MINUTES,
  EXPECTED_TIME_ZONE,
  formatDriftSummaryUz,
  formatUzbekDateTime,
  getSystemTimeState,
  SystemTimeBlockedError,
  SystemTimeUnavailableError,
  validateSystemTimeNow,
} from './systemTimeValidation'
import SystemTimeWarningModal from '../components/system/SystemTimeWarningModal'

describe('Global Computer Date, Time & Time Zone Validation System', () => {
  // Base reference timestamp (2026-12-24 11:40:00 UTC === 2026-12-24 16:40:00 Asia/Tashkent)
  const BASE_SERVER_MS = Date.UTC(2026, 11, 24, 11, 40, 0)

  beforeEach(() => {
    __configureSystemTimeForTest({
      serverTimeFetcher: null,
      clientClockProvider: null,
      toleranceMs: DEFAULT_CLOCK_TOLERANCE_MS,
      resetState: true,
    })
  })

  afterEach(() => {
    __configureSystemTimeForTest({
      serverTimeFetcher: null,
      clientClockProvider: null,
      toleranceMs: DEFAULT_CLOCK_TOLERANCE_MS,
      resetState: true,
    })
    vi.restoreAllMocks()
  })

  it('Scenario 1: allows CRM normally when computer date, time, and Asia/Tashkent time zone match within tolerance', () => {
    const result = evaluateSystemTime({
      clientTimeMs: BASE_SERVER_MS + 12_000, // +12s within 60s tolerance
      serverTimeMs: BASE_SERVER_MS,
      clientTimeZone: 'Asia/Tashkent',
      clientTimezoneOffsetMinutes: EXPECTED_JS_TIMEZONE_OFFSET_MINUTES,
      source: 'api_system_time',
    })

    expect(result.status).toBe('valid')
    expect(result.isValid).toBe(true)
    expect(result.isBlocked).toBe(false)
    expect(result.hasClockDrift).toBe(false)
    expect(result.isTimeZoneMismatch).toBe(false)
    expect(result.reasons).toEqual([])
    expect(result.serverFormattedDateTime).toBe('24-Dekabr, 2026 16:40')
  })

  it('Scenario 2: blocks CRM when computer clock is behind server time beyond tolerance', () => {
    const result = evaluateSystemTime({
      clientTimeMs: BASE_SERVER_MS - 3 * 60 * 60 * 1000, // 3 hours behind
      serverTimeMs: BASE_SERVER_MS,
      clientTimeZone: 'Asia/Tashkent',
      clientTimezoneOffsetMinutes: EXPECTED_JS_TIMEZONE_OFFSET_MINUTES,
      source: 'same_origin_date_header',
    })

    expect(result.status).toBe('invalid')
    expect(result.isValid).toBe(false)
    expect(result.isBlocked).toBe(true)
    expect(result.isClockBehind).toBe(true)
    expect(result.isClockAhead).toBe(false)
    expect(result.reasons).toContain('CLOCK_BEHIND')
    expect(formatDriftSummaryUz(result.driftMs!)).toContain('orqada')
  })

  it('Scenario 3: blocks CRM when computer clock is ahead of server time beyond tolerance', () => {
    const result = evaluateSystemTime({
      clientTimeMs: BASE_SERVER_MS + 2 * 24 * 60 * 60 * 1000, // 2 days ahead
      serverTimeMs: BASE_SERVER_MS,
      clientTimeZone: 'Asia/Tashkent',
      clientTimezoneOffsetMinutes: EXPECTED_JS_TIMEZONE_OFFSET_MINUTES,
      source: 'api_system_time',
    })

    expect(result.status).toBe('invalid')
    expect(result.isBlocked).toBe(true)
    expect(result.isClockAhead).toBe(true)
    expect(result.isClockBehind).toBe(false)
    expect(result.reasons).toContain('CLOCK_AHEAD')
    expect(formatDriftSummaryUz(result.driftMs!)).toContain('oldinda')
  })

  it('Scenario 4: blocks CRM when time zone is incorrect even if Unix timestamp matches', () => {
    const result = evaluateSystemTime({
      clientTimeMs: BASE_SERVER_MS,
      serverTimeMs: BASE_SERVER_MS,
      clientTimeZone: 'Europe/Moscow',
      clientTimezoneOffsetMinutes: -180, // UTC+03:00 instead of UTC+05:00
      source: 'api_system_time',
    })

    expect(result.status).toBe('invalid')
    expect(result.isBlocked).toBe(true)
    expect(result.hasClockDrift).toBe(false)
    expect(result.isTimeZoneMismatch).toBe(true)
    expect(result.reasons).toEqual(['TIMEZONE_MISMATCH'])
    expect(result.expectedTimeZone).toBe(EXPECTED_TIME_ZONE)
  })

  it('Scenarios 5, 6, 7: renders non-dismissible modal with ZERO close/X/cancel controls and dynamic dates', () => {
    const invalidValidation = evaluateSystemTime({
      clientTimeMs: BASE_SERVER_MS - 26 * 60 * 60 * 1000,
      serverTimeMs: BASE_SERVER_MS,
      clientTimeZone: 'Asia/Tashkent',
      clientTimezoneOffsetMinutes: EXPECTED_JS_TIMEZONE_OFFSET_MINUTES,
      source: 'api_system_time',
    })

    const html = renderToStaticMarkup(
      <SystemTimeWarningModal
        validation={invalidValidation}
        checking={false}
        onRecheck={async () => invalidValidation}
      />
    )

    // Required brand, heading, description, labels, steps, buttons, and bottom lock bar
    expect(html).toContain('SAK PRIME TRAVEL CRM')
    expect(html).toContain('Kompyuter sanasi vaqti')
    expect(html).toContain("noto&#x27;g&#x27;ri")
    expect(html).toContain('Sizning kompyuteringizda:')
    expect(html).toContain("To&#x27;g&#x27;ri (joriy) sana va vaqt:")
    expect(html).toContain('Nima qilish kerak?')
    expect(html).toContain('Sana va vaqt sozlamalarini ochish')
    expect(html).toContain('Sahifani qayta yuklash')
    expect(html).toContain('barcha funksiyalari bloklangan')
    expect(html).toContain('/images/system-time-warning.svg')

    // Dynamic server timestamp rendered (never hardcoded)
    expect(html).toContain(formatUzbekDateTime(BASE_SERVER_MS, 'Asia/Tashkent'))

    // Mandatory non-dismissibility verification: NO close/X/cancel buttons
    expect(html).not.toContain('aria-label="Yopish"')
    expect(html).not.toContain('aria-label="Close"')
    expect(html).not.toContain('Bekor qilish')
    expect(html).toContain('role="alertdialog"')
    expect(html).toContain('aria-modal="true"')
  })

  it('Scenarios 8 & 9: reload keeps modal open while clock is wrong and clears automatically once corrected', async () => {
    let clientMs = BASE_SERVER_MS - 4 * 60 * 60 * 1000 // wrong by 4 hours
    let clientZone = 'America/New_York'
    let clientOffset = 300 // UTC-05:00

    __configureSystemTimeForTest({
      serverTimeFetcher: async () => ({
        serverTimeMs: BASE_SERVER_MS,
        source: 'custom_test_provider',
        roundTripMs: 12,
      }),
      clientClockProvider: () => ({
        clientTimeMs: clientMs,
        clientTimeZone: clientZone,
        clientTimezoneOffsetMinutes: clientOffset,
      }),
      resetState: true,
    })

    // Initial check fails -> blocked
    const first = await validateSystemTimeNow({ force: true })
    expect(first.status).toBe('invalid')
    expect(first.isBlocked).toBe(true)

    // Scenario 8: Reload clicked WITHOUT fixing clock -> stays blocked
    const second = await validateSystemTimeNow({ force: true })
    expect(second.status).toBe('invalid')
    expect(second.isBlocked).toBe(true)

    // Scenario 9: User fixes clock & time zone to Asia/Tashkent -> reload succeeds & unblocks
    clientMs = BASE_SERVER_MS + 5_000
    clientZone = 'Asia/Tashkent'
    clientOffset = EXPECTED_JS_TIMEZONE_OFFSET_MINUTES

    const recovered = await validateSystemTimeNow({ force: true })
    expect(recovered.status).toBe('valid')
    expect(recovered.isBlocked).toBe(false)
    expect(getSystemTimeState().isValid).toBe(true)
  })

  it('Scenario 11 & 14: rejects sensitive CRM writes while blocked and allows them with trusted server time when valid', async () => {
    let offsetMs = -90 * 60 * 1000 // 90 minutes behind

    __configureSystemTimeForTest({
      serverTimeFetcher: async () => ({
        serverTimeMs: BASE_SERVER_MS,
        source: 'custom_test_provider',
        roundTripMs: 10,
      }),
      clientClockProvider: () => ({
        clientTimeMs: BASE_SERVER_MS + offsetMs,
        clientTimeZone: 'Asia/Tashkent',
        clientTimezoneOffsetMinutes: EXPECTED_JS_TIMEZONE_OFFSET_MINUTES,
      }),
      resetState: true,
    })

    // Attempt to create client while blocked -> REJECTED with SystemTimeBlockedError
    await expect(assertSystemTimeValidForWrite('createClient')).rejects.toBeInstanceOf(
      SystemTimeBlockedError
    )

    // Fix clock -> write guard resolves with trusted server ISO timestamp
    offsetMs = 0
    const trusted = await assertSystemTimeValidForWrite('createClient')
    expect(trusted.serverTimeMs).toBe(BASE_SERVER_MS)
    expect(trusted.serverIso).toBe(new Date(BASE_SERVER_MS).toISOString())
  })

  it('Scenario 12: handles server-time network failure as a separate connection warning, NOT a false clock error', async () => {
    __configureSystemTimeForTest({
      serverTimeFetcher: async () => {
        throw new SystemTimeUnavailableError('Failed to fetch')
      },
      clientClockProvider: () => ({
        clientTimeMs: BASE_SERVER_MS,
        clientTimeZone: 'Asia/Tashkent',
        clientTimezoneOffsetMinutes: EXPECTED_JS_TIMEZONE_OFFSET_MINUTES,
      }),
      resetState: true,
    })

    const result = await validateSystemTimeNow({ force: true })
    expect(result.status).toBe('network_error')
    expect(result.hasClockDrift).toBe(false)
    expect(result.isTimeZoneMismatch).toBe(false)
    expect(result.reasons).toEqual(['NETWORK_UNAVAILABLE'])

    const html = renderToStaticMarkup(
      <SystemTimeWarningModal
        validation={result}
        checking={false}
        onRecheck={async () => result}
      />
    )
    expect(html).toContain('Vaqt serveri bilan aloqa uzildi')
    expect(html).not.toContain('Kompyuter sanasi vaqti')

    await expect(assertSystemTimeValidForWrite('confirmApplicationPayment')).rejects.toBeInstanceOf(
      SystemTimeUnavailableError
    )
  })
})
