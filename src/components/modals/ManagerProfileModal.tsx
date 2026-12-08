import { useState, useMemo, useEffect } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { useClients } from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import { useManagerPayouts } from '../../hooks/useManagerPayouts'
import { isSuperAdminOrAdmin as checkSuperAdminOrAdmin } from '../../lib/authAccessControl'
import NewPayoutModal from '../cashier/NewPayoutModal'
import PayoutReceiptModal from '../cashier/PayoutReceiptModal'
import AccountingModal from '../accounting/AccountingModal'
import ManagerProfileHeader from '../accounting/ManagerProfileHeader'
import CommissionKpiCards from '../accounting/CommissionKpiCards'
import FinancialBalancePanel from '../accounting/FinancialBalancePanel'
import CommissionFormula from '../accounting/CommissionFormula'
import AccountingTabs, { type AccountingTabKey } from '../accounting/AccountingTabs'
import DailyAccountingTable from '../accounting/DailyAccountingTable'
import MonthlyAnalytics from '../accounting/MonthlyAnalytics'
import ManagerApplicationsTable from '../accounting/ManagerApplicationsTable'
import PaymentsAndAdvancesTable from '../accounting/PaymentsAndAdvancesTable'
import {
  computeManagerCommissions,
  type DailyCommissionRecord,
} from '../../lib/commission'
import toast from 'react-hot-toast'
import type { ManagerPayout } from '../../types'

interface ManagerProfileModalProps {
  open: boolean
  onClose: () => void
  targetProfileId?: string
  managerId?: string
  initialTab?: 'daily' | 'monthly' | 'clients' | 'payouts'
  highlightDay?: string
}

export default function ManagerProfileModal({
  open,
  onClose,
  targetProfileId,
  managerId,
  initialTab = 'daily',
  highlightDay,
}: ManagerProfileModalProps) {
  const { profile: currentProfile, user } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const {
    data: rawClients = [],
    isLoading: clientsLoading,
    error: clientsError,
  } = useClients({ status: 'all', includeArchived: true })
  const { settlements, markSettlement, isLoading: settlementsLoading } = useDailySettlements()
  const { payouts = [], getManagerPayoutStats, isLoading: payoutsLoading } = useManagerPayouts()

  const [activeTab, setActiveTab] = useState<AccountingTabKey>(initialTab)
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>('all')
  const [expandedDay, setExpandedDay] = useState<string | null>(highlightDay || null)
  const [showPayoutModal, setShowPayoutModal] = useState(false)
  const [selectedReceiptPayout, setSelectedReceiptPayout] = useState<ManagerPayout | null>(null)

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab)
      if (highlightDay) {
        setExpandedDay(highlightDay)
      }
    }
  }, [open, initialTab, highlightDay])

  // Determine active profile to show (only super admin or admin can inspect other managers)
  const isSuperAdminOrAdmin = checkSuperAdminOrAdmin(currentProfile, (user as any)?.email)
  const activeManagerId = isSuperAdminOrAdmin
    ? managerId || targetProfileId || currentProfile?.id || (user as any)?.uid || ''
    : currentProfile?.id || (user as any)?.uid || ''
  const activeProfile = profiles.find((p) => p.id === activeManagerId) || currentProfile

  const managerName = activeProfile?.full_name || 'Menejer'

  // Compute all commission statistics dynamically with settlements map
  const stats = useMemo(() => {
    return computeManagerCommissions(activeManagerId, managerName, rawClients, settlements)
  }, [activeManagerId, managerName, rawClients, settlements])

  // Manager-specific payouts and balance
  const managerPayouts = useMemo(() => {
    return payouts.filter((p) => p.manager_id === activeManagerId)
  }, [payouts, activeManagerId])

  const payoutStats = useMemo(() => {
    return getManagerPayoutStats(activeManagerId, stats.totalCommission)
  }, [getManagerPayoutStats, activeManagerId, stats.totalCommission])

  const handleToggleSettlement = async (day: DailyCommissionRecord) => {
    if (!isSuperAdminOrAdmin) return
    const nextStatus = day.isSettled ? 'pending' : 'received'
    await markSettlement({
      managerId: activeManagerId,
      managerName,
      date: day.date,
      status: nextStatus,
      adminUser: {
        id: (user as any)?.uid || currentProfile?.id,
        name: currentProfile?.full_name || 'Super Admin',
      },
      summary: {
        revenue: day.revenue,
        cost: day.cost,
        netProfit: day.netProfit,
        commission: day.commission,
        clientCount: day.clientCount,
      },
    })
  }

  // Export Manager's Data to CSV
  const handleExportCSV = () => {
    if (stats.dailyBreakdown.length === 0) {
      toast.error("Eksport qilish uchun ma'lumot yo'q")
      return
    }

    const headers = [
      'Sana',
      'Hafta kuni',
      'Mijozlar soni',
      "Kirim (so'm)",
      "Chiqim/Boj (so'm)",
      "Sof Foyda (so'm)",
      "Menejer Ulushi 40% (so'm)",
      'Tushum holati',
    ]

    const rows = stats.dailyBreakdown.map((d) => [
      d.date,
      `"${d.dayOfWeek}"`,
      d.clientCount,
      d.revenue,
      d.cost,
      d.netProfit,
      d.commission,
      d.isSettled ? 'Olindi (Yopildi)' : 'Kutilmoqda',
    ])

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `${managerName.replace(/\s+/g, '_')}_Ulush_Hisoboti.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success('Hisobot CSV faylga muvaffaqiyatli yuklandi!')
  }

  const handlePrint = () => {
    window.print()
  }

  const handleSelectMonthForDaily = (monthKey: string) => {
    setSelectedMonthFilter(monthKey)
    setActiveTab('daily')
  }

  const modalFooter = (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <p className="text-xs text-[#78819B]">
        Ulushlar har bir tasdiqlangan va xizmat ko&apos;rsatilgan mijoz arizasidan avtomatik ravishda 40% sof foyda qilib hisoblanadi.
      </p>
      <button
        type="button"
        onClick={onClose}
        className="self-end sm:self-auto px-5 py-2 rounded-xl bg-[#10152D] hover:bg-[#1B2246] text-white text-xs font-bold transition-colors shadow-sm print:hidden"
      >
        Yopish
      </button>
    </div>
  )

  return (
    <>
      <AccountingModal
        open={open}
        onClose={onClose}
        title="Menejer Kunlik va Oylik Ulush Hisob-Kitobi"
        subtitle="Tanlangan menejer bo'yicha ulush, tushum va balans hisobi"
        footer={modalFooter}
      >
        {/* Manager Profile Header */}
        <ManagerProfileHeader
          profile={activeProfile}
          onExportCSV={handleExportCSV}
          onPrint={handlePrint}
        />

        {/* 4 KPI Statistics Cards */}
        <CommissionKpiCards stats={stats} />

        {/* Dark Navy Financial Balance Panel */}
        <FinancialBalancePanel
          totalCommission={stats.totalCommission}
          totalPaid={payoutStats.totalPaid}
          unpaidBalance={payoutStats.unpaidBalance}
          payoutCount={payoutStats.payoutCount}
          dailyBreakdown={stats.dailyBreakdown}
          canManagePayouts={isSuperAdminOrAdmin}
          onCreatePayout={() => setShowPayoutModal(true)}
        />

        {/* 40% Commission Calculation Formula */}
        <CommissionFormula />

        {/* 4 Accounting Tabs */}
        <AccountingTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          counts={{
            daily: stats.dailyBreakdown.length,
            monthly: stats.monthlyBreakdown.length,
            clients: stats.clients.length,
            payouts: managerPayouts.length,
          }}
        />

        {/* Tab 1: Kunlik hisob-kitob */}
        {activeTab === 'daily' && (
          <DailyAccountingTable
            dailyBreakdown={stats.dailyBreakdown}
            monthlyBreakdown={stats.monthlyBreakdown}
            selectedMonthFilter={selectedMonthFilter}
            onMonthFilterChange={setSelectedMonthFilter}
            expandedDay={expandedDay}
            onToggleExpandDay={setExpandedDay}
            canSettle={isSuperAdminOrAdmin}
            onToggleSettlement={handleToggleSettlement}
            isLoading={clientsLoading || settlementsLoading}
            error={clientsError ? (clientsError as Error).message : null}
          />
        )}

        {/* Tab 2: Oylik tahlil */}
        {activeTab === 'monthly' && (
          <MonthlyAnalytics
            stats={stats}
            payouts={managerPayouts}
            totalPaid={payoutStats.totalPaid}
            unpaidBalance={payoutStats.unpaidBalance}
            onSelectMonthForDaily={handleSelectMonthForDaily}
          />
        )}

        {/* Tab 3: Menejer arizalari */}
        {activeTab === 'clients' && (
          <ManagerApplicationsTable
            clients={stats.clients}
            isLoading={clientsLoading}
          />
        )}

        {/* Tab 4: To'lovlar & Avanslar */}
        {activeTab === 'payouts' && (
          <PaymentsAndAdvancesTable
            payouts={managerPayouts}
            totalPaid={payoutStats.totalPaid}
            unpaidBalance={payoutStats.unpaidBalance}
            canManagePayouts={isSuperAdminOrAdmin}
            onCreatePayout={() => setShowPayoutModal(true)}
            onViewReceipt={(p) => setSelectedReceiptPayout(p)}
            isLoading={payoutsLoading}
          />
        )}
      </AccountingModal>

      {/* Payout Modal & Receipt Modal */}
      {showPayoutModal && (
        <NewPayoutModal
          open={showPayoutModal}
          onClose={() => setShowPayoutModal(false)}
          preselectedManagerId={activeManagerId}
        />
      )}

      {selectedReceiptPayout && (
        <PayoutReceiptModal
          open={!!selectedReceiptPayout}
          onClose={() => setSelectedReceiptPayout(null)}
          payout={selectedReceiptPayout}
        />
      )}
    </>
  )
}
