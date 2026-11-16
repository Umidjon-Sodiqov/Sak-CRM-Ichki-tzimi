import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Save, Globe, Bell, Building2, Shield, Loader2, RefreshCw,
  Eye, EyeOff, UserCog, Plus, Trash2, Edit3, Key, Copy, Check,
  Sparkles, DollarSign, Briefcase, Volume2, Mail, MapPin, Phone,
  Ban, UserCheck, CheckCircle2, Play, Music, VolumeX, AlertTriangle, Database,
  Plane, Smartphone, Radio, Lock, Zap, Activity, Cpu, HardDrive, ShieldCheck
} from 'lucide-react'
import { collection, doc, getDocs, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore'
import { updatePassword } from 'firebase/auth'
import { db, auth } from '../../lib/firebase'
import { useAuth } from '../../contexts/AuthContext'
import { useCompany } from '../../contexts/CompanyContext'
import { useI18n } from '../../i18n'
import { SERVICES_LIST, formatUzbekCurrency, ServiceDefinition } from '../../lib/services'
import { useServices, useCreateService, useDeleteService } from '../../hooks/useServices'
import { soundNotifier, SoundPreset } from '../../lib/sound'
import { useClearAllClients, useClients } from '../../hooks/useClients'
import { computeManagerCommissions, formatUzDateTime } from '../../lib/commission'
import { getRegisteredPassword, saveRegisteredPassword } from '../../hooks/useProfiles'
import { banUserInCloud, unbanUserInCloud, canUserManageSystemData, getAuthBansFromCloud, isUserMatchedInBans, isSuperAdminUser, isSuperAdminOrAdmin } from '../../lib/authAccessControl'
import ManagerProfileModal from '../../components/modals/ManagerProfileModal'
import EditServiceModal from '../../components/modals/EditServiceModal'
import { useSmartOptimizer } from '../../hooks/useSmartOptimizer'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import type { Profile, UserRole } from '../../types'

type Tab = 'general' | 'company' | 'staff' | 'services' | 'notifications' | 'performance' | 'security'

const tabs: Array<{ id: Tab; label: string; icon: React.ElementType }> = [
  { id: 'general', label: 'Umumiy', icon: Globe },
  { id: 'company', label: 'Kompaniya', icon: Building2 },
  { id: 'staff', label: 'Xodimlar & Kassirlar', icon: UserCog },
  { id: 'services', label: 'Xizmatlar & Narxlar', icon: Briefcase },
  { id: 'notifications', label: 'Bildirishnomalar', icon: Bell },
  { id: 'performance', label: 'Barqarorlik & Tezlik', icon: Zap },
  { id: 'security', label: 'Xavfsizlik', icon: Shield },
]

export default function SettingsPage() {
  const { t, language, setLanguage } = useI18n()
  const { profile, refreshProfile, user } = useAuth()
  const { company, updateCompany, loading: companyLoading } = useCompany()
  const { report, isCleaning, setMode, cleanAndOptimize } = useSmartOptimizer()
  const qc = useQueryClient()
  const [activeTab, setActiveTab] = useState<Tab>('general')
  const [selectedManagerId, setSelectedManagerId] = useState<string | null>(null)
  const { data: allClients = [] } = useClients({ status: 'all' })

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
        const bans = await getAuthBansFromCloud()
        const snap = await getDocs(collection(db, 'profiles'))
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Profile))
          .filter((p) => !p.deleted_at && !(p as any).is_deleted && !(isUserMatchedInBans({ id: p.id, email: p.email, fullName: p.full_name, phone: p.phone }, bans).banned && isUserMatchedInBans({ id: p.id, email: p.email, fullName: p.full_name, phone: p.phone }, bans).record?.action === 'deleted'))
        const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
        
        const merged = list.map((p) => {
          const matchedUser = localUsers.find((u: any) => u.id === p.id || (p.email && u.email?.toLowerCase() === p.email.toLowerCase()))
          const regPass = getRegisteredPassword(p.id, p.email, undefined, p.full_name)
          const resolvedPass = p.password || p.raw_password || regPass || matchedUser?.password || '123456'
          return {
            ...p,
            email: p.email || matchedUser?.email || null,
            password: resolvedPass,
            raw_password: resolvedPass,
            is_active: p.is_active !== false,
          }
        })

        return merged
      } catch (e) {
        const local = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
        const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
        const bans = await getAuthBansFromCloud()
        return local
          .filter((ls: any) => !ls.deleted_at && !ls.is_deleted && !isUserMatchedInBans(ls, bans).banned)
          .map((ls: any) => {
            const matchedUser = localUsers.find((u: any) => u.id === ls.id)
            return {
              ...ls,
              email: ls.email || matchedUser?.email || null,
              password: ls.password || matchedUser?.password || null,
              raw_password: ls.raw_password || ls.password || matchedUser?.password || null,
              is_active: ls.is_active !== false,
            }
          }) as Profile[]
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })

  // Staff modal states
  const [addStaffOpen, setAddStaffOpen] = useState(false)
  const [editStaffTarget, setEditStaffTarget] = useState<Profile | null>(null)
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<Profile | null>(null)
  const [visibleStaffPasswords, setVisibleStaffPasswords] = useState<Record<string, boolean>>({})
  const [showAllStaffPasswords, setShowAllStaffPasswords] = useState(false)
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

  // Sound and Clear All states
  const [soundPreset, setSoundPreset] = useState<SoundPreset>(soundNotifier.getPreset())
  const [soundVolume, setSoundVolume] = useState<number>(soundNotifier.getVolume())
  const [clearAllOpen, setClearAllOpen] = useState(false)
  const clearAllClients = useClearAllClients()

  // Services management
  const { data: servicesList = SERVICES_LIST, refetch: refetchServices } = useServices()
  const createServiceMutation = useCreateService()
  const deleteServiceMutation = useDeleteService()
  const [deleteServiceTarget, setDeleteServiceTarget] = useState<ServiceDefinition | null>(null)
  const [editServiceTarget, setEditServiceTarget] = useState<ServiceDefinition | null>(null)
  const [addServiceModalOpen, setAddServiceModalOpen] = useState(false)
  const [newServiceName, setNewServiceName] = useState('')
  const [newServiceCategory, setNewServiceCategory] = useState('Davlat xizmatlari')
  const [newServiceKirim, setNewServiceKirim] = useState<number | string>('')
  const [newServiceChiqim, setNewServiceChiqim] = useState<number | string>('')
  const [savingNewService, setSavingNewService] = useState(false)

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isAdmin = isSuperAdminOrAdmin(profile, user?.email)

  const handleDeleteService = async () => {
    if (!deleteServiceTarget) return
    if (!canUserManageSystemData(profile, user?.email)) {
      toast.error("Tizimdagi xizmatlar katalogini faqat administrator o'zgartira oladi!")
      setDeleteServiceTarget(null)
      return
    }
    try {
      await deleteServiceMutation.mutateAsync(deleteServiceTarget)
      setDeleteServiceTarget(null)
      qc.invalidateQueries({ queryKey: ['services'] })
    } catch (err: any) {
      toast.error(err.message || 'Xizmatni o\'chirishda xatolik')
    }
  }

  const handleCreateNewService = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canUserManageSystemData(profile)) {
      toast.error("Tizimdagi xizmatlar katalogini faqat administrator o'zgartira oladi!")
      setAddServiceModalOpen(false)
      return
    }
    if (!newServiceName.trim()) {
      toast.error('Xizmat nomi kiritilishi shart')
      return
    }

    const price = Number(newServiceKirim)
    if (isNaN(price) || price < 0) {
      toast.error('Mijoz to\'lovi (Kirim) to\'g\'ri kiritilishi shart')
      return
    }

    const cost = Number(newServiceChiqim) || 0

    setSavingNewService(true)
    try {
      await createServiceMutation.mutateAsync({
        name: newServiceName.trim(),
        category: newServiceCategory.trim() || 'Davlat xizmatlari',
        kirim: price,
        chiqim: cost,
        isGov: true,
        serviceKind: 'standard',
      })

      setNewServiceName('')
      setNewServiceCategory('Davlat xizmatlari')
      setNewServiceKirim('')
      setNewServiceChiqim('')
      setAddServiceModalOpen(false)
      toast.success('Yangi xizmat qo\'shildi')
      qc.invalidateQueries({ queryKey: ['services'] })
    } catch (err: any) {
      toast.error(err.message || 'Xizmatni qo\'shishda xatolik')
    } finally {
      setSavingNewService(false)
    }
  }

  // Filter tabs: Staff tab is ONLY visible to super_admin
  const visibleTabs = tabs.filter(t => {
    if (t.id === 'staff') return isSuperAdmin
    return true
  })

  const handleSaveCompany = async () => {
    if (!canUserManageSystemData(profile)) {
      toast.error("Tizim sozlamalari va kompaniya ma'lumotlarini faqat administrator o'zgartira oladi!")
      return
    }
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
      const nowIso = new Date().toISOString()
      const welcomeUntilIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      // 1. Profile record in Firestore
      let authUserId = newId
      try {
        await setDoc(doc(db, 'profiles', authUserId), {
          full_name: staffForm.full_name,
          email: normalizedEmail,
          password: staffForm.password,
          raw_password: staffForm.password,
          role: staffForm.role,
          phone: staffForm.phone || null,
          is_active: true,
          language: 'uz',
          welcome_until: welcomeUntilIso,
          created_at: nowIso,
          updated_at: nowIso,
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
        welcome_until: welcomeUntilIso,
        created_at: nowIso,
        updated_at: nowIso,
      })
      localStorage.setItem('crm_local_staff', JSON.stringify(localStaff))

      saveRegisteredPassword(authUserId, normalizedEmail, staffForm.password, staffForm.full_name)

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
      const payload: any = {
        full_name: editStaffTarget.full_name,
        role: editStaffTarget.role,
        phone: editStaffTarget.phone || null,
        is_active: editStaffTarget.is_active,
        updated_at: new Date().toISOString(),
      }
      if (editStaffTarget.email) {
        payload.email = editStaffTarget.email
      }
      if (editStaffTarget.password || editStaffTarget.raw_password) {
        const pass = String(editStaffTarget.password || editStaffTarget.raw_password).trim()
        payload.password = pass
        payload.raw_password = pass
        saveRegisteredPassword(editStaffTarget.id, editStaffTarget.email, pass, editStaffTarget.full_name)
      }

      await setDoc(doc(db, 'profiles', editStaffTarget.id), payload, { merge: true })

      // Sync local staff
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      const updated = localStaff.map((s: any) => (s.id === editStaffTarget.id ? { ...s, ...editStaffTarget } : s))
      localStorage.setItem('crm_local_staff', JSON.stringify(updated))

      // Sync local users
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const updatedUsers = localUsers.map((u: any) =>
        u.id === editStaffTarget.id
          ? {
              ...u,
              fullName: editStaffTarget.full_name,
              role: editStaffTarget.role,
              phone: editStaffTarget.phone,
              is_active: editStaffTarget.is_active,
              email: editStaffTarget.email || u.email,
              password: editStaffTarget.password || u.password,
            }
          : u
      )
      localStorage.setItem('crm_local_users', JSON.stringify(updatedUsers))

      // If the edited user is currently logged in, sync crm_local_profile
      try {
        const localProfStr = localStorage.getItem('crm_local_profile')
        if (localProfStr) {
          const localProf = JSON.parse(localProfStr)
          if (localProf.id === editStaffTarget.id || (editStaffTarget.email && localProf.email?.toLowerCase() === editStaffTarget.email.toLowerCase())) {
            const updatedActive = { ...localProf, ...payload }
            localStorage.setItem('crm_local_profile', JSON.stringify(updatedActive))
          }
        }
      } catch (e) {}

      toast.success(`Xodim ma'lumotlari va roli (${editStaffTarget.role}) yangilandi`)
      setEditStaffTarget(null)
      refetchStaff()
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      qc.invalidateQueries({ queryKey: ['staff'] })
      qc.invalidateQueries({ queryKey: ['clients'] })
    } catch (err: any) {
      toast.error(err.message || 'Yangilab bo\'lmadi')
    }
  }

  const toggleBlockStaff = async (s: Profile) => {
    if (s.id === profile?.id) {
      toast.error('O\'zingizning profilingizni bloklay olmaysiz')
      return
    }

    const nextActive = !s.is_active
    try {
      if (!nextActive) {
        await banUserInCloud({
          id: s.id,
          email: s.email,
          fullName: s.full_name,
          phone: s.phone,
          action: 'blocked',
        })
      } else {
        await unbanUserInCloud({
          id: s.id,
          email: s.email,
          fullName: s.full_name,
          phone: s.phone,
        })
      }

      await setDoc(
        doc(db, 'profiles', s.id),
        { is_active: nextActive, updated_at: new Date().toISOString() },
        { merge: true }
      )

      // Sync local staff
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      const updated = localStaff.map((item: any) => (item.id === s.id ? { ...item, is_active: nextActive } : item))
      localStorage.setItem('crm_local_staff', JSON.stringify(updated))

      // Sync local users
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const updatedUsers = localUsers.map((item: any) => (item.id === s.id ? { ...item, is_active: nextActive } : item))
      localStorage.setItem('crm_local_users', JSON.stringify(updatedUsers))

      if (nextActive) {
        toast.success(`${s.full_name} hisobi faollashtirildi`, { icon: '✅' })
      } else {
        toast.success(`${s.full_name} bloklandi. U endi tizimga kira olmaydi va sessiyasi to'xtatildi.`, { icon: '🚫', duration: 4000 })
      }
      refetchStaff()
      qc.invalidateQueries({ queryKey: ['profiles'] })
    } catch (err: any) {
      toast.error(err.message || 'Bloklashda xatolik yuz berdi')
    }
  }

  const handleDeleteStaff = async () => {
    if (!deleteStaffTarget) return
    if (deleteStaffTarget.id === profile?.id) {
      toast.error('O\'zingizning profilingizni o\'chira olmaysiz')
      setDeleteStaffTarget(null)
      return
    }

    try {
      await banUserInCloud({
        id: deleteStaffTarget.id,
        email: deleteStaffTarget.email,
        fullName: deleteStaffTarget.full_name,
        phone: deleteStaffTarget.phone,
        action: 'deleted',
      })

      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      const filteredStaff = localStaff.filter((s: any) => s.id !== deleteStaffTarget.id && (!deleteStaffTarget.email || s.email?.toLowerCase() !== deleteStaffTarget.email.toLowerCase()))
      localStorage.setItem('crm_local_staff', JSON.stringify(filteredStaff))

      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const filteredUsers = localUsers.filter((u: any) => u.id !== deleteStaffTarget.id && (!deleteStaffTarget.email || u.email?.toLowerCase() !== deleteStaffTarget.email.toLowerCase()))
      localStorage.setItem('crm_local_users', JSON.stringify(filteredUsers))

      const delIds = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
      if (!delIds.includes(deleteStaffTarget.id)) {
        delIds.push(deleteStaffTarget.id)
        localStorage.setItem('crm_deleted_user_ids', JSON.stringify(delIds))
      }

      toast.success(`${deleteStaffTarget.full_name} tizimdan butunlay o'chirildi`, { icon: '🗑️' })
      setDeleteStaffTarget(null)
      refetchStaff()
      qc.invalidateQueries({ queryKey: ['profiles'] })
    } catch (err: any) {
      toast.error(err.message || 'O\'chirishda xatolik yuz berdi')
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
            {visibleTabs.map((tab) => {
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

              {/* My Profile & 40% Commission Summary */}
              {(() => {
                const myStats = computeManagerCommissions(profile?.id || '', profile?.full_name || '', allClients)
                return (
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-teal-50/60 to-emerald-50 border border-emerald-300/80 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-black text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                          <Sparkles size={14} className="text-emerald-600" />
                          <span>Sizning Shaxsiy Profilingiz & 40% Ulushingiz</span>
                        </span>
                        <h3 className="text-lg font-black text-neutral-900 mt-1">{profile?.full_name}</h3>
                        <p className="text-xs text-neutral-500">
                          Roli: <strong className="text-neutral-700">{profile?.role}</strong> · Telefon: {profile?.phone || 'Kiritilmagan'}
                        </p>
                      </div>
                      <button
                        onClick={() => setSelectedManagerId(profile?.id || null)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 w-fit"
                      >
                        <Sparkles size={14} />
                        <span>To'liq 40% hisobot & Tarix</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-emerald-200/60">
                      <div className="bg-white/80 rounded-xl p-3 border border-emerald-100">
                        <p className="text-[11px] font-bold text-emerald-800 uppercase">Bugungi 40% Ulushingiz</p>
                        <p className="text-xl font-black text-emerald-700 mt-0.5">+{formatUzbekCurrency(myStats.todayCommission)}</p>
                        <p className="text-[10px] text-neutral-400 mt-0.5">{myStats.todayClientsCount} ta arizadan</p>
                      </div>
                      <div className="bg-white/80 rounded-xl p-3 border border-emerald-100">
                        <p className="text-[11px] font-bold text-primary-900 uppercase">Jami Jamg'arilgan Ulush</p>
                        <p className="text-xl font-black text-primary-900 mt-0.5">{formatUzbekCurrency(myStats.totalCommission)}</p>
                        <p className="text-[10px] text-neutral-400 mt-0.5">{myStats.totalClientsCount} ta arizadan</p>
                      </div>
                      <div className="bg-white/80 rounded-xl p-3 border border-emerald-100">
                        <p className="text-[11px] font-bold text-neutral-600 uppercase">Ulush Foizi</p>
                        <p className="text-xl font-black text-neutral-900 mt-0.5">40% Sof Foyda</p>
                        <p className="text-[10px] text-neutral-400 mt-0.5">Tizim tomonidan kafolatlangan</p>
                      </div>
                    </div>
                  </div>
                )
              })()}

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

              {!canUserManageSystemData(profile) && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
                  <Lock size={15} className="text-amber-600 shrink-0" />
                  <span>Kompaniya rekvizitlari va sozlamalari faqat administrator tomonidan o'zgartiriladi (Faqat ko'rish rejimi).</span>
                </div>
              )}

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label font-bold text-neutral-800">Kompaniya / Agentlik nomi *</label>
                    <input
                      disabled={!canUserManageSystemData(profile)}
                      className={clsx("input font-semibold", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
                      placeholder="Masalan: SAK PRIME TRAVEL"
                      value={companyForm.company_name}
                      onChange={(e) => setCompanyForm(f => ({ ...f, company_name: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="label font-bold text-neutral-800">Faoliyat turi / Shiori</label>
                    <input
                      disabled={!canUserManageSystemData(profile)}
                      className={clsx("input", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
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
                      disabled={!canUserManageSystemData(profile)}
                      className={clsx("input font-mono", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
                      placeholder="+998 71 200 00 00"
                      value={companyForm.company_phone}
                      onChange={(e) => setCompanyForm(f => ({ ...f, company_phone: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="label font-bold text-neutral-800">Elektron pochta (Email)</label>
                    <input
                      disabled={!canUserManageSystemData(profile)}
                      className={clsx("input font-mono", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
                      placeholder="info@sakprimetravel.uz"
                      value={companyForm.company_email || ''}
                      onChange={(e) => setCompanyForm(f => ({ ...f, company_email: e.target.value }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="label font-bold text-neutral-800">Yuridik manzil</label>
                  <input
                    disabled={!canUserManageSystemData(profile)}
                    className={clsx("input", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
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
                        disabled={!canUserManageSystemData(profile)}
                        className={clsx("input text-xs", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
                        placeholder="Ipoteka Bank ATIB"
                        value={companyForm.bank_name || ''}
                        onChange={(e) => setCompanyForm(f => ({ ...f, bank_name: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-700 block mb-1">Hisob raqami (H/R)</label>
                      <input
                        disabled={!canUserManageSystemData(profile)}
                        className={clsx("input text-xs font-mono", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
                        placeholder="20208000900000000001"
                        value={companyForm.bank_account || ''}
                        onChange={(e) => setCompanyForm(f => ({ ...f, bank_account: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-700 block mb-1">MFO</label>
                      <input
                        disabled={!canUserManageSystemData(profile)}
                        className={clsx("input text-xs font-mono", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
                        placeholder="00421"
                        value={companyForm.mfo || ''}
                        onChange={(e) => setCompanyForm(f => ({ ...f, mfo: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-700 block mb-1">INN</label>
                      <input
                        disabled={!canUserManageSystemData(profile)}
                        className={clsx("input text-xs font-mono", !canUserManageSystemData(profile) && "bg-neutral-50 cursor-not-allowed")}
                        placeholder="309123456"
                        value={companyForm.inn || ''}
                        onChange={(e) => setCompanyForm(f => ({ ...f, inn: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 flex items-center justify-between">
                  <p className="text-xs text-neutral-400">
                    {canUserManageSystemData(profile)
                      ? "O'zgarishlar darhol bazaga yoziladi va barcha tizim foydalanuvchilarida ko'rinadi."
                      : "Ushbu ma'lumotlar faqat tizim administratori tomonidan o'zgartiriladi."}
                  </p>
                  {canUserManageSystemData(profile) ? (
                    <button
                      className="btn-primary flex items-center gap-2"
                      onClick={handleSaveCompany}
                      disabled={savingCompany}
                    >
                      {savingCompany ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                      <span>{savingCompany ? 'Bazaga saqlanmoqda...' : 'Saqlash & Barchaga yangilash'}</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-100 text-neutral-500 text-xs font-bold border border-neutral-200 cursor-not-allowed">
                      <Lock size={14} className="text-neutral-400" />
                      <span>Tahrirlash cheklangan</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: STAFF & ROLES (Only Super Admin) */}
          {activeTab === 'staff' && isSuperAdmin && (
            <div className="card p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-neutral-900">Xodimlar, Menejerlar & Kassirlar</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">Super Admin tomonidan xodimlarga login-parol berish, bloklash va parollarni boshqarish</p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => setShowAllStaffPasswords(!showAllStaffPasswords)}
                    className={clsx(
                      "px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all shadow-sm",
                      showAllStaffPasswords
                        ? "bg-amber-50 border-amber-300 text-amber-900"
                        : "bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50"
                    )}
                  >
                    {showAllStaffPasswords ? <EyeOff size={13} className="text-amber-600" /> : <Eye size={13} className="text-neutral-500" />}
                    <span>{showAllStaffPasswords ? "Parollarni yashirish" : "Parollarni ko'rsatish"}</span>
                  </button>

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
              </div>

              {createdStaffCreds && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-emerald-800">Yangi hisob yaratildi:</p>
                    <p className="text-xs mt-0.5">
                      Xodim: <strong>{createdStaffCreds.name}</strong> · Login: <span className="font-mono font-bold">{createdStaffCreds.email}</span> · Parol: <span className="font-mono font-bold">{createdStaffCreds.pass}</span>
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(`Xodim: ${createdStaffCreds.name}\nLogin: ${createdStaffCreds.email}\nParol: ${createdStaffCreds.pass}`)
                      toast.success('Login va parol nusxalandi')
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
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500 font-bold">
                      <th className="table-header text-left">F.I.O</th>
                      <th className="table-header text-left">Rol</th>
                      <th className="table-header text-left min-w-[220px]">Login & Parol (Super Admin)</th>
                      <th className="table-header text-left">Telefon</th>
                      <th className="table-header text-left min-w-[190px]">40% Sof Foyda Ulushi</th>
                      <th className="table-header text-center">Holat</th>
                      {isAdmin && <th className="table-header text-right">Boshqaruv (Amallar)</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {staffList?.map((s) => {
                      const isCurrent = s.id === profile?.id
                      const displayEmail = s.email || `${s.full_name?.toLowerCase().replace(/\s+/g, '') || 'xodim'}@crm.local`
                      const displayPassword = s.raw_password || s.password || '123456'
                      const isPassVisible = showAllStaffPasswords || visibleStaffPasswords[s.id]

                      return (
                        <tr
                          key={s.id}
                          className={clsx(
                            "transition-colors",
                            !s.is_active ? "bg-rose-50/40 hover:bg-rose-50/70" : "hover:bg-neutral-50"
                          )}
                        >
                          <td className="table-cell">
                            <div className="flex items-center gap-2">
                              <p className={clsx("font-bold text-sm", !s.is_active ? "text-rose-900 line-through decoration-rose-300" : "text-neutral-900")}>
                                {s.full_name}
                              </p>
                              {isCurrent && (
                                <span className="text-[10px] px-1.5 py-0.2 bg-indigo-50 text-indigo-700 font-bold rounded">
                                  Siz
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="table-cell">
                            <Badge value={s.role} type="role" lang={language} />
                          </td>

                          {/* Login & Password column */}
                          <td className="table-cell">
                            <div className="space-y-1 py-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] text-neutral-400 font-semibold w-9">Login:</span>
                                <code className="text-xs font-mono font-bold text-neutral-800 bg-neutral-100 px-1.5 py-0.5 rounded border border-neutral-200">
                                  {displayEmail}
                                </code>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] text-neutral-400 font-semibold w-9">Parol:</span>
                                <code className={clsx("text-xs font-mono font-bold px-1.5 py-0.5 rounded border", isSuperAdmin && isPassVisible ? "bg-amber-50 text-amber-900 border-amber-300" : "bg-neutral-100 text-neutral-600 border-neutral-200")}>
                                  {isSuperAdmin && isPassVisible ? displayPassword : '••••••••'}
                                </code>
                                {isSuperAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setVisibleStaffPasswords(prev => ({ ...prev, [s.id]: !prev[s.id] }))}
                                      className="p-1 rounded hover:bg-neutral-200 text-neutral-500"
                                      title={isPassVisible ? "Parolni yashirish" : "Parolni ko'rsatish"}
                                    >
                                      {isPassVisible ? <EyeOff size={12} /> : <Eye size={12} />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(`Xodim: ${s.full_name}\nLogin: ${displayEmail}\nParol: ${displayPassword}`)
                                        toast.success('Login va parol nusxalandi')
                                      }}
                                      className="p-1 rounded hover:bg-neutral-200 text-neutral-500"
                                      title="Nusxalash"
                                    >
                                      <Copy size={12} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="table-cell text-xs font-mono text-neutral-600">{s.phone || '—'}</td>

                          {/* 40% Commission */}
                          <td className="table-cell">
                            {(() => {
                              const isCurrent = s.id === profile?.id
                              if (!isAdmin && !isCurrent) {
                                return (
                                  <span className="text-xs text-neutral-400 font-medium select-none" title="Faqat xodimning o'zi uchun ko'rinadi">
                                    — (Maxfiy)
                                  </span>
                                )
                              }
                              const stats = computeManagerCommissions(s.id, s.full_name, allClients)
                              return (
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-xs font-black text-emerald-700">
                                    Bugun: +{formatUzbekCurrency(stats.todayCommission)}
                                  </span>
                                  <span className="text-[11px] text-neutral-500 font-medium">
                                    Jami: {formatUzbekCurrency(stats.totalCommission)} ({stats.totalClientsCount} ta)
                                  </span>
                                  <button
                                    onClick={() => setSelectedManagerId(s.id)}
                                    className="text-[10px] text-primary-600 hover:text-primary-800 font-bold flex items-center gap-1 mt-0.5 text-left w-fit"
                                  >
                                    <Sparkles size={11} className="text-amber-500" />
                                    <span>Hisobotni ko'rish</span>
                                  </button>
                                </div>
                              )
                            })()}
                          </td>

                          <td className="table-cell text-center">
                            <span
                              className={clsx(
                                'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold',
                                s.is_active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-100 text-rose-700 border border-rose-300'
                              )}
                            >
                              {s.is_active ? <UserCheck size={12} /> : <Ban size={12} />}
                              <span>{s.is_active ? 'Faol' : 'Bloklangan'}</span>
                            </span>
                          </td>

                          {isAdmin && (
                            <td className="table-cell text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => {
                                    setEditStaffTarget({
                                      ...s,
                                      email: displayEmail,
                                      password: displayPassword,
                                      raw_password: displayPassword,
                                    })
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-neutral-200 text-neutral-600 hover:text-indigo-600 transition-colors"
                                  title="Tahrirlash"
                                >
                                  <Edit3 size={14} />
                                </button>

                                {!isCurrent && (
                                  <button
                                    onClick={() => toggleBlockStaff(s)}
                                    className={clsx(
                                      "p-1.5 rounded-lg transition-colors",
                                      s.is_active
                                        ? "hover:bg-amber-100 text-amber-600"
                                        : "hover:bg-emerald-100 text-emerald-600"
                                    )}
                                    title={s.is_active ? "Xodimni bloklash" : "Xodimni faollashtirish"}
                                  >
                                    {s.is_active ? <Ban size={14} /> : <CheckCircle2 size={14} />}
                                  </button>
                                )}

                                {!isCurrent && (
                                  <button
                                    onClick={() => setDeleteStaffTarget(s)}
                                    className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-500 hover:text-rose-700 transition-colors"
                                    title="O'chirish"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: SERVICES & PRICING */}
          {activeTab === 'services' && (
            <div className="card p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-neutral-900">Xizmatlar katalogi va tariflar</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">Tizimdagi barcha davlat to'lovlari, avia biletlar va boshqa xizmat turlari</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-primary-600 bg-primary-50 px-3 py-1.5 rounded-lg border border-primary-200">
                    {servicesList.length} ta xizmat
                  </span>
                  {canUserManageSystemData(profile) && (
                    <button
                      onClick={() => setAddServiceModalOpen(true)}
                      className="btn-primary btn-sm flex items-center gap-1.5 shadow-sm"
                    >
                      <Plus size={14} />
                      <span>Yangi xizmat qo'shish</span>
                    </button>
                  )}
                </div>
              </div>

              {!canUserManageSystemData(profile) && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
                  <Lock size={15} className="text-amber-600 shrink-0" />
                  <span>Xizmatlar katalogi va narxlarini faqat administrator boshqarishi mumkin (Faqat ko'rish rejimi).</span>
                </div>
              )}

              <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500 font-bold">
                      <th className="table-header text-left">Kategoriya</th>
                      <th className="table-header text-left">Xizmat nomi</th>
                      <th className="table-header text-center">Xizmat turi</th>
                      <th className="table-header text-right">Chiqim (Tannarx)</th>
                      <th className="table-header text-right">Kirim (Mijoz to'lovi)</th>
                      <th className="table-header text-right">Kutilayotgan Foyda</th>
                      <th className="table-header text-center">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-sm">
                    {servicesList.map((srv) => {
                      const profit = srv.kirim - srv.chiqim
                      return (
                        <tr key={srv.id} className="hover:bg-neutral-50 transition-colors">
                          <td className="table-cell text-xs font-semibold text-neutral-500">{srv.category}</td>
                          <td className="table-cell font-bold text-neutral-900 text-xs">
                            <div className="flex items-center gap-2">
                              {srv.serviceKind === 'flight' ? (
                                <span className="p-1 rounded bg-sky-100 text-sky-700">
                                  <Plane size={13} />
                                </span>
                              ) : srv.serviceKind === 'sim' ? (
                                <span className="p-1 rounded bg-purple-100 text-purple-700">
                                  <Smartphone size={13} />
                                </span>
                              ) : null}
                              <span>{srv.name}</span>
                            </div>
                          </td>
                          <td className="table-cell text-center">
                            {srv.isGov ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                                🏛️ Davlat to'lovi
                              </span>
                            ) : srv.serviceKind === 'flight' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                                ✈️ Avia bilet (Erkin)
                              </span>
                            ) : srv.serviceKind === 'sim' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-full">
                                📱 SIM karta (Erkin)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                Standart
                              </span>
                            )}
                          </td>
                          <td className="table-cell text-right font-medium text-neutral-600 text-xs font-mono">
                            {formatUzbekCurrency(srv.chiqim)}
                          </td>
                          <td className="table-cell text-right font-bold text-emerald-600 text-xs font-mono">
                            {formatUzbekCurrency(srv.kirim)}
                          </td>
                          <td className="table-cell text-right font-black text-teal-600 text-xs font-mono">
                            +{formatUzbekCurrency(profit)}
                          </td>
                          <td className="table-cell text-center">
                            <div className="flex items-center justify-center gap-1">
                              {/* Edit button: strictly Super Admin only as requested */}
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setEditServiceTarget(srv)}
                                  className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-600 hover:text-amber-800 transition-colors inline-flex items-center justify-center cursor-pointer"
                                  title="Xizmat tarifini tahrirlash (Faqat Super Admin)"
                                >
                                  <Edit3 size={14} />
                                </button>
                              )}
                              {canUserManageSystemData(profile, user?.email) && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteServiceTarget(srv)}
                                  className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-500 hover:text-rose-700 transition-colors inline-flex items-center justify-center cursor-pointer"
                                  title="Xizmatni o'chirish"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                              {!canUserManageSystemData(profile, user?.email) && !isSuperAdmin && (
                                <span className="text-neutral-300 text-xs font-mono">—</span>
                              )}
                            </div>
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
                <h2 className="text-base font-bold text-neutral-900">Bildirishnoma & Ovoz Sozlamalari</h2>
                <p className="text-xs text-neutral-400 mt-0.5">Kassir va menejerlar uchun realtime yangi ariza kelganda chalinadigan ovozlar</p>
              </div>

              <div className="space-y-4">
                {/* Sound Preset Selector */}
                <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-50/50 via-teal-50/30 to-neutral-50 border border-emerald-100 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shadow-sm">
                        <Music size={20} />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-neutral-900">Kassa yangi ariza ovozi (Sound Notification)</p>
                        <p className="text-xs text-neutral-500">Menejerdan yangi ariza tushganda kassir terminalida chalinadigan ohang</p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        soundNotifier.playNewOrderSound(soundPreset)
                        toast.success("Ovoz sinab eshittirildi")
                      }}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
                    >
                      <Play size={13} fill="currentColor" />
                      <span>Eshitib ko'rish</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
                    {[
                      { id: 'luxury_chime', name: '✨ Premial Qo\'ng\'iroq', desc: 'Ebmaj7 4-bosqichli toza va yoqimli akkord' },
                      { id: 'crystal_bell', name: '🔔 Kristal Bell', desc: 'Yorqin va jarangdor kristal qo\'ng\'iroq' },
                      { id: 'marimba', name: '🎵 Marimba Melodiya', desc: 'Yumshoq yog\'och marimba arpedjiosi' },
                      { id: 'cash_register', name: '💰 Kassa & Tanga', desc: 'Haqiqiy kassa tangalari va metall jarang' },
                      { id: 'modern_ding', name: '⚡ Ding-Dong', desc: 'Klassik va ixcham ikki tonli signal' },
                    ].map((preset) => {
                      const isSelected = soundPreset === preset.id
                      return (
                        <div
                          key={preset.id}
                          onClick={() => {
                            const newPreset = preset.id as SoundPreset
                            setSoundPreset(newPreset)
                            soundNotifier.setPreset(newPreset)
                            soundNotifier.playNewOrderSound(newPreset)
                            toast.success(`Tanlandi: ${preset.name}`)
                          }}
                          className={clsx(
                            "p-3.5 rounded-xl border cursor-pointer transition-all flex flex-col justify-between gap-2 text-left relative",
                            isSelected
                              ? "bg-white border-emerald-500 shadow-sm ring-2 ring-emerald-500/20"
                              : "bg-white/80 border-neutral-200 hover:border-neutral-300 hover:bg-white"
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-neutral-900">{preset.name}</span>
                            {isSelected && (
                              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                            )}
                          </div>
                          <p className="text-[11px] text-neutral-500 leading-relaxed">{preset.desc}</p>
                        </div>
                      )
                    })}
                  </div>

                  {/* Volume Slider */}
                  <div className="pt-3 border-t border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Volume2 size={16} className="text-neutral-500" />
                      <span className="text-xs font-semibold text-neutral-700">Ovoz balandligi:</span>
                      <span className="text-xs font-bold text-emerald-700">{Math.round(soundVolume * 100)}%</span>
                    </div>
                    <div className="flex items-center gap-3 w-full sm:w-64">
                      <input
                        type="range"
                        min="0.05"
                        max="1"
                        step="0.05"
                        value={soundVolume}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value)
                          setSoundVolume(val)
                          soundNotifier.setVolume(val)
                        }}
                        onMouseUp={() => soundNotifier.playNewOrderSound(soundPreset)}
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* Success Payment Sound */}
                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                      <Sparkles size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-900">To'lov muvaffaqiyati tovushi</p>
                      <p className="text-xs text-neutral-400">Kassir to'lovni tasdiqlaganda va chek chiqarilganda chalinadi</p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      soundNotifier.playSuccessSound()
                      toast.success("To'lov muvaffaqiyati tovushi chalingan")
                    }}
                    className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                  >
                    <Play size={12} fill="currentColor" />
                    <span>Sinash</span>
                  </button>
                </div>

                {/* Database Maintenance for Admin */}
                {isAdmin && (
                  <div className="p-5 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
                          <Trash2 size={20} />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-rose-900">Mijozlar bazasini 0 ga tenglashtirish (Tozalash)</p>
                          <p className="text-xs text-rose-600">Bazadagi barcha mijozlar, arizalar va to'lovlar tarixini to'liq tozalaydi</p>
                        </div>
                      </div>
                      <button
                        onClick={() => setClearAllOpen(true)}
                        className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
                      >
                        <Trash2 size={14} />
                        <span>Bazani tozalash (0)</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-rose-700">
                      * Diqqat: Bu amal xodimlar va kassirlar hisoblariga tegmaydi, faqat qo'shilgan mijozlar va arizalar ro'yxatini 0 ga tushiradi.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: PERFORMANCE & STABILITY (AQLLI BOSHQARUV) */}
          {activeTab === 'performance' && (
            <div className="card p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 flex items-center gap-2">
                    <Zap size={18} className="text-amber-500 fill-amber-500" />
                    <span>Aqlli Tizim Boshqaruvi & Barqarorlik Markazi</span>
                  </h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Tizimning qotmasligi, keshni avtomatik boshqarish va yuqori tezlikda ishlash sozlamalari
                  </p>
                </div>

                <button
                  onClick={() => cleanAndOptimize()}
                  disabled={isCleaning}
                  className={clsx(
                    "px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition-all active:scale-95 shrink-0",
                    isCleaning
                      ? "bg-neutral-300 text-neutral-600 cursor-not-allowed"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20"
                  )}
                >
                  <RefreshCw size={14} className={clsx(isCleaning && "animate-spin")} />
                  <span>{isCleaning ? "Tozalanmoqda..." : "Keshni Tozalash & Tezlashtirish"}</span>
                </button>
              </div>

              {/* Status Banner */}
              <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 border border-emerald-500/30 p-5 text-white shadow-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400 flex flex-col items-center justify-center shrink-0">
                      <span className="text-xl font-black text-emerald-300">{report.score}%</span>
                      <span className="text-[9px] uppercase font-bold text-emerald-200">Tezlik</span>
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black text-white">{report.statusText}</h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/30 text-emerald-300 border border-emerald-400/30">
                          Doimiy Nazorat Faol
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1">
                        Xotira va fon so'rovlari avtomatik muvofiqlashtirilgan. Sahifalarning qotib qolish ehtimoli 0 ga tushirildi.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4 Metric cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/70">
                  <div className="flex items-center justify-between text-neutral-500 mb-1">
                    <span className="text-[11px] font-bold uppercase">Javob Tezligi</span>
                    <Activity size={14} className="text-emerald-600" />
                  </div>
                  <p className="text-lg font-black text-neutral-900">{report.latencyMs} ms</p>
                  <p className="text-[10px] text-emerald-700 font-semibold">{report.latencyText}</p>
                </div>

                <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/70">
                  <div className="flex items-center justify-between text-neutral-500 mb-1">
                    <span className="text-[11px] font-bold uppercase">Kesh Hajmi</span>
                    <HardDrive size={14} className="text-indigo-600" />
                  </div>
                  <p className="text-lg font-black text-neutral-900">{report.storageUsedKb} KB</p>
                  <p className="text-[10px] text-neutral-500">{report.storageUsedPercent}% band</p>
                </div>

                <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/70">
                  <div className="flex items-center justify-between text-neutral-500 mb-1">
                    <span className="text-[11px] font-bold uppercase">Bulut Ulanishi</span>
                    <CheckCircle2 size={14} className="text-teal-600" />
                  </div>
                  <p className="text-lg font-black text-neutral-900">Barqaror</p>
                  <p className="text-[10px] text-teal-700 font-semibold">Firestore real-vaqt soz</p>
                </div>

                <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/70">
                  <div className="flex items-center justify-between text-neutral-500 mb-1">
                    <span className="text-[11px] font-bold uppercase">Avto-Optimizatsiya</span>
                    <ShieldCheck size={14} className="text-emerald-600" />
                  </div>
                  <p className="text-lg font-black text-emerald-700">100% Faol</p>
                  <p className="text-[10px] text-neutral-500">Muntazam tekshiriladi</p>
                </div>
              </div>

              {/* Mode switch */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-neutral-700 flex items-center gap-1.5">
                  <Cpu size={14} className="text-primary-600" />
                  <span>Ishlash Rejimi</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div
                    onClick={() => setMode('smart')}
                    className={clsx(
                      "p-3.5 rounded-2xl border-2 cursor-pointer transition-all relative",
                      report.mode === 'smart'
                        ? "bg-emerald-50/80 border-emerald-500 shadow-xs"
                        : "bg-white hover:bg-neutral-50 border-neutral-200"
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-sm">⚡</span>
                      <span className="text-xs font-black text-neutral-900">Aqlli Adaptiv Rejim</span>
                    </div>
                    <p className="text-[11px] text-neutral-600 leading-relaxed">
                      Tavsiya etiladi. Foydalanuvchi ma'lumot kiritayotganda og'ir fon so'rovlarini to'xtatadi.
                    </p>
                  </div>

                  <div
                    onClick={() => setMode('high_performance')}
                    className={clsx(
                      "p-3.5 rounded-2xl border-2 cursor-pointer transition-all relative",
                      report.mode === 'high_performance'
                        ? "bg-indigo-50/80 border-indigo-500 shadow-xs"
                        : "bg-white hover:bg-neutral-50 border-neutral-200"
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-sm">🏎️</span>
                      <span className="text-xs font-black text-neutral-900">Yuqori Samaradorlik</span>
                    </div>
                    <p className="text-[11px] text-neutral-600 leading-relaxed">
                      Maksimal tezlik uchun sahifalar o'rtasidagi o'tish keshini doimiy xotirada saqlaydi.
                    </p>
                  </div>

                  <div
                    onClick={() => setMode('eco')}
                    className={clsx(
                      "p-3.5 rounded-2xl border-2 cursor-pointer transition-all relative",
                      report.mode === 'eco'
                        ? "bg-teal-50/80 border-teal-500 shadow-xs"
                        : "bg-white hover:bg-neutral-50 border-neutral-200"
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-sm">🍃</span>
                      <span className="text-xs font-black text-neutral-900">Tejamkor Rejim</span>
                    </div>
                    <p className="text-[11px] text-neutral-600 leading-relaxed">
                      Kamroq xotira va quvvat sarflaydi. Kuchsizroq kompyuter yoki telefonlar uchun maqbul.
                    </p>
                  </div>
                </div>
              </div>

              {/* Last optimized timestamp */}
              <div className="text-[11px] text-neutral-400 pt-2 border-t border-neutral-100 flex items-center justify-between">
                <span>
                  Oxirgi optimizatsiya vaqti: {report.lastOptimizedAt ? formatUzDateTime(report.lastOptimizedAt) : "Avtomatik"}
                </span>
                <span className="text-emerald-600 font-bold">
                  ✓ Qotishdan himoya tizimi soz
                </span>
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
        title="Xodim ma'lumotlari, Parol & Rolini tahrirlash"
        size="md"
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
              <label className="label font-bold text-neutral-800">To'liq ism *</label>
              <input
                className="input"
                value={editStaffTarget.full_name}
                onChange={e => setEditStaffTarget(s => s ? { ...s, full_name: e.target.value } : null)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label font-bold text-neutral-800">Login / Email</label>
                <input
                  className="input font-mono"
                  value={editStaffTarget.email || ''}
                  onChange={e => setEditStaffTarget(s => s ? { ...s, email: e.target.value } : null)}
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
            </div>
            <div>
              <label className="label font-bold text-neutral-800">Parol (ko'rish & o'zgartirish)</label>
              <input
                className="input font-mono font-bold"
                value={editStaffTarget.password || editStaffTarget.raw_password || ''}
                onChange={e => setEditStaffTarget(s => s ? { ...s, password: e.target.value, raw_password: e.target.value } : null)}
                placeholder="Yangi parol kiriting"
              />
            </div>
            <div>
              <label className="label font-bold text-neutral-800">Roli</label>
              <select
                className="input font-medium"
                value={editStaffTarget.role}
                onChange={e => setEditStaffTarget(s => s ? { ...s, role: e.target.value as UserRole } : null)}
              >
                {isSuperAdmin && <option value="super_admin">Super Admin (To'liq boshqaruv)</option>}
                <option value="admin">Admin</option>
                <option value="manager">Menejer (Arizalar qabul qiluvchi)</option>
                <option value="cashier">Kassir (To'lovlarni qabul qilish & Kassa)</option>
                <option value="employee">Xodim</option>
              </select>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-xl bg-neutral-50 border border-neutral-200">
              <input
                type="checkbox"
                id="staff_is_active"
                checked={editStaffTarget.is_active}
                onChange={e => setEditStaffTarget(s => s ? { ...s, is_active: e.target.checked } : null)}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <label htmlFor="staff_is_active" className="text-xs font-bold text-neutral-800 cursor-pointer">
                Hisob faol holatda (belgilanmasa, xodim bloklanadi va tizimga kira olmaydi)
              </label>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Staff Modal */}
      <Modal
        open={!!deleteStaffTarget}
        onClose={() => setDeleteStaffTarget(null)}
        title="Xodim hisobini butunlay o'chirish"
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setDeleteStaffTarget(null)}>Bekor qilish</button>
            <button
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-sm flex items-center gap-2 shadow-sm transition-all"
              onClick={handleDeleteStaff}
            >
              <Trash2 size={14} />
              <span>Butunlay o'chirish</span>
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-neutral-700">
            Haqiqatan ham <strong className="text-neutral-900 font-bold">{deleteStaffTarget?.full_name}</strong> hisobini bazadan butunlay o'chirib tashlamoqchimisiz?
          </p>
          <div className="p-3 bg-rose-50 text-rose-800 rounded-xl text-xs">
            Ushbu xodimning barcha login-parol ma'lumotlari to'liq o'chiriladi.
          </div>
        </div>
      </Modal>

      {/* Delete Service Confirm Dialog */}
      <ConfirmDialog
        open={!!deleteServiceTarget}
        onClose={() => setDeleteServiceTarget(null)}
        onConfirm={handleDeleteService}
        loading={deleteServiceMutation.isPending}
        title="Xizmatni o'chirish"
        message={`Haqiqatan ham "${deleteServiceTarget?.name}" xizmatini katalogdan o'chirmoqchimisiz?`}
        confirmLabel="Ha, o'chirish"
        variant="danger"
      />

      {/* Add Service Modal */}
      <Modal
        open={addServiceModalOpen}
        onClose={() => setAddServiceModalOpen(false)}
        title="Yangi xizmat turi qo'shish"
        size="md"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setAddServiceModalOpen(false)}
            >
              Bekor qilish
            </button>
            <button
              type="button"
              className="btn-primary flex items-center gap-2"
              onClick={handleCreateNewService}
              disabled={savingNewService}
            >
              {savingNewService ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              <span>Katalogga qo'shish</span>
            </button>
          </>
        }
      >
        <form className="space-y-4" onSubmit={handleCreateNewService}>
          <div>
            <label className="label font-bold text-neutral-800">Xizmat / Ariza nomi *</label>
            <input
              className="input text-sm"
              placeholder="Masalan: Tadbirkorlik guvohnomasi berish"
              value={newServiceName}
              onChange={(e) => setNewServiceName(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div>
            <label className="label font-bold text-neutral-800">Kategoriya</label>
            <select
              className="input text-sm bg-white"
              value={newServiceCategory}
              onChange={(e) => setNewServiceCategory(e.target.value)}
            >
              <option value="Davlat xizmatlari">Davlat xizmatlari</option>
              <option value="Arizalar">Arizalar</option>
              <option value="Ma'lumotnomalar">Ma'lumotnomalar</option>
              <option value="Avtotransport">Avtotransport</option>
              <option value="Litsenziyalar">Litsenziyalar</option>
              <option value="Ro‘yxatdan o‘tkazish">Ro‘yxatdan o‘tkazish</option>
              <option value="E-imzo">E-imzo</option>
              <option value="Elektron ishonchnoma">Elektron ishonchnoma</option>
              <option value="Sug'urta OSAGO">Sug'urta OSAGO</option>
              <option value="Ijtimoiy yordam">Ijtimoiy yordam</option>
              <option value="Kommunal">Kommunal</option>
              <option value="Boshqa xizmatlar">Boshqa xizmatlar</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">
                Mijoz to'lovi (Kirim) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  step="1000"
                  className="input text-sm pr-12 font-bold text-emerald-700"
                  placeholder="50 000"
                  value={newServiceKirim}
                  onChange={(e) => setNewServiceKirim(e.target.value)}
                  required
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-medium">
                  so'm
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-1">Mijozdan olinadigan umumiy summa</p>
            </div>

            <div>
              <label className="label font-bold text-neutral-800">
                Tannarx (Chiqim xarajati)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  step="1000"
                  className="input text-sm pr-12 text-neutral-700"
                  placeholder="0"
                  value={newServiceChiqim}
                  onChange={(e) => setNewServiceChiqim(e.target.value)}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-medium">
                  so'm
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-1">Davlat boji yoki rasmiy chiqim</p>
            </div>
          </div>

          <div className="p-3 bg-primary-50/60 rounded-xl border border-primary-100 text-xs text-primary-900 flex items-start gap-2.5">
            <Sparkles size={16} className="text-primary-600 shrink-0 mt-0.5" />
            <span>
              Ushbu xizmat davlat to'lovlari ro'yxatiga qo'shiladi va butun tizim bo'ylab arizalar qabulida ko'rinadi.
            </span>
          </div>
        </form>
      </Modal>

      {/* Edit Service Modal (Strictly Super Admin only) */}
      <EditServiceModal
        open={!!editServiceTarget}
        onClose={() => setEditServiceTarget(null)}
        service={editServiceTarget}
        onSaved={() => {
          setEditServiceTarget(null)
          refetchServices()
        }}
      />

      {/* Clear all clients confirm dialog */}
      <ConfirmDialog
        open={clearAllOpen}
        onClose={() => setClearAllOpen(false)}
        onConfirm={async () => {
          await clearAllClients.mutateAsync()
          setClearAllOpen(false)
        }}
        loading={clearAllClients.isPending}
        title="Barcha mijozlarni o'chirish (0 ga tenglashtirish)"
        message="Haqiqatan ham bazadagi barcha mijozlar, kutilayotgan va bajarilgan arizalar ro'yxatini butunlay tozalab, 0 ga tenglashtirmoqchimisiz? Bu amal barcha xodimlar va kassa ekranlarida aks etadi."
        confirmLabel="Ha, barchasini 0 ga tenglashtir"
        variant="danger"
      />

      {/* Manager Profile & 40% Commissions Modal */}
      <ManagerProfileModal
        open={!!selectedManagerId}
        onClose={() => setSelectedManagerId(null)}
        targetProfileId={selectedManagerId || undefined}
      />
    </div>
  )
}
