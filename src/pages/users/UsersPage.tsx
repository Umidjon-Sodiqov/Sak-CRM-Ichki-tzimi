import { useState, useMemo, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Loader2, Key, Eye, EyeOff, Copy, UserPlus, Sparkles, Link2, Mail, ShieldAlert, ShieldCheck, RotateCcw
} from 'lucide-react'
import {
  useProfiles,
  useUserRoleMappings,
  useCreateProfile,
  useUpdateProfile,
  useLinkLegacyProfileToAuth,
  useDeleteProfile,
  isValidAuthEmail,
} from '../../hooks/useProfiles'
import { banUserInCloud, unbanUserInCloud, isSuperAdminUser } from '../../lib/authAccessControl'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import toast from 'react-hot-toast'
import { collection, addDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { useClients } from '../../hooks/useClients'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import ManagerProfileModal from '../../components/modals/ManagerProfileModal'
import NewEmployeeWelcome from '../../components/notifications/NewEmployeeWelcome'
import { ToastCloseButton } from '../../components/notifications/GlobalToaster'
import ManagersKpiCards from '../../components/managers/ManagersKpiCards'
import ManagersAnalytics from '../../components/managers/ManagersAnalytics'
import ManagersTable from '../../components/managers/ManagersTable'
import ManagerDetailDrawer from '../../components/managers/ManagerDetailDrawer'
import StaffMigrationPanel from '../../components/managers/StaffMigrationPanel'
import EmployeeRecoveryModal from '../../components/managers/EmployeeRecoveryModal'
import { buildManagersDashboardData } from '../../components/managers/managerTypes'
import type { Profile, UserRole } from '../../types'

interface UsersPageProps {
  pageTitle?: string
}

export default function UsersPage({ pageTitle = 'Menejerlar' }: UsersPageProps = {}) {
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const { profile: currentProfile, user: currentUser, sendPasswordResetCode } = useAuth()
  const { data: profiles = [], isLoading, error, refetch } = useProfiles()
  const { data: roleMappings = [] } = useUserRoleMappings()
  const { data: allClients = [], isLoading: clientsLoading } = useClients({
    status: 'all',
    includeArchived: true,
  })
  const { settlements } = useDailySettlements()
  const createProfile = useCreateProfile()
  const updateProfile = useUpdateProfile()
  const linkLegacyProfile = useLinkLegacyProfileToAuth()
  const deleteProfile = useDeleteProfile()

  const [editTarget, setEditTarget] = useState<Profile | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null)
  const [drawerManagerId, setDrawerManagerId] = useState<string | null>(null)
  const [drawerDismissed, setDrawerDismissed] = useState(false)
  const [reportManagerId, setReportManagerId] = useState<string | null>(null)
  const [passwordModalTarget, setPasswordModalTarget] = useState<Profile | null>(null)
  const [sendingReset, setSendingReset] = useState(false)

  const [linkTarget, setLinkTarget] = useState<Profile | null>(null)
  const [linkEmail, setLinkEmail] = useState('')
  const [linkPassword, setLinkPassword] = useState('')
  const [linkManualUid, setLinkManualUid] = useState('')
  const [deactivateDuplicates, setDeactivateDuplicates] = useState(false)
  const [showLinkPassword, setShowLinkPassword] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [migrationAuditOpen, setMigrationAuditOpen] = useState(false)
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string
    pass: string
    name: string
    role: string
    mode?: 'created' | 'linked'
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
  }>({
    role: 'employee',
    is_active: true,
    full_name: '',
    phone: '',
    email: '',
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
    () => buildManagersDashboardData(profiles, allClients, settlements, roleMappings),
    [profiles, allClients, settlements, roleMappings]
  )

  // Deep-link or auto-select first manager on wide desktop so 3-column layout matches reference image immediately
  useEffect(() => {
    const queryManagerId = searchParams.get('manager')
    if (queryManagerId) {
      setDrawerManagerId(queryManagerId)
      setDrawerDismissed(false)
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('manager')
      setSearchParams(nextParams, { replace: true })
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

  const generateStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$'
    const length = 12
    const randomValues = new Uint32Array(length)
    crypto.getRandomValues(randomValues)
    let pass = ''
    for (let i = 0; i < length; i++) {
      pass += chars.charAt(randomValues[i] % chars.length)
    }
    return pass
  }

  const openEdit = (p: Profile) => {
    if (!isSuperAdmin) {
      toast.error("Faqat Super Admin xodim ma'lumotlarini o'zgartira oladi")
      return
    }
    setEditTarget(p)
    setFormData({
      role: p.role,
      is_active: p.is_active !== false,
      full_name: p.full_name,
      phone: p.phone || '',
      email: (p.email || '').trim(),
    })
  }

  const saveEdit = async () => {
    if (!editTarget) return
    if (!isSuperAdmin) {
      toast.error("Faqat Super Admin xodim ma'lumotlarini o'zgartira oladi")
      return
    }
    try {
      const cleanEmail = formData.email.trim().toLowerCase()

      if (cleanEmail && !isValidAuthEmail(cleanEmail)) {
        toast.error("Email formati noto'g'ri (masalan: ism@crm.uz)")
        return
      }

      const payload: Partial<Profile> = {
        full_name: formData.full_name.trim(),
        role: formData.role,
        is_active: formData.is_active,
        phone: formData.phone.trim() || null,
        email: cleanEmail || null,
      }

      await updateProfile.mutateAsync({ id: editTarget.id, data: payload })

      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: currentProfile?.id || currentUser?.uid || '',
          action: 'update',
          entity_type: 'user',
          entity_id: editTarget.id,
          description: `Super Admin ${editTarget.full_name} (${editTarget.role} -> ${formData.role}) ma'lumotlari va rolini yangiladi`,
          created_at: new Date().toISOString(),
        })
      } catch {}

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
  }

  const handleSendPasswordReset = async () => {
    if (!passwordModalTarget) return
    const targetEmail = (passwordModalTarget.email || '').trim().toLowerCase()
    if (!isValidAuthEmail(targetEmail)) {
      toast.error("Foydalanuvchi emaili yaroqli formatda emas.")
      return
    }
    setSendingReset(true)
    try {
      const { error: resetErr } = await sendPasswordResetCode(targetEmail)
      if (resetErr) {
        toast.error(resetErr.message)
      } else {
        toast.success(`${targetEmail} manziliga parolni tiklash havolasi yuborildi!`, {
          duration: 5000,
        })
        setPasswordModalTarget(null)
      }
    } finally {
      setSendingReset(false)
    }
  }

  const openLinkAuthModal = (p: Profile) => {
    if (!isSuperAdmin) {
      toast.error("Faqat Super Admin xodimni bazaga ulay oladi")
      return
    }
    const rawEmail = (p.email || '').trim().toLowerCase()
    // Never fabricate an email address; require Super Admin to enter a real verified email if missing/invalid
    const prefillEmail = isValidAuthEmail(rawEmail) ? rawEmail : ''
    const hasDuplicate =
      Boolean(prefillEmail) &&
      profiles.some(
        (other) =>
          other.id !== p.id &&
          !other.is_deleted &&
          !other.deleted_at &&
          (other.email || '').trim().toLowerCase() === prefillEmail
      )
    setLinkTarget(p)
    setLinkEmail(prefillEmail)
    setLinkPassword('')
    setLinkManualUid('')
    setDeactivateDuplicates(hasDuplicate)
    setShowLinkPassword(false)
  }

  const handleLinkLegacyAuth = async () => {
    if (!linkTarget) return
    const cleanEmail = linkEmail.trim().toLowerCase()
    const cleanPass = linkPassword.trim()
    const cleanUid = linkManualUid.trim()
    if (!isValidAuthEmail(cleanEmail)) {
      toast.error("Email formati noto'g'ri (masalan: umidjon@crm.uz ko'rinishida kiriting)")
      return
    }
    if (!cleanUid && cleanPass.length < 6) {
      toast.error("Parol kamida 6 ta belgidan iborat bo'lishi kerak (yoki mavjud UID kiriting)")
      return
    }
    try {
      await linkLegacyProfile.mutateAsync({
        targetProfile: linkTarget,
        email: cleanEmail,
        tempPassword: cleanPass,
        existingAuthUid: cleanUid || undefined,
        deactivateDuplicates,
      })
      if (cleanPass) {
        setCreatedCredentials({
          email: cleanEmail,
          pass: cleanPass,
          name: linkTarget.full_name,
          role: linkTarget.role,
          mode: 'linked',
        })
      }
      toast.success(`${linkTarget.full_name} (${cleanEmail}) bazaga muvaffaqiyatli ulandi!`, {
        duration: 5000,
      })
      setLinkTarget(null)
      refetch()
    } catch (err: any) {
      toast.error(err?.message || "Profilni bazaga ulashda xatolik")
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
          user_id: currentProfile?.id || currentUser?.uid || '',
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
      await deleteProfile.mutateAsync(deleteTarget.id)

      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: currentProfile?.id || currentUser?.uid || '',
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
    setNewUserData((d) => ({ ...d, password: generateStrongPassword() }))
  }

  const createUser = async () => {
    if (!newUserData.email || !newUserData.password || !newUserData.full_name) {
      toast.error("Barcha majburiy maydonlarni to'ldiring")
      return
    }
    const cleanPassword = newUserData.password.trim()
    if (cleanPassword.length < 6) {
      toast.error("Parol kamida 6 ta belgidan iborat bo'lishi kerak")
      return
    }

    const normalizedEmail = newUserData.email.includes('@')
      ? newUserData.email.trim().toLowerCase()
      : `${newUserData.email.trim().toLowerCase()}@crm.uz`

    if (!isValidAuthEmail(normalizedEmail)) {
      toast.error("Email formati noto'g'ri (masalan: sardor@crm.uz ko'rinishida kiriting)")
      return
    }

    setCreating(true)
    try {
      const created = await createProfile.mutateAsync({
        full_name: newUserData.full_name.trim(),
        email: normalizedEmail,
        password: cleanPassword,
        phone: newUserData.phone?.trim() || '',
        role: newUserData.role,
      })

      setCreatedCredentials({
        email: normalizedEmail,
        pass: cleanPassword,
        name: created.profile.full_name,
        role: created.profile.role,
        mode: 'created',
      })

      setDrawerManagerId(created.profile.id)
      setDrawerDismissed(false)
      toast.success(`Xodim muvaffaqiyatli qo'shildi va Firestore da tasdiqlandi (${created.profile.role})`)
      setCreateOpen(false)
      setNewUserData({ email: '', password: '', full_name: '', phone: '', role: 'manager' })
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    } finally {
      setCreating(false)
    }
  }

  const copyLogin = (email: string, name: string, id: string) => {
    navigator.clipboard.writeText(`CRM Tizimi\nXodim: ${name}\nLogin: ${email}`)
    setCopiedKey(id)
    toast.success(`${name} logini nusxalandi`)
    setTimeout(() => setCopiedKey(null), 2500)
  }

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Page Header & Super Admin Action Strip */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-lg font-extrabold text-[#151A35] dark:text-white tracking-tight font-display">
            {pageTitle}
          </h1>
        </div>

        {isSuperAdmin && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setRecoveryOpen(true)}
              className="h-9 px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-500/40 hover:bg-emerald-50 dark:hover:bg-slate-700 text-[#151A35] dark:text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
            >
              <RotateCcw size={14} className="text-emerald-600 dark:text-emerald-400" />
              <span>Xodimni tiklash</span>
            </button>
            <button
              type="button"
              onClick={() => setMigrationAuditOpen(true)}
              className="h-9 px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-500/40 hover:bg-indigo-50 dark:hover:bg-slate-700 text-[#151A35] dark:text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
            >
              <ShieldCheck size={14} className="text-indigo-600 dark:text-indigo-400" />
              <span>Barcha xodimlarni Firebase&apos;ga qo&apos;shish</span>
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
              <p className="font-bold text-sm">
                {createdCredentials.mode === 'linked'
                  ? 'Mavjud profil Firebase Authentication bilan muvaffaqiyatli bog‘landi!'
                  : 'Yangi xodim hisobi muvaffaqiyatli yaratildi!'}
              </p>
            </div>
            <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
              Xodim: <strong>{createdCredentials.name}</strong> ({createdCredentials.role}) · Login:{' '}
              <code className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded font-mono font-bold text-[#151A35] dark:text-white border border-emerald-200">
                {createdCredentials.email}
              </code>{' '}
              · Vaqtinchalik parol:{' '}
              <code className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded font-mono font-bold text-[#151A35] dark:text-white border border-emerald-200">
                {createdCredentials.pass}
              </code>
            </p>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300/90 mt-1">
              Diqqat: Parol bazada shifrlangan holda saqlanadi va xavfsizlik sababli faqat hozir bir marta ko‘rsatilmoqda.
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
                toast.success('Login va vaqtinchalik parol nusxalandi')
              }}
              className="px-3 py-1.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Copy size={13} />
              <span>Nusxalash</span>
            </button>
            <ToastCloseButton
              tone="light"
              onDismiss={() => setCreatedCredentials(null)}
              className="text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
            />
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
            copiedKey={copiedKey}
            onRefetch={() => refetch()}
            onSelectManager={(id) => {
              setDrawerManagerId(id)
              setDrawerDismissed(false)
            }}
            onOpenFinancialReport={(id) => setReportManagerId(id)}
            onEdit={openEdit}
            onChangePassword={openPasswordModal}
            onLinkAuth={openLinkAuthModal}
            onToggleBlock={toggleBlockUser}
            onDelete={(p) => setDeleteTarget(p)}
            onCopyLogin={copyLogin}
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
            onLinkAuth={openLinkAuthModal}
            onToggleBlock={toggleBlockUser}
            onDelete={(p) => setDeleteTarget(p)}
            onCopyLogin={copyLogin}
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
          onLinkAuth={openLinkAuthModal}
          onToggleBlock={toggleBlockUser}
          onDelete={(p) => setDeleteTarget(p)}
          onCopyLogin={copyLogin}
        />
      )}

      {/* Password Reset Guidance Modal (Firebase Auth compliant) */}
      <Modal
        open={!!passwordModalTarget}
        onClose={() => setPasswordModalTarget(null)}
        title={`Parolni tiklash: ${passwordModalTarget?.full_name}`}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPasswordModalTarget(null)}>
              Yopish
            </button>
            {passwordModalTarget?.email &&
              !passwordModalTarget.email.toLowerCase().endsWith('.local') &&
              !passwordModalTarget.email.toLowerCase().endsWith('@crm.uz') && (
                <button
                  className="btn-primary flex items-center gap-1.5"
                  onClick={handleSendPasswordReset}
                  disabled={sendingReset}
                >
                  {sendingReset ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                  <span>Tiklash xatini yuborish</span>
                </button>
              )}
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-200 text-indigo-950 space-y-1">
            <p className="font-bold">Xodim: {passwordModalTarget?.full_name}</p>
            <p>
              Login: <code className="font-mono font-bold">{passwordModalTarget?.email || '—'}</code>
            </p>
          </div>

          {passwordModalTarget?.email &&
          !passwordModalTarget.email.toLowerCase().endsWith('.local') &&
          !passwordModalTarget.email.toLowerCase().endsWith('@crm.uz') ? (
            <p className="text-neutral-600 leading-relaxed">
              Parollar Firebase Authentication tomonidan shifrlanadi. Ushbu haqiqiy email manziliga
              parolni tiklash havolasini yuborishingiz mumkin.
            </p>
          ) : (
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 space-y-1.5 leading-relaxed">
              <div className="flex items-center gap-1.5 font-bold">
                <ShieldAlert size={14} />
                <span>Ichki CRM login (@crm.uz / @crm.local)</span>
              </div>
              <p>
                Parollar endi ochiq ko‘rinishda saqlanmaydi. Xodim o‘z parolini tizimga kirgach{' '}
                <strong>Sozlamalar → Xavfsizlik</strong> bo‘limida o‘zgartirishi mumkin.
              </p>
            </div>
          )}
        </div>
      </Modal>

      {/* Link Legacy Profile 1-by-1 to Auth & Database Modal */}
      <Modal
        open={!!linkTarget}
        onClose={() => setLinkTarget(null)}
        title={`Hisobni bazaga ulash: ${linkTarget?.full_name}`}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setLinkTarget(null)}>
              {t('cancel')}
            </button>
            <button
              className="btn-primary flex items-center gap-1.5"
              onClick={handleLinkLegacyAuth}
              disabled={linkLegacyProfile.isPending}
            >
              {linkLegacyProfile.isPending ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Link2 size={14} />
              )}
              <span>Bazaga ulash</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
            Mavjud profil ID (<strong>{linkTarget?.id.slice(0, 12)}...</strong>) va barcha eski mijozlar,
            arizalar hamda 40% ulushlar to‘liq saqlanib qoladi. Agar email tizimda allaqachon ro‘yxatdan
            o‘tgan bo‘lsa, uning amaldagi parolini kiriting — hisob avtomatik ulanadi.
          </div>

          {linkTarget?.email && !isValidAuthEmail(linkTarget.email) && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Diqqat: Eski profildagi email (<code>{linkTarget.email}</code>) yaroqli domen formatida emas.
              Masalan <code>@crm.uz</code> ko‘rinishida to‘g‘ri email kiriting.
            </div>
          )}

          {linkTarget &&
            isValidAuthEmail(linkEmail) &&
            profiles.some(
              (other) =>
                other.id !== linkTarget.id &&
                !other.is_deleted &&
                !other.deleted_at &&
                (other.email || '').trim().toLowerCase() === linkEmail.trim().toLowerCase()
            ) && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deactivateDuplicates}
                  onChange={(e) => setDeactivateDuplicates(e.target.checked)}
                  className="mt-0.5 rounded text-amber-600"
                />
                <span>
                  Ushbu email (<strong>{linkEmail.trim().toLowerCase()}</strong>) bilan dublikat profil
                  topildi. Dublikat yozuvni nofaol qilib, ushbu asosiy profilni bazaga ulash.
                </span>
              </label>
            )}

          <div>
            <label className="label font-bold text-neutral-800">Kirish Emaili *</label>
            <input
              className="input font-mono"
              value={linkEmail}
              onChange={(e) => setLinkEmail(e.target.value)}
              placeholder="masalan: umidjon@crm.uz"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label font-bold text-neutral-800 mb-0">
                Parol (mavjud yoki yangi, min 6 belgi)
              </label>
              <button
                type="button"
                onClick={() => setLinkPassword(generateStrongPassword())}
                className="text-xs font-semibold text-primary-600 hover:text-primary-700 flex items-center gap-1"
              >
                <Key size={12} />
                Tasodifiy generatsiya
              </button>
            </div>
            <div className="relative">
              <input
                className="input pr-10 font-mono font-bold"
                type={showLinkPassword ? 'text' : 'password'}
                value={linkPassword}
                onChange={(e) => setLinkPassword(e.target.value)}
                placeholder="Mavjud hisob paroli yoki yangi parol"
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
                onClick={() => setShowLinkPassword((v) => !v)}
              >
                {showLinkPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <p className="text-[11px] text-neutral-500 mt-1">
              Hisob yangi bo‘lsa shu parol bilan ochiladi; allaqachon mavjud bo‘lsa parol tekshirilib,
              bazaga avtomatik ulanadi. Parol bazada ochiq holda saqlanmaydi.
            </p>
          </div>

          <div>
            <label className="label font-bold text-neutral-800">
              Yoki mavjud Auth UID (ixtiyoriy — parolsiz ulash uchun)
            </label>
            <input
              className="input font-mono text-xs"
              value={linkManualUid}
              onChange={(e) => setLinkManualUid(e.target.value)}
              placeholder="Bo'sh qoldiring (parol kiritilgan bo'lsa avtomatik aniqlanadi)"
            />
          </div>
        </div>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title="Xodim ma'lumotlari & Rolini tahrirlash"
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
            Xodim hisobi Firebase Authentication tizimida shifrlangan parol bilan yaratiladi va ushbu login-parol orqali darhol tizimga kira oladi.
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

      {/* Super Admin Client-Side Firebase Auth Migration Modal */}
      {isSuperAdmin && (
        <StaffMigrationPanel
          open={migrationAuditOpen}
          onClose={() => setMigrationAuditOpen(false)}
          profiles={profiles}
          clients={allClients}
          actorProfileId={currentUserId || ''}
          onEditProfile={(profile) => openEdit(profile)}
          onLinkProfile={(profile) => openLinkAuthModal(profile)}
          onMigrationSuccess={() => {
            void refetch()
          }}
        />
      )}

      {/* Super Admin Safe In-Place Employee Recovery Modal (e.g. Rayxona) */}
      {isSuperAdmin && (
        <EmployeeRecoveryModal
          open={recoveryOpen}
          onClose={() => setRecoveryOpen(false)}
          actorProfileId={currentUserId || ''}
          onRestored={() => {
            void refetch()
          }}
        />
      )}
    </div>
  )
}
