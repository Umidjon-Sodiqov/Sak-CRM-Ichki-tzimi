import { useEffect, useState, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Plus, Search, RefreshCw, Phone, Calendar, Paperclip, Loader2,
  Clock, CheckCircle2, DollarSign, TrendingUp, Sparkles, User, Users, Briefcase,
  Layers, Lock, ShieldCheck, Tag, Trash2, AlertTriangle, Plane, Smartphone,
  Radio, Ticket, Globe, Compass, Archive, ArrowRight, LayoutGrid, List,
  ChevronLeft, ChevronRight, Car, Edit2, BarChart3
} from 'lucide-react'
import EditClientModal from '../../components/modals/EditClientModal'
import MonthlyHistoryModal from '../../components/modals/MonthlyHistoryModal'
import { useMonthlyFinancials } from '../../hooks/useMonthlyFinancials'
import {
  useClients,
  useCreateClient,
  useDeleteClient,
  useArchiveClient,
  useArchiveDayClients,
  useClearAllClients,
  usePartitionStats,
  useRunPartitionSweep,
} from '../../hooks/useClients'
import {
  determineClientPartitionBlock,
  PARTITION_BLOCKS_META,
  PartitionBlockName,
} from '../../lib/partitionManager'
import { useProfiles } from '../../hooks/useProfiles'
import { useServices, useCreateService } from '../../hooks/useServices'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import { useQueryClient } from '@tanstack/react-query'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { TableSkeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/States'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { format, isToday } from 'date-fns'
import toast from 'react-hot-toast'
import type { Client, ClientStatus, FlightDetails, SimDetails } from '../../types'
import { collection, onSnapshot, addDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { buildStoragePath } from '../../lib/storage'
import { SERVICES_LIST, formatUzbekCurrency, ServiceDefinition, findServiceByName } from '../../lib/services'
import { FlightDatePicker } from '../../components/ui/FlightDatePicker'
import { ServiceSelector } from '../../components/ui/ServiceSelector'
import { computeManagerCommissions, persistManagerCommission, calculateClientFinancials } from '../../lib/commission'
import { showManagerCommissionToast } from '../../components/notifications/ManagerCommissionToast'
import ManagerProfileModal from '../../components/modals/ManagerProfileModal'
import { canUserManageClient, canUserManageSystemData, isSuperAdminUser } from '../../lib/authAccessControl'
import clsx from 'clsx'

const clientSchema = z.object({
  first_name: z.string().min(1, 'Ism kiritilishi shart'),
  last_name: z.string().default(''),
  phone: z.string().optional().or(z.literal('')),
  service_type: z.string().min(1, 'Xizmat turi tanlanishi shart'),
  service_cost: z.number().default(0),
  service_price: z.number().min(0, 'Summa 0 dan kam bo\'lmasligi kerak'),
  status: z.enum(['active', 'inactive', 'pending', 'completed', 'expired', 'blocked']).default('pending'),
  notes: z.string().optional(),
  assigned_to: z.string().min(1, 'Mas\'ul hodim tanlanishi shart'),
})

type ClientForm = z.infer<typeof clientSchema>

interface PendingFile {
  file: File
  label: string
}

const statuses = [
  { value: 'all', label: 'Barchasi' },
  { value: 'pending', label: 'Kutilmoqda' },
  { value: 'completed', label: 'Bajarildi' },
  { value: 'active', label: 'Faol' },
]

export default function ClientsPage() {
  const { t, language } = useI18n()
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [scopeFilter, setScopeFilter] = useState<'today' | 'pending' | 'all'>('today')
  const [addOpen, setAddOpen] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [selectedManagerId, setSelectedManagerId] = useState<string | undefined>(undefined)
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null)
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([])
  const [uploading, setUploading] = useState(false)

  // Flight specific details state
  const [flightDetails, setFlightDetails] = useState<FlightDetails>({
    iata_route: '',
    flight_date: '',
    flight_time: '08:30',
    airline: '',
    flight_number: '',
    pnr: '',
    ticket_number: '',
  })
  const [passengerCount, setPassengerCount] = useState<number>(1)
  const [passengersList, setPassengersList] = useState<Array<{ name: string; passport?: string; phone?: string }>>([
    { name: '', passport: '', phone: '' }
  ])

  // Helpers for comma formatted money inputs (e.g. 1,000,000)
  const formatCommaNum = (val: number | string | undefined | null): string => {
    if (val === undefined || val === null || val === '') return ''
    const numStr = String(val).replace(/\D/g, '')
    if (!numStr) return ''
    return Number(numStr).toLocaleString('en-US')
  }

  const parseDigitsNum = (val: string): number => {
    const digits = val.replace(/\D/g, '')
    return digits ? parseInt(digits, 10) : 0
  }

  // SIM card specific details state
  const [simDetails, setSimDetails] = useState<SimDetails>({
    operator: '',
    phone_number: '',
  })

  // Custom service creation modal state
  const [addServiceOpen, setAddServiceOpen] = useState(false)
  const [newServiceName, setNewServiceName] = useState('')
  const [newServiceCategory, setNewServiceCategory] = useState('Davlat xizmatlari')
  const [newServiceKirim, setNewServiceKirim] = useState<number | string>('')
  const [newServiceChiqim, setNewServiceChiqim] = useState<number | string>('')
  const [creatingService, setCreatingService] = useState(false)

  const [selectedBlock, setSelectedBlock] = useState<PartitionBlockName>('all')
  const { data: partitionStats } = usePartitionStats()
  const runSweepMutation = useRunPartitionSweep()

  const { data: rawClients = [], isLoading, error, refetch } = useClients({
    status: statusFilter,
    search: search || undefined,
    partitionBlock: selectedBlock,
  })
  const { data: profiles } = useProfiles()
  const { data: dynamicServices = SERVICES_LIST } = useServices()
  const createServiceMutation = useCreateService()
  const createClient = useCreateClient()
  const deleteClient = useDeleteClient()
  const archiveClientMutation = useArchiveClient()
  const archiveDayMutation = useArchiveDayClients()
  const clearAllClients = useClearAllClients()
  const [clearAllOpen, setClearAllOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)
  const [monthlyHistoryOpen, setMonthlyHistoryOpen] = useState(false)
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table')
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isSuperAdminOrAdmin = isSuperAdmin || profile?.role === 'admin'
  const { currentMonth: monthlyCurrent } = useMonthlyFinancials()

  // Format full Uzbek date & time (day-month-year, hour:minute)
  const formatUzDateTime = (dateStr?: string | null) => {
    if (!dateStr) return '-'
    try {
      const d = new Date(dateStr)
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

  // Filter clients based on scope and partition block
  const clients = rawClients.filter((c) => {
    // If explicitly archived, hide from active daily view unless archived block selected
    if (c.is_archived && selectedBlock !== 'archived_clients') return false

    if (selectedBlock !== 'all') {
      const b = determineClientPartitionBlock(c.service_type, undefined, c.is_archived || false)
      if ((c.partition_block || b) !== selectedBlock) return false
    }

    if (scopeFilter === 'today') {
      return c.created_at ? isToday(new Date(c.created_at)) : true
    }
    if (scopeFilter === 'pending') {
      return c.status === 'pending' || c.payment_status === 'pending'
    }
    return true
  })

  // Pagination for clients (10 items per page)
  const [currentPage, setCurrentPage] = useState(1)
  const PAGE_SIZE = 10

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [scopeFilter, statusFilter, search, selectedBlock])

  const totalItems = clients.length
  const totalPages = Math.ceil(totalItems / PAGE_SIZE) || 1

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const startIndex = (currentPage - 1) * PAGE_SIZE
  const endIndex = Math.min(startIndex + PAGE_SIZE, totalItems)

  const paginatedClients = useMemo(() => {
    return clients.slice(startIndex, startIndex + PAGE_SIZE)
  }, [clients, startIndex, PAGE_SIZE])

  const userId = profile?.id || (user as any)?.uid || (user as any)?.id || ''
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin'

  const form = useForm<ClientForm>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      phone: '',
      service_type: '',
      service_cost: 0,
      service_price: 0,
      status: 'pending',
      assigned_to: userId,
      notes: '',
    },
  })

  // Keep assigned_to updated with logged in manager profile
  useEffect(() => {
    if (userId && (!form.getValues('assigned_to') || !isAdmin)) {
      form.setValue('assigned_to', userId)
    }
  }, [userId, isAdmin, form])

  // Watch service selection to auto-fill kirim & chiqim
  const selectedServiceName = form.watch('service_type')
  const currentCost = form.watch('service_cost') || 0
  const currentPrice = form.watch('service_price') || 0
  const currentProfit = currentPrice - currentCost

  const currentServiceObj = dynamicServices.find(s => s.name.toLowerCase() === selectedServiceName?.toLowerCase()) || findServiceByName(selectedServiceName, dynamicServices)
  const isFlightService = currentServiceObj?.serviceKind === 'flight' || selectedServiceName?.toLowerCase().includes('avia') || selectedServiceName?.toLowerCase().includes('chipta')
  const isSimService = currentServiceObj?.serviceKind === 'sim' || selectedServiceName?.toLowerCase().includes('sim')
  const isGovService = currentServiceObj?.isGov ?? (!isFlightService && !isSimService && currentCost > 0)

  const handleServiceChange = (serviceName: string) => {
    const found = dynamicServices.find((s) => s.name === serviceName) || findServiceByName(serviceName, dynamicServices)
    if (found) {
      form.setValue('service_type', found.name)
      if (found.isGov) {
        form.setValue('service_cost', found.chiqim)
        form.setValue('service_price', found.kirim)
      } else {
        if (form.getValues('service_price') === 0) {
          form.setValue('service_cost', found.chiqim || 0)
          form.setValue('service_price', found.kirim || 0)
        }
      }
    } else {
      form.setValue('service_type', serviceName)
    }
  }

  // Handle adding new custom service (Restricted to Administrator)
  const handleAddNewService = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canUserManageSystemData(profile, user?.email)) {
      toast.error("Tizimdagi xizmatlar katalogini faqat administrator o'zgartira oladi!")
      setAddServiceOpen(false)
      return
    }
    if (!newServiceName.trim()) {
      toast.error('Xizmat nomi kiritilishi shart')
      return
    }

    const price = Number(newServiceKirim)
    if (isNaN(price) || price < 0) {
      toast.error('Mijoz to\'lovi (Kirim) to\'g\'ri kiritilishi shart')
      return
    }

    const cost = Number(newServiceChiqim) || 0

    setCreatingService(true)
    try {
      const created = await createServiceMutation.mutateAsync({
        name: newServiceName.trim(),
        category: newServiceCategory.trim() || 'Davlat xizmatlari',
        kirim: price,
        chiqim: cost,
        isGov: true,
        serviceKind: 'standard',
      })

      // Immediately select the newly created service in the client form
      form.setValue('service_type', created.name)
      form.setValue('service_cost', created.chiqim)
      form.setValue('service_price', created.kirim)

      // Reset modal inputs & close
      setNewServiceName('')
      setNewServiceCategory('Davlat xizmatlari')
      setNewServiceKirim('')
      setNewServiceChiqim('')
      setAddServiceOpen(false)
    } catch (err: any) {
      toast.error(err.message || 'Xizmat turini saqlashda xatolik')
    } finally {
      setCreatingService(false)
    }
  }

  // Statistics calculation for current manager & team
  const todayClients = (clients || []).filter((c) => isToday(new Date(c.created_at)))
  const todayCompleted = todayClients.filter((c) => c.status === 'completed' || c.status === 'active')
  const todayTotalIncome = todayCompleted.reduce((sum, c) => sum + Number(c.service_price || c.amount || 0), 0)
  const todayPendingCount = todayClients.filter((c) => c.status === 'pending').length

  // Dynamic 40% commission calculation for current user/manager
  const myStats = useMemo(() => {
    return computeManagerCommissions(userId, profile?.full_name || '', rawClients)
  }, [userId, profile?.full_name, rawClients])

  const handleFileAdd = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    setPendingFiles((prev) => [
      ...prev,
      ...files.map((f) => ({ file: f, label: f.name })),
    ])
    e.target.value = ''
  }

  const removePendingFile = (idx: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
  }

  const uploadFiles = async (clientId: string) => {
    if (!pendingFiles.length || !user) return
    for (const pf of pendingFiles) {
      try {
        const path = buildStoragePath(`clients/${clientId}`, pf.file)
        await addDoc(collection(db, 'client_attachments'), {
          client_id: clientId,
          file_name: pf.file.name,
          file_url: path,
          storage_path: path,
          file_type: pf.file.type,
          file_size: pf.file.size,
          created_at: new Date().toISOString(),
        })
      } catch (err) {
        console.warn('Upload attachment skipped:', err)
      }
    }
    qc.invalidateQueries({ queryKey: ['storage-usage'] })
  }

  const onSubmit = async (data: ClientForm) => {
    setUploading(true)
    try {
      // Non-admins must strictly assign to themselves
      const assignedManagerId = isAdmin ? (data.assigned_to || userId) : userId
      const assignedProfile = profiles?.find((p) => p.id === assignedManagerId) || profile
      const managerFullName = assignedProfile?.full_name || profile?.full_name || user?.displayName || 'Menejer'
      const managerPhone = assignedProfile?.phone || profile?.phone || null

      const price = Number(data.service_price) || 0
      const cost = Number(data.service_cost) || 0
      const netProfit = Math.max(0, price - cost)
      const managerCommission = Math.round(netProfit * 0.40)

      const finalPassengers: Array<{ name: string; passport?: string; phone?: string }> = passengerCount >= 2
        ? passengersList.slice(0, passengerCount).map((p, idx) => ({
            name: p?.name?.trim() || (idx === 0 ? `${data.first_name} ${data.last_name || ''}`.trim() : `Yo'lovchi ${idx + 1}`),
            passport: p?.passport?.trim() || undefined,
            phone: p?.phone?.trim() || (idx === 0 ? (data.phone || undefined) : undefined),
          }))
        : [{
            name: `${data.first_name} ${data.last_name || ''}`.trim(),
            phone: data.phone || undefined,
          }]

      const enrichedFlightDetails: FlightDetails | null = isFlightService ? {
        ...flightDetails,
        passenger_count: passengerCount,
        passengers: finalPassengers,
      } : null

      const result = await createClient.mutateAsync({
        first_name: data.first_name,
        last_name: data.last_name || '',
        phone: data.phone || null,
        service_type: data.service_type,
        service_cost: cost,
        service_price: price,
        amount: price,
        net_profit: netProfit,
        manager_commission_rate: 40,
        manager_commission_amount: managerCommission,
        manager_commission_status: 'earned',
        status: data.status || 'pending',
        payment_status: 'pending',
        assigned_to: assignedManagerId,
        created_by: userId,
        manager_name: managerFullName,
        manager_phone: managerPhone,
        creator_name: profile?.full_name || user?.displayName || managerFullName,
        creator_profile: (profile ? {
          id: profile.id,
          full_name: profile.full_name,
          role: profile.role,
          phone: profile.phone || null,
          email: profile.email || null,
          is_active: profile.is_active !== false,
          language: profile.language || 'uz',
          avatar_url: profile.avatar_url || null,
          created_at: profile.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        } : undefined),
        assigned_profile: (assignedProfile ? {
          id: assignedProfile.id,
          full_name: assignedProfile.full_name,
          role: assignedProfile.role,
          phone: assignedProfile.phone || null,
          email: assignedProfile.email || null,
          is_active: assignedProfile.is_active !== false,
          language: assignedProfile.language || 'uz',
          avatar_url: assignedProfile.avatar_url || null,
          created_at: assignedProfile.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        } : undefined),
        notes: data.notes || null,
        flight_details: enrichedFlightDetails,
        sim_details: isSimService ? simDetails : null,
      })

      // Sync with dedicated Aviabiletlar (flight_tickets) collection
      if (isFlightService) {
        try {
          await addDoc(collection(db, 'flight_tickets'), {
            client_id: result.id,
            client_name: `${data.first_name} ${data.last_name || ''}`.trim(),
            client_phone: data.phone || null,
            airline: flightDetails.airline || 'Aviakompaniya',
            flight_number: flightDetails.flight_number || null,
            iata_route: flightDetails.iata_route || 'TAS - DXB',
            flight_date: flightDetails.flight_date || new Date().toISOString().split('T')[0],
            flight_time: flightDetails.flight_time || '08:30',
            pnr: flightDetails.pnr || null,
            ticket_number: flightDetails.ticket_number || null,
            passenger_count: passengerCount,
            passengers: finalPassengers,
            price: price,
            cost: cost,
            net_profit: netProfit,
            manager_id: assignedManagerId,
            manager_name: managerFullName,
            status: 'confirmed',
            notes: data.notes || null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          qc.invalidateQueries({ queryKey: ['flight_tickets'] })
        } catch (fErr) {
          console.warn('Could not sync flight_tickets collection:', fErr)
        }
      }

      await uploadFiles(result.id)

      // Persist 40% commission to manager's profile
      const commissionResult = await persistManagerCommission(assignedManagerId, {
        clientId: result.id,
        clientName: `${data.first_name} ${data.last_name || ''}`.trim(),
        serviceType: data.service_type,
        revenue: price,
        cost: cost,
        netProfit: netProfit,
        commission: managerCommission,
      })

      // Pop Toastify-style rich notification showing manager's 40% share
      showManagerCommissionToast({
        clientName: `${data.first_name} ${data.last_name || ''}`.trim(),
        serviceType: data.service_type,
        revenue: price,
        cost: cost,
        netProfit: netProfit,
        commission: managerCommission,
        dailyTotal: commissionResult?.updatedDailyCommission,
        onViewDetails: () => {
          setSelectedManagerId(assignedManagerId)
          setProfileModalOpen(true)
        },
      })

      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: userId,
          action: 'create',
          entity_type: 'client',
          entity_id: result.id,
          description: `Yangi ariza: ${data.first_name} ${data.last_name} (${data.service_type}) | Sof foyda: ${netProfit} so'm, Menejer ulushi (40%): ${managerCommission} so'm`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}

      toast.success('Ariza kassa terminaliga yuborildi')
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      setAddOpen(false)

      setFlightDetails({
        iata_route: '',
        flight_date: '',
        airline: '',
        flight_number: '',
        pnr: '',
        ticket_number: '',
      })
      setSimDetails({
        operator: '',
        phone_number: '',
      })
      
      const defaultSrv = dynamicServices[0] || SERVICES_LIST[0]
      form.reset({
        first_name: '',
        last_name: '',
        phone: '',
        service_type: defaultSrv.name,
        service_cost: defaultSrv.chiqim,
        service_price: defaultSrv.kirim,
        status: 'pending',
        assigned_to: userId,
        notes: '',
      })
      setPendingFiles([])
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    } finally {
      setUploading(false)
    }
  }

  const onDelete = async () => {
    if (!deleteTarget) return
    if (!canUserManageClient(profile, deleteTarget)) {
      toast.error("Siz faqat o'zingiz qo'shgan arizalarni o'chira olasiz!")
      setDeleteTarget(null)
      return
    }
    try {
      await deleteClient.mutateAsync(deleteTarget.id)
      toast.success('Mijoz arizasi o\'chirildi')
      setDeleteTarget(null)
    } catch (err: any) {
      toast.error(err.message || 'O\'chirishda xatolik')
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header & Fast Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className={clsx("text-2xl font-black tracking-tight", isSuperAdmin ? "text-white" : "text-neutral-900")}>
            Mijozlar & Arizalar
          </h1>
          <p className={clsx("text-sm mt-1", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
            Kunlik mijozlar arizalarini qabul qilish va xizmat ko'rsatish
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Manager 40% Commission Profile Button */}
          <button
            onClick={() => {
              setSelectedManagerId(userId)
              setProfileModalOpen(true)
            }}
            className={clsx(
              "px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs hover:shadow border",
              isSuperAdmin
                ? "bg-slate-900/90 text-emerald-300 border-emerald-500/40 hover:bg-slate-800"
                : "bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-100 hover:from-emerald-100 hover:to-teal-200 text-emerald-950 border-emerald-300"
            )}
            title="Mening 40% ulushlarim va profilingiz"
          >
            <Sparkles size={16} className="text-emerald-500" />
            <span>Mening 40% Ulushim ({formatUzbekCurrency(myStats.todayCommission)})</span>
          </button>

          {/* Clear Database button for Super Admin / Admin */}
          {isSuperAdminOrAdmin && (
            <button
              onClick={() => setClearAllOpen(true)}
              className={clsx(
                "px-3.5 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all shadow-2xs hover:shadow-xs",
                isSuperAdmin
                  ? "bg-rose-950/40 hover:bg-rose-900/50 text-rose-300 border-rose-500/30"
                  : "bg-danger-50 hover:bg-danger-100 text-danger-700 border-danger-200"
              )}
              title="Barcha mijozlarni o'chirish va bazani 0 ga tenglashtirish"
            >
              <Trash2 size={15} className={isSuperAdmin ? "text-rose-400" : "text-danger-600"} />
              <span>Bazani tozalash (0 ga)</span>
            </button>
          )}

          {/* New Client Button */}
          <button
            className="btn-primary flex items-center gap-2 shadow-sm hover:shadow"
            onClick={() => {
              form.reset({
                first_name: '',
                last_name: '',
                phone: '',
                service_type: '',
                service_cost: 0,
                service_price: 0,
                status: 'pending',
                assigned_to: userId,
                notes: '',
              })
              setPendingFiles([])
              setAddOpen(true)
            }}
          >
            <Plus size={18} />
            <span>Yangi ariza qo'shish</span>
          </button>
        </div>
      </div>

      {/* Live Manager Commission & Financial Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Card 1: Current Month Revenue & Database Entries (Clickable -> Previous Months History) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setMonthlyHistoryOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setMonthlyHistoryOpen(true)
            }
          }}
          className={clsx(
            "p-4 rounded-2xl cursor-pointer hover:shadow-md transition-all group border flex flex-col justify-between",
            isSuperAdmin
              ? "bg-[#0D1629] border-sky-500/35 text-slate-100 shadow-md hover:border-sky-400/60"
              : "bg-white border-sky-200/90 shadow-2xs hover:border-sky-300"
          )}
          title="Oldingi oylar tushumi va baza aylanmasini ko'rish"
        >
          <div className="flex items-center justify-between mb-2">
            <span className={clsx("text-[11px] font-bold uppercase tracking-wider truncate", isSuperAdmin ? "text-sky-400" : "text-sky-800")}>
              {monthlyCurrent?.label || 'Shu oy'} Tushumi
            </span>
            <div className="w-8 h-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform shrink-0">
              <BarChart3 size={16} />
            </div>
          </div>
          <p className={clsx("text-2xl font-black tracking-tight tabular-nums", isSuperAdmin ? "text-sky-300" : "text-sky-700")}>
            {formatUzbekCurrency(monthlyCurrent?.revenue || 0)}
          </p>
          <div className={clsx("mt-2 text-xs font-medium flex items-center justify-between gap-2 tabular-nums", isSuperAdmin ? "text-slate-300" : "text-neutral-600")}>
            <span className="truncate">Bazaga kiritilgan:</span>
            <span className="font-bold shrink-0">{formatUzbekCurrency(monthlyCurrent?.totalEntered || 0)}</span>
          </div>
          <p className={clsx("text-[11px] mt-1 font-semibold flex items-center gap-1", isSuperAdmin ? "text-sky-400" : "text-sky-600")}>
            <span>Oldingi oylarni ko'rish</span>
            <ArrowRight size={11} />
          </p>
        </div>

        {/* Card 2: Today's 40% Commission for Manager */}
        <div
          onClick={() => {
            setSelectedManagerId(userId)
            setProfileModalOpen(true)
          }}
          className={clsx(
            "p-4 rounded-2xl cursor-pointer hover:shadow-md transition-all group border",
            isSuperAdmin
              ? "bg-[#0D1629] border-emerald-500/30 text-slate-100 shadow-md"
              : "bg-white border-emerald-200/90 shadow-2xs hover:border-emerald-300"
          )}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={clsx("text-[11px] font-bold uppercase tracking-wider", isSuperAdmin ? "text-emerald-400" : "text-emerald-800")}>
              Bugungi 40% Ulushingiz
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <Sparkles size={16} />
            </div>
          </div>
          <p className={clsx("text-2xl font-black tracking-tight tabular-nums", isSuperAdmin ? "text-emerald-400" : "text-emerald-700")}>
            +{formatUzbekCurrency(myStats.todayCommission)}
          </p>
          <div className={clsx("mt-2 text-xs font-medium flex items-center justify-between tabular-nums", isSuperAdmin ? "text-slate-300" : "text-emerald-700")}>
            <span>Bugungi arizalaringiz:</span>
            <span className="font-bold">{myStats.todayClientsCount} ta</span>
          </div>
          <p className={clsx("text-[11px] mt-1 font-semibold flex items-center gap-1", isSuperAdmin ? "text-emerald-400" : "text-emerald-600")}>
            <span>Batafsil hisobotni ko'rish</span>
            <ArrowRight size={11} />
          </p>
        </div>

        {/* Card 3: Total Accumulated 40% Commission */}
        <div
          onClick={() => {
            setSelectedManagerId(userId)
            setProfileModalOpen(true)
          }}
          className={clsx(
            "p-4 rounded-2xl cursor-pointer hover:shadow-md transition-all group border",
            isSuperAdmin
              ? "bg-[#0D1629] border-indigo-500/30 text-slate-100 shadow-md"
              : "bg-white border-indigo-200/90 shadow-2xs hover:border-indigo-300"
          )}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={clsx("text-[11px] font-bold uppercase tracking-wider", isSuperAdmin ? "text-indigo-400" : "text-primary-950")}>
              Umumiy Jamg'arma Ulushingiz
            </span>
            <div className="w-8 h-8 rounded-xl bg-primary-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <DollarSign size={16} />
            </div>
          </div>
          <p className={clsx("text-2xl font-black tracking-tight tabular-nums", isSuperAdmin ? "text-indigo-300" : "text-primary-900")}>
            {formatUzbekCurrency(myStats.totalCommission)}
          </p>
          <div className={clsx("mt-2 text-xs font-medium flex items-center justify-between tabular-nums", isSuperAdmin ? "text-slate-300" : "text-primary-800")}>
            <span>Jami mijozlaringiz:</span>
            <span className="font-bold">{myStats.totalClientsCount} ta</span>
          </div>
          <p className={clsx("text-[11px] mt-1 font-semibold flex items-center gap-1", isSuperAdmin ? "text-indigo-400" : "text-primary-600")}>
            <span>Profil tarixini ko'rish</span>
            <ArrowRight size={11} />
          </p>
        </div>

        {/* Card 4: Today's Total Income */}
        <div className={clsx(
          "p-4 rounded-2xl flex flex-col justify-between border shadow-2xs transition-all",
          isSuperAdmin ? "bg-[#0D1629] border-slate-800 text-slate-100" : "bg-white border-neutral-200/80 text-neutral-900"
        )}>
          <div className="flex items-center justify-between mb-2">
            <span className={clsx("text-[11px] font-bold uppercase tracking-wider", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
              Bugungi Jami Tushum
            </span>
            <div className={clsx(
              "w-8 h-8 rounded-xl flex items-center justify-center shadow-xs text-white",
              isSuperAdmin ? "bg-slate-800 text-slate-200" : "bg-neutral-900"
            )}>
              <TrendingUp size={16} />
            </div>
          </div>
          <p className={clsx("text-2xl font-black tracking-tight tabular-nums", isSuperAdmin ? "text-white" : "text-neutral-900")}>
            {formatUzbekCurrency(todayTotalIncome)}
          </p>
          <div className={clsx("mt-2 text-xs flex items-center justify-between tabular-nums", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
            <span>To'langan arizalar:</span>
            <span className="font-bold text-emerald-500">{todayCompleted.length} ta</span>
          </div>
          <p className={clsx("text-[11px] mt-1 font-medium", isSuperAdmin ? "text-slate-500" : "text-neutral-400")}>Ofis bo'yicha jami kirim</p>
        </div>

        {/* Card 5: Pending Cashier Count */}
        <div className={clsx(
          "p-4 rounded-2xl flex flex-col justify-between border shadow-2xs transition-all",
          isSuperAdmin ? "bg-[#0D1629] border-amber-500/30 text-slate-100" : "bg-white border-neutral-200/80 text-neutral-900"
        )}>
          <div className="flex items-center justify-between mb-2">
            <span className={clsx("text-[11px] font-bold uppercase tracking-wider", isSuperAdmin ? "text-amber-400" : "text-amber-800")}>
              Kassada Kutilmoqda
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
              <Clock size={16} />
            </div>
          </div>
          <p className={clsx("text-2xl font-black tracking-tight tabular-nums", isSuperAdmin ? "text-amber-400" : "text-amber-600")}>
            {todayPendingCount} ta ariza
          </p>
          <div className={clsx("mt-2 text-xs flex items-center justify-between tabular-nums", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
            <span>To'lov kutilmoqda:</span>
            <span className="font-bold text-amber-500">{todayPendingCount} ta</span>
          </div>
          <p className={clsx("text-[11px] mt-1 font-medium", isSuperAdmin ? "text-slate-500" : "text-neutral-400")}>Kassir to'lovni kutmoqda</p>
        </div>
      </div>

      {/* Smart Database Partition Blocks Navigator */}
      <div className={clsx(
        "p-4 rounded-2xl border transition-all shadow-2xs space-y-3",
        isSuperAdmin ? "bg-[#0D1629] border-slate-800" : "bg-white border-neutral-200/90"
      )}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={clsx(
              "w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs",
              isSuperAdmin ? "bg-indigo-950/80 text-indigo-400 border border-indigo-800/60" : "bg-indigo-50 text-indigo-700 border border-indigo-200"
            )}>
              <Layers size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={clsx("text-xs sm:text-sm font-black tracking-tight", isSuperAdmin ? "text-white" : "text-neutral-900")}>
                  Ma'lumotlar Bazasi Bloklari (Database Partitioning)
                </h3>
                <span className={clsx(
                  "text-[10px] font-extrabold px-2 py-0.5 rounded-full border",
                  isSuperAdmin ? "bg-emerald-950/60 text-emerald-400 border-emerald-800" : "bg-emerald-50 text-emerald-700 border-emerald-200"
                )}>
                  Mustaqil bloklar • Tizim qotmaydi
                </span>
              </div>
              <p className={clsx("text-[11px] mt-0.5", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
                Arizalar mustaqil bloklarga ajratilgan. Bitta umumiy bazaga ortiqcha yuklama tushmaydi va tizim 10x tezroq ishlaydi.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => runSweepMutation.mutate()}
              disabled={runSweepMutation.isPending}
              className={clsx(
                "px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border shadow-2xs cursor-pointer disabled:opacity-50",
                isSuperAdmin
                  ? "bg-indigo-900/50 hover:bg-indigo-900/80 text-indigo-200 border-indigo-700"
                  : "bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200"
              )}
              title="O'tgan kunlardagi va yakunlangan arizalarni arxiv blokiga o'tkazish"
            >
              <RefreshCw size={13} className={runSweepMutation.isPending ? "animate-spin" : ""} />
              <span>{runSweepMutation.isPending ? "Bloklanmoqda..." : "Bloklarni optimallash"}</span>
            </button>
          </div>
        </div>

        {/* Partition Block Selector Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
          {/* Chip 1: Barcha arizalar */}
          <button
            onClick={() => setSelectedBlock('all')}
            className={clsx(
              "px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer",
              selectedBlock === 'all'
                ? isSuperAdmin
                  ? "bg-indigo-600 text-white border-indigo-500 shadow-xs"
                  : "bg-neutral-900 text-white border-neutral-900 shadow-2xs"
                : isSuperAdmin
                  ? "bg-slate-900/70 text-slate-300 border-slate-800 hover:border-slate-700"
                  : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100"
            )}
          >
            <Layers size={13} />
            <span>Barcha arizalar</span>
            <span className={clsx(
              "text-[10px] px-1.5 py-0.2 rounded-full font-mono",
              selectedBlock === 'all'
                ? "bg-white/20 text-white"
                : isSuperAdmin ? "bg-slate-800 text-slate-300" : "bg-neutral-200 text-neutral-800"
            )}>
              {partitionStats?.activeCount ?? clients.length}
            </span>
          </button>

          {/* Chip 2: Davlat xizmatlari bloki */}
          <button
            onClick={() => setSelectedBlock('gov_services')}
            className={clsx(
              "px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer",
              selectedBlock === 'gov_services'
                ? "bg-blue-600 text-white border-blue-500 shadow-xs"
                : isSuperAdmin
                  ? "bg-slate-900/70 text-slate-300 border-slate-800 hover:border-blue-900/60"
                  : "bg-blue-50/50 text-blue-800 border-blue-200 hover:bg-blue-50"
            )}
          >
            <ShieldCheck size={13} className={selectedBlock === 'gov_services' ? 'text-white' : 'text-blue-500'} />
            <span>Davlat xizmatlari bloki</span>
          </button>

          {/* Chip 3: SIM Karta & Aloqa bloki */}
          <button
            onClick={() => setSelectedBlock('sim_orders')}
            className={clsx(
              "px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer",
              selectedBlock === 'sim_orders'
                ? "bg-purple-600 text-white border-purple-500 shadow-xs"
                : isSuperAdmin
                  ? "bg-slate-900/70 text-slate-300 border-slate-800 hover:border-purple-900/60"
                  : "bg-purple-50/50 text-purple-800 border-purple-200 hover:bg-purple-50"
            )}
          >
            <Smartphone size={13} className={selectedBlock === 'sim_orders' ? 'text-white' : 'text-purple-500'} />
            <span>SIM Karta & Aloqa bloki</span>
            {(partitionStats?.simCount ?? 0) > 0 && (
              <span className={clsx(
                "text-[10px] px-1.5 py-0.2 rounded-full font-mono",
                selectedBlock === 'sim_orders'
                  ? "bg-white/20 text-white"
                  : isSuperAdmin ? "bg-purple-950/80 text-purple-300" : "bg-purple-200 text-purple-900"
              )}>
                {partitionStats?.simCount}
              </span>
            )}
          </button>

          {/* Chip 4: Avtotransport bloki */}
          <button
            onClick={() => setSelectedBlock('transport_services')}
            className={clsx(
              "px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer",
              selectedBlock === 'transport_services'
                ? "bg-amber-600 text-white border-amber-500 shadow-xs"
                : isSuperAdmin
                  ? "bg-slate-900/70 text-slate-300 border-slate-800 hover:border-amber-900/60"
                  : "bg-amber-50/50 text-amber-800 border-amber-200 hover:bg-amber-50"
            )}
          >
            <Car size={13} className={selectedBlock === 'transport_services' ? 'text-white' : 'text-amber-500'} />
            <span>Avtotransport bloki</span>
          </button>

          {/* Chip 5: Aviabiletlar maxsus bloki */}
          <button
            onClick={() => navigate('/flights')}
            className={clsx(
              "px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer",
              isSuperAdmin
                ? "bg-sky-950/40 text-sky-300 border-sky-800/60 hover:bg-sky-900/50"
                : "bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100"
            )}
            title="Alohida Aviabiletlar bo'limiga o'tish"
          >
            <Plane size={13} className="text-sky-500" />
            <span>Aviabiletlar bloki</span>
            <span className={clsx(
              "text-[10px] px-1.5 py-0.2 rounded-full font-mono",
              isSuperAdmin ? "bg-sky-900/80 text-sky-200" : "bg-sky-200 text-sky-900"
            )}>
              {partitionStats?.flightsCount ?? 0} ta
            </span>
            <ArrowRight size={11} className="text-sky-500" />
          </button>

          {/* Chip 6: Arxiv bloki */}
          <button
            onClick={() => navigate('/archive')}
            className={clsx(
              "px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer",
              isSuperAdmin
                ? "bg-slate-900/90 text-slate-300 border-slate-800 hover:bg-slate-800"
                : "bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200"
            )}
            title="Alohida Arxiv bo'limiga o'tish"
          >
            <Archive size={13} className="text-amber-500" />
            <span>Arxiv bloki</span>
            <span className={clsx(
              "text-[10px] px-1.5 py-0.2 rounded-full font-mono",
              isSuperAdmin ? "bg-slate-800 text-slate-300" : "bg-neutral-200 text-neutral-800"
            )}>
              {partitionStats?.archivedCount ?? 0} ta
            </span>
            <ArrowRight size={11} className="text-amber-500" />
          </button>
        </div>
      </div>

      {/* Scope and Status Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        {/* Daily Scope Tabs */}
        <div className={clsx(
          "flex items-center gap-1.5 p-1 rounded-xl border transition-colors",
          isSuperAdmin ? "bg-[#0D1629] border-slate-800" : "bg-neutral-100 border-neutral-200/80"
        )}>
          <button
            onClick={() => setScopeFilter('today')}
            className={clsx(
              'px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5',
              scopeFilter === 'today'
                ? isSuperAdmin ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-neutral-900 shadow-2xs'
                : isSuperAdmin ? 'text-slate-400 hover:text-white' : 'text-neutral-600 hover:text-neutral-900'
            )}
          >
            <Calendar size={13} className={scopeFilter === 'today' ? (isSuperAdmin ? 'text-white' : 'text-primary-600') : 'text-neutral-400'} />
            <span>Bugungi arizalar (Joriy kun)</span>
          </button>
          <button
            onClick={() => setScopeFilter('pending')}
            className={clsx(
              'px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5',
              scopeFilter === 'pending'
                ? isSuperAdmin ? 'bg-amber-600 text-white shadow-xs' : 'bg-white text-amber-900 shadow-2xs'
                : isSuperAdmin ? 'text-slate-400 hover:text-white' : 'text-neutral-600 hover:text-neutral-900'
            )}
          >
            <Clock size={13} className={scopeFilter === 'pending' ? (isSuperAdmin ? 'text-white' : 'text-amber-600') : 'text-neutral-400'} />
            <span>Barcha kutilayotganlar</span>
          </button>
          <button
            onClick={() => setScopeFilter('all')}
            className={clsx(
              'px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5',
              scopeFilter === 'all'
                ? isSuperAdmin ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-neutral-900 shadow-2xs'
                : isSuperAdmin ? 'text-slate-400 hover:text-white' : 'text-neutral-600 hover:text-neutral-900'
            )}
          >
            <Layers size={13} className={scopeFilter === 'all' ? (isSuperAdmin ? 'text-white' : 'text-primary-600') : 'text-neutral-400'} />
            <span>Barcha faol arizalar</span>
          </button>
        </div>

        {/* Search, Status Dropdown, and View Switcher */}
        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
          <div className="relative flex-1 sm:w-64">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              className={clsx(
                "input pl-9 text-xs w-full",
                isSuperAdmin && "bg-slate-900/90 border-slate-700/80 text-slate-100 placeholder-slate-400"
              )}
              placeholder="Ism, telefon yoki xizmat..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={clsx(
              "input text-xs w-auto",
              isSuperAdmin && "bg-slate-900/90 border-slate-700/80 text-slate-100"
            )}
          >
            {statuses.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>

          {/* View mode toggle: Table or Cards */}
          <div className={clsx(
            "flex items-center p-0.5 rounded-lg border transition-colors",
            isSuperAdmin ? "bg-slate-900/90 border-slate-800" : "bg-neutral-100 border-neutral-200"
          )}>
            <button
              onClick={() => setViewMode('table')}
              className={clsx(
                "p-1.5 rounded-md transition-all text-xs flex items-center gap-1",
                viewMode === 'table'
                  ? isSuperAdmin ? "bg-indigo-600 text-white shadow-xs" : "bg-white text-neutral-900 shadow-2xs font-bold"
                  : isSuperAdmin ? "text-slate-400 hover:text-white" : "text-neutral-500 hover:text-neutral-900"
              )}
              title="Jadval ko'rinishi"
            >
              <List size={14} />
            </button>
            <button
              onClick={() => setViewMode('cards')}
              className={clsx(
                "p-1.5 rounded-md transition-all text-xs flex items-center gap-1",
                viewMode === 'cards'
                  ? isSuperAdmin ? "bg-indigo-600 text-white shadow-xs" : "bg-white text-neutral-900 shadow-2xs font-bold"
                  : isSuperAdmin ? "text-slate-400 hover:text-white" : "text-neutral-500 hover:text-neutral-900"
              )}
              title="Kartalar ko'rinishi"
            >
              <LayoutGrid size={14} />
            </button>
          </div>

          <button className="btn-ghost btn-sm" onClick={() => refetch()} title="Yangilash">
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* Main Clients & Applications Presentation */}
      <div>
        {isLoading ? (
          <TableSkeleton rows={8} cols={8} />
        ) : !clients?.length ? (
          <EmptyState
            icon={<Briefcase size={28} className="text-neutral-400" />}
            title={
              search
                ? 'Mijoz topilmadi'
                : scopeFilter === 'today'
                ? 'Bugun hali yangi ariza kiritilmagan'
                : "Hali bu bo'limda ma'lumot yo'q"
            }
            description={
              search
                ? 'Qidiruv shartini o\'zgartiring'
                : scopeFilter === 'today'
                ? 'Yangi kun boshlandi. Kechagi barcha arizalar avtomatik Arxiv bo\'limiga joylashtirilgan. Yangi ariza qo\'shing!'
                : 'Birinchi arizani qo\'shing'
            }
            action={
              !search ? (
                <div className="flex items-center gap-2 justify-center">
                  <button
                    className="btn-primary btn-sm cursor-pointer"
                    onClick={() => {
                      form.reset({
                        first_name: '',
                        last_name: '',
                        phone: '',
                        service_type: '',
                        service_cost: 0,
                        service_price: 0,
                        status: 'pending',
                        assigned_to: userId,
                        notes: '',
                      })
                      setPendingFiles([])
                      setAddOpen(true)
                    }}
                  >
                    <Plus size={14} /> Yangi ariza qo'shish
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => navigate('/archive')}>
                    <Archive size={14} /> Arxivni ko'rish
                  </button>
                </div>
              ) : undefined
            }
          />
        ) : viewMode === 'cards' ? (
          /* Cards Grid View */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {paginatedClients.map((client) => {
              const isPending = client.status === 'pending' || client.payment_status === 'pending'
              const price = Number(client.service_price !== undefined && client.service_price !== null ? client.service_price : (client.amount ?? 0))
              const cost = Number(client.service_cost ?? 0)
              const isFlight = client.service_type?.toLowerCase().includes('avia') || !!client.flight_details
              const isSim = client.service_type?.toLowerCase().includes('sim') || !!client.sim_details
              const isMyClient = client.assigned_to
                ? client.assigned_to === userId
                : client.created_by === userId
              const canManage = canUserManageClient(profile, client, user?.email)

              return (
                <div
                  key={client.id}
                  onClick={() => navigate(`/clients/${client.id}`)}
                  className={clsx(
                    "rounded-2xl border p-4 cursor-pointer transition-all duration-200 space-y-3.5 group shadow-xs hover:shadow-md",
                    isSuperAdmin
                      ? isPending
                        ? "bg-[#0D1629] hover:bg-[#131F3A] border-amber-500/30 hover:border-amber-500/60 text-slate-100"
                        : "bg-[#0B1324] hover:bg-[#111C38] border-slate-800 hover:border-indigo-500/40 text-slate-100"
                      : isPending
                        ? "bg-gradient-to-b from-amber-50/40 to-white hover:from-amber-50/70 hover:to-white border-amber-200/80 hover:border-amber-300 shadow-2xs"
                        : "bg-white hover:bg-slate-50/80 border-neutral-200/80 hover:border-neutral-300 shadow-2xs"
                  )}
                >
                  {/* Top Row: Name, Avatar, Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={clsx(
                        "w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs flex-shrink-0 shadow-2xs",
                        isFlight
                          ? isSuperAdmin ? "bg-sky-950/70 text-sky-300 ring-1 ring-sky-500/40" : "bg-sky-100 text-sky-700 ring-1 ring-sky-200"
                          : isSim
                          ? isSuperAdmin ? "bg-purple-950/70 text-purple-300 ring-1 ring-purple-500/40" : "bg-purple-100 text-purple-700 ring-1 ring-purple-200"
                          : isSuperAdmin ? "bg-indigo-950/70 text-indigo-300 ring-1 ring-indigo-500/40" : "bg-primary-50 text-primary-700 ring-1 ring-primary-200"
                      )}>
                        {isFlight ? <Plane size={15} /> : isSim ? <Smartphone size={15} /> : client.first_name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className={clsx(
                          "font-bold text-sm truncate tracking-tight transition-colors",
                          isSuperAdmin ? "text-white group-hover:text-indigo-300" : "text-neutral-900 group-hover:text-primary-600"
                        )}>
                          {client.first_name} {client.last_name || ''}
                        </p>
                        {client.phone && (
                          <p className={clsx("text-xs font-mono font-medium flex items-center gap-1 mt-0.5", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
                            <Phone size={11} />
                            <span>{client.phone}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Status Pill */}
                    {isPending ? (
                      <span className={clsx(
                        "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border flex-shrink-0",
                        isSuperAdmin
                          ? "bg-amber-950/60 text-amber-300 border-amber-500/40"
                          : "bg-amber-50 text-amber-800 border-amber-300/80"
                      )}>
                        <Clock size={10} className="animate-spin" />
                        <span>Kutilmoqda</span>
                      </span>
                    ) : (
                      <span className={clsx(
                        "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border flex-shrink-0",
                        isSuperAdmin
                          ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/40"
                          : "bg-emerald-50 text-emerald-800 border-emerald-300/80"
                      )}>
                        <CheckCircle2 size={10} />
                        <span>Bajarildi</span>
                      </span>
                    )}
                  </div>

                  {/* Service & Badges */}
                  <div className="pt-1">
                    {(() => {
                      const blockKey = determineClientPartitionBlock(client.service_type, undefined, client.is_archived || false)
                      const blockMeta = PARTITION_BLOCKS_META[blockKey]
                      return (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={clsx(
                            "text-[10px] font-bold px-1.5 py-0.5 rounded border inline-flex items-center gap-1",
                            blockMeta.bg, blockMeta.color, blockMeta.border
                          )}>
                            {blockMeta.shortName}
                          </span>
                          <span className={clsx(
                            "text-xs font-semibold px-2 py-0.5 rounded-md border",
                            isSuperAdmin ? "bg-slate-900/80 text-slate-200 border-slate-700/80" : "bg-neutral-100 text-neutral-800 border-neutral-200"
                          )}>
                            {client.service_type || 'Xizmat'}
                          </span>
                        </div>
                      )
                    })()}
                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                      {client.flight_details?.iata_route && (
                        <span className={clsx(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border",
                          isSuperAdmin ? "bg-sky-950/60 text-sky-300 border-sky-500/30" : "bg-sky-50 text-sky-800 border-sky-200"
                        )}>
                          <Plane size={11} className={isSuperAdmin ? "text-sky-400" : "text-sky-600"} />
                          {client.flight_details.iata_route}
                        </span>
                      )}
                      {client.sim_details?.operator && (
                        <span className={clsx(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border",
                          isSuperAdmin ? "bg-purple-950/60 text-purple-300 border-purple-500/30" : "bg-purple-50 text-purple-800 border-purple-200"
                        )}>
                          <Smartphone size={11} />
                          {client.sim_details.operator}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 4 Financial Metric Boxes */}
                  <div className={clsx(
                    "grid grid-cols-2 gap-2 p-2.5 rounded-xl border text-xs",
                    isSuperAdmin ? "bg-[#080E1C] border-slate-800/80" : "bg-neutral-50/80 border-neutral-200/60"
                  )}>
                    <div>
                      <p className={clsx("text-[10px] uppercase font-bold", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>Kirim</p>
                      <p className={clsx("text-sm font-black mt-0.5", isSuperAdmin ? "text-emerald-400" : "text-emerald-600")}>
                        {formatUzbekCurrency(price)}
                      </p>
                    </div>
                    <div>
                      <p className={clsx("text-[10px] uppercase font-bold", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>Chiqim</p>
                      <p className={clsx("text-xs font-semibold mt-0.5", isSuperAdmin ? "text-slate-300" : "text-neutral-600")}>
                        {cost > 0 ? `-${formatUzbekCurrency(cost)}` : '0 so\'m'}
                      </p>
                    </div>
                    <div className="pt-1.5 border-t border-dashed border-neutral-200 dark:border-slate-800">
                      <p className={clsx("text-[10px] uppercase font-bold", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>Sof Foyda</p>
                      <p className={clsx("text-xs font-bold mt-0.5", isSuperAdmin ? "text-white" : "text-neutral-900")}>
                        {isSuperAdminOrAdmin || isMyClient ? formatUzbekCurrency(Math.max(0, price - cost)) : '—'}
                      </p>
                    </div>
                    <div className="pt-1.5 border-t border-dashed border-neutral-200 dark:border-slate-800">
                      <p className={clsx("text-[10px] uppercase font-bold", isSuperAdmin ? "text-emerald-400" : "text-emerald-700")}>Ulush (40%)</p>
                      <p className={clsx("text-xs font-black mt-0.5", isSuperAdmin ? "text-emerald-300" : "text-emerald-800")}>
                        {isSuperAdminOrAdmin || isMyClient ? `+${formatUzbekCurrency(Math.round(Math.max(0, price - cost) * 0.40))}` : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Footer Row: Manager + Date + Actions */}
                  <div className="flex items-center justify-between pt-1 text-xs" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-1.5">
                      <User size={12} className="text-amber-500" />
                      <span className={clsx("font-semibold truncate max-w-[130px]", isSuperAdmin ? "text-slate-200" : "text-neutral-800")}>
                        {client.manager_name || client.creator_name || 'Menejer'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className={clsx("text-[11px] font-medium", isSuperAdmin ? "text-slate-400" : "text-neutral-400")}>
                        {formatUzDateTime(client.created_at)}
                      </span>
                      {canManage && (
                        <div className="flex items-center gap-1 ml-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            className={clsx(
                              "p-1 rounded-md transition-colors",
                              isSuperAdmin ? "hover:bg-slate-800 text-slate-400 hover:text-indigo-400" : "hover:bg-primary-50 text-neutral-400 hover:text-primary-600"
                            )}
                            onClick={(e) => {
                              e.stopPropagation()
                              setEditingClient(client)
                            }}
                            title="Arizani tahrirlash (Kirim & Chiqim)"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            className={clsx(
                              "p-1 rounded-md transition-colors",
                              isSuperAdmin ? "hover:bg-slate-800 text-slate-400 hover:text-amber-400" : "hover:bg-amber-50 text-neutral-400 hover:text-amber-600"
                            )}
                            onClick={async () => {
                              if (confirm('Ushbu arizani arxivga o\'tkazmoqchimisiz?')) {
                                await archiveClientMutation.mutateAsync({ id: client.id, is_archived: true })
                              }
                            }}
                            title="Arxivga o'tkazish"
                          >
                            <Archive size={13} />
                          </button>
                          <button
                            className={clsx(
                              "p-1 rounded-md transition-colors",
                              isSuperAdmin ? "hover:bg-slate-800 text-slate-400 hover:text-rose-400" : "hover:bg-neutral-100 text-neutral-400 hover:text-danger-500"
                            )}
                            onClick={() => setDeleteTarget(client)}
                            title={t('delete')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          /* Table View with pristine clean background */
          <div className={clsx(
            "rounded-2xl border shadow-sm overflow-hidden transition-all",
            isSuperAdmin ? "bg-[#0B1324] border-slate-800 text-slate-100 shadow-xl" : "bg-white border-neutral-200/80 shadow-xs"
          )}>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className={clsx(
                    "border-b text-xs font-bold uppercase tracking-wider transition-colors",
                    isSuperAdmin ? "border-slate-800 bg-[#080E1C] text-slate-400" : "border-neutral-200/80 bg-slate-50/90 text-slate-600"
                  )}>
                    <th className="py-3.5 px-4 text-left">Mijoz (F.I.O)</th>
                    <th className="py-3.5 px-4 text-left">Telefon</th>
                    <th className="py-3.5 px-4 text-left">Xizmat & Detallar</th>
                    <th className="py-3.5 px-4 text-right">Kirim (To'lov)</th>
                    <th className="py-3.5 px-4 text-right">Chiqim</th>
                    <th className="py-3.5 px-4 text-right">Sof Foyda</th>
                    <th className="py-3.5 px-4 text-right">Ulush (40%)</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-4 text-left">Mas'ul / Menejer</th>
                    <th className="py-3.5 px-4 text-left">Sana & Vaqt</th>
                    <th className="py-3.5 px-4 w-20 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className={clsx(
                  "divide-y transition-colors",
                  isSuperAdmin ? "divide-slate-800/80" : "divide-neutral-100"
                )}>
                  {paginatedClients.map((client) => {
                    const isPending = client.status === 'pending' || client.payment_status === 'pending'
                    const price = Number(client.service_price !== undefined && client.service_price !== null ? client.service_price : (client.amount ?? 0))
                    const cost = Number(client.service_cost ?? 0)
                    const isFlight = client.service_type?.toLowerCase().includes('avia') || !!client.flight_details
                    const isSim = client.service_type?.toLowerCase().includes('sim') || !!client.sim_details
                    const isMyClient = client.assigned_to
                      ? client.assigned_to === userId
                      : client.created_by === userId
                    const canManage = canUserManageClient(profile, client, user?.email)

                    return (
                      <tr
                        key={client.id}
                        className={clsx(
                          'transition-colors duration-150 cursor-pointer group',
                          isSuperAdmin
                            ? isPending
                              ? 'bg-[#0D1629] hover:bg-[#14203D]'
                              : 'bg-[#0B1324] hover:bg-[#101C38]'
                            : isPending
                              ? 'bg-amber-50/25 hover:bg-amber-50/60'
                              : 'bg-white hover:bg-slate-50/90'
                        )}
                        onClick={() => navigate(`/clients/${client.id}`)}
                      >
                        {/* Mijoz */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className={clsx(
                              "w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-2xs",
                              isFlight
                                ? isSuperAdmin ? "bg-sky-950/70 text-sky-300 ring-1 ring-sky-500/40" : "bg-sky-100 text-sky-700 ring-1 ring-sky-200"
                                : isSim
                                ? isSuperAdmin ? "bg-purple-950/70 text-purple-300 ring-1 ring-purple-500/40" : "bg-purple-100 text-purple-700 ring-1 ring-purple-200"
                                : isSuperAdmin ? "bg-indigo-950/70 text-indigo-300 ring-1 ring-indigo-500/40" : "bg-primary-50 text-primary-700 ring-1 ring-primary-200"
                            )}>
                              {isFlight ? <Plane size={14} /> : isSim ? <Smartphone size={14} /> : client.first_name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className={clsx(
                                "font-bold text-sm tracking-tight transition-colors",
                                isSuperAdmin ? "text-white group-hover:text-indigo-300" : "text-neutral-900 group-hover:text-primary-600"
                              )}>
                                {client.first_name} {client.last_name || ''}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Telefon */}
                        <td className="py-3.5 px-4">
                          {client.phone ? (
                            <div className={clsx(
                              "flex items-center gap-1.5 text-xs font-mono font-medium",
                              isSuperAdmin ? "text-slate-300" : "text-neutral-700"
                            )}>
                              <Phone size={12} className={isSuperAdmin ? "text-slate-400" : "text-neutral-400"} />
                              <span>{client.phone}</span>
                            </div>
                          ) : (
                            <span className={clsx("text-xs", isSuperAdmin ? "text-slate-500" : "text-neutral-400")}>—</span>
                          )}
                        </td>

                        {/* Xizmat turi & Avia/SIM badges */}
                        <td className="py-3.5 px-4 max-w-[280px]">
                          {(() => {
                            const blockKey = determineClientPartitionBlock(client.service_type, undefined, client.is_archived || false)
                            const blockMeta = PARTITION_BLOCKS_META[blockKey]
                            return (
                              <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                                <span className={clsx(
                                  "text-[9px] font-bold px-1.5 py-0.2 rounded border inline-flex items-center gap-1",
                                  blockMeta.bg, blockMeta.color, blockMeta.border
                                )}>
                                  {blockMeta.shortName}
                                </span>
                              </div>
                            )
                          })()}
                          <p className={clsx(
                            "text-xs font-semibold line-clamp-1",
                            isSuperAdmin ? "text-slate-200" : "text-neutral-800"
                          )}>
                            {client.service_type || 'Xizmat'}
                          </p>

                          {/* Avia bilet maxsus reys/IATA nishoni */}
                          {(client.flight_details?.iata_route || client.flight_details?.flight_date) && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {client.flight_details.iata_route && (
                                <span className={clsx(
                                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border",
                                  isSuperAdmin ? "bg-sky-950/60 text-sky-300 border-sky-500/30" : "bg-sky-50 text-sky-800 border-sky-200"
                                )}>
                                  <Plane size={11} className={isSuperAdmin ? "text-sky-400" : "text-sky-600"} />
                                  {client.flight_details.iata_route}
                                </span>
                              )}
                              {client.flight_details.flight_date && (
                                <span className={clsx(
                                  "inline-flex items-center gap-1 text-[10px] font-bold border px-1.5 py-0.5 rounded",
                                  isSuperAdmin ? "bg-sky-950/40 text-sky-300 border-sky-500/20" : "bg-sky-50 text-sky-700 border-sky-200"
                                )}>
                                  <Calendar size={10} className={isSuperAdmin ? "text-sky-400" : "text-sky-500"} />
                                  {client.flight_details.flight_date}
                                </span>
                              )}
                              {client.flight_details.airline && (
                                <span className={clsx(
                                  "text-[10px] px-1.5 py-0.5 rounded",
                                  isSuperAdmin ? "text-slate-300 bg-slate-800/80" : "text-neutral-600 bg-neutral-100"
                                )}>
                                  {client.flight_details.airline}
                                </span>
                              )}
                              {client.flight_details.pnr && (
                                <span className={clsx(
                                  "text-[10px] font-mono font-bold px-1.5 py-0.5 rounded",
                                  isSuperAdmin ? "bg-slate-800 text-slate-300" : "bg-neutral-100 text-neutral-600"
                                )}>
                                  PNR: {client.flight_details.pnr}
                                </span>
                              )}
                            </div>
                          )}

                          {/* SIM karta operator nishoni */}
                          {client.sim_details?.operator && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className={clsx(
                                "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border",
                                isSuperAdmin ? "bg-purple-950/60 text-purple-300 border-purple-500/30" : "bg-purple-50 text-purple-800 border-purple-200"
                              )}>
                                <Smartphone size={11} className={isSuperAdmin ? "text-purple-400" : "text-purple-600"} />
                                {client.sim_details.operator}
                              </span>
                              {client.sim_details.phone_number && (
                                <span className={clsx(
                                  "text-[10px] font-mono px-1.5 py-0.5 rounded",
                                  isSuperAdmin ? "text-slate-300 bg-slate-800/80" : "text-neutral-600 bg-neutral-100"
                                )}>
                                  {client.sim_details.phone_number}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Kirim */}
                        <td className="py-3.5 px-4 text-right">
                          <span className={clsx(
                            "text-sm font-black",
                            isSuperAdmin ? "text-emerald-400" : "text-emerald-600"
                          )}>
                            {formatUzbekCurrency(price)}
                          </span>
                        </td>

                        {/* Chiqim */}
                        <td className="py-3.5 px-4 text-right">
                          <span className={clsx(
                            "text-xs font-medium",
                            isSuperAdmin ? "text-slate-400" : "text-neutral-500"
                          )}>
                            {cost > 0 ? `-${formatUzbekCurrency(cost)}` : '0 so\'m'}
                          </span>
                        </td>

                        {/* Sof Foyda */}
                        <td className={clsx(
                          "py-3.5 px-4 text-right font-bold text-xs",
                          isSuperAdmin ? "text-white" : "text-neutral-900"
                        )}>
                          {isSuperAdminOrAdmin || isMyClient ? (
                            formatUzbekCurrency(Math.max(0, price - cost))
                          ) : (
                            <span className={clsx("font-medium select-none", isSuperAdmin ? "text-slate-500" : "text-neutral-400")} title="Faqat mas'ul menejer uchun">—</span>
                          )}
                        </td>

                        {/* Menejer Ulushi (40%) */}
                        <td className="py-3.5 px-4 text-right">
                          {isSuperAdminOrAdmin || isMyClient ? (
                            <span className={clsx(
                              "inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-black border",
                              isSuperAdmin
                                ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
                                : "bg-emerald-50 text-emerald-800 border-emerald-200/80"
                            )}>
                              +{formatUzbekCurrency(Math.round(Math.max(0, price - cost) * 0.40))}
                            </span>
                          ) : (
                            <span className={clsx("font-medium select-none", isSuperAdmin ? "text-slate-500" : "text-neutral-400")} title="Faqat mas'ul menejer uchun">—</span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 text-center">
                          {isPending ? (
                            <span className={clsx(
                              "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border",
                              isSuperAdmin
                                ? "bg-amber-950/60 text-amber-300 border-amber-500/40"
                                : "bg-amber-50 text-amber-800 border-amber-300/80"
                            )}>
                              <Clock size={11} className="animate-spin" />
                              <span>Kutilmoqda</span>
                            </span>
                          ) : (
                            <span className={clsx(
                              "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border",
                              isSuperAdmin
                                ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/40"
                                : "bg-emerald-50 text-emerald-800 border-emerald-300/80"
                            )}>
                              <CheckCircle2 size={11} />
                              <span>Bajarildi</span>
                            </span>
                          )}
                        </td>

                        {/* Mas'ul hodim */}
                        <td className="py-3.5 px-4 text-xs font-medium" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => {
                              setSelectedManagerId(client.assigned_to || client.created_by || undefined)
                              setProfileModalOpen(true)
                            }}
                            className={clsx(
                              "hover:underline text-left font-semibold flex items-center gap-1 group/m transition-colors",
                              isSuperAdmin ? "text-slate-200 hover:text-indigo-300" : "text-neutral-800 hover:text-primary-600"
                            )}
                            title="Menejer profilingiz va ulushini ko'rish"
                          >
                            <span>{client.manager_name || client.creator_name || client.creator_profile?.full_name || client.assigned_profile?.full_name || profiles?.find(p => p.id === client.assigned_to || p.id === client.created_by)?.full_name || 'Menejer'}</span>
                            <Sparkles size={11} className="text-amber-500 opacity-0 group-hover/m:opacity-100 transition-opacity" />
                          </button>
                        </td>

                        {/* Vaqt (Oy, sana, yil, soat va daqiqa) */}
                        <td className={clsx(
                          "py-3.5 px-4 text-left text-xs font-bold whitespace-nowrap",
                          isSuperAdmin ? "text-slate-300" : "text-neutral-700"
                        )}>
                          <div className="flex items-center gap-1.5">
                            <Clock size={12} className="text-amber-500 shrink-0" />
                            <span>{formatUzDateTime(client.created_at)}</span>
                          </div>
                        </td>

                        {/* Actions: Archive + Delete */}
                        <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            {canManage ? (
                              <>
                                <button
                                  className={clsx(
                                    "p-1.5 rounded-lg transition-colors",
                                    isSuperAdmin
                                      ? "hover:bg-slate-800 text-slate-400 hover:text-indigo-400"
                                      : "hover:bg-primary-50 text-neutral-400 hover:text-primary-600"
                                  )}
                                  onClick={() => setEditingClient(client)}
                                  title="Arizani tahrirlash (Kirim & Chiqim)"
                                >
                                  <Edit2 size={14} />
                                </button>
                                <button
                                  className={clsx(
                                    "p-1.5 rounded-lg transition-colors",
                                    isSuperAdmin
                                      ? "hover:bg-slate-800 text-slate-400 hover:text-amber-400"
                                      : "hover:bg-amber-50 text-neutral-400 hover:text-amber-600"
                                  )}
                                  onClick={async () => {
                                    if (confirm('Ushbu arizani arxivga o\'tkazmoqchimisiz?')) {
                                      await archiveClientMutation.mutateAsync({ id: client.id, is_archived: true })
                                    }
                                  }}
                                  title="Arxivga o'tkazish"
                                >
                                  <Archive size={14} />
                                </button>
                                <button
                                  className={clsx(
                                    "p-1.5 rounded-lg transition-colors",
                                    isSuperAdmin
                                      ? "hover:bg-slate-800 text-slate-400 hover:text-rose-400"
                                      : "hover:bg-neutral-100 text-neutral-400 hover:text-danger-500"
                                  )}
                                  onClick={() => setDeleteTarget(client)}
                                  title={t('delete')}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </>
                            ) : (
                              <span
                                className={clsx(
                                  "inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border cursor-default",
                                  isSuperAdmin
                                    ? "bg-slate-900 border-slate-800 text-slate-400"
                                    : "bg-neutral-50 border-neutral-100 text-neutral-400"
                                )}
                                title="Faqat arizani qo'shgan xodim yoki administrator o'chira oladi"
                              >
                                <Lock size={11} className={isSuperAdmin ? "text-slate-400" : "text-neutral-400"} />
                                <span>Ko'rish</span>
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Pagination Controls when clients > 10 */}
        {totalItems > PAGE_SIZE && (
          <div className={clsx(
            "mt-4 p-3.5 rounded-2xl border flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs transition-colors",
            isSuperAdmin
              ? "bg-[#0B1324] border-slate-800 text-slate-200"
              : "bg-white border-neutral-200/80 text-neutral-700"
          )}>
            {/* Range and total counter */}
            <div className="text-xs font-medium">
              <span>Ko'rsatilmoqda: </span>
              <strong className={isSuperAdmin ? "text-white" : "text-neutral-900"}>
                {startIndex + 1}–{endIndex}
              </strong>
              <span> / Jami: </span>
              <strong className={isSuperAdmin ? "text-indigo-400" : "text-primary-600"}>
                {totalItems} ta mijoz
              </strong>
              <span className="hidden md:inline text-neutral-400 dark:text-slate-500 ml-1.5">
                (Har sahifada 10 tadan)
              </span>
            </div>

            {/* Pagination Buttons */}
            <div className="flex items-center gap-1.5 flex-wrap justify-center">
              {/* Previous Button */}
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className={clsx(
                  "px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition-all border",
                  currentPage === 1
                    ? isSuperAdmin
                      ? "opacity-40 cursor-not-allowed bg-slate-900/50 border-slate-800 text-slate-500"
                      : "opacity-40 cursor-not-allowed bg-neutral-100 border-neutral-200 text-neutral-400"
                    : isSuperAdmin
                      ? "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-white"
                      : "bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700 hover:text-neutral-900 shadow-2xs"
                )}
                title="Oldingi sahifaga o'tish"
              >
                <ChevronLeft size={14} />
                <span>Oldingisi</span>
              </button>

              {/* Numbered Page Buttons */}
              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                  const isCurrent = page === currentPage
                  const isNear = Math.abs(page - currentPage) <= 1 || page === 1 || page === totalPages
                  if (!isNear && totalPages > 6) {
                    if (page === 2 || page === totalPages - 1) {
                      return (
                        <span key={page} className="px-1 text-xs text-neutral-400 dark:text-slate-500 select-none">
                          ...
                        </span>
                      )
                    }
                    return null
                  }

                  return (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={clsx(
                        "min-w-[32px] h-8 rounded-xl text-xs font-black transition-all flex items-center justify-center border",
                        isCurrent
                          ? isSuperAdmin
                            ? "bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30"
                            : "bg-primary-600 text-white border-primary-600 shadow-xs"
                          : isSuperAdmin
                            ? "bg-slate-900/80 hover:bg-slate-800 text-slate-300 border-slate-800 hover:border-slate-700"
                            : "bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200/80 shadow-2xs hover:text-neutral-900"
                      )}
                    >
                      {page}
                    </button>
                  )
                })}
              </div>

              {/* Next Button */}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className={clsx(
                  "px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition-all border",
                  currentPage === totalPages
                    ? isSuperAdmin
                      ? "opacity-40 cursor-not-allowed bg-slate-900/50 border-slate-800 text-slate-500"
                      : "opacity-40 cursor-not-allowed bg-neutral-100 border-neutral-200 text-neutral-400"
                    : isSuperAdmin
                      ? "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-white"
                      : "bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700 hover:text-neutral-900 shadow-2xs"
                )}
                title="Keyingi sahifaga o'tish"
              >
                <span>Keyingisi</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Manager Profile & 40% Commissions Modal */}
      <ManagerProfileModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        targetProfileId={selectedManagerId}
      />

      {/* Add Client Modal */}
      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false)
          setPendingFiles([])
        }}
        title="Yangi ariza qo'shish"
        size="2xl"
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => {
                setAddOpen(false)
                setPendingFiles([])
              }}
            >
              {t('cancel')}
            </button>
            <button
              className="btn-primary flex items-center gap-2"
              onClick={form.handleSubmit(onSubmit)}
              disabled={uploading}
            >
              {uploading ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              <span>Arizani yuborish (Kutilmoqda)</span>
            </button>
          </>
        }
      >
        <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
          {/* Section 1: Modern Service Selection (Katalogni tanlash birinchi) */}
          <div className="space-y-2">
            <ServiceSelector
              services={dynamicServices}
              selectedServiceName={selectedServiceName}
              onSelectService={handleServiceChange}
              initialOpen={true}
              onOpenAddModal={isSuperAdminOrAdmin ? () => setAddServiceOpen(true) : undefined}
            />
            {form.formState.errors.service_type && (
              <p className="text-xs text-danger-500 font-medium">
                {form.formState.errors.service_type.message}
              </p>
            )}
          </div>

          {/* Section 2: Client Identity */}
          <div className="pt-2 border-t border-neutral-100">
            <h4 className="text-xs font-bold text-neutral-800 mb-2 flex items-center gap-1.5">
              <User size={13} className="text-primary-600" />
              <span>Mijoz ma'lumotlari</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label font-bold text-neutral-800">Ism *</label>
                <input
                  className="input"
                  placeholder="Masalan: Sardor"
                  {...form.register('first_name')}
                />
                {form.formState.errors.first_name && (
                  <p className="text-xs text-danger-500 mt-1">{form.formState.errors.first_name.message}</p>
                )}
              </div>

              <div>
                <label className="label font-bold text-neutral-800">Familiya</label>
                <input
                  className="input"
                  placeholder="Masalan: Rahimov"
                  {...form.register('last_name')}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label text-neutral-600">Telefon raqami (majburiy emas)</label>
                <input
                  className="input"
                  placeholder="+998 90 123 45 67"
                  {...form.register('phone')}
                />
              </div>
            </div>
          </div>

          {/* DEDICATED SIM KARTA FORM PANEL */}
          {isSimService && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-50 via-fuchsia-50/40 to-pink-50/40 border border-purple-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-purple-900 font-bold text-sm">
                  <div className="w-7 h-7 rounded-lg bg-purple-500 text-white flex items-center justify-center shadow-xs">
                    <Smartphone size={15} />
                  </div>
                  <span>SIM Karta Ma'lumotlari</span>
                </div>
                <span className="text-[11px] font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                  Erkin narx
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-purple-900 flex items-center gap-1 mb-1">
                    <Radio size={12} className="text-purple-600" />
                    Operator nomi
                  </label>
                  <input
                    type="text"
                    className="input text-xs bg-white font-medium"
                    placeholder="Masalan: STC, Mobily, Zain, Ucell"
                    value={simDetails.operator}
                    onChange={(e) => setSimDetails(d => ({ ...d, operator: e.target.value }))}
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-purple-900 flex items-center gap-1 mb-1">
                    <Phone size={12} className="text-purple-600" />
                    SIM / Telefon raqami
                  </label>
                  <input
                    type="text"
                    className="input text-xs bg-white font-mono"
                    placeholder="Masalan: +966 50 123 4567"
                    value={simDetails.phone_number}
                    onChange={(e) => setSimDetails(d => ({ ...d, phone_number: e.target.value }))}
                  />
                </div>
              </div>

              <p className="text-[11px] text-purple-800 italic bg-purple-100/60 p-2 rounded-lg">
                📱 Eslatma: SIM karta narxi erkin kiritiladi va tizim katalogida qotib qolmaydi.
              </p>
            </div>
          )}

          {/* FINANCIALS & LIVE PROFIT CALCULATION */}
          <div className="p-4 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-emerald-900 block mb-1">
                  Mijoz to'lovi (Kirim) *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="input font-bold text-emerald-700 bg-white pr-14"
                    placeholder="1,000,000"
                    value={formatCommaNum(currentPrice)}
                    onChange={(e) => {
                      const num = parseDigitsNum(e.target.value)
                      form.setValue('service_price', num, { shouldValidate: true })
                    }}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-bold">
                    so'm
                  </span>
                </div>
                <p className="text-[10px] text-emerald-800 mt-1">Mijozdan olinadigan jami summa</p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-neutral-800 flex items-center gap-1.5">
                    <span>Tannarx (Chiqim / Davlat boji)</span>
                    {isGovService && !isSuperAdmin && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-300 font-bold">
                        <Lock size={10} className="text-amber-600" />
                        <span>Qotirilgan</span>
                      </span>
                    )}
                  </label>
                  {isSuperAdmin && currentCost > 0 && (
                    <button
                      type="button"
                      onClick={() => form.setValue('service_cost', 0)}
                      className="text-[10px] text-emerald-600 hover:underline font-bold"
                    >
                      Chiqimsiz qilish (0)
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    disabled={isGovService && !isSuperAdmin}
                    className={clsx(
                      "input font-semibold pr-14",
                      isGovService && !isSuperAdmin
                        ? "bg-neutral-100 text-neutral-500 cursor-not-allowed border-neutral-300"
                        : "bg-white text-neutral-700"
                    )}
                    placeholder="0"
                    value={formatCommaNum(currentCost)}
                    onChange={(e) => {
                      if (isGovService && !isSuperAdmin) return
                      const num = parseDigitsNum(e.target.value)
                      form.setValue('service_cost', num, { shouldValidate: true })
                    }}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-bold">
                    so'm
                  </span>
                </div>
                <p className="text-[10px] text-neutral-600 mt-1">
                  {isGovService && !isSuperAdmin
                    ? "🔒 Davlat boji/chiqimi tizimda qotirilgan (Faqat Super Admin o'zgartira oladi)"
                    : currentCost > 0
                    ? "Avia/xizmat tannarxi yoki davlat boji"
                    : "Davlat to'lovi/chiqim yo'q bo'lsa 0 so'm"}
                </p>
              </div>
            </div>

            {/* Live Profit & 40% Share Calculation Box */}
            <div className="pt-2 border-t border-emerald-200 space-y-2 bg-emerald-100/70 p-3 rounded-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-950">
                  Sof Foyda:
                </span>
                <span className="text-sm font-black text-emerald-800">
                  +{formatUzbekCurrency(Math.max(0, currentProfit))}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-emerald-200/70">
                <div className="flex items-center gap-1.5">
                  <Sparkles size={14} className="text-amber-500 shrink-0" />
                  <span className="text-xs font-black text-neutral-900">
                    Menejerning 40% Ulushi:
                  </span>
                </div>
                <span className="text-sm font-black text-emerald-700 bg-white px-2.5 py-0.5 rounded-lg border border-emerald-300 shadow-xs">
                  +{formatUzbekCurrency(Math.round(Math.max(0, currentProfit) * 0.40))}
                </span>
              </div>
            </div>
          </div>

          {/* Manager / Assigned to: Auto-populated with Manager Profile & Restricted */}
          <div>
            <label className="label font-bold text-neutral-800 flex items-center justify-between">
              <span>Mas'ul xodim (Menejer) *</span>
              {!isAdmin && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 bg-neutral-100 px-2 py-0.5 rounded-md">
                  <Lock size={11} className="text-neutral-400" />
                  Avtomatik biriktirildi
                </span>
              )}
            </label>

            {isAdmin ? (
              /* Admin can reassign if needed */
              <select className="input text-sm" {...form.register('assigned_to')}>
                {profile && !profiles?.some((p) => p.id === profile.id) && (
                  <option value={profile.id}>{profile.full_name} (Siz - Admin)</option>
                )}
                {profiles?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.role}) {p.id === userId ? '(Siz)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              /* Regular manager cannot assign other employees - locked strictly to their profile */
              <div className="flex items-center gap-3 p-3 bg-neutral-50 border border-neutral-200 rounded-xl">
                <div className="w-9 h-9 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm flex-shrink-0">
                  {(profile?.full_name || user?.displayName || 'M').charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-neutral-900 truncate">
                    {profile?.full_name || user?.displayName || 'Menejer'}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {profile?.role === 'manager' ? 'Menejer' : 'Xodim'} (Siz)
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                  <ShieldCheck size={13} />
                  Mas'ul siz
                </span>
                <input type="hidden" {...form.register('assigned_to')} value={userId} />
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="label text-neutral-700">Izoh / Qo'shimcha ma'lumot</label>
            <textarea
              className="input text-sm"
              rows={2}
              placeholder="Mijoz arizasi bo'yicha eslatma..."
              {...form.register('notes')}
            />
          </div>

          {/* File Attachments */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.doc,.xls"
              className="hidden"
              onChange={handleFileAdd}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary btn-sm"
            >
              <Paperclip size={14} />
              Hujjat biriktirish (Pasport nusxasi, ariza fayli)
            </button>
            {pendingFiles.length > 0 && (
              <div className="space-y-1.5 mt-2">
                {pendingFiles.map((pf, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-neutral-50 rounded-lg px-3 py-1.5 border text-xs">
                    <Paperclip size={12} className="text-neutral-400" />
                    <span className="truncate flex-1">{pf.file.name}</span>
                    <button
                      type="button"
                      onClick={() => removePendingFile(idx)}
                      className="text-neutral-400 hover:text-danger-500"
                    >
                      &times;
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
            <Clock size={16} className="text-amber-600 shrink-0" />
            <span>
              Ariza yuborilgandan so'ng darhol Kassir profilida <strong>"Kutilmoqda"</strong> statusi bilan ko'rinadi va ovozli signal chalinadi.
            </span>
          </div>
        </form>
      </Modal>

      {/* Add Custom Service Type Modal */}
      <Modal
        open={addServiceOpen}
        onClose={() => setAddServiceOpen(false)}
        title="Yangi xizmat turi qo'shish"
        size="md"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setAddServiceOpen(false)}
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              className="btn-primary flex items-center gap-2"
              onClick={handleAddNewService}
              disabled={creatingService}
            >
              {creatingService ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              <span>Xizmat turini saqlash</span>
            </button>
          </>
        }
      >
        <form className="space-y-4" onSubmit={handleAddNewService}>
          <div>
            <label className="label font-bold text-neutral-800">Xizmat / Ariza nomi *</label>
            <input
              className="input text-sm"
              placeholder="Masalan: Passport almashtirish arizasi"
              value={newServiceName}
              onChange={(e) => setNewServiceName(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div>
            <label className="label font-bold text-neutral-800">Kategoriya</label>
            <select
              className="input text-sm bg-white"
              value={newServiceCategory}
              onChange={(e) => setNewServiceCategory(e.target.value)}
            >
              <option value="Arizalar">Arizalar</option>
              <option value="Ma'lumotnomalar">Ma'lumotnomalar</option>
              <option value="Davlat xizmatlari">Davlat xizmatlari</option>
              <option value="Avtotransport">Avtotransport</option>
              <option value="Litsenziyalar">Litsenziyalar</option>
              <option value="Ro‘yxatdan o‘tkazish">Ro‘yxatdan o‘tkazish</option>
              <option value="E-imzo">E-imzo</option>
              <option value="Elektron ishonchnoma">Elektron ishonchnoma</option>
              <option value="Sug'urta OSAGO">Sug'urta OSAGO</option>
              <option value="Ijtimoiy yordam">Ijtimoiy yordam</option>
              <option value="Kommunal">Kommunal</option>
              <option value="Boshqa xizmatlar">Boshqa xizmatlar</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">
                Mijoz to'lovi (Kirim narxi) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  step="1000"
                  className="input text-sm pr-12 font-bold text-emerald-700"
                  placeholder="50 000"
                  value={newServiceKirim}
                  onChange={(e) => setNewServiceKirim(e.target.value)}
                  required
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-medium">
                  so'm
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-1">Mijozdan olinadigan umumiy summa</p>
            </div>

            <div>
              <label className="label font-bold text-neutral-800">
                Tannarx (Chiqim xarajati)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  step="1000"
                  className="input text-sm pr-12 text-neutral-700"
                  placeholder="0"
                  value={newServiceChiqim}
                  onChange={(e) => setNewServiceChiqim(e.target.value)}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-medium">
                  so'm
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-1">Davlat boji yoki xizmat xarajati (agar mavjud bo'lsa)</p>
            </div>
          </div>

          <div className="p-3 bg-primary-50/60 rounded-xl border border-primary-100 text-xs text-primary-900 flex items-start gap-2.5">
            <Sparkles size={16} className="text-primary-600 shrink-0 mt-0.5" />
            <span>
              Qo'shilgan xizmat turi tizimda eslab qolinadi va keyingi safar arizalarni qabul qilishda avtomatik ko'rinadi.
            </span>
          </div>
        </form>
      </Modal>

      {/* Delete confirm dialog */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={onDelete}
        loading={deleteClient.isPending}
        message={`"${deleteTarget?.first_name} ${deleteTarget?.last_name || ''}" arizasini o'chirmoqchimisiz?`}
      />

      {/* Clear all clients confirm dialog */}
      <ConfirmDialog
        open={clearAllOpen}
        onClose={() => setClearAllOpen(false)}
        onConfirm={async () => {
          await clearAllClients.mutateAsync()
          setClearAllOpen(false)
        }}
        loading={clearAllClients.isPending}
        title="Barcha mijozlarni o'chirish (0 ga tenglashtirish)"
        message="Haqiqatan ham bazadagi barcha mijozlar, arizalar va ularning to'lovlarini butunlay tozalab, 0 ga tenglashtirmoqchimisiz? Ushbu amal ortga qaytarilmaydi."
        confirmLabel="Ha, barchasini 0 ga tenglashtir"
        variant="danger"
      />

      {/* Edit Client (Kirim & Chiqim) Modal */}
      <EditClientModal
        open={!!editingClient}
        onClose={() => setEditingClient(null)}
        client={editingClient}
        onSaved={() => {
          refetch()
        }}
      />

      {/* Current & Previous Months History Modal */}
      <MonthlyHistoryModal
        open={monthlyHistoryOpen}
        onClose={() => setMonthlyHistoryOpen(false)}
      />
    </div>
  )
}
