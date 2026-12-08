import { format } from 'date-fns'
import { toSafeDate } from '../../lib/dateUtils'

export type DashboardPeriod = 'today' | 'week' | 'month' | 'year' | 'all'

export const UZ_MONTHS = [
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
]

export const UZ_MONTHS_SHORT = [
  'Yan',
  'Fev',
  'Mar',
  'Apr',
  'May',
  'Iyn',
  'Iyl',
  'Avg',
  'Sen',
  'Okt',
  'Noy',
  'Dek',
]

export const UZ_WEEKDAYS = [
  'Yakshanba',
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
]

export function formatUzFullDate(date: Date = new Date()): string {
  const weekday = UZ_WEEKDAYS[date.getDay()] || ''
  const day = String(date.getDate()).padStart(2, '0')
  const month = UZ_MONTHS[date.getMonth()] || ''
  const year = date.getFullYear()
  return `${weekday}, ${day} ${month} ${year}`
}

export function formatCompactCurrency(amount: number): string {
  const num = Number(amount) || 0
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1)} mlrd so'm`
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1)} mln so'm`
  }
  return `${sign}${new Intl.NumberFormat('uz-UZ').format(Math.round(abs))} so'm`
}

export function formatShortAxisMoney(value: number): string {
  if (value === 0) return '0'
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)} mlrd`
  if (abs >= 1_000_000) return `${sign}${Math.round((abs / 1_000_000) * 10) / 10} mln`
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)} ming`
  return String(Math.round(value))
}

export function computeGrowthPct(current: number, previous: number): number | null {
  if (previous === 0 && current === 0) return 0
  if (previous === 0) return current > 0 ? 100 : -100
  return Math.round(((current - previous) / Math.abs(previous)) * 100)
}

export function formatSafeDateTime(dateStr?: string | null): string {
  const d = toSafeDate(dateStr)
  if (!d) return '—'
  return format(d, 'dd.MM.yyyy · HH:mm')
}

export function formatSafeDateOnly(dateStr?: string | null): string {
  const d = toSafeDate(dateStr)
  if (!d) return '—'
  return format(d, 'dd.MM.yyyy')
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim()
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  return `"${neutralized.replace(/"/g, '""')}"`
}
