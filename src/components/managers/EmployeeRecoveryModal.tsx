import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import Modal from '../ui/Modal'
import {
  investigateMissingEmployeeLive,
  restoreEmployeeInPlace,
  type EmployeeRecoveryCandidate,
  type EmployeeRecoveryCause,
  type EmployeeRecoveryInvestigationReport,
  type RestoreEmployeeInPlaceResult,
} from '../../lib/employeeRecovery'
import { isValidMigrationEmail } from '../../lib/managerMigration'
import { provisionFirebaseAuthUser } from '../../hooks/useProfiles'
import type { UserRole } from '../../types'

interface EmployeeRecoveryModalProps {
  open: boolean
  onClose: () => void
  actorProfileId: string
  onRestored: () => void
}

const CAUSE_LABELS: Record<EmployeeRecoveryCause, { label: string; className: string }> = {
  SOFT_DELETED_IN_PROFILES: {
    label: "profiles da o'chirilgan (soft-delete)",
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  OVERWRITTEN_BY_COLLATERAL_TOMBSTONE: {
    label: "Boshqa o'chirish bilan ustidan yozilgan (tombstone)",
    className: 'bg-rose-100 text-rose-800 border-rose-300',
  },
  BLOCKED_IN_AUTH_BANS: {
    label: 'auth_bans da bloklangan',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  COLLATERAL_PREFIX_OR_NAME_BAN: {
    label: 'Umumiy prefiks (rayxona) bloki',
    className: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  LISTED_IN_DELETED_REGISTRY: {
    label: 'deleted_registry da mavjud',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  HIDDEN_BY_LOCAL_DELETED_IDS: {
    label: 'localStorage da yashirilgan',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  MARKED_INACTIVE: {
    label: 'Nofaol (is_active: false)',
    className: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  },
  MISSING_USER_ROLE_LINK: {
    label: "user_roles UID bog'lanishi yo'q",
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  USER_ROLE_PROFILE_MISMATCH: {
    label: 'user_roles profile_id / holat nomuvofiqligi',
    className: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  PROFILE_DOC_MISSING_HISTORICAL_REFS_EXIST: {
    label: "Profil hujjati o'chirilgan (tarixiy yozuvlar saqlangan)",
    className: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  ACTIVE_AND_VISIBLE: {
    label: "Faol va ro'yxatda ko'rinmoqda",
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
}

interface CandidateDraft {
  email: string
  fullName: string
  phone: string
  role: UserRole
  authUid: string
  authPassword: string
}

export default function EmployeeRecoveryModal({
  open,
  onClose,
  actorProfileId,
  onRestored,
}: EmployeeRecoveryModalProps) {
  const [searchQuery, setSearchQuery] = useState('rayxona')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<EmployeeRecoveryInvestigationReport | null>(null)
  const [backupDownloaded, setBackupDownloaded] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, CandidateDraft>>({})
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [restoreResults, setRestoreResults] = useState<
    Record<string, RestoreEmployeeInPlaceResult>
  >({})

  const runInvestigation = useCallback(async (queryText: string) => {
    setLoading(true)
    setError(null)
    setBackupDownloaded(false)
    try {
      const liveReport = await investigateMissingEmployeeLive(queryText)
      setReport(liveReport)
      const initialDrafts: Record<string, CandidateDraft> = {}
      for (const c of liveReport.candidates) {
        initialDrafts[c.profileId] = {
          email: c.suggestedEmail,
          fullName: c.suggestedFullName,
          phone: c.suggestedPhone,
          role: (['super_admin', 'admin', 'manager', 'cashier', 'employee'].includes(c.currentRole)
            ? c.currentRole
            : 'manager') as UserRole,
          authUid: c.detectedAuthUid || '',
          authPassword: '',
        }
      }
      setDrafts(initialDrafts)
    } catch (err: any) {
      setError(err?.message || "Firestore ma'lumotlarini tekshirishda xatolik yuz berdi.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) {
      void runInvestigation('rayxona')
    }
  }, [open, runInvestigation])

  const handleDownloadBackup = () => {
    if (!report) return
    const payload = JSON.stringify(report.rawBackupPayload, null, 2)
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    link.href = url
    link.download = `sak-crm-employee-recovery-backup-${stamp}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setBackupDownloaded(true)
    toast.success('Parolsiz JSON zaxira nusxasi yuklab olindi. Endi tiklash faollashdi.')
  }

  const updateDraft = (profileId: string, patch: Partial<CandidateDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [profileId]: {
        email: prev[profileId]?.email ?? '',
        fullName: prev[profileId]?.fullName ?? '',
        phone: prev[profileId]?.phone ?? '',
        role: prev[profileId]?.role ?? 'manager',
        authUid: prev[profileId]?.authUid ?? '',
        authPassword: prev[profileId]?.authPassword ?? '',
        ...patch,
      },
    }))
  }

  const handleRestoreCandidate = async (candidate: EmployeeRecoveryCandidate) => {
    if (!backupDownloaded) {
      toast.error('Avval JSON zaxira nusxasini yuklab oling.')
      return
    }
    const draft = drafts[candidate.profileId]
    if (!draft) return
    if (!isValidMigrationEmail(draft.email)) {
      toast.error("Yaroqli email kiriting (masalan: rayxona@crm.uz). Noto'g'ri domen (rayxona@sak) tiklanmaydi.")
      return
    }
    if (draft.fullName.trim().length < 2) {
      toast.error("Xodimning to'liq ismini kiriting.")
      return
    }

    setRestoringId(candidate.profileId)
    try {
      let resolvedAuthUid = draft.authUid.trim() || null
      if (!resolvedAuthUid && draft.authPassword.trim().length > 0) {
        if (draft.authPassword.trim().length < 6) {
          toast.error("Parol kamida 6 ta belgidan iborat bo'lishi kerak.")
          setRestoringId(null)
          return
        }
        const provisioned = await provisionFirebaseAuthUser(draft.email, draft.authPassword.trim())
        if (!provisioned.uid) {
          toast.error(provisioned.error || "Hisob paroli tasdiqlanmadi yoki UID olinmadi.")
          setRestoringId(null)
          return
        }
        resolvedAuthUid = provisioned.uid
      }

      const result = await restoreEmployeeInPlace({
        candidate,
        confirmedEmail: draft.email,
        confirmedFullName: draft.fullName,
        confirmedPhone: draft.phone || null,
        confirmedRole: draft.role,
        confirmedAuthUid: resolvedAuthUid,
        actorProfileId,
        backupDownloaded: true,
      })
      setRestoreResults((prev) => ({ ...prev, [candidate.profileId]: result }))
      if (result.restored) {
        toast.success(
          `${result.fullName} (${result.email}) asl profileId (${result.profileId}) bilan tiklandi va ulandi!`,
          { duration: 5000 }
        )
        onRestored()
        await runInvestigation(searchQuery)
      } else {
        toast.error("Tiklash bajarildi, lekin yakuniy tekshiruvda ayrim bandlar tasdiqlanmadi.")
      }
    } catch (err: any) {
      toast.error(err?.message || 'Xodimni tiklashda xatolik yuz berdi.')
    } finally {
      setRestoringId(null)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="O'chirilgan / yashirilgan xodimni tekshirish va asl holatiga tiklash"
      size="xl"
      footer={
        <div className="flex items-center justify-between w-full gap-2 flex-wrap">
          <p className="text-[11px] text-neutral-500">
            Faqat mavjud asl <code className="font-mono">profileId</code> saqlanib tiklanadi · Dublikat yaratilmaydi
          </p>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Yopish
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Search & Live Scan Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              className="input pl-9 text-xs"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runInvestigation(searchQuery)
              }}
              placeholder="Masalan: rayxona, rayxona@crm.uz yoki bo'sh qoldiring (barcha yashirilganlar)"
            />
          </div>
          <button
            type="button"
            onClick={() => void runInvestigation(searchQuery)}
            disabled={loading}
            className="btn-secondary text-xs flex items-center justify-center gap-1.5"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            <span>Jonli Firestore tekshiruvi</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            disabled={!report || loading}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
              backupDownloaded
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-indigo-600 hover:bg-indigo-700 border-indigo-600 text-white'
            }`}
          >
            {backupDownloaded ? <CheckCircle2 size={14} /> : <Download size={14} />}
            <span>{backupDownloaded ? 'Zaxira yuklandi ✓' : '1. JSON zaxira yuklash'}</span>
          </button>
        </div>

        {/* Quick lookup buttons */}
        <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
          <span className="text-neutral-500 font-semibold">Tezkor qidiruv:</span>
          {[
            { label: 'umidjon@crm.uz', value: 'umidjon@crm.uz' },
            { label: 'rayxona@crm.uz', value: 'rayxona@crm.uz' },
            { label: 'Barcha yashirilganlar', value: '' },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setSearchQuery(preset.value)
                void runInvestigation(preset.value)
              }}
              className="px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-indigo-50 hover:text-indigo-700 border border-neutral-200 font-semibold text-neutral-700 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Info Banner */}
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-blue-700" />
            <span>Xavfsiz tiklash tartibi</span>
          </p>
          <p>
            Ushbu vosita jonli Firestore (<code className="font-mono">profiles</code>,{' '}
            <code className="font-mono">user_roles</code>, <code className="font-mono">auth_bans</code>,{' '}
            <code className="font-mono">deleted_registry</code> va tarixiy mijozlar/to&apos;lovlar/40% komissiyalar)
            asosida aniq sababni topadi. <code className="font-mono">rayxona@sak</code> va{' '}
            <code className="font-mono">rayxona@crm.uz</code> alohida ko&apos;rsatiladi va hech qachon birlashtirilmaydi.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
            <XCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-neutral-500 text-xs">
            <Loader2 size={22} className="animate-spin text-indigo-600" />
            <span>Jonli Firestore kolleksiyalari tahlil qilinmoqda...</span>
          </div>
        )}

        {!loading && report && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px] text-neutral-500 px-1 flex-wrap gap-2">
              <span>
                Tekshirildi: <strong>{report.inspectedCollections.length}</strong> kolleksiya ·{' '}
                <strong>{report.totalProfilesScanned}</strong> profil ·{' '}
                <strong>{report.totalUserRolesScanned}</strong> user_roles
              </span>
              <span>
                Topilgan yozuvlar: <strong>{report.candidates.length}</strong> ta
              </span>
            </div>

            {report.collectionErrors.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-bold">Ayrim kolleksiyalarni o&apos;qishda Firestore ruxsat ogohlantirishi:</p>
                <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                  {report.collectionErrors.map((ce, i) => (
                    <li key={i}>
                      <code className="font-mono font-bold">{ce.collection}</code>: {ce.code} — {ce.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {report.candidates.length === 0 ? (
              <div className="p-6 rounded-2xl border border-dashed border-neutral-300 text-center text-xs text-neutral-600">
                &quot;{report.query}&quot; bo&apos;yicha yashirilgan, o&apos;chirilgan yoki tarixiy yozuv topilmadi.
              </div>
            ) : (
              report.candidates.map((c) => {
                const draft = drafts[c.profileId] || {
                  email: c.suggestedEmail,
                  fullName: c.suggestedFullName,
                  phone: c.suggestedPhone,
                  role: 'manager' as UserRole,
                  authUid: c.detectedAuthUid || '',
                  authPassword: '',
                }
                const restoredInfo = restoreResults[c.profileId]
                const isRestoring = restoringId === c.profileId
                const needsAction = !c.visibleInEmployeesPage || c.roleLinkStatus !== 'LINKED_ACTIVE'
                const hasHistoricalData =
                  c.history.clientsCount +
                    c.history.archivedClientsCount +
                    c.history.paymentsCount +
                    c.history.expensesCount +
                    c.history.commissionsCount +
                    c.history.settlementsCount +
                    c.history.clientUsersCount >
                  0

                return (
                  <div
                    key={c.profileId}
                    className={`p-4 rounded-2xl border space-y-3 ${
                      c.isLikelyInvalidDuplicate
                        ? 'bg-neutral-50 border-neutral-200'
                        : 'bg-white border-indigo-200 shadow-sm'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-[#151A35]">
                            {c.suggestedFullName || c.currentFullName || 'Ism aniqlanmagan'}
                          </span>
                          <code className="text-[11px] px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-mono">
                            ID: {c.profileId}
                          </code>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                            {c.currentRole}
                          </span>
                          {c.detectedAuthUid ? (
                            <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                              Firebase Auth UID: {c.detectedAuthUid.slice(0, 12)}...
                            </span>
                          ) : (
                            <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold">
                              user_roles UID ulanmagan
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {c.causes.map((cause) => {
                            const meta = CAUSE_LABELS[cause]
                            return (
                              <span
                                key={cause}
                                className={`text-[11px] px-2 py-0.5 rounded-lg border font-semibold ${meta.className}`}
                              >
                                {meta.label}
                              </span>
                            )
                          })}
                        </div>
                      </div>

                      {c.isLikelyInvalidDuplicate && (
                        <div className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-semibold flex items-center gap-1">
                          <AlertTriangle size={13} />
                          <span>Alohida noto&apos;g&apos;ri email yozuvi (tarixiy mijozlarsiz)</span>
                        </div>
                      )}
                    </div>

                    {/* Exact Diagnosis Notes */}
                    <ul className="text-xs text-neutral-700 space-y-1 list-disc pl-5">
                      {c.diagnosisNotes.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>

                    {/* Linked Historical Business Records (all 11 collections) */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
                      <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-200">
                        <div className="text-neutral-500">Mijozlar / Arxiv</div>
                        <div className="font-bold text-[#151A35]">
                          {c.history.clientsCount} / {c.history.archivedClientsCount}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-200">
                        <div className="text-neutral-500">To&apos;lovlar / Chiqimlar</div>
                        <div className="font-bold text-[#151A35]">
                          {c.history.paymentsCount} / {c.history.expensesCount}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-200">
                        <div className="text-neutral-500">40% Komissiyalar</div>
                        <div className="font-bold text-[#151A35]">
                          {c.history.commissionsCount} ({c.history.totalCommissionAmount.toLocaleString()})
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-200">
                        <div className="text-neutral-500">Kunlik hisob</div>
                        <div className="font-bold text-[#151A35]">{c.history.settlementsCount}</div>
                      </div>
                      <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-200">
                        <div className="text-neutral-500">Loglar / Bildirishnoma</div>
                        <div className="font-bold text-[#151A35]">
                          {c.history.activityLogsCount} / {c.history.notificationsCount}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-200">
                        <div className="text-neutral-500">Portal mijozlar</div>
                        <div className="font-bold text-[#151A35]">{c.history.clientUsersCount}</div>
                      </div>
                    </div>

                    {c.missingFields.length > 0 && needsAction && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                        <strong>Diqqat:</strong> Bazadan quyidagi maydon(lar) to&apos;liq topilmadi:{' '}
                        <code className="font-mono font-bold">{c.missingFields.join(', ')}</code>.
                        Tizim ularni o&apos;ylab topmaydi — tiklashdan oldin pastdagi maydonlarni aniq tekshiring.
                      </div>
                    )}

                    {/* Restore / Role-Link Repair Form */}
                    {needsAction && (
                      <div className="pt-2 border-t border-neutral-200 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                              Asl Email *
                            </label>
                            <input
                              className="input text-xs font-mono"
                              value={draft.email}
                              onChange={(e) => updateDraft(c.profileId, { email: e.target.value })}
                              placeholder="rayxona@crm.uz"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                              To&apos;liq ism *
                            </label>
                            <input
                              className="input text-xs"
                              value={draft.fullName}
                              onChange={(e) => updateDraft(c.profileId, { fullName: e.target.value })}
                              placeholder="Rayxona ..."
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                              Telefon (ixtiyoriy)
                            </label>
                            <input
                              className="input text-xs"
                              value={draft.phone}
                              onChange={(e) => updateDraft(c.profileId, { phone: e.target.value })}
                              placeholder="+998 ..."
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                              Rol (saqlanadi)
                            </label>
                            <select
                              className="input text-xs"
                              value={draft.role}
                              onChange={(e) =>
                                updateDraft(c.profileId, { role: e.target.value as UserRole })
                              }
                            >
                              <option value="manager">manager</option>
                              {c.currentRole === 'super_admin' && (
                                <option value="super_admin">super_admin</option>
                              )}
                              <option value="admin">admin</option>
                              <option value="cashier">cashier</option>
                              <option value="employee">employee</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                              Mavjud Auth UID (ixtiyoriy)
                            </label>
                            <input
                              className="input text-xs font-mono"
                              value={draft.authUid}
                              onChange={(e) => updateDraft(c.profileId, { authUid: e.target.value })}
                              placeholder="UID yoki pastda parol"
                            />
                          </div>
                        </div>

                        {!draft.authUid.trim() && (
                          <div>
                            <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                              Yoki hisob paroli orqali avtomatik ulash (min 6 belgi)
                            </label>
                            <input
                              type="password"
                              className="input text-xs font-mono max-w-sm"
                              value={draft.authPassword}
                              onChange={(e) =>
                                updateDraft(c.profileId, { authPassword: e.target.value })
                              }
                              placeholder="Mavjud hisob paroli yoki yangi parol"
                            />
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] text-neutral-500">
                            {hasHistoricalData
                              ? 'Ushbu profileId ga tarixiy mijozlar va moliyaviy yozuvlar bog‘langan — tiklangach hammasi avtomatik qayta ko‘rinadi.'
                              : 'Faqat haqiqiy xodim profilini tiklang; yangi Auth hisobi yaratilmaydi, mavjud UID ulanadi.'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRestoreCandidate(c)}
                            disabled={!backupDownloaded || isRestoring}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                          >
                            {isRestoring ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <RotateCcw size={14} />
                            )}
                            <span>2. Asl profilni tiklash (ID saqlanadi)</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Post-restore Live Read-back Verification */}
                    {restoredInfo && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                        <p className="font-bold flex items-center gap-1.5">
                          <CheckCircle2 size={14} className="text-emerald-700" />
                          <span>Jonli Firestore tiklash tekshiruvi:</span>
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                          <div>
                            Profil faol:{' '}
                            <strong>{restoredInfo.verification.profileExistsAndActive ? 'Ha ✓' : 'Yo‘q'}</strong>
                          </div>
                          <div>
                            auth_bans toza:{' '}
                            <strong>{restoredInfo.verification.removedFromAuthBans ? 'Ha ✓' : 'Yo‘q'}</strong>
                          </div>
                          <div>
                            deleted_registry toza:{' '}
                            <strong>
                              {restoredInfo.verification.removedFromDeletedRegistry ? 'Ha ✓' : 'Yo‘q'}
                            </strong>
                          </div>
                          <div>
                            user_roles faol:{' '}
                            <strong>{restoredInfo.verification.userRolesActive ? 'Ha ✓' : 'Yo‘q'}</strong>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
