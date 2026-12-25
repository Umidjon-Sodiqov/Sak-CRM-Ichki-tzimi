import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import {
  evaluateWinterSeason,
  NEW_YEAR_2027_TARGET_MS,
  WINTER_SEASON_END_EXCLUSIVE_MS,
  WINTER_SEASON_START_MS,
  type WinterSeasonState,
} from '../../lib/winterSeason'

const WinterSeasonContext = createContext<WinterSeasonState | null>(null)

interface WinterSeasonControllerProps {
  children: React.ReactNode
  /** Optional override timestamp in ms (used strictly in automated tests) */
  overrideNowMs?: number
}

/**
 * Controls automatic activation and expiration of the Winter / New Year 2027 theme
 * strictly according to Asia/Tashkent (UTC+05:00):
 *  - Dec 25–31, 2026: Active winter theme + live countdown
 *  - Jan 1–10, 2027 (inclusive): Active winter theme + New Year celebration state
 *  - Jan 11, 2027 00:00 Asia/Tashkent onwards: Automatically restores original CRM UI
 */
export function WinterSeasonController({
  children,
  overrideNowMs,
}: WinterSeasonControllerProps) {
  const [nowMs, setNowMs] = useState<number>(() => overrideNowMs ?? Date.now())

  useEffect(() => {
    if (typeof overrideNowMs === 'number') {
      setNowMs(overrideNowMs)
      return
    }

    const syncNow = () => setNowMs(Date.now())
    syncNow()

    // Schedule an exact wake-up timer for the next seasonal boundary (start, New Year, or Jan 11 end)
    // plus a lightweight 30-second periodic check so long-lived tabs always stay accurate.
    const current = Date.now()
    const boundaries = [
      WINTER_SEASON_START_MS,
      NEW_YEAR_2027_TARGET_MS,
      WINTER_SEASON_END_EXCLUSIVE_MS,
    ]
    const nextBoundary = boundaries.find((ts) => ts > current)
    const maxTimeout = 2_147_483_000 // Safe 32-bit timer ceiling (~24.8 days)

    let boundaryTimer: number | null = null
    if (nextBoundary) {
      const delay = Math.min(maxTimeout, Math.max(250, nextBoundary - current + 100))
      boundaryTimer = window.setTimeout(syncNow, delay)
    }

    const periodicTimer = window.setInterval(syncNow, 30_000)
    const onVisibility = () => {
      if (!document.hidden) syncNow()
    }
    window.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', syncNow)

    return () => {
      if (boundaryTimer !== null) window.clearTimeout(boundaryTimer)
      window.clearInterval(periodicTimer)
      window.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', syncNow)
    }
  }, [overrideNowMs])

  const state = useMemo(() => evaluateWinterSeason(nowMs), [nowMs])

  return (
    <WinterSeasonContext.Provider value={state}>
      {children}
    </WinterSeasonContext.Provider>
  )
}

export function useWinterSeason(): WinterSeasonState {
  const ctx = useContext(WinterSeasonContext)
  if (!ctx) {
    return evaluateWinterSeason(Date.now())
  }
  return ctx
}

export default WinterSeasonController
