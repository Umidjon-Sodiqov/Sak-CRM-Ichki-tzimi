import { useEffect, useRef } from 'react'
import { useWinterSeason } from './WinterSeasonController'

export type SnowDepthLayer = 'background' | 'middle' | 'foreground'
export type SnowSpriteKind = 'bgSoft' | 'midSoft' | 'midGlow' | 'fgBlur' | 'fgCrystal'

export interface SnowParticle {
  x: number
  y: number
  /** Visual radius in CSS pixels */
  size: number
  /** Vertical falling speed in px/s */
  speedY: number
  /** Horizontal sinusoidal sway amplitude in px/s */
  driftAmp: number
  /** Horizontal sinusoidal sway angular speed in rad/s */
  driftSpeed: number
  /** Individual oscillation phase in radians */
  phase: number
  /** Particle base opacity (0..1) */
  opacity: number
  /** Current rotation angle in radians */
  rotation: number
  /** Rotation velocity in rad/s */
  spinSpeed: number
  /** How strongly this particle reacts to global wind */
  windFactor: number
  /** Depth plane */
  layer: SnowDepthLayer
  /** Pre-rendered sprite stamp variant */
  sprite: SnowSpriteKind
}

export interface WindState {
  /** Current smoothed horizontal wind velocity in px/s */
  current: number
  /** Target horizontal wind velocity in px/s */
  target: number
  /** Seconds remaining before picking a new natural breeze target */
  timeUntilChange: number
}

export interface SnowfallEffectProps {
  /** Whether the workspace is currently using dark theme surfaces */
  isDark?: boolean
  /** Optional density multiplier (default 1) */
  density?: number
  /** Optional explicit override; defaults to centralized WinterSeasonController state */
  enabled?: boolean
  /** Optional Tailwind z-index override; defaults to .snowfall-overlay (z-index: 100) */
  zIndexClass?: string
  /** Whether to pause animation when OS prefers-reduced-motion is enabled (default false so snowfall always animates clearly) */
  respectReducedMotion?: boolean
}

/**
 * Computes responsive particle count within strict target bands:
 * - Desktop (>= 1024px): 100–160 particles
 * - Tablet (640–1023px): 60–100 particles
 * - Mobile (< 640px):    30–60 particles
 */
export function getTargetSnowCount(
  viewportWidth: number,
  hardwareConcurrency?: number,
  density = 1
): number {
  const cores = typeof hardwareConcurrency === 'number' && hardwareConcurrency > 0 ? hardwareConcurrency : 8
  const isLowPower = cores <= 4

  let min: number
  let max: number
  let base: number

  if (viewportWidth >= 1024) {
    min = 100
    max = 160
    base = isLowPower ? 112 : 140
  } else if (viewportWidth >= 640) {
    min = 60
    max = 100
    base = isLowPower ? 68 : 84
  } else {
    min = 30
    max = 60
    base = isLowPower ? 38 : 50
  }

  const scaled = Math.round(base * density)
  return Math.max(min, Math.min(max, scaled))
}

/**
 * Picks a depth layer with natural visual proportion:
 * ~40% distant background, ~38% middle, ~22% foreground soft/glowing flakes.
 */
export function pickSnowLayer(roll: number): SnowDepthLayer {
  if (roll < 0.4) return 'background'
  if (roll < 0.78) return 'middle'
  return 'foreground'
}

/**
 * Creates an individually randomized snow particle for one of the 3 depth layers.
 */
export function createSnowParticle(
  width: number,
  height: number,
  options: {
    randomY: boolean
    isDark: boolean
    forcedLayer?: SnowDepthLayer
    windCurrent?: number
    rng?: () => number
  }
): SnowParticle {
  const rand = options.rng ?? Math.random
  const layer = options.forcedLayer ?? pickSnowLayer(rand())
  const windCurrent = options.windCurrent ?? 0

  // Slightly bias horizontal spawn upwind when re-entering at the top so strong breezes never leave empty corners
  const spawnX = options.randomY
    ? rand() * width
    : rand() * (width + Math.abs(windCurrent) * 3) - Math.max(0, windCurrent) * 2.2

  if (layer === 'background') {
    const size = 1.5 + rand() * 1.15 // 1.5–2.65px
    return {
      x: spawnX,
      y: options.randomY ? rand() * height : -size * 2.5 - rand() * 32,
      size,
      speedY: 16 + rand() * 14, // 16–30 px/s (slow distant snowfall)
      driftAmp: 6 + rand() * 8,
      driftSpeed: 0.3 + rand() * 0.35,
      phase: rand() * Math.PI * 2,
      opacity: options.isDark ? 0.42 + rand() * 0.24 : 0.44 + rand() * 0.24,
      rotation: 0,
      spinSpeed: 0,
      windFactor: 0.3 + rand() * 0.18,
      layer,
      sprite: 'bgSoft',
    }
  }

  if (layer === 'middle') {
    const size = 2.8 + rand() * 1.85 // 2.8–4.65px
    const hasGlow = rand() < 0.38
    return {
      x: spawnX,
      y: options.randomY ? rand() * height : -size * 2.6 - rand() * 48,
      size,
      speedY: 34 + rand() * 22, // 34–56 px/s (moderate natural speed)
      driftAmp: 14 + rand() * 14,
      driftSpeed: 0.45 + rand() * 0.45,
      phase: rand() * Math.PI * 2,
      opacity: options.isDark ? 0.68 + rand() * 0.24 : 0.62 + rand() * 0.26,
      rotation: rand() * Math.PI * 2,
      spinSpeed: (rand() - 0.5) * 0.45,
      windFactor: 0.68 + rand() * 0.28,
      layer,
      sprite: hasGlow ? 'midGlow' : 'midSoft',
    }
  }

  // Foreground: larger, softly glowing and gently blurred snowflakes with faster apparent motion
  const size = 5.0 + rand() * 3.3 // 5.0–8.3px
  const isCrystal = rand() < 0.36
  return {
    x: spawnX,
    y: options.randomY ? rand() * height : -size * 2.8 - rand() * 64,
    size,
    speedY: 58 + rand() * 32, // 58–90 px/s
    driftAmp: 20 + rand() * 16,
    driftSpeed: 0.55 + rand() * 0.45,
    phase: rand() * Math.PI * 2,
    opacity: options.isDark ? 0.74 + rand() * 0.22 : 0.68 + rand() * 0.24,
    rotation: rand() * Math.PI * 2,
    spinSpeed: (rand() - 0.5) * 0.85,
    windFactor: 1.08 + rand() * 0.35,
    layer,
    sprite: isCrystal ? 'fgCrystal' : 'fgBlur',
  }
}

/**
 * Creates the initial natural winter breeze state.
 */
export function createInitialWindState(rng: () => number = Math.random): WindState {
  const initial = 5 + rng() * 11
  return {
    current: initial,
    target: initial + (rng() - 0.35) * 14,
    timeUntilChange: 4.5 + rng() * 4.5,
  }
}

/**
 * Smoothly evolves global horizontal wind without sudden jumps.
 * Occasionally introduces a gentle sideways winter gust, then eases back naturally.
 */
export function updateWindState(
  wind: WindState,
  dt: number,
  rng: () => number = Math.random
): WindState {
  const nextTimer = wind.timeUntilChange - dt
  let target = wind.target
  let timeUntilChange = nextTimer

  if (timeUntilChange <= 0) {
    const isMildGust = rng() < 0.24
    if (isMildGust) {
      const direction = rng() < 0.65 ? 1 : -1
      target = direction * (28 + rng() * 18) // Gentle sideways gust (±28 to ±46 px/s)
      timeUntilChange = 4.5 + rng() * 3.5
    } else {
      target = -18 + rng() * 42 // Calm natural winter drift (-18 to +24 px/s)
      timeUntilChange = 6 + rng() * 5.5
    }
  }

  // Frame-rate independent exponential smoothing for gradual breeze transitions
  const lerpAlpha = 1 - Math.exp(-Math.max(0, dt) * 0.42)
  const current = wind.current + (target - wind.current) * lerpAlpha

  return {
    current,
    target,
    timeUntilChange,
  }
}

/**
 * Advances a single snow particle by `dt` seconds with gravity, sinusoidal sway,
 * and layer-weighted wind response. Wraps seamlessly across viewport boundaries
 * without ever vanishing mid-screen.
 */
export function stepSnowParticle(
  p: SnowParticle,
  dt: number,
  timeSec: number,
  windVelocity: number,
  width: number,
  height: number,
  rng: () => number = Math.random
): void {
  if (dt <= 0) return

  const swayVx = Math.sin(timeSec * p.driftSpeed + p.phase) * p.driftAmp
  const windVx = windVelocity * p.windFactor

  p.y += p.speedY * dt
  p.x += (swayVx + windVx) * dt
  if (p.spinSpeed !== 0) {
    p.rotation += p.spinSpeed * dt
  }

  const verticalMargin = p.size * 2.8 + 10
  const horizontalMargin = p.size * 2.8 + 18

  // Smoothly wrap back above the top edge after completely exiting the bottom
  if (p.y > height + verticalMargin) {
    p.y = -verticalMargin - rng() * 18
    p.x = rng() * (width + horizontalMargin * 2) - horizontalMargin
    p.phase = rng() * Math.PI * 2
    return
  }

  // Seamless horizontal wrap so sustained wind never empties one side
  if (p.x < -horizontalMargin) {
    p.x = width + horizontalMargin - 2
  } else if (p.x > width + horizontalMargin) {
    p.x = -horizontalMargin + 2
  }
}

type SpriteBank = Record<SnowSpriteKind, HTMLCanvasElement>

function createOffscreenSprite(
  sizePx: number,
  draw: (ctx: CanvasRenderingContext2D, half: number) => void
): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = sizePx
  c.height = sizePx
  const cctx = c.getContext('2d')
  if (cctx) {
    draw(cctx, sizePx / 2)
  }
  return c
}

/**
 * Pre-renders reusable luminous/blurred/crystal snowflake stamps once per theme
 * so the 60 FPS loop uses ultra-fast `drawImage` blits with zero per-frame blur or gradient allocations.
 */
function buildSpriteBank(isDark: boolean): SpriteBank {
  const haloRgb = isDark ? '224, 242, 254' : '147, 197, 253'
  const haloMidAlpha = isDark ? 0.68 : 0.54

  // Distant background flake: soft subtle snow speck
  const bgSoft = createOffscreenSprite(24, (ctx, half) => {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
    grad.addColorStop(0.48, `rgba(${haloRgb}, ${isDark ? 0.72 : 0.68})`)
    grad.addColorStop(1, `rgba(${haloRgb}, 0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(half, half, half, 0, Math.PI * 2)
    ctx.fill()
  })

  // Middle-layer flake: crisp bright snow core with gentle feathered edge
  const midSoft = createOffscreenSprite(36, (ctx, half) => {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
    grad.addColorStop(0.46, 'rgba(255, 255, 255, 0.94)')
    grad.addColorStop(0.76, `rgba(${haloRgb}, ${haloMidAlpha})`)
    grad.addColorStop(1, `rgba(${haloRgb}, 0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(half, half, half, 0, Math.PI * 2)
    ctx.fill()
  })

  // Middle-layer subtle glowing snow orb
  const midGlow = createOffscreenSprite(44, (ctx, half) => {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
    grad.addColorStop(0.34, 'rgba(248, 252, 255, 0.95)')
    grad.addColorStop(0.62, `rgba(${haloRgb}, ${isDark ? 0.52 : 0.44})`)
    grad.addColorStop(0.86, `rgba(${haloRgb}, ${isDark ? 0.18 : 0.14})`)
    grad.addColorStop(1, `rgba(${haloRgb}, 0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(half, half, half, 0, Math.PI * 2)
    ctx.fill()
  })

  // Foreground out-of-focus soft blurred snow orb (natural depth-of-field glow)
  const fgBlur = createOffscreenSprite(64, (ctx, half) => {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)')
    grad.addColorStop(0.36, 'rgba(248, 252, 255, 0.82)')
    grad.addColorStop(0.66, `rgba(${haloRgb}, ${isDark ? 0.44 : 0.4})`)
    grad.addColorStop(0.88, `rgba(${haloRgb}, ${isDark ? 0.14 : 0.12})`)
    grad.addColorStop(1, `rgba(${haloRgb}, 0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(half, half, half, 0, Math.PI * 2)
    ctx.fill()
  })

  // Foreground softly-glowing 6-branch winter crystal
  const fgCrystal = createOffscreenSprite(64, (ctx, half) => {
    const glow = ctx.createRadialGradient(half, half, 0, half, half, half * 0.95)
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.65)')
    glow.addColorStop(0.54, `rgba(${haloRgb}, ${isDark ? 0.3 : 0.3})`)
    glow.addColorStop(1, `rgba(${haloRgb}, 0)`)
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(half, half, half * 0.95, 0, Math.PI * 2)
    ctx.fill()

    ctx.save()
    ctx.translate(half, half)
    ctx.lineCap = 'round'

    const arm = half * 0.66
    ctx.strokeStyle = `rgba(${haloRgb}, ${isDark ? 0.62 : 0.65})`
    ctx.lineWidth = 4.2
    for (let i = 0; i < 6; i++) {
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(0, -arm)
      ctx.stroke()
      ctx.rotate(Math.PI / 3)
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.98)'
    ctx.lineWidth = 2.1
    for (let i = 0; i < 6; i++) {
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(0, -arm * 0.94)
      ctx.moveTo(0, -arm * 0.54)
      ctx.lineTo(-arm * 0.2, -arm * 0.72)
      ctx.moveTo(0, -arm * 0.54)
      ctx.lineTo(arm * 0.2, -arm * 0.72)
      ctx.stroke()
      ctx.rotate(Math.PI / 3)
    }

    ctx.restore()
  })

  return { bgSoft, midSoft, midGlow, fgBlur, fgCrystal }
}

/**
 * Full-screen continuous multi-layer HTML5 Canvas snowfall overlay for SAK PRIME TRAVEL CRM.
 * - Uses dedicated `.snowfall-overlay` fixed overlay (`pointer-events: none`, `z-index: 100` by default)
 * - 3 realistic depth planes (distant, middle, foreground) with pre-rendered soft/blurred/glowing sprites
 * - Smoothly interpolated natural wind with occasional mild gusts
 * - Strictly non-interactive (`pointer-events: none`, `aria-hidden="true"`)
 * - Honors `prefers-reduced-motion` dynamically and pauses automatically when browser tab is hidden
 * - Automatically controlled by centralized winter season state (active through Jan 10 inclusive)
 */
export default function SnowfallEffect({
  isDark = false,
  density = 1,
  enabled,
  zIndexClass,
  respectReducedMotion = false,
}: SnowfallEffectProps) {
  const { isWinterActive } = useWinterSeason()
  const isActive = typeof enabled === 'boolean' ? enabled : isWinterActive
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (!isActive) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotionQuery =
      respectReducedMotion &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null

    let reducedMotion = respectReducedMotion && Boolean(reducedMotionQuery?.matches)
    let width = Math.max(
      1,
      canvas.clientWidth || window.innerWidth || document.documentElement.clientWidth || 1280
    )
    let height = Math.max(
      1,
      canvas.clientHeight || window.innerHeight || document.documentElement.clientHeight || 720
    )
    let dpr = 1
    let particles: SnowParticle[] = []
    let wind: WindState = createInitialWindState()
    let rafId: number | null = null
    let lastTime: number | null = null
    let destroyed = false

    const sprites = buildSpriteBank(isDark)

    const syncCanvasMetrics = (preservePositions: boolean) => {
      const prevWidth = width
      const prevHeight = height
      width = Math.max(
        1,
        canvas.clientWidth || window.innerWidth || document.documentElement.clientWidth || 1280
      )
      height = Math.max(
        1,
        canvas.clientHeight || window.innerHeight || document.documentElement.clientHeight || 720
      )
      dpr = Math.min(window.devicePixelRatio || 1, 2)

      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined
      const targetCount = getTargetSnowCount(width, cores, density)

      if (particles.length === 0) {
        particles = Array.from({ length: targetCount }, () =>
          createSnowParticle(width, height, {
            randomY: true,
            isDark,
            windCurrent: wind.current,
          })
        )
        const order: Record<SnowDepthLayer, number> = { background: 0, middle: 1, foreground: 2 }
        particles.sort((a, b) => order[a.layer] - order[b.layer])
        return
      }

      if (preservePositions && prevWidth > 0 && prevHeight > 0) {
        const scaleX = width / prevWidth
        const scaleY = height / prevHeight
        for (let i = 0; i < particles.length; i++) {
          particles[i].x *= scaleX
          particles[i].y *= scaleY
        }
      }

      if (particles.length < targetCount) {
        while (particles.length < targetCount) {
          particles.push(
            createSnowParticle(width, height, {
              randomY: true,
              isDark,
              windCurrent: wind.current,
            })
          )
        }
        const order: Record<SnowDepthLayer, number> = { background: 0, middle: 1, foreground: 2 }
        particles.sort((a, b) => order[a.layer] - order[b.layer])
      } else if (particles.length > targetCount) {
        const next: SnowParticle[] = []
        const ratio = particles.length / targetCount
        for (let i = 0; i < targetCount; i++) {
          next.push(particles[Math.min(particles.length - 1, Math.floor(i * ratio))])
        }
        particles = next
      }
    }

    const renderParticles = (now: number, dt: number) => {
      ctx.clearRect(0, 0, width, height)
      const timeSec = now * 0.001

      if (dt > 0) {
        wind = updateWindState(wind, dt)
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]
        if (dt > 0) {
          stepSnowParticle(p, dt, timeSec, wind.current, width, height)
        }

        const sprite = sprites[p.sprite]
        const diameter = p.size * (p.sprite === 'fgBlur' || p.sprite === 'midGlow' ? 3.2 : 2.7)
        const half = diameter * 0.5

        ctx.globalAlpha = p.opacity
        if (p.sprite === 'fgCrystal') {
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rotation)
          ctx.drawImage(sprite, -half, -half, diameter, diameter)
          ctx.restore()
        } else {
          ctx.drawImage(sprite, p.x - half, p.y - half, diameter, diameter)
        }
      }

      ctx.globalAlpha = 1
    }

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
    }

    const startLoop = () => {
      if (destroyed || reducedMotion || rafId !== null) return
      lastTime = null
      const tick = (now: number) => {
        if (destroyed || reducedMotion) {
          rafId = null
          return
        }
        if (document.hidden) {
          lastTime = null
          rafId = window.requestAnimationFrame(tick)
          return
        }
        const elapsedSec = lastTime === null ? 1 / 60 : (now - lastTime) / 1000
        const dt = elapsedSec > 0 ? Math.min(0.05, elapsedSec) : 1 / 60
        lastTime = now
        renderParticles(now, dt)
        rafId = window.requestAnimationFrame(tick)
      }
      rafId = window.requestAnimationFrame(tick)
    }

    const handleResize = () => {
      syncCanvasMetrics(true)
      renderParticles(performance.now(), 0)
    }

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        lastTime = null
      }
    }

    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = respectReducedMotion && event.matches
      if (reducedMotion) {
        stopLoop()
        renderParticles(performance.now(), 0)
      } else {
        syncCanvasMetrics(true)
        startLoop()
      }
    }

    syncCanvasMetrics(false)
    // Paint initial frame immediately so snow is visible from t = 0ms
    renderParticles(performance.now(), 0)
    if (!reducedMotion) {
      startLoop()
    }

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        handleResize()
      })
      resizeObserver.observe(canvas)
    }

    window.addEventListener('resize', handleResize, { passive: true })
    document.addEventListener('visibilitychange', handleVisibilityChange)
    if (reducedMotionQuery) {
      if (typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', handleReducedMotionChange)
      } else if (typeof reducedMotionQuery.addListener === 'function') {
        reducedMotionQuery.addListener(handleReducedMotionChange)
      }
    }

    return () => {
      destroyed = true
      stopLoop()
      resizeObserver?.disconnect()
      window.removeEventListener('resize', handleResize)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (reducedMotionQuery) {
        if (typeof reducedMotionQuery.removeEventListener === 'function') {
          reducedMotionQuery.removeEventListener('change', handleReducedMotionChange)
        } else if (typeof reducedMotionQuery.removeListener === 'function') {
          reducedMotionQuery.removeListener(handleReducedMotionChange)
        }
      }
    }
  }, [isActive, isDark, density, respectReducedMotion])

  if (!isActive) return null

  return (
    <div
      aria-hidden="true"
      data-testid="snowfall-overlay"
      className={zIndexClass ? `snowfall-overlay ${zIndexClass}` : 'snowfall-overlay'}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-testid="snowfall-effect-canvas"
        className="snowfall-canvas"
      />
    </div>
  )
}
