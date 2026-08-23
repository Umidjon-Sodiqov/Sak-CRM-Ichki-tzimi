import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Phone, CreditCard, Lock, Loader2, Eye, EyeOff } from 'lucide-react'
import { useClientAuth } from '../../contexts/ClientAuthContext'
import { useCompany } from '../../contexts/CompanyContext'
import toast from 'react-hot-toast'

export default function ClientLoginPage() {
  const navigate = useNavigate()
  const { login } = useClientAuth()
  const { company } = useCompany()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!identifier.trim() || !password.trim()) {
      toast.error('Telefon va parolni kiriting')
      return
    }

    setLoading(true)
    const result = await login(identifier.trim(), password)
    setLoading(false)

    if (result.error) {
      toast.error(result.error)
    } else {
      toast.success('Xush kelibsiz!')
      if (result.requiresPasswordChange) {
        navigate('/client/change-password')
      } else {
        navigate('/client')
      }
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-600 via-primary-700 to-accent-600 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="bg-primary-600 px-6 py-8 text-center">
            <div className="w-14 h-14 bg-white rounded-xl flex items-center justify-center mx-auto mb-4">
              <Building2 size={28} className="text-primary-600" />
            </div>
            <h1 className="text-xl font-black text-white">
              {company.company_name || 'SAK PRIME TRAVEL'}
            </h1>
            <p className="text-primary-100 text-xs mt-1">
              {company.company_slogan ? `${company.company_slogan} — Mijozlar Portali` : 'Mijozlar Shaxsiy Portali'}
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1.5">
                Telefon yoki pasport raqami
              </label>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400">
                  <Phone size={18} />
                </div>
                <input
                  type="text"
                  className="input pl-10"
                  placeholder="+998 90 123 45 67 yoki AA1234567"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoFocus
                />
              </div>
              <p className="text-xs text-neutral-400 mt-1">Telefon yoki pasport raqamingizni kiriting</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1.5">
                Parol
              </label>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400">
                  <Lock size={18} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="input pl-10 pr-10"
                  placeholder="Parol"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3 text-base"
            >
              {loading ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                'Kirish'
              )}
            </button>
          </form>

          {/* Footer */}
          <div className="px-6 pb-6 text-center">
            <p className="text-sm text-neutral-500">
              Parolni unutdingizmi?{' '}
              <a href="#" className="text-primary-600 font-medium hover:underline">
                Administrator bilan bog'laning
              </a>
            </p>
          </div>
        </div>

        <p className="text-center text-primary-100 text-xs mt-4">
          CRM Tizim © 2024
        </p>
      </div>
    </div>
  )
}
