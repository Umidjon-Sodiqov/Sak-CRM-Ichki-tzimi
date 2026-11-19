import React, { useState, useEffect } from 'react'
import { Briefcase, DollarSign, Tag, FileText, Save, Sparkles, Lock, ShieldCheck, Check } from 'lucide-react'
import Modal from '../ui/Modal'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminOrAdmin } from '../../lib/authAccessControl'
import { formatUzbekCurrency, SERVICE_CATEGORIES, ServiceDefinition } from '../../lib/services'
import { useUpdateService } from '../../hooks/useServices'
import toast from 'react-hot-toast'
import clsx from 'clsx'

interface EditServiceModalProps {
  open: boolean
  onClose: () => void
  service: ServiceDefinition | null
  onSaved?: (service: ServiceDefinition) => void
}

export default function EditServiceModal({ open, onClose, service, onSaved }: EditServiceModalProps) {
  const { user, profile } = useAuth()
  const updateServiceMutation = useUpdateService()
  const isSuperAdmin = isSuperAdminOrAdmin(profile, user?.email)

  const [name, setName] = useState('')
  const [category, setCategory] = useState('Davlat xizmatlari')
  const [kirimStr, setKirimStr] = useState('')
  const [chiqimStr, setChiqimStr] = useState('')
  const [description, setDescription] = useState('')
  const [isGov, setIsGov] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (service) {
      setName(service.name || '')
      setCategory(service.category || 'Davlat xizmatlari')
      setKirimStr(service.kirim !== undefined ? service.kirim.toLocaleString('uz-UZ') : '0')
      setChiqimStr(service.chiqim !== undefined ? service.chiqim.toLocaleString('uz-UZ') : '0')
      setDescription(service.description || '')
      setIsGov(service.isGov ?? true)
    }
  }, [service])

  if (!service) return null

  const rawKirim = parseFloat(kirimStr.replace(/\D/g, '')) || 0
  const rawChiqim = parseFloat(chiqimStr.replace(/\D/g, '')) || 0
  const netProfit = Math.max(0, rawKirim - rawChiqim)
  const managerCommission = Math.round(netProfit * 0.4)
  const companyShare = netProfit - managerCommission

  const handleKirimChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '')
    setKirimStr(val ? parseInt(val, 10).toLocaleString('uz-UZ') : '')
  }

  const handleChiqimChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '')
    setChiqimStr(val ? parseInt(val, 10).toLocaleString('uz-UZ') : '')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSuperAdmin) {
      toast.error('Xizmatlarni faqat Super Admin tahrirlashi mumkin!')
      onClose()
      return
    }

    if (!name.trim()) {
      toast.error('Xizmat nomi kiritilishi shart')
      return
    }

    if (rawKirim < 0) {
      toast.error('Mijoz to\'lovi (Kirim) to\'g\'ri kiritilishi shart')
      return
    }

    setSaving(true)
    try {
      const updated = await updateServiceMutation.mutateAsync({
        ...service,
        name: name.trim(),
        category: category.trim(),
        kirim: rawKirim,
        chiqim: rawChiqim,
        description: description.trim() || null,
        isGov,
      })
      if (onSaved) {
        onSaved(updated)
      }
      onClose()
    } catch (err: any) {
      toast.error(err.message || 'Xizmatni saqlashda xatolik')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Xizmat Tarifini Tahrirlash (Faqat Super Admin)"
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Super Admin Authorization Banner */}
        <div className="p-3 bg-neutral-900 text-white rounded-xl text-xs flex items-center justify-between gap-2 border border-neutral-800 shadow-2xs">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
            <div>
              <p className="font-bold text-white">Super Admin Xizmat Boshqaruvi</p>
              <p className="text-[11px] text-neutral-300">
                Ushbu xizmat tarifi va bojlari butun tizim bo'ylab mijoz arizalari va hisob-kitoblarda avtomatik yangilanadi.
              </p>
            </div>
          </div>
          <span className="font-mono text-[10px] font-bold text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded border border-emerald-400/20 shrink-0">
            40% HISOB KAFOLATI
          </span>
        </div>

        {/* Service Name */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            Xizmat nomi *
          </label>
          <div className="relative">
            <Briefcase size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              required
              className="input pl-9 text-xs py-2 font-medium"
              placeholder="Masalan: Sudlanmaganlik to'g'risida ma'lumotnoma"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </div>

        {/* Category & Service Kind */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Kategoriya *
            </label>
            <div className="relative">
              <Tag size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="input pl-9 text-xs py-2 bg-white"
              >
                {category && !SERVICE_CATEGORIES.includes(category) && (
                  <option value={category}>{category}</option>
                )}
                {SERVICE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Xizmat turi
            </label>
            <div className="flex items-center gap-2 pt-1.5">
              <label className="flex items-center gap-1.5 text-xs text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isGov}
                  onChange={(e) => setIsGov(e.target.checked)}
                  className="rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="font-medium">Davlat xizmati (Qat'iy stavkali boj)</span>
              </label>
            </div>
          </div>
        </div>

        {/* Pricing: Kirim & Chiqim */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Chiqim / Davlat boji (Tannarx) *
            </label>
            <div className="relative">
              <DollarSign size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-rose-500" />
              <input
                type="text"
                required
                className="input pl-9 text-xs py-2 font-mono font-bold text-rose-700"
                placeholder="0"
                value={chiqimStr}
                onChange={handleChiqimChange}
              />
            </div>
            <p className="text-[11px] text-neutral-400 mt-1">
              Davlatga to'lanadigan boj yoki xarajat
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Kirim / Mijoz to'lovi (Narx) *
            </label>
            <div className="relative">
              <DollarSign size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-600" />
              <input
                type="text"
                required
                className="input pl-9 text-xs py-2 font-mono font-bold text-emerald-700"
                placeholder="0"
                value={kirimStr}
                onChange={handleKirimChange}
              />
            </div>
            <p className="text-[11px] text-neutral-400 mt-1">
              Mijozdan to'liq olinadigan summa
            </p>
          </div>
        </div>

        {/* Live Calculation Preview Card */}
        <div className="p-3.5 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-white rounded-xl border border-emerald-200 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
            <span className="flex items-center gap-1.5">
              <Sparkles size={14} className="text-emerald-600" />
              <span>Avtomatik Foyda va Ulush Taqsimoti (Preview):</span>
            </span>
            <span className="font-mono text-emerald-700">
              Sof: +{formatUzbekCurrency(netProfit)}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center">
            <div className="bg-white p-2 rounded-lg border border-neutral-100 shadow-2xs">
              <span className="text-[10px] text-neutral-400 block font-medium">Mijoz to'lovi:</span>
              <span className="text-xs font-bold text-neutral-800 font-mono">
                {formatUzbekCurrency(rawKirim)}
              </span>
            </div>

            <div className="bg-white p-2 rounded-lg border border-neutral-100 shadow-2xs">
              <span className="text-[10px] text-neutral-400 block font-medium">Boj / Chiqim:</span>
              <span className="text-xs font-bold text-rose-600 font-mono">
                -{formatUzbekCurrency(rawChiqim)}
              </span>
            </div>

            <div className="bg-emerald-50 p-2 rounded-lg border border-emerald-200 shadow-2xs">
              <span className="text-[10px] text-emerald-800 block font-bold">Menejer 40%:</span>
              <span className="text-xs font-black text-emerald-700 font-mono">
                +{formatUzbekCurrency(managerCommission)}
              </span>
            </div>

            <div className="bg-indigo-50 p-2 rounded-lg border border-indigo-200 shadow-2xs">
              <span className="text-[10px] text-indigo-800 block font-bold">Korxona 60%:</span>
              <span className="text-xs font-black text-indigo-700 font-mono">
                +{formatUzbekCurrency(companyShare)}
              </span>
            </div>
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            Qo'shimcha tavsif / Izoh
          </label>
          <textarea
            rows={2}
            className="input text-xs py-2"
            placeholder="Xizmat haqida eslatma..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 hover:bg-neutral-100 transition-colors"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save size={14} />
            <span>{saving ? 'Saqlanmoqda...' : 'Tarifni Saqlash'}</span>
          </button>
        </div>
      </form>
    </Modal>
  )
}
