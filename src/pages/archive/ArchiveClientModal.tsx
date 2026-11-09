import React, { useState } from 'react'
import {
  Archive, User, DollarSign, Plane, Smartphone, Clock,
  CheckCircle2, RotateCcw, Eye, X, Edit2
} from 'lucide-react'
import Modal from '../../components/ui/Modal'
import EditClientModal from '../../components/modals/EditClientModal'
import { formatUzbekCurrency } from '../../lib/services'
import type { Client, Profile } from '../../types'
import { parseISO } from 'date-fns'
import { useAuth } from '../../contexts/AuthContext'
import { canUserManageClient } from '../../lib/authAccessControl'

interface ArchiveClientModalProps {
  client: Client | null
  profiles: Profile[]
  onClose: () => void
  onRestore: (client: Client) => void
  onNavigateProfile: (clientId: string) => void
}

export const formatFullUzDateTime = (dateStr?: string | null) => {
  if (!dateStr) return '-'
  try {
    const d = parseISO(dateStr)
    const monthsUz = [
      'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
      'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'
    ]
    const day = d.getDate()
    const month = monthsUz[d.getMonth()]
    const year = d.getFullYear()
    const hours = String(d.getHours()).padStart(2, '0')
    const minutes = String(d.getMinutes()).padStart(2, '0')
    return `${day}-${month}, ${year} • ${hours}:${minutes}`
  } catch {
    return dateStr
  }
}

export default function ArchiveClientModal({
  client,
  profiles,
  onClose,
  onRestore,
  onNavigateProfile,
}: ArchiveClientModalProps) {
  const { profile, user } = useAuth()
  const [editModalOpen, setEditModalOpen] = useState(false)
  if (!client) return null

  const getManagerName = () => {
    const matched = profiles.find((p) => p.id === client.assigned_to || p.id === client.created_by)
    return (
      client.manager_name ||
      client.creator_name ||
      client.creator_profile?.full_name ||
      client.assigned_profile?.full_name ||
      matched?.full_name ||
      'Menejer'
    )
  }

  const kirim = Number(client.service_price || client.amount || 0)
  const chiqim = Number(client.service_cost || 0)
  const profit = kirim - chiqim

  return (
    <>
    <Modal
      open={!!client}
      onClose={onClose}
      title="Arxivlangan Ariza Tafsilotlari"
      size="xl"
      footer={
        <div className="flex items-center justify-between w-full flex-wrap gap-2">
          {canUserManageClient(profile, client, user?.email) ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setEditModalOpen(true)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-primary-50 text-primary-700 hover:bg-primary-100 flex items-center gap-1.5 transition-colors border border-primary-200"
                title="Arxivdagi arizani tahrirlash (Kirim & Chiqim)"
              >
                <Edit2 size={14} />
                <span>Tahrirlash</span>
              </button>
              <button
                onClick={() => onRestore(client)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-800 flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw size={14} />
                <span>Joriy ro'yxatga qaytarish</span>
              </button>
            </div>
          ) : <div />}

          <div className="flex items-center gap-2">
            <button
              onClick={() => onNavigateProfile(client.id)}
              className="btn-primary text-xs flex items-center gap-1.5"
            >
              <Eye size={14} />
              <span>Mijoz profiliga o'tish</span>
            </button>
            <button onClick={onClose} className="btn-secondary text-xs">
              Yopish
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Header info banner */}
        <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-amber-900 font-bold">
            <Archive size={16} className="text-amber-600 shrink-0" />
            <span>Qabul qilingan sana:</span>
            <span className="text-neutral-900 font-black">
              {formatFullUzDateTime(client.created_at)}
            </span>
          </div>
          {client.payment_status === 'paid' || client.status === 'completed' ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full">
              <CheckCircle2 size={12} />
              To'langan
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full">
              <Clock size={12} />
              Kutilmoqda
            </span>
          )}
        </div>

        {/* Client and Financial Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
            <h4 className="font-bold text-neutral-800 flex items-center gap-1.5">
              <User size={14} className="text-primary-600" />
              Mijoz ma'lumotlari
            </h4>
            <div className="space-y-1.5 text-neutral-700">
              <p>
                <span className="text-neutral-400">FISH:</span>{' '}
                <strong className="text-neutral-900 font-bold">
                  {client.first_name} {client.last_name || ''}
                </strong>
              </p>
              <p>
                <span className="text-neutral-400">Telefon:</span>{' '}
                <strong className="font-mono text-neutral-900">{client.phone || '-'}</strong>
              </p>
              <p>
                <span className="text-neutral-400">Xizmat turi:</span>{' '}
                <strong className="text-neutral-900">{client.service_type || 'Xizmat'}</strong>
              </p>
              <p>
                <span className="text-neutral-400">Mas'ul xodim:</span>{' '}
                <strong className="text-neutral-900">{getManagerName()}</strong>
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
            <h4 className="font-bold text-neutral-800 flex items-center gap-1.5">
              <DollarSign size={14} className="text-emerald-600" />
              Moliyaviy hisob
            </h4>
            <div className="space-y-1.5 text-neutral-700">
              <p>
                <span className="text-neutral-400">Mijoz to'lovi (Kirim):</span>{' '}
                <strong className="text-blue-900 font-bold">{formatUzbekCurrency(kirim)}</strong>
              </p>
              <p>
                <span className="text-neutral-400">Davlat boji / Chiqim:</span>{' '}
                <strong className="text-rose-700 font-bold">{formatUzbekCurrency(chiqim)}</strong>
              </p>
              <p>
                <span className="text-neutral-400">Sof foyda:</span>{' '}
                <strong className="text-emerald-700 font-black">
                  +{formatUzbekCurrency(profit)}
                </strong>
              </p>
            </div>
          </div>
        </div>

        {/* Flight specifics if available */}
        {client.flight_details && (client.flight_details.iata_route || client.flight_details.airline) && (
          <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2">
            <h4 className="font-bold text-sky-900 flex items-center gap-1.5">
              <Plane size={14} className="text-sky-600" />
              Avia Bilet Tafsilotlari
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-neutral-700">
              <div>
                <span className="text-[10px] text-sky-700 block">IATA Yo'nalish</span>
                <strong className="font-mono text-sky-950 font-bold">
                  {client.flight_details.iata_route || '-'}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-sky-700 block">Uchish sanasi</span>
                <strong className="text-sky-950 font-bold">
                  {client.flight_details.flight_date || '-'}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-sky-700 block">Aviakompaniya</span>
                <strong className="text-sky-950">{client.flight_details.airline || '-'}</strong>
              </div>
              <div>
                <span className="text-[10px] text-sky-700 block">PNR kodi</span>
                <strong className="font-mono text-sky-950">{client.flight_details.pnr || '-'}</strong>
              </div>
              <div>
                <span className="text-[10px] text-sky-700 block">Chipta raqami</span>
                <strong className="font-mono text-sky-950">
                  {client.flight_details.ticket_number || '-'}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* SIM Card specifics if available */}
        {client.sim_details && (client.sim_details.operator || client.sim_details.phone_number) && (
          <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2">
            <h4 className="font-bold text-purple-900 flex items-center gap-1.5">
              <Smartphone size={14} className="text-purple-600" />
              SIM Karta Ma'lumotlari
            </h4>
            <div className="grid grid-cols-2 gap-2 text-neutral-700">
              <div>
                <span className="text-[10px] text-purple-700 block">Operator</span>
                <strong className="text-purple-950 font-bold">
                  {client.sim_details.operator || '-'}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-purple-700 block">SIM / Telefon raqami</span>
                <strong className="font-mono text-purple-950 font-bold">
                  {client.sim_details.phone_number || '-'}
                </strong>
              </div>
            </div>
          </div>
        )}

        {client.notes && (
          <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
            <span className="text-[10px] text-neutral-400 block font-bold uppercase">Izoh:</span>
            <p className="text-neutral-800 mt-0.5">{client.notes}</p>
          </div>
        )}
      </div>
    </Modal>

    <EditClientModal
      open={editModalOpen}
      onClose={() => {
        setEditModalOpen(false)
        onClose()
      }}
      onSaved={() => {
        setEditModalOpen(false)
        onClose()
      }}
      client={client}
    />
    </>
  )
}
