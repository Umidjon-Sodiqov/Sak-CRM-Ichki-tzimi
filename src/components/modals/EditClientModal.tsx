import React, { useState, useEffect } from 'react'
import {
  Save,
  Loader2,
  DollarSign,
  TrendingDown,
  TrendingUp,
  User,
  Phone,
  Sparkles,
  AlertCircle,
  Lock,
} from 'lucide-react'
import Modal from '../ui/Modal'
import { useAuth } from '../../contexts/AuthContext'
import { canUserManageClient, isSuperAdminOrAdmin } from '../../lib/authAccessControl'
import { useServices } from '../../hooks/useServices'
import { useUpdateClient } from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { formatUzbekCurrency, SERVICES_LIST } from '../../lib/services'
import type { Client, ClientStatus, PaymentStatus, Profile } from '../../types'
import { collection, addDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import toast from 'react-hot-toast'
import clsx from 'clsx'

interface EditClientModalProps {
  open: boolean
  onClose: () => void
  client: Client | null
  onSaved?: (client: Client) => void
}

export default function EditClientModal({ open, onClose, client, onSaved }: EditClientModalProps) {
  const { profile, user } = useAuth()
  const { data: servicesList = SERVICES_LIST } = useServices()
  const { data: profiles = [] } = useProfiles()
  const updateClientMutation = useUpdateClient()

  const isSuperAdmin = isSuperAdminOrAdmin(profile, user?.email)
  const canManage = canUserManageClient(profile, client, user?.email)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [serviceType, setServiceType] = useState('')
  const [kirimStr, setKirimStr] = useState('0')
  const [chiqimStr, setChiqimStr] = useState('0')
  const [status, setStatus] = useState<ClientStatus>('pending')
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pending')
  const [assignedTo, setAssignedTo] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  // Populate data when client changes
  useEffect(() => {
    if (client) {
      setFirstName(client.first_name || '')
      setLastName(client.last_name || '')
      setPhone(client.phone || '')
      setServiceType(client.service_type || '')
      
      const priceVal = client.service_price !== undefined ? Number(client.service_price) : (Number(client.amount) || 0)
      const costVal = Number(client.service_cost || 0)
      
      setKirimStr(priceVal ? priceVal.toLocaleString('uz-UZ') : '0')
      setChiqimStr(costVal ? costVal.toLocaleString('uz-UZ') : '0')
      setStatus(client.status || 'pending')
      setPaymentStatus(client.payment_status === 'paid' ? 'paid' : 'pending')
      setAssignedTo(client.assigned_to || client.created_by || '')
      setNotes(client.notes || '')
    }
  }, [client])

  if (!client) return null

  // Financial calculations
  const rawKirim = parseFloat(kirimStr.replace(/\D/g, '')) || 0
  const rawChiqim = parseFloat(chiqimStr.replace(/\D/g, '')) || 0
  const netProfit = Math.max(0, rawKirim - rawChiqim)
  const managerCommission = Math.round(netProfit * 0.40)
  const companyShare = netProfit - managerCommission

  const handleKirimChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '')
    setKirimStr(val ? parseInt(val, 10).toLocaleString('uz-UZ') : '0')
  }

  const handleChiqimChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '')
    setChiqimStr(val ? parseInt(val, 10).toLocaleString('uz-UZ') : '0')
  }

  const addKirimAmount = (delta: number) => {
    const next = Math.max(0, rawKirim + delta)
    setKirimStr(next.toLocaleString('uz-UZ'))
  }

  const handleServiceSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedName = e.target.value
    setServiceType(selectedName)
    const match = servicesList.find((s) => s.name === selectedName)
    if (match) {
      // Suggest applying default prices if current is 0
      if (rawKirim === 0 && match.kirim > 0) {
        setKirimStr(match.kirim.toLocaleString('uz-UZ'))
      }
      if (rawChiqim === 0 && match.chiqim > 0) {
        setChiqimStr(match.chiqim.toLocaleString('uz-UZ'))
      }
    }
  }

  const applyDefaultServiceRates = () => {
    const match = servicesList.find((s) => s.name === serviceType)
    if (match) {
      setKirimStr(match.chiqim !== undefined ? match.kirim.toLocaleString('uz-UZ') : '0')
      setChiqimStr(match.chiqim !== undefined ? match.chiqim.toLocaleString('uz-UZ') : '0')
      toast.success(`"${match.name}" xizmati rasmiy tariflari yuklandi`)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!canManage) {
      toast.error("Siz faqat o'zingiz biriktirilgan arizalarni tahrirlay olasiz!")
      return
    }

    if (!firstName.trim()) {
      toast.error('Mijoz ismini kiritish majburiy!')
      return
    }

    setSaving(true)
    try {
      const finalChiqim = isSuperAdmin ? rawChiqim : (Number(client.service_cost) || 0)
      const computedNetProfit = Math.max(0, rawKirim - finalChiqim)
      const computedManagerCommission = Math.round(computedNetProfit * 0.40)

      const alreadyCompleted =
        client.status === 'completed' ||
        client.payment_status === 'completed' ||
        client.workflow_stage === 'completed'

      const safeStatus: ClientStatus = alreadyCompleted
        ? 'completed'
        : status === 'completed'
        ? (client.status === 'completed' ? 'pending' : client.status)
        : status

      const safePaymentStatus: PaymentStatus = alreadyCompleted
        ? 'paid'
        : paymentStatus === 'paid'
        ? 'pending'
        : paymentStatus

      const cleanData: Partial<Client> = {
        first_name: firstName.trim(),
        last_name: lastName.trim() || '',
        phone: phone.trim() || null,
        service_type: serviceType.trim() || null,
        service_price: rawKirim,
        amount: rawKirim,
        service_cost: finalChiqim,
        net_profit: computedNetProfit,
        manager_commission_amount: computedManagerCommission,
        manager_commission_rate: 40,
        ...(isSuperAdmin
          ? {
              status: safeStatus,
              payment_status: alreadyCompleted ? 'completed' : safePaymentStatus,
              assigned_to: assignedTo || null,
            }
          : {}),
        notes: notes.trim() || null,
      }

      const updated = await updateClientMutation.mutateAsync({
        id: client.id,
        data: cleanData,
      })

      // Log activity
      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: profile?.id || (user as any)?.uid || '',
          manager_id: (isSuperAdmin ? assignedTo : client.assigned_to) || client.created_by || null,
          action: 'update',
          entity_type: 'client',
          entity_id: client.id,
          description: `Ariza moliyaviy ma'lumotlari tahrirlandi: ${firstName} ${lastName} (Kirim: ${formatUzbekCurrency(rawKirim)}, Chiqim: ${formatUzbekCurrency(rawChiqim)})`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}

      toast.success(`Ariza muvaffaqiyatli saqlandi! Kirim: ${formatUzbekCurrency(rawKirim)}, Chiqim: ${formatUzbekCurrency(rawChiqim)}`)
      if (onSaved) {
        onSaved(updated)
      }
      onClose()
    } catch (err: any) {
      toast.error(err.message || "Arizani saqlashda xatolik ro'y berdi")
    } finally {
      setSaving(false)
    }
  }

  const matchedService = servicesList.find((s) => s.name === serviceType)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Arizani Tahrirlash (Kirim & Chiqim sozlamalari)"
      size="lg"
      footer={
        <div className="flex items-center justify-between w-full">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary text-xs"
            disabled={saving}
          >
            Bekor qilish
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || !canManage}
            className={clsx(
              "px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 text-white shadow-sm transition-all",
              saving || !canManage
                ? "bg-neutral-400 cursor-not-allowed"
                : "bg-emerald-600 hover:bg-emerald-700 active:scale-95"
            )}
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>Bazaga Saqlash</span>
          </button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Permission warning if cannot manage */}
        {!canManage && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0 text-rose-600" />
            <span>Siz faqat o'zingiz kiritgan yoki sizga biriktirilgan arizalarni tahrirlay olasiz.</span>
          </div>
        )}

        {/* Client identity row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label text-[11px] font-semibold text-neutral-700">Mijoz Ismi *</label>
            <div className="relative">
              <input
                className="input pl-8"
                placeholder="Ismni kiriting"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
              />
              <User size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            </div>
          </div>

          <div>
            <label className="label text-[11px] font-semibold text-neutral-700">Familiyasi</label>
            <input
              className="input"
              placeholder="Familiyasini kiriting"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>
        </div>

        {/* Phone & Service */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label text-[11px] font-semibold text-neutral-700">Telefon raqami</label>
            <div className="relative">
              <input
                className="input pl-8"
                placeholder="+998 90 123 45 67"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Phone size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label mb-0 text-[11px] font-semibold text-neutral-700">Xizmat turi</label>
              {matchedService && (matchedService.kirim > 0 || matchedService.chiqim > 0) && (
                <button
                  type="button"
                  onClick={applyDefaultServiceRates}
                  className="text-[10px] text-primary-600 hover:text-primary-800 font-semibold flex items-center gap-1 hover:underline"
                >
                  <Sparkles size={10} />
                  <span>Tarifni yuklash</span>
                </button>
              )}
            </div>
            <select
              className="input text-xs"
              value={serviceType}
              onChange={handleServiceSelect}
            >
              <option value="">-- Xizmatni tanlang yoki kiritilganini saqlang --</option>
              {serviceType && !servicesList.some(s => s.name === serviceType) && (
                <option value={serviceType}>{serviceType} (Mavjud)</option>
              )}
              {servicesList.map((srv) => (
                <option key={srv.id} value={srv.name}>
                  {srv.name} {srv.kirim > 0 ? `(${formatUzbekCurrency(srv.kirim)})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* FINANCIAL SECTION: KIRIM & CHIQIM */}
        <div className="p-4 rounded-xl bg-neutral-50/80 border border-neutral-200/90 space-y-3.5">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-neutral-900 flex items-center gap-1.5 text-xs">
              <DollarSign size={14} className="text-emerald-600" />
              <span>Moliyaviy Hisob-Kitob (Kirim va Chiqim)</span>
            </h4>
            <span className="text-[11px] text-neutral-500">Menejer ulushi: <strong>40%</strong></span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Kirim input */}
            <div className="p-3 rounded-lg bg-white border border-emerald-200/90 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
                  <TrendingUp size={13} className="text-emerald-600" />
                  <span>Kirim (Mijozdan to'lov)</span>
                </label>
                <span className="text-[10px] font-mono font-bold text-emerald-600">
                  {formatUzbekCurrency(rawKirim)}
                </span>
              </div>

              <div className="relative">
                <input
                  type="text"
                  className="input font-mono font-bold text-sm text-emerald-700 pr-14"
                  value={kirimStr}
                  onChange={handleKirimChange}
                  placeholder="0"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 font-medium text-xs">
                  so'm
                </span>
              </div>

              {/* Fast presets */}
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => addKirimAmount(50000)}
                  className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-semibold border border-emerald-200"
                >
                  +50k
                </button>
                <button
                  type="button"
                  onClick={() => addKirimAmount(100000)}
                  className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-semibold border border-emerald-200"
                >
                  +100k
                </button>
                <button
                  type="button"
                  onClick={() => addKirimAmount(500000)}
                  className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-semibold border border-emerald-200"
                >
                  +500k
                </button>
                <button
                  type="button"
                  onClick={() => setKirimStr('0')}
                  className="px-2 py-1 rounded bg-neutral-100 hover:bg-neutral-200 text-neutral-600 text-[10px] font-semibold border border-neutral-300 ml-auto"
                >
                  0
                </button>
              </div>
            </div>

            {/* Chiqim input */}
            {/* Chiqim input */}
            <div className="p-3 rounded-lg bg-white border border-rose-200/90 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-rose-800 flex items-center gap-1">
                  <TrendingDown size={13} className="text-rose-600" />
                  <span>Chiqim (Tannarx / Davlat boji)</span>
                  {!isSuperAdmin ? (
                    <span className="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold ml-1">
                      <Lock size={9} /> Qotirilgan
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 font-bold ml-1">
                      Super Admin
                    </span>
                  )}
                </label>
                <span className="text-[10px] font-mono font-bold text-rose-600">
                  {formatUzbekCurrency(rawChiqim)}
                </span>
              </div>

              <div className="relative">
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  className={clsx(
                    "input font-mono font-bold text-sm text-rose-700 pr-14 transition-colors",
                    !isSuperAdmin && "bg-neutral-100 text-neutral-600 cursor-not-allowed select-none opacity-90"
                  )}
                  value={chiqimStr}
                  onChange={handleChiqimChange}
                  placeholder="0"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 font-medium text-xs">
                  so'm
                </span>
              </div>

              {/* Chiqim presets / notice */}
              {isSuperAdmin ? (
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setChiqimStr('0')}
                    className="px-2 py-1 rounded bg-neutral-50 hover:bg-neutral-100 text-neutral-700 text-[10px] font-semibold border border-neutral-200"
                  >
                    0 so'm (Chiqimsiz)
                  </button>
                  <button
                    type="button"
                    onClick={() => setChiqimStr('11 124')}
                    className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-semibold border border-rose-200"
                    title="Sudlanmaganlik davlat boji"
                  >
                    11 124
                  </button>
                  <button
                    type="button"
                    onClick={() => setChiqimStr('7 416')}
                    className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-semibold border border-rose-200"
                    title="Narkologiya davlat boji"
                  >
                    7 416
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1 text-[10px] text-amber-700 pt-0.5">
                  <Lock size={10} className="shrink-0 text-amber-600" />
                  <span>Chiqim summasi faqat Super Admin tomonidan kiritiladi va o'zgartirilmaydigan qilib qotirilgan.</span>
                </div>
              )}
            </div>
          </div>

          {/* Real-time Calculation Breakdown Banner */}
          <div className="p-3 rounded-lg bg-gradient-to-r from-emerald-50 via-teal-50 to-indigo-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold">
                💰
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider">Sof Foyda (Kirim - Chiqim)</p>
                <p className="text-sm font-black text-emerald-950 font-mono">
                  {formatUzbekCurrency(netProfit)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs font-medium">
              <div className="text-right">
                <span className="text-[10px] text-amber-800 font-bold block">👔 Menejer Ulushi (40%)</span>
                <span className="text-xs font-bold text-amber-900 font-mono">
                  {formatUzbekCurrency(managerCommission)}
                </span>
              </div>
              <div className="h-6 w-px bg-emerald-200" />
              <div className="text-right">
                <span className="text-[10px] text-indigo-800 font-bold block">🏢 Firma Ulushi (60%)</span>
                <span className="text-xs font-bold text-indigo-900 font-mono">
                  {formatUzbekCurrency(companyShare)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Statuses & Assignment */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="label text-[11px] font-semibold text-neutral-700">Ariza Holati</label>
            <select
              className="input text-xs disabled:bg-neutral-100 disabled:text-neutral-600 disabled:cursor-not-allowed"
              disabled={!isSuperAdmin || client.status === 'completed' || client.payment_status === 'completed'}
              value={status}
              onChange={(e) => setStatus(e.target.value as ClientStatus)}
            >
              <option value="pending">Kutilmoqda</option>
              <option value="active">Faol</option>
              {(client.status === 'completed' || client.payment_status === 'completed') && (
                <option value="completed">Yakunlandi (Tasdiqlangan)</option>
              )}
              <option value="inactive">Nofaol</option>
            </select>
            {!isSuperAdmin && (
              <p className="text-[10px] text-amber-700 mt-1 flex items-center gap-1">
                <Lock size={10} />
                <span>Ariza holatini faqat Super Admin o&apos;zgartira oladi</span>
              </p>
            )}
          </div>

          <div>
            <label className="label text-[11px] font-semibold text-neutral-700">To&apos;lov Holati</label>
            <select
              className="input text-xs disabled:bg-neutral-100 disabled:text-neutral-600 disabled:cursor-not-allowed"
              disabled={!isSuperAdmin || (client.status !== 'completed' && client.payment_status !== 'completed')}
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
            >
              <option value="pending">To&apos;lov kutilmoqda</option>
              {(client.status === 'completed' || client.payment_status === 'completed') && (
                <option value="paid">To&apos;langan (Tasdiqlangan)</option>
              )}
            </select>
            {client.status !== 'completed' && client.payment_status !== 'completed' && (
              <p className="text-[10px] text-amber-700 mt-1 flex items-center gap-1">
                <Lock size={10} />
                <span>To&apos;lov faqat Super Admin tasdig&apos;i bilan yakunlanadi</span>
              </p>
            )}
          </div>

          <div>
            <label className="label text-[11px] font-semibold text-neutral-700">Mas'ul Menejer</label>
            {isSuperAdmin ? (
              <select
                className="input text-xs"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
              >
                <option value="">Tanlanmagan</option>
                {profiles.map((p: Profile) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.role})
                  </option>
                ))}
              </select>
            ) : (
              <input
                disabled
                className="input text-xs bg-neutral-100 text-neutral-600 cursor-not-allowed"
                value={client.manager_name || client.creator_name || profiles.find((p: Profile) => p.id === client.assigned_to)?.full_name || 'Menejer'}
              />
            )}
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className="label text-[11px] font-semibold text-neutral-700">Izohlar / Qo'shimcha ma'lumot</label>
          <textarea
            rows={2}
            className="input text-xs resize-none"
            placeholder="Ariza bo'yicha qo'shimcha izoh..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </form>
    </Modal>
  )
}
