import { useEffect, useRef, useState, useCallback } from 'react'
import { Sparkles, X, Award, ArrowRight } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminUser } from '../../lib/authAccessControl'
import type { Profile } from '../../types'

interface NewEmployeeWelcomeProps {
  forceOpen?: boolean
  previewProfile?: Partial<Profile> | null
  onClose?: () => void
}

interface ConfettiParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  rotation: number
  vr: number
  alpha: number
  shape: 'rect' | 'circle' | 'ribbon'
  tilt: number
  vt: number
}

const CONFETTI_COLORS = [
  '#F59E0B', // Gold
  '#FBBF24', // Bright amber
  '#10B981', // Emerald
  '#6366F1', // Indigo
  '#38BDF8', // Sky
  '#F43F5E', // Coral rose
  '#FDE68A', // Champagne
]

const POEM_LINES = [
  "Halol mehnat — inson ziynati,",
  "Pok niyatdir baxtning kaliti.",
  "Har bir ishda vijdon uyg'oqdir,",
  "Halol luqma — qalbning quvvati.",
  "Sidqidildan qilingan xizmat,",
  "Olib kelar eldan hurmat.",
  "Halol yo'lda bo'lar baraka,",
  "Ishingizga rivoj va omad!",
]

const ROLE_UZ_MAP: Record<string, string> = {
  manager: 'Menejer',
  cashier: 'Kassir',
  admin: 'Administrator',
  employee: 'Xodim',
  super_admin: 'Super Admin',
}

export default function NewEmployeeWelcome({
  forceOpen = false,
  previewProfile = null,
  onClose,
}: NewEmployeeWelcomeProps) {
  const { user, profile } = useAuth()
  const activeProfile = (previewProfile || profile) as Partial<Profile> | null

  const [open, setOpen] = useState(false)
  const [stage, setStage] = useState<number>(1)
  const [dayCount, setDayCount] = useState<number>(1)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const particlesRef = useRef<ConfettiParticle[]>([])
  const rafRef = useRef<number | null>(null)

  const isMasterSuperAdmin =
    !previewProfile && isSuperAdminUser(profile, user?.email)

  // Spawn celebratory confetti bursts ("zarchalar")
  const fireConfettiBurst = useCallback((intensity: 'big' | 'sparkle' = 'big') => {
    if (typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const w = window.innerWidth
    const h = window.innerHeight
    const count = intensity === 'big' ? 110 : 55
    const next: ConfettiParticle[] = []

    const addCluster = (cx: number, cy: number, spreadAngle: number, baseAngle: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const angle = baseAngle + (Math.random() - 0.5) * spreadAngle
        const speed = (intensity === 'big' ? 7 : 5) + Math.random() * 11
        const shapes: Array<'rect' | 'circle' | 'ribbon'> = ['rect', 'ribbon', 'circle']
        next.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 3,
          size: 5 + Math.random() * 6,
          color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.22,
          alpha: 1,
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          tilt: Math.random() * Math.PI,
          vt: (Math.random() - 0.5) * 0.16,
        })
      }
    }

    if (intensity === 'big') {
      // Left cannon, right cannon, and center crown
      addCluster(w * 0.16, h * 0.65, 1.1, -Math.PI / 3, Math.floor(count * 0.35))
      addCluster(w * 0.84, h * 0.65, 1.1, (-2 * Math.PI) / 3, Math.floor(count * 0.35))
      addCluster(w * 0.5, h * 0.22, Math.PI * 1.4, Math.PI / 2, Math.floor(count * 0.3))
    } else {
      addCluster(w * 0.5, h * 0.38, Math.PI * 1.8, -Math.PI / 2, count)
    }

    particlesRef.current = [...particlesRef.current.slice(-180), ...next]
  }, [])

  // Auto-detect new employee within 7-day welcome window
  useEffect(() => {
    if (forceOpen) {
      setOpen(true)
      setDayCount(1)
      return
    }
    if (!profile || !profile.id || isMasterSuperAdmin) {
      setOpen(false)
      return
    }

    const storageKey = `crm_welcome_shown_${profile.id}`
    if (sessionStorage.getItem(storageKey)) {
      return
    }

    const createdMs = profile.created_at ? new Date(profile.created_at).getTime() : 0
    const explicitUntilMs = profile.welcome_until ? new Date(profile.welcome_until).getTime() : 0
    const welcomeUntilMs =
      explicitUntilMs > 0
        ? explicitUntilMs
        : createdMs > 0
        ? createdMs + 7 * 24 * 60 * 60 * 1000
        : 0

    const nowMs = Date.now()
    if (welcomeUntilMs > nowMs) {
      const originMs = createdMs > 0 ? createdMs : welcomeUntilMs - 7 * 24 * 60 * 60 * 1000
      const currentDay = Math.min(7, Math.max(1, Math.floor((nowMs - originMs) / 86_400_000) + 1))
      setDayCount(currentDay)
      setOpen(true)
      sessionStorage.setItem(storageKey, '1')
    }
  }, [forceOpen, profile, isMasterSuperAdmin])

  // Sequential stages & confetti burst orchestration
  useEffect(() => {
    if (!open) return

    setStage(1)
    fireConfettiBurst('big')

    const tBurst2 = window.setTimeout(() => fireConfettiBurst('sparkle'), 450)
    const tStage2 = window.setTimeout(() => {
      setStage(2)
      fireConfettiBurst('sparkle')
    }, 1050)
    const tStage3 = window.setTimeout(() => {
      setStage(3)
      fireConfettiBurst('big')
    }, 2200)

    return () => {
      window.clearTimeout(tBurst2)
      window.clearTimeout(tStage2)
      window.clearTimeout(tStage3)
    }
  }, [open, fireConfettiBurst])

  // Canvas animation loop
  useEffect(() => {
    if (!open) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = window.innerWidth * dpr
      canvas.height = window.innerHeight * dpr
      canvas.style.width = `${window.innerWidth}px`
      canvas.style.height = `${window.innerHeight}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const tick = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      ctx.clearRect(0, 0, w, h)

      const list = particlesRef.current
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.vx *= 0.985
        p.vy = p.vy * 0.985 + 0.24 // gravity
        p.x += p.vx
        p.y += p.vy
        p.rotation += p.vr
        p.tilt += p.vt
        if (p.y > h * 0.72) {
          p.alpha -= 0.018
        }

        if (p.alpha <= 0.02 || p.y > h + 40) {
          list.splice(i, 1)
          continue
        }

        ctx.save()
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha))
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.fillStyle = p.color

        if (p.shape === 'circle') {
          ctx.beginPath()
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2)
          ctx.fill()
        } else if (p.shape === 'ribbon') {
          const scaleY = Math.max(0.25, Math.abs(Math.cos(p.tilt)))
          ctx.fillRect(-p.size * 0.7, (-p.size * 0.3) * scaleY, p.size * 1.4, p.size * 0.6 * scaleY)
        } else {
          const scaleY = Math.max(0.3, Math.abs(Math.cos(p.tilt)))
          ctx.fillRect(-p.size * 0.5, (-p.size * 0.5) * scaleY, p.size, p.size * scaleY)
        }
        ctx.restore()
      }

      rafRef.current = window.requestAnimationFrame(tick)
    }

    rafRef.current = window.requestAnimationFrame(tick)

    return () => {
      window.removeEventListener('resize', resize)
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
      }
      particlesRef.current = []
    }
  }, [open])

  const handleClose = () => {
    if (profile?.id) {
      sessionStorage.setItem(`crm_welcome_shown_${profile.id}`, '1')
    }
    setOpen(false)
    onClose?.()
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!open) return null

  const employeeName = activeProfile?.full_name || 'Hamkasb'
  const roleLabel = ROLE_UZ_MAP[activeProfile?.role || 'manager'] || 'Xodim'

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Yangi xodimni kutib olish"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* Confetti Canvas */}
      <canvas
        ref={canvasRef}
        className="fixed inset-0 pointer-events-none z-[95]"
        aria-hidden="true"
      />

      {/* Centered Stage */}
      <div className="relative z-[96] w-full max-w-2xl rounded-3xl bg-[#0B1222] border border-amber-400/25 text-slate-100 shadow-2xl overflow-hidden animate-welcome-stage">
        {/* Subtle Warm Crown Glow */}
        <div
          className="absolute inset-x-0 -top-24 h-56 pointer-events-none opacity-60"
          style={{
            background:
              'radial-gradient(ellipse 70% 60% at 50% 40%, rgba(245, 158, 11, 0.22), rgba(16, 185, 129, 0.08) 55%, transparent 100%)',
          }}
        />

        {/* Top-Right Close */}
        <button
          type="button"
          onClick={handleClose}
          className="absolute top-4 right-4 z-10 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          aria-label="Yopish"
        >
          <X size={18} />
        </button>

        {/* Centered Sequential Content */}
        <div className="relative px-6 sm:px-10 pt-8 pb-7 text-center space-y-6">
          {/* STAGE 1: Personalized Greeting */}
          <div className="animate-welcome-stage space-y-3">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/25">
              <Award size={28} />
            </div>

            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">
              {roleLabel} · Xush kelibsiz · {dayCount}/7-kun
            </p>

            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
              Assalomu alaykum, <span className="text-amber-300">{employeeName}</span>!
            </h2>

            <p className="text-sm sm:text-base text-slate-300 max-w-lg mx-auto leading-relaxed">
              Jamoamiz safiga xush kelibsiz! Bugungi yangi boshlanishingiz xayrli, unumli va quvonchli bo'lsin.
            </p>
          </div>

          {/* STAGE 2: Wishes for Success & Growth */}
          {stage >= 2 && (
            <div className="animate-welcome-stage pt-4 border-t border-slate-800/90 space-y-1.5">
              <p className="font-display text-lg sm:text-xl font-bold text-emerald-300">
                Ishingizga rivoj, daromadingizga baraka tilaymiz!
              </p>
              <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                Har bir mijozga samimiy muomala, yuksak natijalar va faoliyatingizda doimiy o'sish hamrohingiz bo'lsin.
              </p>
            </div>
          )}

          {/* STAGE 3: Sequential Animated Poem about Honesty & Honest Work */}
          {stage >= 3 && (
            <div className="animate-welcome-stage pt-4 border-t border-slate-800/90 space-y-3">
              <div className="flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
                <span className="w-8 h-px bg-amber-400/40" />
                <span>Halollik va halol mehnat haqida</span>
                <span className="w-8 h-px bg-amber-400/40" />
              </div>

              <div className="font-poem text-sm sm:text-[17px] leading-relaxed text-slate-100 space-y-1 py-1">
                {POEM_LINES.map((line, index) => (
                  <p
                    key={line}
                    className={clsx(
                      'animate-welcome-line',
                      index === POEM_LINES.length - 1 ? 'text-amber-300 font-semibold pt-1' : 'text-slate-200'
                    )}
                    style={{ animationDelay: `${index * 280}ms` }}
                  >
                    {line}
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* Always Accessible Footer Controls */}
          <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleClose}
              className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-transform active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <span>Ishni boshlash</span>
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => fireConfettiBurst('big')}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles size={14} className="text-amber-400" />
              <span>Qayta zarcha otish</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
