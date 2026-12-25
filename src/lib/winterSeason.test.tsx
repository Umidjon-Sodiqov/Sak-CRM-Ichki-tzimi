import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import {
  computeNewYearCountdown,
  evaluateWinterSeason,
  NEW_YEAR_2027_TARGET_MS,
  WINTER_SEASON_END_EXCLUSIVE_MS,
  WINTER_SEASON_START_MS,
} from './winterSeason'
import NewYearCountdown from '../components/winter/NewYearCountdown'
import NewYearDashboardBanner from '../components/winter/NewYearDashboardBanner'
import WinterHomeDashboard from '../components/winter/WinterHomeDashboard'
import { WinterSeasonController, useWinterSeason } from '../components/winter/WinterSeasonController'
import type { Client, Expense, Payment, Profile } from '../types'

// Helper: construct UTC epoch ms from Asia/Tashkent (UTC+05:00) wall-clock date
function tashkentMs(
  year: number,
  month1To12: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0
): number {
  return Date.UTC(year, month1To12 - 1, day, hour - 5, minute, second, ms)
}

describe('Winter / New Year 2027 Seasonal Schedule (Asia/Tashkent)', () => {
  it('verifies exact UTC+05:00 boundary timestamps', () => {
    expect(WINTER_SEASON_START_MS).toBe(tashkentMs(2026, 12, 25, 0, 0, 0))
    expect(NEW_YEAR_2027_TARGET_MS).toBe(tashkentMs(2027, 1, 1, 0, 0, 0))
    expect(WINTER_SEASON_END_EXCLUSIVE_MS).toBe(tashkentMs(2027, 1, 11, 0, 0, 0))
  })

  it('keeps winter theme inactive before Dec 25, 2026 00:00 Asia/Tashkent', () => {
    const before = evaluateWinterSeason(tashkentMs(2026, 12, 24, 23, 59, 59))
    expect(before.isWinterActive).toBe(false)
    expect(before.phase).toBe('inactive')
  })

  it('activates winter theme + live countdown on Dec 25–31, 2026 Asia/Tashkent', () => {
    const dec25 = evaluateWinterSeason(tashkentMs(2026, 12, 25, 0, 0, 0))
    expect(dec25.isWinterActive).toBe(true)
    expect(dec25.isCountdownActive).toBe(true)
    expect(dec25.isNewYearReached).toBe(false)
    expect(dec25.phase).toBe('countdown')

    const dec31Late = evaluateWinterSeason(tashkentMs(2026, 12, 31, 23, 59, 59))
    expect(dec31Late.isWinterActive).toBe(true)
    expect(dec31Late.isCountdownActive).toBe(true)
    expect(dec31Late.phase).toBe('countdown')
  })

  it('keeps winter theme active from Jan 1 through Jan 10, 2027 inclusive (celebration phase)', () => {
    const jan1Midnight = evaluateWinterSeason(tashkentMs(2027, 1, 1, 0, 0, 0))
    expect(jan1Midnight.isWinterActive).toBe(true)
    expect(jan1Midnight.isCountdownActive).toBe(false)
    expect(jan1Midnight.isNewYearReached).toBe(true)
    expect(jan1Midnight.phase).toBe('celebration')

    const jan10End = evaluateWinterSeason(tashkentMs(2027, 1, 10, 23, 59, 59, 999))
    expect(jan10End.isWinterActive).toBe(true)
    expect(jan10End.isNewYearReached).toBe(true)
    expect(jan10End.phase).toBe('celebration')
  })

  it('automatically disables winter theme starting Jan 11, 2027 00:00 Asia/Tashkent', () => {
    const jan11Midnight = evaluateWinterSeason(tashkentMs(2027, 1, 11, 0, 0, 0))
    expect(jan11Midnight.isWinterActive).toBe(false)
    expect(jan11Midnight.isCountdownActive).toBe(false)
    expect(jan11Midnight.phase).toBe('inactive')

    const feb2027 = evaluateWinterSeason(tashkentMs(2027, 2, 1, 12, 0, 0))
    expect(feb2027.isWinterActive).toBe(false)
    expect(feb2027.phase).toBe('inactive')
  })
})

describe('New Year 2027 Live Countdown Math', () => {
  it('computes exact days, hours, minutes, seconds with zero-padding', () => {
    // 6 days, 14 hours, 25 minutes, 9 seconds before Jan 1, 2027 00:00 Tashkent
    const now = tashkentMs(2026, 12, 25, 9, 34, 51)
    const snap = computeNewYearCountdown(now)
    expect(snap.isCompleted).toBe(false)
    expect(snap.days).toBe(6)
    expect(snap.hours).toBe(14)
    expect(snap.minutes).toBe(25)
    expect(snap.seconds).toBe(9)
    expect(snap.daysText).toBe('06')
    expect(snap.hoursText).toBe('14')
    expect(snap.minutesText).toBe('25')
    expect(snap.secondsText).toBe('09')
  })

  it('changes seconds every second cleanly without negative values', () => {
    const t1 = tashkentMs(2026, 12, 31, 23, 59, 58)
    const t2 = tashkentMs(2026, 12, 31, 23, 59, 59)
    const t3 = tashkentMs(2027, 1, 1, 0, 0, 0)
    const t4 = tashkentMs(2027, 1, 5, 10, 0, 0)

    expect(computeNewYearCountdown(t1).secondsText).toBe('02')
    expect(computeNewYearCountdown(t2).secondsText).toBe('01')

    const doneExact = computeNewYearCountdown(t3)
    expect(doneExact.isCompleted).toBe(true)
    expect(doneExact.days).toBe(0)
    expect(doneExact.seconds).toBe(0)

    const doneAfter = computeNewYearCountdown(t4)
    expect(doneAfter.isCompleted).toBe(true)
    expect(doneAfter.totalRemainingMs).toBe(0)
    expect(doneAfter.days).toBe(0)
    expect(doneAfter.hours).toBe(0)
    expect(doneAfter.minutes).toBe(0)
    expect(doneAfter.seconds).toBe(0)
  })
})

describe('Winter UI Components Rendering', () => {
  it('renders active countdown digits before Jan 1, 2027', () => {
    const html = renderToStaticMarkup(
      <NewYearCountdown overrideNowMs={tashkentMs(2026, 12, 25, 12, 0, 0)} />
    )
    expect(html).toContain('Yangi yilgacha qolgan vaqt')
    expect(html).toContain('06')
    expect(html).toContain('12')
    expect(html).toContain('kun')
    expect(html).toContain('soat')
    expect(html).toContain('daqiqa')
    expect(html).toContain('soniya')
  })

  it('replaces countdown with celebratory greeting on Jan 1, 2027', () => {
    const html = renderToStaticMarkup(
      <NewYearCountdown overrideNowMs={tashkentMs(2027, 1, 1, 0, 0, 5)} />
    )
    expect(html).toContain('Yangi yil muborak! 🎉')
    expect(html).not.toContain('Yangi yilgacha qolgan vaqt')
  })

  it('renders hero banner with exact Uzbek greeting, subtitle, and real raster assets', () => {
    const html = renderToStaticMarkup(
      <NewYearDashboardBanner overrideNowMs={tashkentMs(2026, 12, 26, 10, 0, 0)} />
    )
    expect(html).toContain('Yangi yil')
    expect(html).toContain('muborak!')
    expect(html).toContain('SAK PRIME TRAVEL jamoasi bilan yangi marralar sari!')
    expect(html).toContain('/assets/winter/hero/winter-landscape.webp')
    expect(html).not.toContain('/assets/winter/hero/snowy-cabin.png')
    expect(html).toContain('/assets/winter/decorations/christmas-gifts.png')
  })

  it('propagates WinterSeasonController state cleanly for both active and post-Jan-10 dates', () => {
    function Probe() {
      const s = useWinterSeason()
      return <span data-phase={s.phase}>{String(s.isWinterActive)}</span>
    }

    const activeHtml = renderToStaticMarkup(
      <WinterSeasonController overrideNowMs={tashkentMs(2027, 1, 10, 20, 0, 0)}>
        <Probe />
      </WinterSeasonController>
    )
    expect(activeHtml).toContain('data-phase="celebration"')
    expect(activeHtml).toContain('>true<')

    const restoredHtml = renderToStaticMarkup(
      <WinterSeasonController overrideNowMs={tashkentMs(2027, 1, 11, 0, 0, 0)}>
        <Probe />
      </WinterSeasonController>
    )
    expect(restoredHtml).toContain('data-phase="inactive"')
    expect(restoredHtml).toContain('>false<')
  })

  it('renders WinterHomeDashboard using live CRM records with zero hardcoded reference figures', () => {
    const todayIso = new Date().toISOString()
    const yesterdayIso = new Date(Date.now() - 86_400_000).toISOString()

    const mockProfiles: Profile[] = [
      {
        id: 'mgr_1',
        full_name: 'Rayxona Baxronova',
        avatar_url: null,
        phone: '+998901234567',
        email: 'rayxona@crm.uz',
        role: 'manager',
        is_active: true,
        language: 'uz',
        created_at: yesterdayIso,
        updated_at: todayIso,
      },
    ]

    const mockClients: Client[] = [
      {
        id: 'cl_1',
        first_name: 'Alisher',
        last_name: 'Karimov',
        status: 'completed',
        workflow_stage: 'completed',
        service_type: 'Viza xizmati',
        service_price: 1_000_000,
        service_cost: 200_000,
        payment_status: 'paid',
        assigned_to: 'mgr_1',
        created_by: 'mgr_1',
        manager_name: 'Rayxona Baxronova',
        notes: null,
        tags: [],
        amount: 1_000_000,
        deleted_at: null,
        created_at: todayIso,
        updated_at: todayIso,
      },
      {
        id: 'cl_2',
        first_name: 'Sardor',
        last_name: 'Aliyev',
        status: 'pending',
        workflow_stage: 'awaiting_payment',
        service_type: 'Sugurta OSAGO',
        service_price: 300_000,
        service_cost: 50_000,
        payment_status: 'pending',
        assigned_to: 'mgr_1',
        created_by: 'mgr_1',
        manager_name: 'Rayxona Baxronova',
        notes: null,
        tags: [],
        amount: 300_000,
        deleted_at: null,
        created_at: yesterdayIso,
        updated_at: yesterdayIso,
        is_archived: true,
      },
    ]

    const mockPayments: Payment[] = []
    const mockExpenses: Expense[] = [
      {
        id: 'exp_1',
        title: 'Ofis internet',
        category: 'utilities',
        amount: 100_000,
        date: todayIso.slice(0, 10),
        payment_method: 'cash',
        created_at: todayIso,
      },
    ]

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WinterHomeDashboard
          clients={mockClients}
          payments={mockPayments}
          expenses={mockExpenses}
          profiles={mockProfiles}
          settlements={{}}
          isLoading={false}
          isProfilesLoading={false}
          onOpenMonthlyHistory={() => {}}
          onSelectManager={() => {}}
          overrideNowMs={tashkentMs(2026, 12, 25, 10, 0, 0)}
        />
      </MemoryRouter>
    )

    // Verify all required Uzbek sections exist
    expect(html).toContain('Arxivlangan kunlar')
    expect(html).toContain('Jami kirim (tushum)')
    expect(html).toContain('Bojlar &amp; chiqim')
    expect(html).toContain('Sof foyda')
    expect(html).toContain('So&#x27;nggi 7 kunlik ko&#x27;rsatkichlar')
    expect(html).toContain('Arizalar holati')
    expect(html).toContain('Bugungi faol menejerlar')
    expect(html).toContain('So&#x27;nggi arizalar')

    // Verify live data is displayed (NOT hardcoded 46,359,000 or 21,370,613 from reference image!)
    expect(html).toContain('Rayxona Baxronova')
    expect(html).toContain('Alisher Karimov')
    expect(html).toContain('Viza xizmati')
    expect(html).not.toContain('46,359,000')
    expect(html).not.toContain('21,370,613')
    expect(html).not.toContain('24,988,387')
  })
})
