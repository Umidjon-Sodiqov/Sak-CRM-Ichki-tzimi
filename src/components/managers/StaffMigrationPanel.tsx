import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Link2,
  Loader2,
  Mail,
  Pencil,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import Modal from '../ui/Modal'
import {
  buildClientMigrationReport,
  extractFirebaseErrorInfo,
  fetchLiveStaffMigrationPlan,
  migrateSingleEmployeeClientSide,
  type ClientMigrationItemResult,
  type LiveStaffMigrationPlan,
} from '../../lib/clientStaffMigration'
import {
  redactSensitiveFields,
  type ManagerAuditRecord,
  type ManagerRelationshipCounts,
} from '../../lib/managerMigration'
import type { Client, Profile } from '../../types'

interface StaffMigrationPanelProps {
  open: boolean
  onClose: () => void
  profiles: Profile[]
  clients: Client[]
  actorProfileId: string
  onEditProfile: (profile: Profile) => void
  onLinkProfile?: (profile: Profile) => void
  onMigrationSuccess: () => void
}

const PLAN_CATEGORY_META: Record<
  ManagerAuditRecord['category'],
  { label: string; className: string }
> = {
  ALREADY_MIGRATED: {
    label: "Firebase'da mavjud",
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  ACTIVE_UNMIGRATED: {
    label: 'Ro‘yxatga olishga tayyor',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  MISSING_EMAIL: {
    label: 'MISSING_EMAIL',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  DUPLICATE_OR_INVALID: {
    label: 'MANUAL_REVIEW',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  MANUAL_REVIEW: {
    label: 'MANUAL_REVIEW',
    className: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  INACTIVE: {
    label: 'Nofaol (o‘tkaziladi)',
    className: 'bg-neutral-100 text-neutral-600 border-neutral-200',
  },
  DELETED: {
    label: "O'chirilgan",
    className: 'bg-neutral-100 text-neutral-500 border-neutral-200',
  },
}

const OUTCOME_BADGE: Record<
  ClientMigrationItemResult['status'],
  { label: string; className: string }
> = {
  ALREADY_REGISTERED: {
    label: 'Allaqachon mavjud',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REUSED_AND_LINKED: {
    label: 'Mavjud Auth bog‘landi ✓',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  NEWLY_REGISTERED_AND_LINKED: {
    label: 'Yaratildi va bog‘landi ✓',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  MISSING_EMAIL: {
    label: 'MISSING_EMAIL',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  MANUAL_REVIEW: {
    label: 'MANUAL_REVIEW',
    className: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  SKIPPED_INACTIVE_OR_DELETED: {
    label: 'O‘tkazib yuborildi',
    className: 'bg-neutral-100 text-neutral-600 border-neutral-200',
  },
  FAILED: {
    label: 'Xatolik (FAILED)',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
}

export default function StaffMigrationPanel({
  open,
  onClose,
  profiles,
  clients,
  actorProfileId,
  onEditProfile,
  onLinkProfile,
  onMigrationSuccess,
}: StaffMigrationPanelProps) {
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [plan, setPlan] = useState<LiveStaffMigrationPlan | null>(null)
  const [confirmChecked, setConfirmChecked] = useState(false)
  const [running, setRunning] = useState(false)
  const [progressText, setProgressText] = useState<string | null>(null)
  const [resultsMap, setResultsMap] = useState<Map<string, ClientMigrationItemResult>>(new Map())
  const [executionFinished, setExecutionFinished] = useState(false)

  const relationshipsByProfileId = useMemo(() => {
    const relMap = new Map<string, ManagerRelationshipCounts>()
    const ensure = (id: string) => {
      let entry = relMap.get(id)
      if (!entry) {
        entry = {
          assignedClients: 0,
          archivedClients: 0,
          clientUsers: 0,
          payments: 0,
          expenses: 0,
          commissions: 0,
          settlements: 0,
          activityLogs: 0,
          notifications: 0,
        }
        relMap.set(id, entry)
      }
      return entry
    }

    for (const c of clients) {
      const owners = new Set<string>(
        [c.assigned_to || '', c.created_by || ''].map((x) => x.trim()).filter(Boolean)
      )
      owners.forEach((id) => {
        if (c.is_archived) ensure(id).archivedClients += 1
        else ensure(id).assignedClients += 1
      })
    }
    return relMap
  }, [clients])

  const loadLivePlan = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const livePlan = await fetchLiveStaffMigrationPlan(relationshipsByProfileId)
      setPlan(livePlan)
    } catch (err) {
      const info = extractFirebaseErrorInfo(err)
      setLoadError(`Firestore ma'lumotlarini o'qishda xatolik (${info.code}): ${info.message}`)
      setPlan(null)
    } finally {
      setLoading(false)
    }
  }, [relationshipsByProfileId])

  useEffect(() => {
    if (open) {
      setConfirmChecked(false)
      setResultsMap(new Map())
      setExecutionFinished(false)
      setProgressText(null)
      void loadLivePlan()
    }
  }, [open, loadLivePlan])

  const report = useMemo(() => {
    return buildClientMigrationReport(plan?.activeStaff || [], resultsMap)
  }, [plan, resultsMap])

  const awaitingCount = useMemo(() => {
    if (!plan) return 0
    return plan.awaitingRegistration.filter((s) => !resultsMap.has(s.profileId)).length
  }, [plan, resultsMap])

  const handleDownloadBackup = () => {
    if (!plan) return
    const payload = {
      created_at: new Date().toISOString(),
      source: 'firebase_client_super_admin_session',
      metrics: report,
      profiles_snapshot: plan.rawProfilesSnapshot.map((p) =>
        redactSensitiveFields(p as Record<string, unknown>)
      ),
      user_roles_snapshot: plan.rawUserRolesSnapshot.map((r) =>
        redactSensitiveFields(r as unknown as Record<string, unknown>)
      ),
      plan_classification: plan.activeStaff.map((s) => ({
        profileId: s.profileId,
        fullName: s.fullName,
        email: s.email || null,
        role: s.role,
        category: s.category,
        linkedUid: s.linkedUid,
        reasons: s.reasons,
        investigationNotes: s.investigationNotes,
      })),
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const a = document.createElement('a')
    a.href = url
    a.download = `sak_crm_firebase_employees_backup_${stamp}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("Zaxira nusxa (parollarsiz JSON) yuklab olindi!")
  }

  const handleRunMigration = async () => {
    if (!plan || running) return
    if (plan.awaitingRegistration.length === 0) {
      toast.success("Ro'yxatdan o'tkazish uchun kutilayotgan mos xodim qolmagan.")
      return
    }

    setRunning(true)
    setExecutionFinished(false)
    const nextResults = new Map<string, ClientMigrationItemResult>()

    // Seed non-eligible staff with their exact audit classification so the final report reflects every employee
    for (const s of plan.activeStaff) {
      if (s.category === 'ALREADY_MIGRATED') {
        nextResults.set(s.profileId, {
          profileId: s.profileId,
          fullName: s.fullName,
          email: s.email,
          role: s.role,
          status: 'ALREADY_REGISTERED',
          uid: s.linkedUid,
          verified: Boolean(s.linkedUid),
          resetEmailSent: false,
          message: `Allaqachon bog'langan (UID: ${s.linkedUid || '—'}).`,
        })
      } else if (s.category === 'MISSING_EMAIL') {
        nextResults.set(s.profileId, {
          profileId: s.profileId,
          fullName: s.fullName,
          email: '',
          role: s.role,
          status: 'MISSING_EMAIL',
          uid: null,
          verified: false,
          resetEmailSent: false,
          message: 'MISSING_EMAIL: Haqiqiy email kiritilmagan — o‘tkazib yuborildi.',
        })
      } else if (s.category === 'DUPLICATE_OR_INVALID' || s.category === 'MANUAL_REVIEW') {
        nextResults.set(s.profileId, {
          profileId: s.profileId,
          fullName: s.fullName,
          email: s.email,
          role: s.role,
          status: 'MANUAL_REVIEW',
          uid: s.linkedUid,
          verified: false,
          resetEmailSent: false,
          message: s.reasons.join(' '),
        })
      } else if (s.category === 'INACTIVE' || s.category === 'DELETED') {
        nextResults.set(s.profileId, {
          profileId: s.profileId,
          fullName: s.fullName,
          email: s.email,
          role: s.role,
          status: 'SKIPPED_INACTIVE_OR_DELETED',
          uid: s.linkedUid,
          verified: false,
          resetEmailSent: false,
          message: s.reasons.join(' '),
        })
      }
    }
    setResultsMap(new Map(nextResults))

    let linkedCount = 0
    let failedCount = 0

    try {
      const targets = plan.awaitingRegistration
      for (let i = 0; i < targets.length; i++) {
        const record = targets[i]
        setProgressText(
          `${i + 1} / ${targets.length}: ${record.fullName} (${record.email}) tekshirilmoqda va bog'lanmoqda...`
        )
        const outcome = await migrateSingleEmployeeClientSide({
          record,
          actorProfileId,
        })
        nextResults.set(record.profileId, outcome)
        setResultsMap(new Map(nextResults))

        if (
          (outcome.status === 'NEWLY_REGISTERED_AND_LINKED' ||
            outcome.status === 'REUSED_AND_LINKED') &&
          outcome.verified
        ) {
          linkedCount++
        } else if (outcome.status === 'FAILED') {
          failedCount++
        }
      }

      setExecutionFinished(true)
      setConfirmChecked(false)
      setProgressText(null)

      if (failedCount === 0) {
        toast.success(
          linkedCount > 0
            ? `${linkedCount} ta xodim Firebase Authentication'ga qo'shildi va bog'landi!`
            : "Tekshiruv yakunlandi (yangi hisob yaratishga hojat qolmadi)."
        )
      } else {
        toast.error(
          `Jarayon tugadi: ${linkedCount} ta bog'landi, ${failedCount} ta xatolik yuz berdi.`
        )
      }

      await loadLivePlan()
      onMigrationSuccess()
    } finally {
      setRunning(false)
      setProgressText(null)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!running) onClose()
      }}
      title="Xodimlarni Firebase Authentication'ga qo'shish"
      size="xl"
      footer={
        <div className="flex items-center justify-between w-full gap-2 flex-wrap">
          <button
            type="button"
            disabled={!plan || running}
            onClick={handleDownloadBackup}
            className="btn-secondary flex items-center gap-1.5 text-xs disabled:opacity-50"
          >
            <Download size={14} />
            <span>Zaxira nusxa (JSON)</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadLivePlan()}
              disabled={loading || running}
              className="btn-secondary flex items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Qayta tekshirish</span>
            </button>
            <button
              type="button"
              disabled={running}
              onClick={onClose}
              className="btn-primary text-xs disabled:opacity-50"
            >
              Yopish
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Session & Security Guarantee Banner */}
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={16} className="text-emerald-600 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="font-bold">
                To‘g‘ridan-to‘g‘ri Firebase SDK (Super Admin sessiyasi uzilmaydi)
              </p>
              <p className="text-[11px] text-emerald-900 leading-relaxed">
                Yangi hisoblar alohida izolyatsiyalangan (in-memory) Firebase Auth ilovasi orqali
                yaratiladi va har bir xodimga parol o‘rnatish xati yuboriladi. Parollar hech qayerda
                saqlanmaydi va ko‘rsatilmaydi. Mavjud profil ID, rol va 40% ulushlar o‘zgarmaydi.
              </p>
            </div>
          </div>
          {loading && <Loader2 size={16} className="animate-spin text-emerald-700 shrink-0" />}
        </div>

        {loadError && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
            <ShieldAlert size={16} className="text-rose-600 mt-0.5 shrink-0" />
            <div>
              <p className="font-bold">Firestore ruxsat yoki ulanish xatoligi</p>
              <p className="mt-0.5">{loadError}</p>
            </div>
          </div>
        )}

        {/* Live Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
            <p className="text-[10px] text-neutral-500 font-semibold">Jami xodimlar</p>
            <p className="text-lg font-extrabold text-neutral-900">{report.totalEmployees}</p>
            <p className="text-[10px] text-neutral-500">
              {report.managers} men · {report.superAdmins} admin
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
            <p className="text-[10px] text-emerald-700 font-semibold">Auth&apos;da mavjud</p>
            <p className="text-lg font-extrabold text-emerald-900">{report.alreadyRegistered}</p>
            <p className="text-[10px] text-emerald-700">Qayta ishlatiladi</p>
          </div>
          <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
            <p className="text-[10px] text-indigo-700 font-semibold">Kutilmoqda</p>
            <p className="text-lg font-extrabold text-indigo-900">{awaitingCount}</p>
            <p className="text-[10px] text-indigo-700">Yaratishga tayyor</p>
          </div>
          <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200">
            <p className="text-[10px] text-teal-700 font-semibold">Bog‘landi</p>
            <p className="text-lg font-extrabold text-teal-900">{report.successfullyLinked}</p>
            <p className="text-[10px] text-teal-700">Tasdiqlangan UID</p>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
            <p className="text-[10px] text-amber-800 font-semibold">MISSING_EMAIL</p>
            <p className="text-lg font-extrabold text-amber-900">{report.missingEmail}</p>
            <p className="text-[10px] text-amber-800">Email kiritilmagan</p>
          </div>
          <div className="p-2.5 rounded-xl bg-orange-50 border border-orange-200">
            <p className="text-[10px] text-orange-800 font-semibold">Dublikat / Ziddiyat</p>
            <p className="text-lg font-extrabold text-orange-900">
              {report.duplicateOrConflicting}
            </p>
            <p className="text-[10px] text-orange-800">MANUAL_REVIEW</p>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
            <p className="text-[10px] text-rose-700 font-semibold">Xatoliklar</p>
            <p className="text-lg font-extrabold text-rose-900">{report.failed}</p>
            <p className="text-[10px] text-rose-700">Rad etilgan</p>
          </div>
        </div>

        {/* Migration Plan & Confirmation Box */}
        {plan && (
          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1">
                <p className="text-xs font-bold text-indigo-950">
                  Migratsiya rejasi ({plan.awaitingRegistration.length} ta mos xodim tayyor)
                </p>
                <p className="text-[11px] text-indigo-900 leading-relaxed">
                  {plan.awaitingRegistration.length > 0 ? (
                    <>
                      Tasdiqlaganingizdan so‘ng har bir mos xodim <strong>birma-bir</strong>{' '}
                      Firebase Authentication&apos;da ro‘yxatdan o‘tkaziladi,{' '}
                      <code className="font-mono">user_roles/&#123;uid&#125;</code> hujjati asl{' '}
                      <code className="font-mono">profile_id</code> va roliga bog‘lanadi hamda
                      qayta o‘qib tasdiqlanadi.
                    </>
                  ) : (
                    <>
                      Avtomatik ro‘yxatdan o‘tkaziladigan qolgan xodim yo‘q. Agar quyida{' '}
                      <strong>MISSING_EMAIL</strong> bo‘lsa, avval xodim profiliga haqiqiy email
                      kiriting va qayta tekshiring.
                    </>
                  )}
                </p>
              </div>

              <button
                type="button"
                disabled={
                  running ||
                  loading ||
                  plan.awaitingRegistration.length === 0 ||
                  !confirmChecked
                }
                onClick={() => void handleRunMigration()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#635BFF] to-[#7C69EF] hover:from-[#544CF0] hover:to-[#6E5AE6] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
              >
                {running ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <UserCheck size={14} />
                )}
                <span>Barcha xodimlarni Firebase&apos;ga qo&apos;shish</span>
              </button>
            </div>

            {plan.awaitingRegistration.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-indigo-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  disabled={running}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                <span className="font-semibold">
                  Yuqoridagi migratsiya rejasini tekshirdim: mavjud profil ID, rollar va moliyaviy
                  ma&apos;lumotlar saqlangan holda {plan.awaitingRegistration.length} ta xodimni
                  Firebase&apos;ga ulashni tasdiqlayman.
                </span>
              </label>
            )}

            {progressText && (
              <div className="p-2.5 rounded-lg bg-white border border-indigo-200 text-xs text-indigo-900 flex items-center gap-2 font-semibold">
                <Loader2 size={14} className="animate-spin text-indigo-600 shrink-0" />
                <span>{progressText}</span>
              </div>
            )}
          </div>
        )}

        {/* Per-Employee Live Plan & Execution Table */}
        <div className="overflow-x-auto rounded-xl border border-neutral-200">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] text-neutral-600 uppercase">
                <th className="py-2.5 px-3 font-bold">Xodim & Profile ID</th>
                <th className="py-2.5 px-3 font-bold">Rol</th>
                <th className="py-2.5 px-3 font-bold">Email / Telefon</th>
                <th className="py-2.5 px-3 font-bold">Reja / Natija</th>
                <th className="py-2.5 px-3 font-bold">Tafsilotlar & UID</th>
                <th className="py-2.5 px-3 font-bold text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {!plan && !loading && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-neutral-500">
                    Ma&apos;lumot yuklanmadi. Qayta tekshirish tugmasini bosing.
                  </td>
                </tr>
              )}
              {(plan?.activeStaff || []).map((staff) => {
                const outcome = resultsMap.get(staff.profileId)
                const badge = outcome
                  ? OUTCOME_BADGE[outcome.status]
                  : PLAN_CATEGORY_META[staff.category]
                const matchedProfile = profiles.find((p) => p.id === staff.profileId)
                const displayUid = outcome?.uid || staff.linkedUid
                const isSelfSuperAdminReuse =
                  !outcome &&
                  staff.category === 'ACTIVE_UNMIGRATED' &&
                  Boolean(plan?.currentAdminEmail) &&
                  plan?.currentAdminEmail === staff.email

                return (
                  <tr key={staff.profileId} className="hover:bg-neutral-50/70 align-top">
                    <td className="py-2.5 px-3">
                      <p className="font-bold text-neutral-900">{staff.fullName}</p>
                      <code className="text-[10px] text-neutral-500 font-mono">
                        {staff.profileId}
                      </code>
                      <p className="text-[10px] text-neutral-500 mt-0.5">
                        Mijozlar:{' '}
                        {staff.relationships.assignedClients + staff.relationships.archivedClients}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[11px]">
                        {staff.role}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-mono text-[11px] text-neutral-800">
                        {staff.email || (
                          <span className="text-amber-700 font-sans font-semibold">
                            Email kiritilmagan
                          </span>
                        )}
                      </p>
                      {staff.phone && (
                        <p className="text-[10px] text-neutral-500">{staff.phone}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 space-y-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${badge.className}`}
                      >
                        {outcome?.status === 'FAILED' ? (
                          <XCircle size={11} />
                        ) : staff.category === 'ALREADY_MIGRATED' ||
                          outcome?.status === 'NEWLY_REGISTERED_AND_LINKED' ||
                          outcome?.status === 'REUSED_AND_LINKED' ? (
                          <CheckCircle2 size={11} />
                        ) : (
                          <AlertTriangle size={11} />
                        )}
                        {badge.label}
                      </span>
                      {isSelfSuperAdminReuse && (
                        <p className="text-[10px] text-indigo-700 font-medium">
                          Joriy Super Admin UID qayta ishlatiladi
                        </p>
                      )}
                      {outcome?.resetEmailSent && (
                        <p className="text-[10px] text-emerald-700 flex items-center gap-1">
                          <Mail size={10} /> Parol tiklash xati yuborildi
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 max-w-sm space-y-1">
                      {displayUid && (
                        <p className="text-[10px] font-mono text-emerald-700 break-all">
                          UID: {displayUid} → {staff.profileId}
                        </p>
                      )}
                      {outcome ? (
                        <>
                          <p
                            className={`text-[11px] leading-snug ${
                              outcome.status === 'FAILED'
                                ? 'text-rose-700 font-semibold'
                                : 'text-neutral-700'
                            }`}
                          >
                            {outcome.message}
                          </p>
                          {outcome.resetEmailNote && !outcome.resetEmailSent && (
                            <p className="text-[10px] text-amber-800">{outcome.resetEmailNote}</p>
                          )}
                        </>
                      ) : (
                        staff.reasons.map((r, idx) => (
                          <p key={idx} className="text-[11px] text-neutral-600 leading-snug">
                            {r}
                          </p>
                        ))
                      )}
                      {staff.investigationNotes.map((note, idx) => (
                        <p
                          key={`inv-${idx}`}
                          className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-1 leading-snug"
                        >
                          {note}
                        </p>
                      ))}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {staff.category === 'MISSING_EMAIL' && matchedProfile ? (
                        <button
                          type="button"
                          disabled={running}
                          onClick={() => {
                            onClose()
                            onEditProfile(matchedProfile)
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Pencil size={11} />
                          <span>Email kiritish</span>
                        </button>
                      ) : staff.category === 'ALREADY_MIGRATED' ||
                        outcome?.status === 'NEWLY_REGISTERED_AND_LINKED' ||
                        outcome?.status === 'REUSED_AND_LINKED' ? (
                        <span className="text-[11px] font-semibold text-emerald-700">Tayyor ✓</span>
                      ) : matchedProfile && onLinkProfile ? (
                        <button
                          type="button"
                          disabled={running}
                          onClick={() => {
                            onClose()
                            onLinkProfile(matchedProfile)
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-800 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Link2 size={11} />
                          <span>Bazaga ulash</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-neutral-400">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Section 8 — Final Report Table (shown live after execution or anytime when viewing summary) */}
        {executionFinished && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2">
            <p className="text-xs font-extrabold text-emerald-950">Yakuniy Migratsiya Hisoboti</p>
            <div className="overflow-x-auto bg-white rounded-lg border border-emerald-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-emerald-50/70 border-b border-emerald-200 text-[11px] text-emerald-900">
                    <th className="py-2 px-3 font-bold">Ko‘rsatkich (Metric)</th>
                    <th className="py-2 px-3 font-bold text-right">Natija (Result)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  <tr>
                    <td className="py-1.5 px-3">Total employees</td>
                    <td className="py-1.5 px-3 text-right font-bold">{report.totalEmployees}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3">Managers</td>
                    <td className="py-1.5 px-3 text-right font-bold">{report.managers}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3">Super Admins</td>
                    <td className="py-1.5 px-3 text-right font-bold">{report.superAdmins}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3">Already registered</td>
                    <td className="py-1.5 px-3 text-right font-bold text-emerald-700">
                      {report.alreadyRegistered}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3">Newly registered</td>
                    <td className="py-1.5 px-3 text-right font-bold text-indigo-700">
                      {report.newlyRegistered}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3">Successfully linked</td>
                    <td className="py-1.5 px-3 text-right font-bold text-teal-700">
                      {report.successfullyLinked}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3">Missing email</td>
                    <td className="py-1.5 px-3 text-right font-bold text-amber-800">
                      {report.missingEmail}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3">Duplicate/conflicting</td>
                    <td className="py-1.5 px-3 text-right font-bold text-orange-800">
                      {report.duplicateOrConflicting}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3">Failed</td>
                    <td className="py-1.5 px-3 text-right font-bold text-rose-700">
                      {report.failed}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
