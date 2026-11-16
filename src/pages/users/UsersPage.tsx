import { useState, useMemo } from 'react'
import {
  Plus, Edit2, Loader2, Shield, UserCheck, UserX, Key, Eye, EyeOff,
  Copy, Check, UserPlus, Sparkles, Phone, Mail, Lock, Trash2, Ban, ShieldAlert,
  AlertTriangle, Search, RefreshCw, CheckCircle2
} from 'lucide-react'
import {
  useProfiles,
  useUpdateProfile,
  useDeleteProfile,
  getRegisteredPassword,
  saveRegisteredPassword
} from '../../hooks/useProfiles'
import { banUserInCloud, unbanUserInCloud } from '../../lib/authAccessControl'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { TableSkeleton } from '../../components/ui/Skeleton'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { collection, doc, setDoc, addDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { useClients } from '../../hooks/useClients'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import ManagerProfileModal from '../../components/modals/ManagerProfileModal'
import NewEmployeeWelcome from '../../components/notifications/NewEmployeeWelcome'
import type { Profile, UserRole } from '../../types'
import clsx from 'clsx'

export default function UsersPage() {
  const { t, language } = useI18n()
  const { profile: currentProfile, user: currentUser } = useAuth()
  const { data: profiles, isLoading, error, refetch } = useProfiles()
  const { data: allClients = [] } = useClients({ status: 'all' })
  const updateProfile = useUpdateProfile()
  const deleteProfile = useDeleteProfile()

  const [searchQuery, setSearchQuery] = useState('')
  const [editTarget, setEditTarget] = useState<Profile | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null)
  const [selectedManagerId, setSelectedManagerId] = useState<string | null>(null)
  const [passwordModalTarget, setPasswordModalTarget] = useState<Profile | null>(null)
  const [newPasswordValue, setNewPasswordValue] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showAllPasswords, setShowAllPasswords] = useState(false)
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({})
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [createdCredentials, setCreatedCredentials] = useState<{ email: string; pass: string; name: string; role: string } | null>(null)
  const [previewWelcomeUser, setPreviewWelcomeUser] = useState<Partial<Profile> | null>(null)

  const [formData, setFormData] = useState<{
    role: UserRole
    is_active: boolean
    full_name: string
    phone: string
    email: string
    password?: string
  }>({
    role: 'employee',
    is_active: true,
    full_name: '',
    phone: '',
    email: '',
    password: '',
  })

  const [newUserData, setNewUserData] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    role: 'manager' as UserRole,
  })
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const userEmail = (currentUser?.email || currentProfile?.email || '').toLowerCase()
  const isSuperAdmin = currentProfile?.role === 'super_admin' || userEmail === 'umidjonsodiqov550@gmail.com'
  const isAdmin = isSuperAdmin || currentProfile?.role === 'admin'

  const filteredProfiles = useMemo(() => {
    if (!profiles) return []
    if (!searchQuery.trim()) return profiles
    const q = searchQuery.toLowerCase().trim()
    return profiles.filter(
      p =>
        p.full_name?.toLowerCase().includes(q) ||
        p.email?.toLowerCase().includes(q) ||
        p.phone?.toLowerCase().includes(q) ||
        p.role?.toLowerCase().includes(q)
    )
  }, [profiles, searchQuery])

  const stats = useMemo(() => {
    const total = profiles?.length || 0
    const active = profiles?.filter(p => p.is_active !== false).length || 0
    const blocked = total - active
    return { total, active, blocked }
  }, [profiles])

  const openEdit = (p: Profile) => {
    if (!isSuperAdmin) {
      toast.error("Faqat Super Admin xodim ma'lumotlarini o'zgartira oladi")
      return
    }
    const isSuperAdminEmail =
      p.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' || (p.role === 'super_admin' && !p.email)
    const displayEmail =
      p.email ||
      (isSuperAdminEmail
        ? 'umidjonsodiqov550@gmail.com'
        : `${p.full_name?.toLowerCase().replace(/\s+/g, '') || 'xodim'}@crm.local`)
    const userPass =
      getRegisteredPassword(p.id, p.email, displayEmail, p.full_name) ||
      p.raw_password ||
      p.password ||
      '123456'
    setEditTarget(p)
    setFormData({
      role: p.role,
      is_active: p.is_active !== false,
      full_name: p.full_name,
      phone: p.phone || '',
      email: displayEmail,
      password: userPass,
    })
  }

  const saveEdit = async () => {
    if (!editTarget) return
    if (!isSuperAdmin) {
      toast.error("Faqat Super Admin xodim ma'lumotlarini o'zgartira oladi")
      return
    }
    try {
      const isSuperAdminEmail =
        editTarget.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' || (editTarget.role === 'super_admin' && !editTarget.email)
      const cleanEmail =
        formData.email.trim().toLowerCase() ||
        editTarget.email ||
        (isSuperAdminEmail
          ? 'umidjonsodiqov550@gmail.com'
          : `${editTarget.full_name?.toLowerCase().replace(/\s+/g, '') || 'xodim'}@crm.local`)

      const cleanPass = formData.password?.trim()

      const payload: Partial<Profile> = {
        full_name: formData.full_name.trim(),
        role: formData.role,
        is_active: formData.is_active,
        phone: formData.phone.trim() || null,
        email: cleanEmail,
      }
      if (cleanPass) {
        payload.password = cleanPass
        payload.raw_password = cleanPass
        saveRegisteredPassword(editTarget.id, cleanEmail, cleanPass, formData.full_name.trim())
      }

      await updateProfile.mutateAsync({ id: editTarget.id, data: payload })

      // Log activity
      try {
        await addDoc(collection(db, 'activity_logs'), {
          action: 'update',
          entity_type: 'user',
          entity_id: editTarget.id,
          description: `Super Admin ${editTarget.full_name} (${editTarget.role} ➔ ${formData.role}) ma'lumotlari va rolini muvaffaqiyatli yangiladi`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}

      // If self profile was updated, update local profile session immediately
      if (editTarget.id === currentProfile?.id || cleanEmail === (currentProfile?.email || '').toLowerCase()) {
        try {
          const updatedSelf = { ...currentProfile, ...payload } as Profile
          localStorage.setItem('crm_local_profile', JSON.stringify(updatedSelf))
        } catch (e) {}
      }

      toast.success(`${editTarget.full_name} ma'lumotlari va roli (${formData.role}) muvaffaqiyatli saqlandi!`, {
        icon: '✅',
        duration: 4000
      })
      setEditTarget(null)
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    }
  }

  const openPasswordModal = (p: Profile) => {
    setPasswordModalTarget(p)
    const isSuperAdminEmail =
      p.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' || (p.role === 'super_admin' && !p.email)
    const displayEmail =
      p.email ||
      (isSuperAdminEmail
        ? 'umidjonsodiqov550@gmail.com'
        : `${p.full_name?.toLowerCase().replace(/\s+/g, '') || 'xodim'}@crm.local`)
    const currentPass =
      getRegisteredPassword(p.id, p.email, displayEmail, p.full_name) ||
      p.raw_password ||
      p.password ||
      '123456'
    setNewPasswordValue(currentPass)
  }

  const saveNewPassword = async () => {
    if (!passwordModalTarget || !newPasswordValue.trim()) {
      toast.error('Yangi parolni kiriting')
      return
    }
    const cleanPass = newPasswordValue.trim()
    setSavingPassword(true)
    try {
      const isSuperAdminEmail =
        passwordModalTarget.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' ||
        (passwordModalTarget.role === 'super_admin' && !passwordModalTarget.email)
      const targetEmail =
        passwordModalTarget.email ||
        (isSuperAdminEmail
          ? 'umidjonsodiqov550@gmail.com'
          : `${passwordModalTarget.full_name?.toLowerCase().replace(/\s+/g, '') || 'xodim'}@crm.local`)

      saveRegisteredPassword(passwordModalTarget.id, targetEmail, cleanPass, passwordModalTarget.full_name)

      await updateProfile.mutateAsync({
        id: passwordModalTarget.id,
        data: {
          password: cleanPass,
          raw_password: cleanPass,
          email: targetEmail,
          full_name: passwordModalTarget.full_name,
          role: passwordModalTarget.role,
          is_active: passwordModalTarget.is_active !== false,
          phone: passwordModalTarget.phone || null,
        }
      })
      toast.success(`${passwordModalTarget.full_name} yangi paroli muvaffaqiyatli saqlandi!`, {
        icon: '🔑',
        duration: 4000
      })
      setPasswordModalTarget(null)
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'Parolni yangilashda xatolik')
    } finally {
      setSavingPassword(false)
    }
  }

  const toggleBlockUser = async (p: Profile) => {
    if (!isSuperAdmin) {
      toast.error("Faqat Super Admin xodimlarni bloklay oladi")
      return
    }
    if (p.id === currentProfile?.id || p.id === currentUser?.uid) {
      toast.error('O\'zingizning profilingizni bloklay olmaysiz')
      return
    }

    const nextState = !p.is_active
    try {
      if (!nextState) {
        await banUserInCloud({
          id: p.id,
          email: p.email,
          fullName: p.full_name,
          phone: p.phone,
          action: 'blocked',
        })
      } else {
        await unbanUserInCloud({
          id: p.id,
          email: p.email,
          fullName: p.full_name,
          phone: p.phone,
        })
      }

      await updateProfile.mutateAsync({
        id: p.id,
        data: { is_active: nextState }
      })

      // Log activity
      try {
        await addDoc(collection(db, 'activity_logs'), {
          action: nextState ? 'unblock' : 'block',
          entity_type: 'user',
          entity_id: p.id,
          description: nextState
            ? `Super Admin ${p.full_name} (${p.role}) hisobini qayta faollashtirdi`
            : `Super Admin ${p.full_name} (${p.role}) hisobini blokladi (tizimga kirishi to'xtatildi)`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}

      if (nextState) {
        toast.success(`${p.full_name} hisobi faollashtirildi`, { icon: '✅' })
      } else {
        toast.success(`${p.full_name} bloklandi! U tizimga kira olmaydi va sessiyasi to'xtatildi.`, {
          icon: '🚫',
          duration: 5000
        })
      }
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    }
  }

  const confirmDeleteUser = async () => {
    if (!deleteTarget) return
    if (!isSuperAdmin) {
      toast.error("Faqat Super Admin xodimlarni o'chira oladi")
      setDeleteTarget(null)
      return
    }
    if (deleteTarget.id === currentProfile?.id || deleteTarget.id === currentUser?.uid) {
      toast.error('O\'zingizning profilingizni o\'chira olmaysiz')
      setDeleteTarget(null)
      return
    }

    setDeleting(true)
    try {
      await banUserInCloud({
        id: deleteTarget.id,
        email: deleteTarget.email,
        fullName: deleteTarget.full_name,
        phone: deleteTarget.phone,
        action: 'deleted',
      })

      await deleteProfile.mutateAsync(deleteTarget.id)

      // Log activity
      try {
        await addDoc(collection(db, 'activity_logs'), {
          action: 'delete',
          entity_type: 'user',
          entity_id: deleteTarget.id,
          description: `Super Admin ${deleteTarget.full_name} (${deleteTarget.role}) hisobini butunlay o'chirib tashladi`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}

      toast.success(`${deleteTarget.full_name} tizimdan butunlay o'chirildi`, {
        icon: '🗑️',
        duration: 4000
      })
      setDeleteTarget(null)
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'O\'chirishda xatolik yuz berdi')
    } finally {
      setDeleting(false)
    }
  }

  const generateRandomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$'
    let pass = ''
    for (let i = 0; i < 10; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setNewUserData(d => ({ ...d, password: pass }))
  }

  const generateModalPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$'
    let pass = ''
    for (let i = 0; i < 10; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setNewPasswordValue(pass)
  }

  const createUser = async () => {
    if (!newUserData.email || !newUserData.password || !newUserData.full_name) {
      toast.error('Barcha majburiy maydonlarni to\'ldiring')
      return
    }
    setCreating(true)

    const normalizedEmail = newUserData.email.includes('@')
      ? newUserData.email.trim().toLowerCase()
      : `${newUserData.email.trim().toLowerCase()}@crm.local`
    const newUserId = crypto.randomUUID()

    try {
      saveRegisteredPassword(newUserId, normalizedEmail, newUserData.password.trim())
      const nowIso = new Date().toISOString()
      const welcomeUntilIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      // 1. Insert into profiles in Firestore with email and password
      const authUserId = newUserId
      try {
        await setDoc(doc(db, 'profiles', authUserId), {
          full_name: newUserData.full_name.trim(),
          role: newUserData.role,
          phone: newUserData.phone?.trim() || null,
          email: normalizedEmail,
          password: newUserData.password,
          raw_password: newUserData.password,
          is_active: true,
          language: 'uz',
          welcome_until: welcomeUntilIso,
          created_at: nowIso,
          updated_at: nowIso,
        })
      } catch (pErr) {
        console.warn('Profile table insert fallback:', pErr)
      }

      // 2. Store in local users & staff storage
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      localUsers.push({
        id: authUserId,
        email: normalizedEmail,
        password: newUserData.password,
        fullName: newUserData.full_name.trim(),
        role: newUserData.role,
        phone: newUserData.phone?.trim(),
        is_active: true,
      })
      localStorage.setItem('crm_local_users', JSON.stringify(localUsers))

      const localProfiles = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      localProfiles.push({
        id: authUserId,
        full_name: newUserData.full_name.trim(),
        role: newUserData.role,
        phone: newUserData.phone?.trim() || null,
        email: normalizedEmail,
        password: newUserData.password,
        raw_password: newUserData.password,
        is_active: true,
        language: 'uz',
        welcome_until: welcomeUntilIso,
        created_at: nowIso,
        updated_at: nowIso,
      })
      localStorage.setItem('crm_local_staff', JSON.stringify(localProfiles))

      // 3. Activity log in Firestore
      try {
        await addDoc(collection(db, 'activity_logs'), {
          action: 'create',
          entity_type: 'user',
          entity_id: authUserId,
          description: `Super Admin yangi xodim qo'shdi: ${newUserData.full_name} (${newUserData.role})`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}

      // Success feedback & show credentials
      setCreatedCredentials({
        email: normalizedEmail,
        pass: newUserData.password,
        name: newUserData.full_name,
        role: newUserData.role,
      })

      toast.success(`Xodim muvaffaqiyatli qo'shildi (${newUserData.role})`)
      setCreateOpen(false)
      setNewUserData({ email: '', password: '', full_name: '', phone: '', role: 'manager' })
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    } finally {
      setCreating(false)
    }
  }

  const copyCredentials = (email: string, pass: string, name: string, id: string) => {
    navigator.clipboard.writeText(`CRM Tizimi\nXodim: ${name}\nLogin: ${email}\nParol: ${pass}`)
    setCopiedKey(id)
    toast.success(`${name} login va paroli nusxalandi!`)
    setTimeout(() => setCopiedKey(null), 2500)
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header with quick stats & actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black text-neutral-900 tracking-tight">{t('users')} & Xodimlar Boshqaruvi</h1>
            <span className="px-2.5 py-0.5 text-xs font-bold bg-indigo-900 text-indigo-100 rounded-full flex items-center gap-1">
              <Shield size={12} className="text-amber-400" />
              Super Admin Paneli
            </span>
          </div>
          <p className="text-sm text-neutral-500 mt-1">
            Xodimlarga login-parol berish, parollarni ko'rish/o'zgartirish, bloklash va butunlay o'chirish
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isSuperAdmin && (
            <>
              <button
                onClick={() => setShowAllPasswords(!showAllPasswords)}
                className={clsx(
                  "px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all shadow-sm",
                  showAllPasswords
                    ? "bg-amber-50 border-amber-300 text-amber-900 shadow-amber-100"
                    : "bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50"
                )}
              >
                {showAllPasswords ? <EyeOff size={14} className="text-amber-600" /> : <Eye size={14} className="text-neutral-500" />}
                <span>{showAllPasswords ? "Barcha parollarni yashirish" : "Barcha parollarni ko'rsatish"}</span>
              </button>

              <button
                className="btn-primary flex items-center gap-2 shadow-sm"
                onClick={() => {
                  generateRandomPassword()
                  setCreateOpen(true)
                }}
              >
                <UserPlus size={16} />
                <span>Yangi xodim qo'shish</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="card p-4 flex items-center justify-between border-neutral-200/80 shadow-sm">
          <div>
            <p className="text-xs font-semibold text-neutral-500">Jami xodimlar</p>
            <p className="text-2xl font-black text-neutral-900 mt-0.5">{stats.total} ta</p>
          </div>
          <div className="w-11 h-11 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-700">
            <Shield size={20} />
          </div>
        </div>

        <div className="card p-4 flex items-center justify-between border-emerald-200/60 bg-emerald-50/30 shadow-sm">
          <div>
            <p className="text-xs font-semibold text-emerald-700">Faol hisoblar</p>
            <p className="text-2xl font-black text-emerald-800 mt-0.5">{stats.active} ta</p>
          </div>
          <div className="w-11 h-11 bg-emerald-100 rounded-2xl flex items-center justify-center text-emerald-700">
            <UserCheck size={20} />
          </div>
        </div>

        <div className="card p-4 flex items-center justify-between border-rose-200/60 bg-rose-50/30 shadow-sm">
          <div>
            <p className="text-xs font-semibold text-rose-700">Bloklanganlar</p>
            <p className="text-2xl font-black text-rose-800 mt-0.5">{stats.blocked} ta</p>
          </div>
          <div className="w-11 h-11 bg-rose-100 rounded-2xl flex items-center justify-center text-rose-700">
            <Ban size={20} />
          </div>
        </div>
      </div>

      {/* Created credentials banner (if just created) */}
      {createdCredentials && (
        <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-enter shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-emerald-600" />
              <p className="font-bold text-sm">Yangi xodim hisobi muvaffaqiyatli yaratildi!</p>
            </div>
            <p className="text-xs text-emerald-700 mt-1.5">
              Xodim: <strong>{createdCredentials.name}</strong> ({createdCredentials.role}) · Login:{' '}
              <code className="bg-white/90 px-2 py-0.5 rounded font-mono font-bold text-neutral-900 border border-emerald-200">
                {createdCredentials.email}
              </code>{' '}
              · Parol:{' '}
              <code className="bg-white/90 px-2 py-0.5 rounded font-mono font-bold text-neutral-900 border border-emerald-200">
                {createdCredentials.pass}
              </code>
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() =>
                setPreviewWelcomeUser({
                  full_name: createdCredentials.name,
                  role: createdCredentials.role as UserRole,
                  created_at: new Date().toISOString(),
                  welcome_until: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
                })
              }
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap shrink-0"
            >
              <Sparkles size={13} />
              <span>Kutib olish animatsiyasini ko'rish</span>
            </button>
            <button
              onClick={() => {
                navigator.clipboard.writeText(
                  `CRM Tizimi\nXodim: ${createdCredentials.name}\nLogin: ${createdCredentials.email}\nParol: ${createdCredentials.pass}`
                )
                toast.success('Login va parol nusxalandi')
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap shrink-0"
            >
              <Copy size={13} />
              <span>Nusxalash</span>
            </button>
            <button
              onClick={() => setCreatedCredentials(null)}
              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-100"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            className="input pl-10 h-10 text-sm"
            placeholder="Xodimlarni ismi, logini, telefoni yoki roli bo'yicha qidirish..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>
        <button
          onClick={() => refetch()}
          className="h-10 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 flex items-center gap-1.5 text-xs font-bold transition-all shadow-sm"
          title="Ro'yxatni yangilash"
        >
          <RefreshCw size={14} className={clsx(isLoading && "animate-spin")} />
          <span className="hidden sm:inline">Yangilash</span>
        </button>
      </div>

      {/* Users table */}
      <div className="card overflow-hidden border border-neutral-200 shadow-sm">
        {error ? (
          <ErrorState message={t('error_loading')} onRetry={() => refetch()} />
        ) : isLoading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : !filteredProfiles?.length ? (
          <EmptyState
            icon={<Shield size={24} />}
            title="Xodimlar topilmadi"
            description="Qidiruv bo'yicha hech qanday xodim mavjud emas"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50/80 text-xs text-neutral-600 font-bold">
                  <th className="table-header text-left">Foydalanuvchi & F.I.O</th>
                  <th className="table-header text-left">Tizimdagi Rol</th>
                  <th className="table-header text-left min-w-[260px]">
                    <div className="flex items-center gap-1.5">
                      <Lock size={12} className="text-amber-600" />
                      <span>Login & Parol (Super Admin)</span>
                    </div>
                  </th>
                  <th className="table-header text-left">Telefon</th>
                  <th className="table-header text-center">Holat</th>
                  <th className="table-header text-center">Qo'shilgan</th>
                  <th className="table-header min-w-[160px] text-right">Boshqaruv (Amallar)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredProfiles.map(p => {
                  const isCurrent = p.id === currentProfile?.id || p.id === currentUser?.uid
                  const isSuperAdminEmail =
                    p.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' || (p.role === 'super_admin' && !p.email)
                  const displayEmail =
                    p.email ||
                    (isSuperAdminEmail
                      ? 'umidjonsodiqov550@gmail.com'
                      : `${p.full_name?.toLowerCase().replace(/\s+/g, '') || 'xodim'}@crm.local`)
                  const displayPassword =
                    getRegisteredPassword(p.id, p.email, displayEmail, p.full_name) ||
                    p.raw_password ||
                    p.password ||
                    '123456'
                  const isPassVisible = showAllPasswords || visiblePasswords[p.id]

                  return (
                    <tr
                      key={p.id}
                      className={clsx(
                        'transition-colors',
                        !p.is_active ? 'bg-rose-50/50 hover:bg-rose-50/80' : 'hover:bg-neutral-50/80'
                      )}
                    >
                      {/* User F.I.O & Avatar */}
                      <td className="table-cell">
                        <div className="flex items-center gap-3">
                          <div
                            className={clsx(
                              'w-10 h-10 rounded-2xl flex items-center justify-center text-xs font-black shrink-0 shadow-sm border',
                              !p.is_active
                                ? 'bg-rose-100 text-rose-700 border-rose-200'
                                : p.role === 'super_admin'
                                ? 'bg-indigo-100 text-indigo-700 border-indigo-200'
                                : p.role === 'cashier'
                                ? 'bg-amber-100 text-amber-700 border-amber-200'
                                : 'bg-primary-100 text-primary-700 border-primary-200'
                            )}
                          >
                            {p.full_name?.charAt(0)?.toUpperCase() ?? '?'}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <p
                                className={clsx(
                                  'font-bold text-sm',
                                  !p.is_active ? 'text-rose-900 line-through decoration-rose-400' : 'text-neutral-900'
                                )}
                              >
                                {p.full_name}
                              </p>
                              {isCurrent && (
                                <span className="text-[10px] px-2 py-0.5 bg-indigo-50 text-indigo-700 font-bold rounded-full border border-indigo-100">
                                  Siz
                                </span>
                              )}
                              {!p.is_active && (
                                <span className="text-[9px] px-1.5 py-0.2 bg-rose-600 text-white font-bold rounded">
                                  BLOKLANGAN
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-neutral-400 font-mono mt-0.5">
                              ID: {p.id.substring(0, 8)}...
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Role Badge */}
                      <td className="table-cell">
                        <Badge value={p.role} type="role" lang={language} />
                      </td>

                      {/* Login & Password (Fully visible & manageable for Super Admin) */}
                      <td className="table-cell">
                        <div className="space-y-1.5 py-1">
                          {/* Login */}
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-neutral-400 w-11">Login:</span>
                            <div className="flex items-center gap-1">
                              <code className="px-2 py-0.5 bg-neutral-100 rounded text-xs font-mono font-bold text-neutral-800 border border-neutral-200">
                                {displayEmail}
                              </code>
                            </div>
                          </div>

                          {/* Password */}
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-neutral-400 w-11">Parol:</span>
                            <div className="flex items-center gap-1">
                              <code
                                className={clsx(
                                  'px-2 py-0.5 rounded text-xs font-mono font-bold border transition-all',
                                  isSuperAdmin && isPassVisible
                                    ? 'bg-amber-100/80 text-amber-950 border-amber-300'
                                    : 'bg-neutral-100 text-neutral-600 border-neutral-200'
                                )}
                              >
                                {isSuperAdmin && isPassVisible ? displayPassword : '••••••••'}
                              </code>

                              {isSuperAdmin && (
                                <>
                                  {/* Toggle eye */}
                                  <button
                                    type="button"
                                    onClick={() => setVisiblePasswords(prev => ({ ...prev, [p.id]: !prev[p.id] }))}
                                    className="p-1 rounded-lg hover:bg-neutral-200/70 text-neutral-500 hover:text-neutral-800 transition-colors"
                                    title={isPassVisible ? "Parolni yashirish" : "Parolni ko'rsatish"}
                                  >
                                    {isPassVisible ? <EyeOff size={13} /> : <Eye size={13} />}
                                  </button>

                                  {/* Copy creds */}
                                  <button
                                    type="button"
                                    onClick={() => copyCredentials(displayEmail, displayPassword, p.full_name, p.id)}
                                    className={clsx(
                                      'p-1 rounded-lg transition-colors',
                                      copiedKey === p.id
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : 'hover:bg-neutral-200/70 text-neutral-500 hover:text-neutral-800'
                                    )}
                                    title="Login va parolni nusxalash"
                                  >
                                    {copiedKey === p.id ? <Check size={13} /> : <Copy size={13} />}
                                  </button>

                                  {/* Change password button */}
                                  <button
                                    type="button"
                                    onClick={() => openPasswordModal(p)}
                                    className="p-1 rounded-lg hover:bg-amber-100 text-amber-600 hover:text-amber-800 transition-colors"
                                    title="Parolni o'zgartirish"
                                  >
                                    <Key size={13} />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Phone */}
                      <td className="table-cell text-neutral-600 text-xs font-mono">{p.phone || '—'}</td>

                      {/* Status */}
                      <td className="table-cell text-center">
                        <div
                          className={clsx(
                            'inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border shadow-sm',
                            p.is_active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-100 text-rose-700 border-rose-300'
                          )}
                        >
                          {p.is_active ? <UserCheck size={13} /> : <Ban size={13} />}
                          <span>{p.is_active ? 'Faol' : 'Bloklangan'}</span>
                        </div>
                      </td>

                      {/* Created date */}
                      <td className="table-cell text-center text-xs text-neutral-400">
                        {p.created_at ? format(new Date(p.created_at), 'dd.MM.yyyy') : '—'}
                      </td>

                      {/* Actions */}
                      <td className="table-cell text-right">
                        {isSuperAdmin ? (
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Edit button */}
                            <button
                              className="p-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 hover:text-indigo-600 transition-all shadow-sm"
                              onClick={() => openEdit(p)}
                              title="Tahrirlash / Rol & Ma'lumotlarni o'zgartirish"
                            >
                              <Edit2 size={15} />
                            </button>

                            {/* Block / Unblock button */}
                            {!isCurrent ? (
                              <button
                                className={clsx(
                                  'p-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1',
                                  p.is_active
                                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                )}
                                onClick={() => toggleBlockUser(p)}
                                title={
                                  p.is_active
                                    ? "Xodimni bloklash (tizimdan chiqarish)"
                                    : "Xodimni qayta faollashtirish"
                                }
                              >
                                {p.is_active ? <Ban size={15} /> : <CheckCircle2 size={15} />}
                                <span className="text-[11px] hidden lg:inline">
                                  {p.is_active ? 'Bloklash' : 'Faollashtirish'}
                                </span>
                              </button>
                            ) : null}

                            {/* Delete button */}
                            {!isCurrent ? (
                              <button
                                className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 transition-all shadow-sm"
                                onClick={() => setDeleteTarget(p)}
                                title="Xodimni butunlay o'chirish"
                              >
                                <Trash2 size={15} />
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-neutral-300 text-xs font-mono">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Change Password Modal */}
      <Modal
        open={!!passwordModalTarget}
        onClose={() => setPasswordModalTarget(null)}
        title={`Parolni o'zgartirish: ${passwordModalTarget?.full_name}`}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPasswordModalTarget(null)}>
              {t('cancel')}
            </button>
            <button
              className="btn-primary flex items-center gap-1.5"
              onClick={saveNewPassword}
              disabled={savingPassword}
            >
              {savingPassword ? <Loader2 size={14} className="animate-spin" /> : <Key size={14} />}
              <span>Yangi parolni saqlash</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900">
            Xodim: <strong>{passwordModalTarget?.full_name}</strong> ({passwordModalTarget?.email || 'xodim'}) uchun yangi parol belgilang.
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label font-bold text-neutral-800 mb-0">Yangi parol *</label>
              <button
                type="button"
                onClick={generateModalPassword}
                className="text-xs font-semibold text-primary-600 hover:text-primary-700 flex items-center gap-1"
              >
                <Key size={12} />
                Tasodifiy generatsiya
              </button>
            </div>
            <input
              className="input font-mono font-bold"
              value={newPasswordValue}
              onChange={e => setNewPasswordValue(e.target.value)}
              placeholder="Yangi parol kiriting"
            />
          </div>
        </div>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title="Xodim ma'lumotlari, Parol & Rolini tahrirlash"
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setEditTarget(null)}>
              {t('cancel')}
            </button>
            <button className="btn-primary flex items-center gap-1.5" onClick={saveEdit} disabled={updateProfile.isPending}>
              {updateProfile.isPending && <Loader2 size={14} className="animate-spin" />}
              <span>{t('save')}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label font-bold text-neutral-800">To'liq ism-familiya *</label>
            <input
              className="input"
              value={formData.full_name}
              onChange={e => setFormData(f => ({ ...f, full_name: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">Login / Email</label>
              <input
                className="input"
                value={formData.email}
                onChange={e => setFormData(f => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div>
              <label className="label font-bold text-neutral-800">Telefon</label>
              <input
                className="input"
                value={formData.phone}
                onChange={e => setFormData(f => ({ ...f, phone: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className="label font-bold text-neutral-800">Parol (ko'rish va o'zgartirish)</label>
            <input
              className="input font-mono font-bold"
              value={formData.password || ''}
              onChange={e => setFormData(f => ({ ...f, password: e.target.value }))}
              placeholder="Yangi parol kiriting"
            />
          </div>

          <div>
            <label className="label font-bold text-neutral-800">Tizimdagi roli *</label>
            <select
              className="input font-medium"
              value={formData.role}
              onChange={e => setFormData(f => ({ ...f, role: e.target.value as UserRole }))}
            >
              <option value="super_admin">Super Admin (To'liq boshqaruv)</option>
              <option value="admin">Admin</option>
              <option value="manager">Menejer (Mijozlar & Arizalar)</option>
              <option value="cashier">Kassir (Kassa & To'lovlar)</option>
              <option value="employee">Xodim</option>
            </select>
          </div>

          {/* Active / Blocked toggle */}
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
            <input
              type="checkbox"
              id="edit_is_active"
              checked={formData.is_active}
              onChange={e => setFormData(f => ({ ...f, is_active: e.target.checked }))}
              className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
            />
            <label htmlFor="edit_is_active" className="text-xs font-bold text-neutral-800 cursor-pointer">
              Hisob faol holatda (agar belgilanmasa, xodim bloklanadi va tizimga kira olmaydi)
            </label>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Xodim hisobini butunlay o'chirish"
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setDeleteTarget(null)}>
              Bekor qilish
            </button>
            <button
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-sm flex items-center gap-2 shadow-sm transition-all"
              onClick={confirmDeleteUser}
              disabled={deleting}
            >
              {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={15} />}
              <span>Butunlay o'chirish</span>
            </button>
          </>
        }
      >
        <div className="space-y-4 text-center sm:text-left">
          <div className="flex items-center gap-3 p-3.5 bg-rose-50 rounded-2xl border border-rose-200 text-rose-900">
            <AlertTriangle size={24} className="text-rose-600 shrink-0" />
            <p className="text-xs font-medium">
              Ushbu amalni ortga qaytarib bo'lmaydi. Xodimning barcha login-parollari va ma'lumotlari bazadan butunlay o'chiriladi.
            </p>
          </div>
          <p className="text-sm text-neutral-700">
            Haqiqatan ham <strong className="text-neutral-900 font-bold">{deleteTarget?.full_name}</strong> (
            {deleteTarget?.role}) hisobini o'chirmoqchimisiz?
          </p>
        </div>
      </Modal>

      {/* Create User / Staff Modal (Super Admin) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yangi xodim qo'shish & Login-parol yaratish"
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setCreateOpen(false)}>
              {t('cancel')}
            </button>
            <button className="btn-primary flex items-center gap-1.5" onClick={createUser} disabled={creating}>
              {creating ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={15} />}
              <span>Yaratish va Saqlash</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label font-bold text-neutral-800">To'liq ism-familiya *</label>
            <input
              className="input"
              placeholder="Masalan: Sardor Aliyev"
              value={newUserData.full_name}
              onChange={e => setNewUserData(d => ({ ...d, full_name: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">Login / Email *</label>
              <input
                className="input"
                placeholder="masalan: sardor@crm.uz"
                value={newUserData.email}
                onChange={e => setNewUserData(d => ({ ...d, email: e.target.value }))}
              />
            </div>

            <div>
              <label className="label font-bold text-neutral-800">Telefon</label>
              <input
                className="input"
                placeholder="+998 90 123 45 67"
                value={newUserData.phone}
                onChange={e => setNewUserData(d => ({ ...d, phone: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label font-bold text-neutral-800 mb-0">Parol *</label>
              <button
                type="button"
                onClick={generateRandomPassword}
                className="text-xs font-semibold text-primary-600 hover:text-primary-700 flex items-center gap-1"
              >
                <Key size={12} />
                Tasodifiy parol generatsiya qilish
              </button>
            </div>
            <div className="relative">
              <input
                className="input pr-10 font-mono font-bold"
                type={showPassword ? 'text' : 'password'}
                placeholder="Parol kiriting"
                value={newUserData.password}
                onChange={e => setNewUserData(d => ({ ...d, password: e.target.value }))}
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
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
              value={newUserData.role}
              onChange={e => setNewUserData(d => ({ ...d, role: e.target.value as UserRole }))}
            >
              <option value="manager">Menejer (Mijozlar & Xizmat arizalarini kiritish)</option>
              <option value="cashier">Kassir (To'lovlarni qabul qilish & Kassa terminali)</option>
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
              <option value="employee">Xodim</option>
            </select>
          </div>

          <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 text-xs text-blue-800">
            Yaratilgan login va parol darhol bazada saqlanadi va xodim ushbu ma'lumotlar bilan tizimga to'g'ridan-to'g'ri kira oladi.
          </div>
        </div>
      </Modal>

      {/* Manager Profile & 40% Commissions Modal */}
      <ManagerProfileModal
        open={!!selectedManagerId}
        onClose={() => setSelectedManagerId(null)}
        targetProfileId={selectedManagerId || undefined}
      />

      {/* Confirm Delete Employee Dialog */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteUser}
        loading={deleting || deleteProfile.isPending}
        title="Xodimni tizimdan o'chirish"
        message={`Rostdan ham "${deleteTarget?.full_name}" (${deleteTarget?.email || 'xodim'}) xodimini butunlay o'chirib tashlamoqchimisiz? Ushbu xodim tizimdan butunlay o'chiriladi.`}
        confirmLabel="Ha, butunlay o'chirilsin"
        variant="danger"
      />

      {/* New Employee Welcome Preview Modal */}
      <NewEmployeeWelcome
        forceOpen={!!previewWelcomeUser}
        previewProfile={previewWelcomeUser}
        onClose={() => setPreviewWelcomeUser(null)}
      />
    </div>
  )
}
