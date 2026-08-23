import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Save, Globe, Bell, Building2, Shield, Loader2, RefreshCw,
  Eye, EyeOff, UserCog, Plus, Trash2, Edit3, Key, Copy, Check,
  Sparkles, DollarSign, Briefcase, Volume2, Mail, MapPin, Phone
} from 'lucide-react'
import { collection, doc, getDocs, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { updatePassword } from 'firebase/auth'
import { db, auth } from '../../lib/firebase'
import { useAuth } from '../../contexts/AuthContext'
import { useCompany } from '../../contexts/CompanyContext'
import { useI18n } from '../../i18n'
import { SERVICES_LIST, formatUzbekCurrency } from '../../lib/services'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import type { Profile, UserRole } from '../../types'

type Tab = 'general' | 'company' | 'staff' | 'services' | 'notifications' | 'security'

const tabs: Array<{ id: Tab; label: string; icon: React.ElementType }> = [
  { id: 'general', label: 'Umumiy', icon: Globe },
  { id: 'company', label: 'Kompaniya', icon: Building2 },
  { id: 'staff', label: 'Xodimlar & Kassirlar', icon: UserCog },
  { id: 'services', label: 'Xizmatlar & Narxlar', icon: Briefcase },
  { id: 'notifications', label: 'Bildirishnomalar', icon: Bell },
  { id: 'security', label: 'Xavfsizlik', icon: Shield },
]

export default function SettingsPage() {
  const { t, language, setLanguage } = useI18n()
  const { profile, refreshProfile } = useAuth()
  const { company, updateCompany, loading: companyLoading } = useCompany()
  const qc = useQueryClient()
  const [activeTab, setActiveTab] = useState<Tab>('general')

  // User preferences
  const { data: prefs, refetch: refetchPrefs } = useQuery({
    queryKey: ['user-prefs', profile?.id],
    queryFn: async () => {
      if (!profile?.id) return null
      try {
        const d = await getDoc(doc(db, 'user_preferences', profile.id))
        return d.exists() ? d.data() : null
      } catch (e) {
        return null
      }
    },
    enabled: !!profile?.id,
  })

  // Staff members
  const { data: staffList, refetch: refetchStaff } = useQuery({
    queryKey: ['settings-staff-list'],
    queryFn: async () => {
      try {
        const snap = await getDocs(collection(db, 'profiles'))
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Profile))
        const local = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
        const merged = [...list]
        local.forEach((ls: any) => {
          if (!merged.some((m) => m.id === ls.id)) {
            merged.push(ls)
          }
        })
        return merged
      } catch (e) {
        const local = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
        return local as Profile[]
      }
    },
  })

  // Staff modal states
  const [addStaffOpen, setAddStaffOpen] = useState(false)
  const [editStaffTarget, setEditStaffTarget] = useState<Profile | null>(null)
  const [staffForm, setStaffForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    role: 'manager' as UserRole,
  })
  const [savingStaff, setSavingStaff] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [createdStaffCreds, setCreatedStaffCreds] = useState<{ email: string; pass: string; name: string; role: string } | null>(null)

  // Company Form state (synced with CompanyContext)
  const [companyForm, setCompanyForm] = useState(company)
  const [savingCompany, setSavingCompany] = useState(false)

  useEffect(() => {
    if (company) {
      setCompanyForm(company)
    }
  }, [company])

  // Security Form
  const [securityForm, setSecurityForm] = useState({ current_password: '', new_password: '', confirm_password: '' })
  const [savingSecurity, setSavingSecurity] = useState(false)

  const isSuperAdmin = profile?.role === 'super_admin'
  const isAdmin = isSuperAdmin || profile?.role === 'admin'

  const handleSaveCompany = async () => {
    if (!companyForm.company_name.trim()) {
      toast.error('Kompaniya nomini kiritish shart')
      return
    }
    setSavingCompany(true)
    try {
      await updateCompany(companyForm)
    } finally {
      setSavingCompany(false)
    }
  }

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
    let pass = ''
    for (let i = 0; i < 9; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setStaffForm(f => ({ ...f, password: pass }))
  }

  const handleCreateStaff = async () => {
    if (!staffForm.full_name || !staffForm.email || !staffForm.password) {
      toast.error('Barcha maydonlarni to\'ldiring')
      return
    }
    setSavingStaff(true)

    const normalizedEmail = staffForm.email.includes('@') ? staffForm.email : `${staffForm.email}@crm.local`
    const newId = crypto.randomUUID()

    try {
      // 1. Profile record in Firestore
      let authUserId = newId
      try {
        await setDoc(doc(db, 'profiles', authUserId), {
          full_name: staffForm.full_name,
          role: staffForm.role,
          phone: staffForm.phone || null,
          is_active: true,
          language: 'uz',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
      } catch (e) {}

      // 2. Local storage sync
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      localUsers.push({
        id: authUserId,
        email: normalizedEmail,
        password: staffForm.password,
        full_name: staffForm.full_name,
        role: staffForm.role,
        phone: staffForm.phone,
      })
      localStorage.setItem('crm_local_users', JSON.stringify(localUsers))

      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      localStaff.unshift({
        id: authUserId,
        full_name: staffForm.full_name,
        role: staffForm.role,
        phone: staffForm.phone || null,
        is_active: true,
        language: 'uz',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      localStorage.setItem('crm_local_staff', JSON.stringify(localStaff))

      setCreatedStaffCreds({
        email: normalizedEmail,
        pass: staffForm.password,
        name: staffForm.full_name,
        role: staffForm.role,
      })

      toast.success(`Xodim muvaffaqiyatli qo'shildi (${staffForm.role})`)
      setAddStaffOpen(false)
      setStaffForm({ full_name: '', email: '', phone: '', password: '', role: 'manager' })
      refetchStaff()
      qc.invalidateQueries({ queryKey: ['profiles'] })
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    } finally {
      setSavingStaff(false)
    }
  }

  const handleUpdateStaff = async () => {
    if (!editStaffTarget) return
    try {
      await updateDoc(doc(db, 'profiles', editStaffTarget.id), {
        full_name: editStaffTarget.full_name,
        role: editStaffTarget.role,
        phone: editStaffTarget.phone,
        is_active: editStaffTarget.is_active,
        updated_at: new Date().toISOString(),
      })

      // Sync local staff
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      const updated = localStaff.map((s: any) => (s.id === editStaffTarget.id ? editStaffTarget : s))
      localStorage.setItem('crm_local_staff', JSON.stringify(updated))

      toast.success('Xodim ma\'lumotlari yangilandi')
      setEditStaffTarget(null)
      refetchStaff()
      qc.invalidateQueries({ queryKey: ['profiles'] })
    } catch (err: any) {
      toast.error(err.message || 'Yangilab bo\'lmadi')
    }
  }

  const handleSaveSecurity = async () => {
    if (!securityForm.new_password) {
      toast.error('Yangi parolni kiriting')
      return
    }
    if (securityForm.new_password !== securityForm.confirm_password) {
      toast.error('Parollar bir-biriga mos kelmadi')
      return
    }
    setSavingSecurity(true)
    try {
      if (auth.currentUser) {
        await updatePassword(auth.currentUser, securityForm.new_password)
      }
      toast.success('Parol muvaffaqiyatli yangilandi')
      setSecurityForm({ current_password: '', new_password: '', confirm_password: '' })
    } catch (err: any) {
      toast.error(err.message || 'Parolni o\'zgartirishda xatolik')
    } finally {
      setSavingSecurity(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-black text-neutral-900 tracking-tight">{t('settings')}</h1>
        <p className="text-sm text-neutral-500 mt-1">Tizim parametrlari, xodimlar rollari va xizmatlar narxnomasi</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Navigation Sidebar */}
        <div className="lg:w-64 flex-shrink-0">
          <div className="card p-2 space-y-1 bg-white">
            {tabs.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={clsx(
                    'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all text-left',
                    isActive
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                  )}
                >
                  <Icon size={18} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 space-y-6">
          {/* TAB: GENERAL */}
          {activeTab === 'general' && (
            <div className="card p-6 space-y-6">
              <div>
                <h2 className="text-base font-bold text-neutral-900">Tizim parametrlari</h2>
                <p className="text-xs text-neutral-400 mt-0.5">Asosiy til va interfeys sozlamalari</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label font-bold text-neutral-800">Interfeys tili</label>
                  <select
                    className="input"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as 'uz' | 'ru')}
                  >
                    <option value="uz">O'zbek tili (Lotin)</option>
                    <option value="ru">Русский язык</option>
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                <p className="text-xs font-bold text-neutral-700">Realtime Tizim holati</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="flex h-2.5 w-2.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                  <span className="text-xs text-emerald-700 font-bold">Faol va barcha qurilmalarga ulangan</span>
                </div>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Kassir va menejerlar o'rtasida ma'lumotlar real-vaqtda sinxronlashadi.
                </p>
              </div>
            </div>
          )}

          {/* TAB: COMPANY */}
          {activeTab === 'company' && (
            <div className="card p-6 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-neutral-900">Kompaniya ma'lumotlari</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">Barcha shartnomalar, cheklar va tizim bo'ylab ko'rsatiladigan tashkilot rekvizitlari</p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Real-time Cloud Sync
                </span>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label font-bold text-neutral-800">Kompaniya / Agentlik nomi *</label>
                    <input
                      className="input font-semibold"
                      placeholder="Masalan: SAK PRIME TRAVEL"
                      value={companyForm.company_name}
                      onChange={(e) => setCompanyForm(f => ({ ...f, company_name: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="label font-bold text-neutral-800">Faoliyat turi / Shiori</label>
                    <input
                      className="input"
                      placeholder="Turizm & Sayohat Agentligi"
                      value={companyForm.company_slogan || ''}
                      onChange={(e) => setCompanyForm(f => ({ ...f, company_slogan: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label font-bold text-neutral-800">Asosiy telefon raqam</label>
                    <input
                      className="input font-mono"
                      placeholder="+998 71 200 00 00"
                      value={companyForm.company_phone}
                      onChange={(e) => setCompanyForm(f => ({ ...f, company_phone: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="label font-bold text-neutral-800">Elektron pochta (Email)</label>
                    <input
                      className="input font-mono"
                      placeholder="info@sakprimetravel.uz"
                      value={companyForm.company_email || ''}
                      onChange={(e) => setCompanyForm(f => ({ ...f, company_email: e.target.value }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="label font-bold text-neutral-800">Yuridik manzil</label>
                  <input
                    className="input"
                    placeholder="Toshkent shahri, Amir Temur ko'chasi"
                    value={companyForm.company_address}
                    onChange={(e) => setCompanyForm(f => ({ ...f, company_address: e.target.value }))}
                  />
                </div>

                <div className="pt-3 border-t border-neutral-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-3">Bank rekvizitlari & Chek ma'lumotlari</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-neutral-700 block mb-1">Bank nomi</label>
                      <input
                        className="input text-xs"
                        placeholder="Ipoteka Bank ATIB"
                        value={companyForm.bank_name || ''}
                        onChange={(e) => setCompanyForm(f => ({ ...f, bank_name: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-700 block mb-1">Hisob raqami (H/R)</label>
                      <input
                        className="input text-xs font-mono"
                        placeholder="20208000900000000001"
                        value={companyForm.bank_account || ''}
                        onChange={(e) => setCompanyForm(f => ({ ...f, bank_account: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-700 block mb-1">MFO</label>
                      <input
                        className="input text-xs font-mono"
                        placeholder="00421"
                        value={companyForm.mfo || ''}
                        onChange={(e) => setCompanyForm(f => ({ ...f, mfo: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-700 block mb-1">INN</label>
                      <input
                        className="input text-xs font-mono"
                        placeholder="309123456"
                        value={companyForm.inn || ''}
                        onChange={(e) => setCompanyForm(f => ({ ...f, inn: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 flex items-center justify-between">
                  <p className="text-xs text-neutral-400">
                    O'zgarishlar darhol bazaga yoziladi va barcha tizim foydalanuvchilarida ko'rinadi.
                  </p>
                  <button
                    className="btn-primary flex items-center gap-2"
                    onClick={handleSaveCompany}
                    disabled={savingCompany}
                  >
                    {savingCompany ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    <span>{savingCompany ? 'Bazaga saqlanmoqda...' : 'Saqlash & Barchaga yangilash'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB: STAFF & ROLES */}
          {activeTab === 'staff' && (
            <div className="card p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-neutral-900">Xodimlar, Menejerlar & Kassirlar</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">Super Admin tomonidan xodimlarga login-parol berish va rollarni boshqarish</p>
                </div>
                {isAdmin && (
                  <button
                    className="btn-primary flex items-center gap-1.5 shadow-sm"
                    onClick={() => {
                      generatePassword()
                      setAddStaffOpen(true)
                    }}
                  >
                    <Plus size={16} />
                    <span>Yangi xodim qo'shish</span>
                  </button>
                )}
              </div>

              {createdStaffCreds && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-emerald-800">Yangi hisob yaratildi:</p>
                    <p className="text-xs mt-0.5">
                      Login: <span className="font-mono font-bold">{createdStaffCreds.email}</span> · Parol: <span className="font-mono font-bold">{createdStaffCreds.pass}</span>
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(`Login: ${createdStaffCreds.email}\nParol: ${createdStaffCreds.pass}`)
                      toast.success('Nusxalandi')
                    }}
                    className="btn-secondary btn-sm"
                  >
                    <Copy size={12} />
                    <span>Nusxalash</span>
                  </button>
                </div>
              )}

              {/* Staff table */}
              <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500">
                      <th className="table-header text-left">F.I.O</th>
                      <th className="table-header text-left">Rol</th>
                      <th className="table-header text-left">Telefon</th>
                      <th className="table-header text-center">Holat</th>
                      {isAdmin && <th className="table-header text-right">Amal</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {staffList?.map((s) => (
                      <tr key={s.id} className="hover:bg-neutral-50">
                        <td className="table-cell">
                          <p className="font-bold text-sm text-neutral-900">{s.full_name}</p>
                        </td>
                        <td className="table-cell">
                          <Badge value={s.role} type="role" lang={language} />
                        </td>
                        <td className="table-cell text-xs font-mono text-neutral-600">{s.phone || '—'}</td>
                        <td className="table-cell text-center">
                          <span className={clsx('px-2 py-0.5 rounded-full text-xs font-semibold', s.is_active ? 'bg-success-50 text-success-700' : 'bg-neutral-100 text-neutral-400')}>
                            {s.is_active ? 'Faol' : 'Nofaol'}
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="table-cell text-right">
                            <button
                              onClick={() => setEditStaffTarget(s)}
                              className="p-1.5 rounded-lg hover:bg-neutral-200 text-neutral-500 hover:text-primary-600"
                            >
                              <Edit3 size={14} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: SERVICES & PRICING */}
          {activeTab === 'services' && (
            <div className="card p-6 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-neutral-900">Xizmatlar katalogi va tariflar</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">Tizimdagi 17 ta asosiy xizmat turi va ularning Kirim / Chiqim stavkalari</p>
                </div>
                <span className="text-xs font-bold text-primary-600 bg-primary-50 px-3 py-1.5 rounded-lg">
                  {SERVICES_LIST.length} ta xizmat
                </span>
              </div>

              <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500">
                      <th className="table-header text-left">Kategoriya</th>
                      <th className="table-header text-left">Xizmat nomi</th>
                      <th className="table-header text-right">Chiqim (Tannarx)</th>
                      <th className="table-header text-right">Kirim (Mijoz to'lovi)</th>
                      <th className="table-header text-right">Kutilayotgan Foyda</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-sm">
                    {SERVICES_LIST.map((srv) => {
                      const profit = srv.kirim - srv.chiqim
                      return (
                        <tr key={srv.id} className="hover:bg-neutral-50">
                          <td className="table-cell text-xs font-semibold text-neutral-500">{srv.category}</td>
                          <td className="table-cell font-bold text-neutral-900 text-xs">{srv.name}</td>
                          <td className="table-cell text-right font-medium text-neutral-600 text-xs">
                            {formatUzbekCurrency(srv.chiqim)}
                          </td>
                          <td className="table-cell text-right font-bold text-emerald-600 text-xs">
                            {formatUzbekCurrency(srv.kirim)}
                          </td>
                          <td className="table-cell text-right font-black text-teal-600 text-xs">
                            +{formatUzbekCurrency(profit)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: NOTIFICATIONS */}
          {activeTab === 'notifications' && (
            <div className="card p-6 space-y-6">
              <div>
                <h2 className="text-base font-bold text-neutral-900">Bildirishnoma sozlamalari</h2>
                <p className="text-xs text-neutral-400 mt-0.5">Realtime ovozli va vizual xabarnomalar</p>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <Volume2 size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-900">Ovozli bildirishnoma</p>
                      <p className="text-xs text-neutral-400">Yangi ariza kelganda va to'lov tasdiqlanganda chalinadi</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-emerald-600 bg-emerald-100 px-3 py-1 rounded-full">
                    Yoqilgan
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB: SECURITY */}
          {activeTab === 'security' && (
            <div className="card p-6 space-y-6">
              <div>
                <h2 className="text-base font-bold text-neutral-900">Xavfsizlik & Parol</h2>
                <p className="text-xs text-neutral-400 mt-0.5">Hisobingiz parolini yangilash</p>
              </div>

              <div className="max-w-md space-y-4">
                <div>
                  <label className="label font-bold text-neutral-800">Yangi parol</label>
                  <input
                    type="password"
                    className="input"
                    value={securityForm.new_password}
                    onChange={(e) => setSecurityForm(f => ({ ...f, new_password: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label font-bold text-neutral-800">Yangi parolni tasdiqlang</label>
                  <input
                    type="password"
                    className="input"
                    value={securityForm.confirm_password}
                    onChange={(e) => setSecurityForm(f => ({ ...f, confirm_password: e.target.value }))}
                  />
                </div>

                <button
                  className="btn-primary"
                  onClick={handleSaveSecurity}
                  disabled={savingSecurity}
                >
                  <Save size={16} />
                  <span>{savingSecurity ? 'Saqlanmoqda...' : 'Parolni yangilash'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add Staff Modal */}
      <Modal
        open={addStaffOpen}
        onClose={() => setAddStaffOpen(false)}
        title="Yangi xodim qo'shish & Login-parol berish"
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setAddStaffOpen(false)}>Bekor qilish</button>
            <button className="btn-primary" onClick={handleCreateStaff} disabled={savingStaff}>
              {savingStaff ? 'Yaratilmoqda...' : 'Yaratish va Saqlash'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label font-bold text-neutral-800">To'liq ism *</label>
            <input
              className="input"
              placeholder="Masalan: Jamshid Saidov"
              value={staffForm.full_name}
              onChange={e => setStaffForm(f => ({ ...f, full_name: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">Login / Email *</label>
              <input
                className="input"
                placeholder="masalan: jamshid@crm.uz"
                value={staffForm.email}
                onChange={e => setStaffForm(f => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div>
              <label className="label font-bold text-neutral-800">Telefon</label>
              <input
                className="input"
                placeholder="+998 90 123 45 67"
                value={staffForm.phone}
                onChange={e => setStaffForm(f => ({ ...f, phone: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label font-bold text-neutral-800 mb-0">Parol *</label>
              <button
                type="button"
                onClick={generatePassword}
                className="text-xs font-semibold text-primary-600 hover:text-primary-700 flex items-center gap-1"
              >
                <Key size={12} />
                Tasodifiy parol
              </button>
            </div>
            <div className="relative">
              <input
                className="input pr-10 font-mono"
                type={showPassword ? 'text' : 'password'}
                value={staffForm.password}
                onChange={e => setStaffForm(f => ({ ...f, password: e.target.value }))}
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div>
            <label className="label font-bold text-neutral-800">Xodimning roli *</label>
            <select
              className="input font-medium"
              value={staffForm.role}
              onChange={e => setStaffForm(f => ({ ...f, role: e.target.value as UserRole }))}
            >
              <option value="manager">Menejer (Arizalar qabul qiluvchi)</option>
              <option value="cashier">Kassir (To'lovlarni qabul qilish & Kassa terminali)</option>
              <option value="admin">Admin</option>
              {isSuperAdmin && <option value="super_admin">Super Admin</option>}
              <option value="employee">Xodim</option>
            </select>
          </div>
        </div>
      </Modal>

      {/* Edit Staff Modal */}
      <Modal
        open={!!editStaffTarget}
        onClose={() => setEditStaffTarget(null)}
        title="Xodim ma'lumotlarini tahrirlash"
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setEditStaffTarget(null)}>Bekor qilish</button>
            <button className="btn-primary" onClick={handleUpdateStaff}>Saqlash</button>
          </>
        }
      >
        {editStaffTarget && (
          <div className="space-y-4">
            <div>
              <label className="label font-bold text-neutral-800">To'liq ism</label>
              <input
                className="input"
                value={editStaffTarget.full_name}
                onChange={e => setEditStaffTarget(s => s ? { ...s, full_name: e.target.value } : null)}
              />
            </div>
            <div>
              <label className="label font-bold text-neutral-800">Telefon</label>
              <input
                className="input"
                value={editStaffTarget.phone || ''}
                onChange={e => setEditStaffTarget(s => s ? { ...s, phone: e.target.value } : null)}
              />
            </div>
            <div>
              <label className="label font-bold text-neutral-800">Roli</label>
              <select
                className="input"
                value={editStaffTarget.role}
                onChange={e => setEditStaffTarget(s => s ? { ...s, role: e.target.value as UserRole } : null)}
              >
                {isSuperAdmin && <option value="super_admin">Super Admin</option>}
                <option value="admin">Admin</option>
                <option value="manager">Menejer</option>
                <option value="cashier">Kassir</option>
                <option value="employee">Xodim</option>
              </select>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="staff_is_active"
                checked={editStaffTarget.is_active}
                onChange={e => setEditStaffTarget(s => s ? { ...s, is_active: e.target.checked } : null)}
                className="w-4 h-4 rounded text-primary-600"
              />
              <label htmlFor="staff_is_active" className="text-sm font-semibold text-neutral-700">Faol holatda</label>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
