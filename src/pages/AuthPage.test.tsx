import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import AuthPage, { getAuthErrorMessage } from './AuthPage'
import { WinterSeasonController } from '../components/winter/WinterSeasonController'
import { isLoginWinterSeasonActive } from '../lib/winterSeason'

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    signIn: vi.fn().mockResolvedValue({ error: null }),
  }),
}))

vi.mock('../contexts/CompanyContext', () => ({
  useCompany: () => ({
    company: {
      company_name: 'SAK PRIME TRAVEL',
      company_slogan: 'Turizm & Sayohat Agentligi',
    },
  }),
}))

vi.mock('../i18n', () => ({
  useI18n: () => ({
    t: (key: string) => (key === 'sign_in' ? 'Kirish' : key === 'password' ? 'Parol' : key),
  }),
}))

function localMs(year: number, month1To12: number, day: number, hour = 12, minute = 0): number {
  return new Date(year, month1To12 - 1, day, hour, minute, 0, 0).getTime()
}

describe('Winter Login Page (AuthPage)', () => {
  it('activates winter login through January 10, 2027 inclusive across local dates and disables starting Jan 11', () => {
    expect(isLoginWinterSeasonActive(new Date(2026, 3, 15, 12, 0))).toBe(true) // April 2026
    expect(isLoginWinterSeasonActive(new Date(2026, 11, 24, 23, 59))).toBe(true) // Dec 24, 2026
    expect(isLoginWinterSeasonActive(new Date(2027, 0, 10, 23, 59))).toBe(true) // Jan 10, 2027 inclusive
    expect(isLoginWinterSeasonActive(new Date(2027, 0, 11, 0, 0))).toBe(false) // Jan 11, 2027 disabled
    expect(isLoginWinterSeasonActive(new Date(2027, 5, 15, 12, 0))).toBe(false) // June 2027 disabled
    expect(isLoginWinterSeasonActive(new Date(2027, 11, 1, 0, 0))).toBe(true) // Dec 2027 reactivated
  })

  it('renders winter atmosphere, .snowfall-overlay canvas, countdown, and full auth form through Jan 10', () => {
    const html = renderToStaticMarkup(
      <WinterSeasonController overrideNowMs={localMs(2026, 12, 26, 10, 0)}>
        <AuthPage />
      </WinterSeasonController>
    )

    // Winter seasonal activation & dedicated .snowfall-overlay layering
    expect(html).toContain('data-winter-active="true"')
    expect(html).toContain('data-testid="snowfall-overlay"')
    expect(html).toContain('class="snowfall-overlay"')
    expect(html).toContain('data-testid="snowfall-effect-canvas"')
    expect(html).toContain('class="snowfall-canvas"')
    expect(html).toContain('aria-hidden="true"')

    // Real winter background & seasonal corner assets
    expect(html).toContain('/assets/winter/hero/winter-landscape.webp')
    expect(html).toContain('/assets/winter/trees/snowy-branches.png')
    expect(html).toContain('/assets/winter/characters/snowman.png')
    expect(html).toContain('/assets/winter/decorations/christmas-gifts.png')
    expect(html).toContain('/assets/winter/decorations/snow-bottom.png')

    // Preserved branding, login form, accessibility & footer
    expect(html).toContain('SAK PRIME TRAVEL')
    expect(html).toContain('Yopiq Tizim')
    expect(html).toContain('id="auth-email-input"')
    expect(html).toContain('autoComplete="username"')
    expect(html).toContain('id="auth-password-input"')
    expect(html).toContain('autoComplete="current-password"')
    expect(html).toContain('Parolni ko&#x27;rsatish')
    expect(html).toContain('type="submit"')
    expect(html).toContain('Soft Matrix Technologies')
  })

  it('automatically restores normal login page and disables snowfall starting Jan 11, 2027', () => {
    const html = renderToStaticMarkup(
      <WinterSeasonController overrideNowMs={localMs(2027, 1, 11, 12, 0)}>
        <AuthPage />
      </WinterSeasonController>
    )

    expect(html).toContain('data-winter-active="false"')
    expect(html).not.toContain('data-testid="snowfall-effect-canvas"')
    expect(html).not.toContain('/assets/winter/hero/winter-landscape.webp')
    expect(html).not.toContain('/assets/winter/characters/snowman.png')
    expect(html).not.toContain('data-testid="new-year-countdown"')

    // Core login page remains 100% intact
    expect(html).toContain('SAK PRIME TRAVEL')
    expect(html).toContain('id="auth-email-input"')
    expect(html).toContain('id="auth-password-input"')
    expect(html).toContain('Soft Matrix Technologies')
  })

  it('sanitizes Firebase auth error messages cleanly into Uzbek user-facing copy', () => {
    expect(getAuthErrorMessage('Firebase: Error (auth/invalid-credential).')).toBe(
      "Login yoki parol noto'g'ri"
    )
    expect(getAuthErrorMessage('auth/wrong-password')).toBe("Login yoki parol noto'g'ri")
    expect(getAuthErrorMessage('auth/too-many-requests')).toContain('Bi')
  })
})
