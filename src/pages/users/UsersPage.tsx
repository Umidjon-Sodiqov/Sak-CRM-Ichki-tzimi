import { useState, useMemo, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Loader2, Key, Eye, EyeOff, Copy, UserPlus, Sparkles
} from 'lucide-react'
import {
  useProfiles,
  useUpdateProfile,
  useDeleteProfile,
  getRegisteredPassword,
  saveRegisteredPassword
} from '../../hooks/useProfiles'
import { banUserInCloud, unbanUserInCloud, isSuperAdminUser } from '../../lib/authAccessControl'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import toast from 'react-hot-toast'
import { collection, doc, setDoc, addDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { useClients } from '../../hooks/useClients'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import ManagerProfileModal from '../../components/modals/ManagerProfileModal'
import NewEmployeeWelcome from '../../components/notifications/NewEmployeeWelcome'
import ManagersKpiCards from '../../components/managers/ManagersKpiCards'
import ManagersAnalytics from '../../components/managers/ManagersAnalytics'
import ManagersTable from '../../components/managers/ManagersTable'
import ManagerDetailDrawer from '../../components/managers/ManagerDetailDrawer'
import { buildManagersDashboardData } from '../../components/managers/managerTypes'
import type { Profile, UserRole } from '../../types'
import clsx from 'clsx'

export default function UsersPage() {
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const { profile: currentProfile, user: currentUser } = useAuth()
  const { data: profiles = [], isLoading, error, refetch } = useProfiles()
  const { data: allClients = [], isLoading: clientsLoading } = useClients({
    status: 'all',
    includeArchived: true,
  })
  const { settlements } = useDailySettlements()
  const updateProfile = useUpdateProfile()
  const deleteProfile = useDeleteProfile()

  const [editTarget, setEditTarget] = useState<Profile | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null)
  const [drawerManagerId, setDrawerManagerId] = useState<string | null>(null)
  const [drawerDismissed, setDrawerDismissed] = useState(false)
  const [reportManagerId, setReportManagerId] = useState<string | null>(null)
  const [passwordModalTarget, setPasswordModalTarget] = useState<Profile | null>(null)
  const [newPasswordValue, setNewPasswordValue] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showAllPasswords, setShowAllPasswords] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string
    pass: string
    name: string
    role: string
  } | null>(null)
  const [previewWelcomeUser, setPreviewWelcomeUser] = useState<Partial<Profile> | null>(null)
  const [isDesktopWide, setIsDesktopWide] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1120 : true
  )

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

  const isSuperAdmin = isSuperAdminUser(currentProfile, currentUser?.email)
  const currentUserId = currentProfile?.id || currentUser?.uid

  useEffect(() => {
    const onResize = () => setIsDesktopWide(window.innerWidth >= 1120)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Real data calculation preserving exact 40% commission algorithm
  const { rows: managerRows, summary } = useMemo(
    () => buildManagersDashboardData(profiles, allClients, settlements),
    [profiles, allClients, settlements]
  )

  // Deep-link or auto-select first manager on wide desktop so 3-column layout matches reference image immediately
  useEffect(() => {
    const queryManagerId = searchParams.get('manager')
    if (queryManagerId) {
      setDrawerManagerId(queryManagerId)
      setDrawerDismissed(false)
      searchParams.delete('manager')
      setSearchParams(searchParams, { replace: true })
      return
    }

    if (isDesktopWide && !drawerDismissed && !drawerManagerId && managerRows.length > 0) {
      setDrawerManagerId(managerRows[0].profile.id)
    }
  }, [searchParams, setSearchParams, isDesktopWide, drawerDismissed, drawerManagerId, managerRows])

  const selectedDrawerManager = useMemo(
    () =>
      drawerManagerId
        ? managerRows.find((r) => r.profile.id === drawerManagerId) || null
        : null,
    [drawerManagerId, managerRows]
  )

  const openEdit = (p: Profile) => {
    if (!isSuperAdmin) {
      toast.error("Faqat Super Admin xodim ma'lumotlarini o'zgartira oladi")
      return
    }
    const isSuperAdminEmail =
      p.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' ||
      (p.role === 'super_admin' && !p.email)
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
        editTarget.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' ||
        (editTarget.role === 'super_admin' && !editTarget.email)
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

      try {
        await addDoc(collection(db, 'activity_logs'), {
          action: 'update',
          entity_type: 'user',
          entity_id: editTarget.id,
          description: `Super Admin ${editTarget.full_name} (${editTarget.role} -> ${formData.role}) ma'lumotlari va rolini yangiladi`,
          created_at: new Date().toISOString(),
        })
      } catch {}

      if (
        editTarget.id === currentProfile?.id ||
        cleanEmail === (currentProfile?.email || '').toLowerCase()
      ) {
        try {
          const updatedSelf = { ...currentProfile, ...payload } as Profile
          localStorage.setItem('crm_local_profile', JSON.stringify(updatedSelf))
        } catch {}
      }

      toast.success(
        `${editTarget.full_name} ma'lumotlari va roli (${formData.role}) muvaffaqiyatli saqlandi!`,
        { duration: 4000 }
      )
      setEditTarget(null)
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    }
  }

  const openPasswordModal = (p: Profile) => {
    setPasswordModalTarget(p)
    const isSuperAdminEmail =
      p.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' ||
      (p.role === 'super_admin' && !p.email)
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

      saveRegisteredPassword(
        passwordModalTarget.id,
        targetEmail,
        cleanPass,
        passwordModalTarget.full_name
      )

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
        },
      })
      toast.success(`${passwordModalTarget.full_name} yangi paroli muvaffaqiyatli saqlandi!`, {
        duration: 4000,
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
      toast.error('Faqat Super Admin xodimlarni bloklay oladi')
      return
    }
    if (p.id === currentProfile?.id || p.id === currentUser?.uid) {
      toast.error("O'zingizning profilingizni bloklay olmaysiz")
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
        data: { is_active: nextState },
      })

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
      } catch {}

      if (nextState) {
        toast.success(`${p.full_name} hisobi faollashtirildi`)
      } else {
        toast.success(
          `${p.full_name} bloklandi! U tizimga kira olmaydi va sessiyasi to'xtatildi.`,
          { duration: 5000 }
        )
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
      toast.error("O'zingizning profilingizni o'chira olmaysiz")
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

      try {
        await addDoc(collection(db, 'activity_logs'), {
          action: 'delete',
          entity_type: 'user',
          entity_id: deleteTarget.id,
          description: `Super Admin ${deleteTarget.full_name} (${deleteTarget.role}) hisobini butunlay o'chirib tashladi`,
          created_at: new Date().toISOString(),
        })
      } catch {}

      toast.success(`${deleteTarget.full_name} tizimdan butunlay o'chirildi`, { duration: 4000 })
      if (drawerManagerId === deleteTarget.id) setDrawerManagerId(null)
      setDeleteTarget(null)
      refetch()
    } catch (err: any) {
      toast.error(err.message || "O'chirishda xatolik yuz berdi")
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
    setNewUserData((d) => ({ ...d, password: pass }))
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
      toast.error("Barcha majburiy maydonlarni to'ldiring")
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

      try {
        await addDoc(collection(db, 'activity_logs'), {
          action: 'create',
          entity_type: 'user',
          entity_id: authUserId,
          description: `Super Admin yangi xodim qo'shdi: ${newUserData.full_name} (${newUserData.role})`,
          created_at: new Date().toISOString(),
        })
      } catch {}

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
    navigator.clipboard.writeText(
      `CRM Tizimi\nXodim: ${name}\nLogin: ${email}\nParol: ${pass}`
    )
    setCopiedKey(id)
    toast.success(`${name} login va paroli nusxalandi!`)
    setTimeout(() => setCopiedKey(null), 2500)
  }

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Page Header & Super Admin Action Strip */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-lg font-extrabold text-[#151A35] dark:text-white tracking-tight font-display">
            Menejerlar
          </h1>
        </div>

        {isSuperAdmin && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowAllPasswords((v) => !v)}
              className={clsx(
                'h-9 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all',
                showAllPasswords
                  ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 text-amber-800 dark:text-amber-300'
                  : 'bg-white dark:bg-[#0D1527] border-[#E7EAF3] dark:border-slate-800 text-[#151A35] dark:text-slate-200 hover:border-[#635BFF]/40'
              )}
            >
              {showAllPasswords ? (
                <EyeOff size={13} className="text-amber-600" />
              ) : (
                <Eye size={13} className="text-[#78819B]" />
              )}
              <span>{showAllPasswords ? 'Parollarni yashirish' : "Parollarni ko'rsatish"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                generateRandomPassword()
                setCreateOpen(true)
              }}
              className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-[#635BFF] to-[#7C69EF] hover:from-[#544CF0] hover:to-[#6E5AE6] text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_6px_16px_-4px_rgba(99,91,255,0.55)] transition-all active:scale-[0.98]"
            >
              <UserPlus size={14} />
              <span>Yangi menejer qo'shish</span>
            </button>
          </div>
        )}
      </div>

      {createdCredentials && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-[#10B981]" />
              <p className="font-bold text-sm">Yangi xodim hisobi muvaffaqiyatli yaratildi!</p>
            </div>
            <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
              Xodim: <strong>{createdCredentials.name}</strong> ({createdCredentials.role}) · Login:{' '}
              <code className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded font-mono font-bold text-[#151A35] dark:text-white border border-emerald-200">
                {createdCredentials.email}
              </code>{' '}
              · Parol:{' '}
              <code className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded font-mono font-bold text-[#151A35] dark:text-white border border-emerald-200">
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
              className="px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Sparkles size={13} />
              <span>Kutib olish animatsiyasi</span>
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(
                  `CRM Tizimi\nXodim: ${createdCredentials.name}\nLogin: ${createdCredentials.email}\nParol: ${createdCredentials.pass}`
                )
                toast.success('Login va parol nusxalandi')
              }}
              className="px-3 py-1.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Copy size={13} />
              <span>Nusxalash</span>
            </button>
            <button
              type="button"
              onClick={() => setCreatedCredentials(null)}
              className="p-1 rounded-lg text-emerald-700 hover:bg-emerald-100"
              aria-label="Yopish"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Workspace Layout (Center Analytics + Table | Docked Right Manager Panel) */}
      <div className="flex items-start gap-5">
        {/* Left/Center Main Workspace Column */}
        <div className="flex-1 min-w-0 space-y-4">
          <ManagersKpiCards summary={summary} isLoading={isLoading && profiles.length === 0} />

          <ManagersAnalytics
            clients={allClients}
            summary={summary}
            isLoading={clientsLoading && allClients.length === 0}
          />

          <ManagersTable
            rows={managerRows}
            isLoading={isLoading}
            error={error}
            isSuperAdmin={isSuperAdmin}
            currentUserId={currentUserId}
            selectedManagerId={drawerManagerId}
            showAllPasswords={showAllPasswords}
            copiedKey={copiedKey}
            onRefetch={() => refetch()}
            onSelectManager={(id) => {
              setDrawerManagerId(id)
              setDrawerDismissed(false)
            }}
            onOpenFinancialReport={(id) => setReportManagerId(id)}
            onEdit={openEdit}
            onChangePassword={openPasswordModal}
            onToggleBlock={toggleBlockUser}
            onDelete={(p) => setDeleteTarget(p)}
            onCopyCredentials={copyCredentials}
          />
        </div>

        {/* Docked Right Manager Profile Panel on xl+ screens */}
        {isDesktopWide && selectedDrawerManager && (
          <ManagerDetailDrawer
            manager={selectedDrawerManager}
            variant="docked"
            onClose={() => {
              setDrawerDismissed(true)
              setDrawerManagerId(null)
            }}
            isSuperAdmin={isSuperAdmin}
            currentUserId={currentUserId}
            onOpenFinancialReport={(id) => setReportManagerId(id)}
            onEdit={openEdit}
            onChangePassword={openPasswordModal}
            onToggleBlock={toggleBlockUser}
            onDelete={(p) => setDeleteTarget(p)}
            onCopyCredentials={copyCredentials}
          />
        )}
      </div>

      {/* Overlay Drawer on < xl screens */}
      {!isDesktopWide && selectedDrawerManager && (
        <ManagerDetailDrawer
          manager={selectedDrawerManager}
          variant="overlay"
          onClose={() => {
            setDrawerDismissed(true)
            setDrawerManagerId(null)
          }}
          isSuperAdmin={isSuperAdmin}
          currentUserId={currentUserId}
          onOpenFinancialReport={(id) => setReportManagerId(id)}
          onEdit={openEdit}
          onChangePassword={openPasswordModal}
          onToggleBlock={toggleBlockUser}
          onDelete={(p) => setDeleteTarget(p)}
          onCopyCredentials={copyCredentials}
        />
      )}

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
            Xodim: <strong>{passwordModalTarget?.full_name}</strong> (
            {passwordModalTarget?.email || 'xodim'}) uchun yangi parol belgilang.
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
              onChange={(e) => setNewPasswordValue(e.target.value)}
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
            <button
              className="btn-primary flex items-center gap-1.5"
              onClick={saveEdit}
              disabled={updateProfile.isPending}
            >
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
              onChange={(e) => setFormData((f) => ({ ...f, full_name: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">Login / Email</label>
              <input
                className="input"
                value={formData.email}
                onChange={(e) => setFormData((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div>
              <label className="label font-bold text-neutral-800">Telefon</label>
              <input
                className="input"
                value={formData.phone}
                onChange={(e) => setFormData((f) => ({ ...f, phone: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className="label font-bold text-neutral-800">
              Parol (ko'rish va o'zgartirish)
            </label>
            <input
              className="input font-mono font-bold"
              value={formData.password || ''}
              onChange={(e) => setFormData((f) => ({ ...f, password: e.target.value }))}
              placeholder="Yangi parol kiriting"
            />
          </div>

          <div>
            <label className="label font-bold text-neutral-800">Tizimdagi roli *</label>
            <select
              className="input font-medium"
              value={formData.role}
              onChange={(e) => setFormData((f) => ({ ...f, role: e.target.value as UserRole }))}
            >
              <option value="super_admin">Super Admin (To'liq boshqaruv)</option>
              <option value="admin">Admin</option>
              <option value="manager">Menejer (Mijozlar & Arizalar)</option>
              <option value="cashier">Kassir (Kassa & To'lovlar)</option>
              <option value="employee">Xodim</option>
            </select>
          </div>

          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
            <input
              type="checkbox"
              id="edit_is_active"
              checked={formData.is_active}
              onChange={(e) => setFormData((f) => ({ ...f, is_active: e.target.checked }))}
              className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
            />
            <label htmlFor="edit_is_active" className="text-xs font-bold text-neutral-800 cursor-pointer">
              Hisob faol holatda (agar belgilanmasa, xodim bloklanadi va tizimga kira olmaydi)
            </label>
          </div>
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
            <button
              className="btn-primary flex items-center gap-1.5"
              onClick={createUser}
              disabled={creating}
            >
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
              onChange={(e) => setNewUserData((d) => ({ ...d, full_name: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">Login / Email *</label>
              <input
                className="input"
                placeholder="masalan: sardor@crm.uz"
                value={newUserData.email}
                onChange={(e) => setNewUserData((d) => ({ ...d, email: e.target.value }))}
              />
            </div>

            <div>
              <label className="label font-bold text-neutral-800">Telefon</label>
              <input
                className="input"
                placeholder="+998 90 123 45 67"
                value={newUserData.phone}
                onChange={(e) => setNewUserData((d) => ({ ...d, phone: e.target.value }))}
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
                onChange={(e) => setNewUserData((d) => ({ ...d, password: e.target.value }))}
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
              onChange={(e) => setNewUserData((d) => ({ ...d, role: e.target.value as UserRole }))}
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

      {/* Manager Profile & 40% Commissions Financial Modal */}
      <ManagerProfileModal
        open={!!reportManagerId}
        onClose={() => setReportManagerId(null)}
        targetProfileId={reportManagerId || undefined}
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
