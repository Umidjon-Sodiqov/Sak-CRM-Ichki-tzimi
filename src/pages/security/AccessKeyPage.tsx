import { useState, useRef, useEffect } from 'react'
import { Shield, Lock, AlertTriangle, Eye, EyeOff, ChevronRight, Loader2 } from 'lucide-react'
import { useSecurity } from '../../contexts/SecurityContext'
import clsx from 'clsx'

export default function AccessKeyPage() {
  const { verifyAccessKey, accessKeyLoading } = useSecurity()
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [shake, setShake] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!key.trim() || accessKeyLoading) return
    setError(null)

    const result = await verifyAccessKey(key.trim())

    if (!result.success) {
      setShake(true)
      setTimeout(() => setShake(false), 600)
      setError(result.error || 'Kalit noto\'g\'ri')
      if (result.blocked) {
        setBlocked(true)
      } else if (result.remainingAttempts !== undefined) {
        setRemaining(result.remainingAttempts)
      }
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSubmit(e as any)
  }

  return (
    <div className="min-h-screen bg-neutral-950 flex items-center justify-center p-4">
      {/* Background pattern */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(circle at 25% 25%, rgba(37,99,235,0.08) 0%, transparent 50%), radial-gradient(circle at 75% 75%, rgba(37,99,235,0.05) 0%, transparent 50%)',
          }}
        />
        <div className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage: 'linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      </div>

      <div className="relative w-full max-w-md">
        {/* Logo / Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary-600 mb-4 shadow-lg shadow-primary-600/30">
            <Shield size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">Korporativ CRM</h1>
          <p className="text-neutral-400 text-sm mt-1">Faqat vakolatli xodimlar uchun</p>
        </div>

        {/* Card */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 rounded-lg bg-primary-600/10 flex items-center justify-center">
              <Lock size={15} className="text-primary-400" />
            </div>
            <div>
              <p className="text-white font-semibold text-sm">Kirish kaliti</p>
              <p className="text-neutral-500 text-xs">Kompaniya kirish kalitini kiriting</p>
            </div>
          </div>

          {blocked ? (
            <div className="py-4">
              <div className="flex items-start gap-3 p-4 rounded-xl bg-red-950/50 border border-red-800/60">
                <AlertTriangle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-red-300 font-semibold text-sm">Kirish bloklangan</p>
                  <p className="text-red-400/80 text-xs mt-1">
                    Ko'p marta noto'g'ri urinish tufayli kirishingiz 1 soatga bloklandi.
                    Tizim ma'muri bilan bog'laning.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <div className={clsx(
                  'relative transition-all duration-150',
                  shake && 'animate-[wiggle_0.3s_ease-in-out_2]'
                )}>
                  <input
                    ref={inputRef}
                    type={showKey ? 'text' : 'password'}
                    value={key}
                    onChange={e => setKey(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="SAK-XXXX-XXXX-XXXX"
                    className={clsx(
                      'w-full bg-neutral-800 border rounded-xl px-4 py-3 pr-10 text-white placeholder-neutral-600',
                      'font-mono text-sm tracking-wider',
                      'focus:outline-none focus:ring-2 transition-all',
                      error
                        ? 'border-red-600 focus:ring-red-600/30 focus:border-red-500'
                        : 'border-neutral-700 focus:ring-primary-600/30 focus:border-primary-600'
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300 transition-colors"
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                {error && (
                  <div className="flex items-start gap-2 mt-3 p-3 rounded-lg bg-red-950/50 border border-red-800/50">
                    <AlertTriangle size={14} className="text-red-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-red-300 text-xs">{error}</p>
                      {remaining !== null && remaining > 0 && (
                        <p className="text-red-400/70 text-xs mt-0.5">
                          Qolgan urinishlar: <span className="font-semibold text-red-300">{remaining}</span>
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={!key.trim() || accessKeyLoading}
                className={clsx(
                  'w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl',
                  'bg-primary-600 hover:bg-primary-500 text-white font-semibold text-sm',
                  'transition-all duration-150 shadow-lg shadow-primary-600/20',
                  'disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none'
                )}
              >
                {accessKeyLoading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <>
                    Kirish
                    <ChevronRight size={16} />
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 text-center space-y-2">
          <div className="flex items-center justify-center gap-4 text-xs text-neutral-600">
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-success-500" />
              <span>SSL himoyali</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-success-500" />
              <span>Brute-force himoyasi</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-success-500" />
              <span>Audit log</span>
            </div>
          </div>
          <p className="text-neutral-700 text-xs">
            Ruxsatsiz kirish urinishlari qayd etiladi
          </p>
        </div>
      </div>
    </div>
  )
}
