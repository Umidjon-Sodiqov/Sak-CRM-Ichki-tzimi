import { Download, Printer, Mail, Phone, ShieldCheck, Percent } from 'lucide-react'
import type { Profile } from '../../types'

interface ManagerProfileHeaderProps {
  profile: Profile | null | undefined
  onExportCSV: () => void
  onPrint: () => void
}

export default function ManagerProfileHeader({
  profile,
  onExportCSV,
  onPrint,
}: ManagerProfileHeaderProps) {
  const fullName = profile?.full_name || 'Menejer'
  const roleLabel =
    profile?.role === 'super_admin'
      ? 'Super Admin'
      : profile?.role === 'admin'
      ? 'Administrator'
      : profile?.role === 'cashier'
      ? 'Kassir'
      : 'Menejer'

  const commissionRate = profile?.commission_rate ?? 40

  return (
    <div className="bg-white rounded-[16px] border border-[#E7EAF3] px-5 py-4 shadow-[0_2px_10px_-3px_rgba(21,26,53,0.05)] flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="flex items-center gap-4 min-w-0">
        {profile?.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt={fullName}
            className="w-14 h-14 rounded-2xl object-cover border border-[#E7EAF3] shadow-sm shrink-0"
          />
        ) : (
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#635BFF] via-[#7C5CFF] to-[#8B5CF6] flex items-center justify-center text-white text-xl font-extrabold shadow-md shadow-[#635BFF]/20 shrink-0">
            {fullName.charAt(0).toUpperCase()}
          </div>
        )}

        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-lg sm:text-xl font-extrabold text-[#151A35] tracking-tight truncate">
              {fullName}
            </h3>

            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#635BFF]/10 text-[#635BFF] border border-[#635BFF]/20">
              <ShieldCheck size={12} />
              <span>{roleLabel}</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#10B981]/10 text-[#059669] border border-[#10B981]/25">
              <Percent size={11} />
              <span>{commissionRate}% Sof Foyda Ulushi</span>
            </span>
          </div>

          <div className="flex items-center gap-x-5 gap-y-1 text-xs text-[#78819B] mt-1.5 flex-wrap">
            {profile?.phone && (
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                <Phone size={13} className="text-[#635BFF]" />
                <span>{profile.phone}</span>
              </span>
            )}
            {profile?.email && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Mail size={13} className="text-[#8B5CF6]" />
                <span className="truncate max-w-[260px]">{profile.email}</span>
              </span>
            )}
            {!profile?.phone && !profile?.email && (
              <span className="text-[#78819B]">Aloqa ma&apos;lumotlari kiritilmagan</span>
            )}
          </div>
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-2.5 shrink-0 flex-wrap print:hidden">
        <button
          type="button"
          onClick={onExportCSV}
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#047857] border border-[#A7F3D0] inline-flex items-center gap-1.5 transition-all active:scale-[0.98]"
        >
          <Download size={14} />
          <span>Excel (CSV)</span>
        </button>

        <button
          type="button"
          onClick={onPrint}
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white hover:bg-[#F4F6FC] text-[#151A35] border border-[#E7EAF3] inline-flex items-center gap-1.5 transition-all shadow-sm active:scale-[0.98]"
        >
          <Printer size={14} className="text-[#78819B]" />
          <span>Chop etish</span>
        </button>
      </div>
    </div>
  )
}
