import { Clock, ShieldX, RefreshCw, LogOut, Monitor, Shield } from 'lucide-react'
import { useSecurity } from '../../contexts/SecurityContext'
import { useAuth } from '../../contexts/AuthContext'
import { useState } from 'react'

function StatusCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-neutral-950 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse at center, rgba(37,99,235,0.06) 0%, transparent 70%)',
        }}
      />
      <div className="relative w-full max-w-md">{children}</div>
    </div>
  )
}

export function DevicePendingPage() {
  const { checkDevice } = useSecurity()
  const { user, signOut } = useAuth()
  const [refreshing, setRefreshing] = useState(false)

  const handleRefresh = async () => {
    setRefreshing(true)
    await checkDevice()
    setRefreshing(false)
  }

  const handleLogout = () => signOut()

  return (
    <StatusCard>
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-warning-500/10 border border-warning-500/30 mb-4">
          <Clock size={28} className="text-warning-400" />
        </div>
        <h1 className="text-xl font-bold text-white">Qurilma tasdiqlanishi kutilmoqda</h1>
        <p className="text-neutral-400 text-sm mt-1.5 leading-relaxed">
          Sizning qurilmangiz tizim ma'muri tomonidan tasdiqlanishi kerak
        </p>
      </div>

      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 mb-4">
        <div className="flex items-start gap-3 mb-5 pb-5 border-b border-neutral-800">
          <div className="w-10 h-10 rounded-xl bg-neutral-800 flex items-center justify-center flex-shrink-0">
            <Monitor size={18} className="text-neutral-400" />
          </div>
          <div>
            <p className="text-white font-medium text-sm">Joriy qurilma</p>
            <p className="text-neutral-400 text-xs mt-0.5">{navigator.userAgent.slice(0, 60)}...</p>
          </div>
        </div>

        <div className="space-y-3 text-sm">
          {[
            { step: '1', text: "Tizim ma'muri sizning qurilmangizni ko'rib chiqmoqda", done: true },
            { step: '2', text: "Tasdiqlash so'rovi yuborildi", done: true },
            { step: '3', text: 'Administrator tasdiqlashi kutilmoqda...', done: false },
          ].map(({ step, text, done }) => (
            <div key={step} className="flex items-center gap-3">
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                  done
                    ? 'bg-success-600 text-white'
                    : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
                }`}
              >
                {done ? '✓' : step}
              </div>
              <span className={done ? 'text-neutral-300' : 'text-neutral-400'}>{text}</span>
            </div>
          ))}
        </div>

        <div className="mt-5 p-3 rounded-xl bg-warning-950/40 border border-warning-800/40">
          <p className="text-warning-300 text-xs leading-relaxed">
            Administrator sizning qurilmangizni tasdiqlagunga qadar tizimga kira olmaysiz. Uzoq kuting
            yoki IT bo'limi bilan bog'laning.
          </p>
        </div>
      </div>

      <div className="flex gap-3">
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-sm font-medium transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          Tekshirish
        </button>
        <button
          onClick={handleLogout}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-600 text-sm font-medium transition-colors"
        >
          <LogOut size={14} />
          Chiqish
        </button>
      </div>

      {user?.email && <p className="text-center text-neutral-600 text-xs mt-4">{user.email}</p>}
    </StatusCard>
  )
}

export function DeviceBlockedPage() {
  const { signOut } = useAuth()
  const handleLogout = () => signOut()

  return (
    <StatusCard>
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/30 mb-4">
          <ShieldX size={28} className="text-red-400" />
        </div>
        <h1 className="text-xl font-bold text-white">Qurilma bloklangan</h1>
        <p className="text-neutral-400 text-sm mt-1.5">Sizning qurilmangizga kirish taqiqlangan</p>
      </div>

      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 mb-4">
        <p className="text-neutral-400 text-sm leading-relaxed mb-4">
          Ushbu qurilma administrator tomonidan bloklangan. Tizim xavfsizligini ta'minlash maqsadida
          kirish cheklangan.
        </p>
        <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/40 text-xs text-red-300">
          Agar bu xato bo'lsa, tizim administratori bilan bog'laning.
        </div>
      </div>

      <button
        onClick={handleLogout}
        className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-sm font-medium transition-colors"
      >
        <LogOut size={14} />
        Chiqish
      </button>
    </StatusCard>
  )
}
