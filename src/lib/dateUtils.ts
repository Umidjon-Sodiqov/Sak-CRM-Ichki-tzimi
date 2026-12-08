import { format, isToday } from 'date-fns'

/**
 * Safely converts strings, numbers, Dates, or Firestore Timestamps into a valid Date or null.
 * Never throws RangeError: Invalid time value.
 */
export function toSafeDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null

  try {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : value
    }

    if (typeof value === 'object') {
      const obj = value as { toDate?: () => Date; seconds?: number; _seconds?: number }
      if (typeof obj.toDate === 'function') {
        const d = obj.toDate()
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null
      }
      const secs = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds
      if (typeof secs === 'number' && Number.isFinite(secs)) {
        const d = new Date(secs * 1000)
        return Number.isNaN(d.getTime()) ? null : d
      }
      return null
    }

    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return null
      const d = new Date(value)
      return Number.isNaN(d.getTime()) ? null : d
    }

    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (!trimmed) return null
      // Normalize date-only strings to local noon to avoid timezone day-shift when formatting date-only values
      const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T12:00:00` : trimmed
      const d = new Date(normalized)
      return Number.isNaN(d.getTime()) ? null : d
    }
  } catch {
    return null
  }

  return null
}

/**
 * Safely returns epoch milliseconds for sorting/comparisons (0 when invalid/missing).
 */
export function toSafeTimeMs(value: unknown): number {
  const d = toSafeDate(value)
  return d ? d.getTime() : 0
}

/**
 * Safely checks whether a date value falls on today's local calendar date.
 */
export function isSafeToday(value: unknown): boolean {
  const d = toSafeDate(value)
  if (!d) return false
  try {
    return isToday(d)
  } catch {
    return false
  }
}

/**
 * Safely formats a date value using date-fns format() with a fallback string.
 */
export function safeFormatDate(value: unknown, pattern: string, fallback = '-'): string {
  const d = toSafeDate(value)
  if (!d) return fallback
  try {
    return format(d, pattern)
  } catch {
    return fallback
  }
}
