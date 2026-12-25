/**
 * SAK PRIME TRAVEL CRM — Winter / New Year 2027 Seasonal Schedule & Countdown Engine
 *
 * Timezone: Asia/Tashkent (fixed UTC+05:00, Uzbekistan does not observe DST).
 *
 * Schedule:
 *  - Dec 25, 2026 00:00:00 +05:00 -> Dec 31, 2026 23:59:59.999 +05:00 : Winter theme ON + Live countdown ON
 *  - Jan 01, 2027 00:00:00 +05:00 -> Jan 10, 2027 23:59:59.999 +05:00 : Winter theme ON + Celebration state ("Yangi yil muborak! 🎉")
 *  - Jan 11, 2027 00:00:00 +05:00 onwards                              : Winter theme OFF (automatic restore to normal CRM dashboard)
 */

export const TASHKENT_TIMEZONE = 'Asia/Tashkent'
export const TASHKENT_UTC_OFFSET_MS = 5 * 60 * 60 * 1000 // +05:00

// 2026-12-25T00:00:00+05:00 == 2026-12-24T19:00:00Z
export const WINTER_SEASON_START_MS = Date.UTC(2026, 11, 24, 19, 0, 0, 0)

// 2027-01-01T00:00:00+05:00 == 2026-12-31T19:00:00Z
export const NEW_YEAR_2027_TARGET_MS = Date.UTC(2026, 11, 31, 19, 0, 0, 0)

// 2027-01-11T00:00:00+05:00 == 2027-01-10T19:00:00Z (exclusive end -> Jan 10 inclusive)
export const WINTER_SEASON_END_EXCLUSIVE_MS = Date.UTC(2027, 0, 10, 19, 0, 0, 0)

export type WinterSeasonPhase = 'inactive' | 'countdown' | 'celebration'

export interface WinterSeasonState {
  isWinterActive: boolean
  isCountdownActive: boolean
  isNewYearReached: boolean
  phase: WinterSeasonPhase
  nowMs: number
  targetMs: number
  seasonEndExclusiveMs: number
}

export interface NewYearCountdownSnapshot {
  days: number
  hours: number
  minutes: number
  seconds: number
  totalRemainingMs: number
  isCompleted: boolean
  daysText: string
  hoursText: string
  minutesText: string
  secondsText: string
}

/**
 * Evaluates whether the Winter/New Year seasonal theme is active at a given epoch timestamp (ms),
 * strictly aligned to Asia/Tashkent (UTC+05:00).
 */
export function evaluateWinterSeason(nowMs: number = Date.now()): WinterSeasonState {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now()

  if (safeNow < WINTER_SEASON_START_MS || safeNow >= WINTER_SEASON_END_EXCLUSIVE_MS) {
    return {
      isWinterActive: false,
      isCountdownActive: false,
      isNewYearReached: safeNow >= NEW_YEAR_2027_TARGET_MS,
      phase: 'inactive',
      nowMs: safeNow,
      targetMs: NEW_YEAR_2027_TARGET_MS,
      seasonEndExclusiveMs: WINTER_SEASON_END_EXCLUSIVE_MS,
    }
  }

  const isNewYearReached = safeNow >= NEW_YEAR_2027_TARGET_MS
  return {
    isWinterActive: true,
    isCountdownActive: !isNewYearReached,
    isNewYearReached,
    phase: isNewYearReached ? 'celebration' : 'countdown',
    nowMs: safeNow,
    targetMs: NEW_YEAR_2027_TARGET_MS,
    seasonEndExclusiveMs: WINTER_SEASON_END_EXCLUSIVE_MS,
  }
}

/**
 * Pads a countdown digit with leading zero (minimum 2 digits, supports >= 100 days).
 */
export function formatCountdownUnit(value: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0))
  return String(safe).padStart(2, '0')
}

/**
 * Computes live countdown remaining until January 1, 2027 00:00:00 Asia/Tashkent.
 * Never returns negative values.
 */
export function computeNewYearCountdown(
  nowMs: number = Date.now(),
  targetMs: number = NEW_YEAR_2027_TARGET_MS
): NewYearCountdownSnapshot {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now()
  const remainingMs = Math.max(0, targetMs - safeNow)

  if (remainingMs <= 0) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalRemainingMs: 0,
      isCompleted: true,
      daysText: '00',
      hoursText: '00',
      minutesText: '00',
      secondsText: '00',
    }
  }

  const totalSeconds = Math.floor(remainingMs / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  return {
    days,
    hours,
    minutes,
    seconds,
    totalRemainingMs: remainingMs,
    isCompleted: false,
    daysText: formatCountdownUnit(days),
    hoursText: formatCountdownUnit(hours),
    minutesText: formatCountdownUnit(minutes),
    secondsText: formatCountdownUnit(seconds),
  }
}

/**
 * Centralized local-date seasonal activation check for the Winter Login experience & snowfall.
 *
 * - Active through January 10, 2027 inclusive (using the user's local calendar date),
 *   so users across all timezones see the winter login experience immediately until Jan 10.
 * - Automatically returns false starting January 11, 2027 (restoring normal login UI & disabling snowfall).
 * - Automatically re-activates in future years during December 1 – January 10 inclusive.
 */
export function isLoginWinterSeasonActive(now: Date = new Date()): boolean {
  const year = now.getFullYear()
  const month = now.getMonth() // 0 = Jan, 11 = Dec
  const day = now.getDate()

  // Current seasonal rollout window: active through Jan 10, 2027 inclusive
  if (year < 2027) return true
  if (year === 2027 && month === 0 && day <= 10) return true

  // Future years: active annually Dec 1 through Jan 10 inclusive
  if (year > 2027) {
    return month === 11 || (month === 0 && day <= 10)
  }
  if (year === 2027 && month === 11) return true

  return false
}

