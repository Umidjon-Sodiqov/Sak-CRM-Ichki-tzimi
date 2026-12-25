import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import SnowfallEffect, {
  createInitialWindState,
  createSnowParticle,
  getTargetSnowCount,
  stepSnowParticle,
  updateWindState,
} from './SnowfallEffect'
import { WinterSeasonController } from './WinterSeasonController'

function tashkentMs(year: number, month1To12: number, day: number, hour = 0, minute = 0): number {
  return Date.UTC(year, month1To12 - 1, day, hour - 5, minute, 0, 0)
}

function makeDeterministicRng(seed = 42) {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 0x100000000
  }
}

describe('SnowfallEffect Physics, Density & Seasonal Integration', () => {
  it('computes responsive particle counts inside Desktop (100–160), Tablet (60–100), and Mobile (30–60) ranges', () => {
    const desktopHigh = getTargetSnowCount(1440, 8)
    const desktopLow = getTargetSnowCount(1280, 4)
    expect(desktopHigh).toBeGreaterThanOrEqual(100)
    expect(desktopHigh).toBeLessThanOrEqual(160)
    expect(desktopLow).toBeGreaterThanOrEqual(100)
    expect(desktopLow).toBeLessThanOrEqual(160)

    const tabletHigh = getTargetSnowCount(820, 8)
    const tabletLow = getTargetSnowCount(768, 2)
    expect(tabletHigh).toBeGreaterThanOrEqual(60)
    expect(tabletHigh).toBeLessThanOrEqual(100)
    expect(tabletLow).toBeGreaterThanOrEqual(60)
    expect(tabletLow).toBeLessThanOrEqual(100)

    const mobileHigh = getTargetSnowCount(390, 8)
    const mobileLow = getTargetSnowCount(375, 4)
    expect(mobileHigh).toBeGreaterThanOrEqual(30)
    expect(mobileHigh).toBeLessThanOrEqual(60)
    expect(mobileLow).toBeGreaterThanOrEqual(30)
    expect(mobileLow).toBeLessThanOrEqual(60)
  })

  it('creates 3 distinct depth layers with individualized sizes, speeds, opacities, and wind sensitivity', () => {
    const rng = makeDeterministicRng(1337)
    const bg = Array.from({ length: 20 }, () =>
      createSnowParticle(1440, 900, { randomY: true, isDark: false, forcedLayer: 'background', rng })
    )
    const mid = Array.from({ length: 20 }, () =>
      createSnowParticle(1440, 900, { randomY: true, isDark: false, forcedLayer: 'middle', rng })
    )
    const fg = Array.from({ length: 20 }, () =>
      createSnowParticle(1440, 900, { randomY: true, isDark: false, forcedLayer: 'foreground', rng })
    )

    const avg = (vals: number[]) => vals.reduce((a, b) => a + b, 0) / vals.length

    // Depth progression: background < middle < foreground for size, speed, and wind response
    expect(avg(bg.map((p) => p.size))).toBeLessThan(avg(mid.map((p) => p.size)))
    expect(avg(mid.map((p) => p.size))).toBeLessThan(avg(fg.map((p) => p.size)))

    expect(avg(bg.map((p) => p.speedY))).toBeLessThan(avg(mid.map((p) => p.speedY)))
    expect(avg(mid.map((p) => p.speedY))).toBeLessThan(avg(fg.map((p) => p.speedY)))

    expect(avg(bg.map((p) => p.windFactor))).toBeLessThan(avg(mid.map((p) => p.windFactor)))
    expect(avg(mid.map((p) => p.windFactor))).toBeLessThan(avg(fg.map((p) => p.windFactor)))

    // Ensure non-identical particle variations inside each layer
    expect(new Set(mid.map((p) => p.speedY.toFixed(3))).size).toBeGreaterThan(10)
    expect(new Set(fg.map((p) => p.size.toFixed(3))).size).toBeGreaterThan(10)
  })

  it('moves particles top-to-bottom, responds to wind, and wraps seamlessly without disappearing mid-screen', () => {
    const rng = makeDeterministicRng(99)
    const p = createSnowParticle(1200, 800, {
      randomY: false,
      isDark: true,
      forcedLayer: 'middle',
      rng,
    })
    p.x = 600
    p.y = 100

    stepSnowParticle(p, 0.05, 1.0, 24, 1200, 800, rng)
    expect(p.y).toBeGreaterThan(100)
    expect(p.x).not.toBe(600)

    // Advance past bottom viewport boundary -> re-enters smoothly above top edge
    p.y = 850
    stepSnowParticle(p, 0.05, 1.05, 24, 1200, 800, rng)
    expect(p.y).toBeLessThan(0)

    // Advance past right horizontal boundary -> wraps cleanly to left edge
    p.y = 300
    p.x = 1280
    stepSnowParticle(p, 0.05, 1.1, 30, 1200, 800, rng)
    expect(p.x).toBeLessThan(0)
  })

  it('interpolates wind gradually across frames without abrupt jumps', () => {
    const rng = makeDeterministicRng(2027)
    let wind = createInitialWindState(rng)
    wind.timeUntilChange = 0.01

    let prev = wind.current
    for (let i = 0; i < 60; i++) {
      wind = updateWindState(wind, 0.016, rng)
      // Single 60fps frame velocity delta stays gentle (< 2 px/s per frame)
      expect(Math.abs(wind.current - prev)).toBeLessThan(2)
      expect(Math.abs(wind.current)).toBeLessThan(55)
      prev = wind.current
    }
  })

  it('renders non-interactive fixed .snowfall-overlay canvas during winter season and disables automatically after Jan 10, 2027', () => {
    const activeHtml = renderToStaticMarkup(
      <WinterSeasonController overrideNowMs={tashkentMs(2026, 12, 26, 12, 0)}>
        <SnowfallEffect isDark={false} />
      </WinterSeasonController>
    )
    expect(activeHtml).toContain('data-testid="snowfall-overlay"')
    expect(activeHtml).toContain('class="snowfall-overlay"')
    expect(activeHtml).toContain('data-testid="snowfall-effect-canvas"')
    expect(activeHtml).toContain('class="snowfall-canvas"')
    expect(activeHtml).toContain('aria-hidden="true"')

    const expiredHtml = renderToStaticMarkup(
      <WinterSeasonController overrideNowMs={tashkentMs(2027, 1, 11, 0, 0)}>
        <SnowfallEffect isDark={false} />
      </WinterSeasonController>
    )
    expect(expiredHtml).toBe('')
  })
})
