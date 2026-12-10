import { useEffect, useState, useRef, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Plus,
  Phone,
  Paperclip,
  Loader2,
  Clock,
  Sparkles,
  User,
  Lock,
  ShieldCheck,
  Smartphone,
  Radio,
  Plane,
} from 'lucide-react'
import EditClientModal from '../../components/modals/EditClientModal'
import MonthlyHistoryModal from '../../components/modals/MonthlyHistoryModal'
import ManagerProfileModal from '../../components/modals/ManagerProfileModal'
import { useMonthlyFinancials } from '../../hooks/useMonthlyFinancials'
import {
  useClients,
  useCreateClient,
  useDeleteClient,
  useArchiveClient,
  useClearAllClients,
  usePartitionStats,
  useRunPartitionSweep,
} from '../../hooks/useClients'
import { determineClientPartitionBlock, PartitionBlockName } from '../../lib/partitionManager'
import { useProfiles } from '../../hooks/useProfiles'
import { useServices, useCreateService } from '../../hooks/useServices'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import { useQueryClient } from '@tanstack/react-query'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import ClientsPageHero from '../../components/clients/ClientsPageHero'
import ClientsKpiCards from '../../components/clients/ClientsKpiCards'
import ClientsPartitionPanel from '../../components/clients/ClientsPartitionPanel'
import ClientsFilterToolbar, {
  type ClientsScopeFilter,
  type ClientsSortBy,
} from '../../components/clients/ClientsFilterToolbar'
import ClientsDataView from '../../components/clients/ClientsDataView'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import toast from 'react-hot-toast'
import type { Client, FlightDetails, SimDetails } from '../../types'
import { collection, addDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { buildStoragePath } from '../../lib/storage'
import {
  SERVICES_LIST,
  SERVICE_CATEGORIES,
  formatUzbekCurrency,
  findServiceByName,
} from '../../lib/services'
import { FlightDatePicker } from '../../components/ui/FlightDatePicker'
import { ServiceSelector } from '../../components/ui/ServiceSelector'
import {
  computeManagerCommissions,
  persistManagerCommission,
  calculateClientFinancials,
} from '../../lib/commission'
import { showManagerCommissionToast } from '../../components/notifications/ManagerCommissionToast'
import { canUserManageClient, canUserManageSystemData, isSuperAdminUser } from '../../lib/authAccessControl'
import { toSafeDate, isSafeToday, toSafeTimeMs } from '../../lib/dateUtils'
import { format } from 'date-fns'
import clsx from 'clsx'

const clientSchema = z.object({
  first_name: z.string().min(1, 'Ism kiritilishi shart'),
  last_name: z.string().default(''),
  phone: z.string().optional().or(z.literal('')),
  service_type: z.string().min(1, 'Xizmat turi tanlanishi shart'),
  service_cost: z.number().default(0),
  service_price: z.number().min(0, "Summa 0 dan kam bo'lmasligi kerak"),
  status: z.enum(['active', 'inactive', 'pending', 'completed', 'expired', 'blocked']).default('pending'),
  notes: z.string().optional(),
  assigned_to: z.string().min(1, "Mas'ul hodim tanlanishi shart"),
})

type ClientForm = z.infer<typeof clientSchema>

interface PendingFile {
  file: File
  label: string
}

export default function ClientsPage() {
  const { t } = useI18n()
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [scopeFilter, setScopeFilter] = useState<ClientsScopeFilter>('today')
  const [dateFilter, setDateFilter] = useState('')
  const [sortBy, setSortBy] = useState<ClientsSortBy>('newest')
  const [selectedBlock, setSelectedBlock] = useState<PartitionBlockName>('all')
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [searchParams, setSearchParams] = useSearchParams()
  const [addOpen, setAddOpen] = useState(false)

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setAddOpen(true)
      const next = new URLSearchParams(searchParams)
      next.delete('action')
      next.delete('mode')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [selectedManagerId, setSelectedManagerId] = useState<string | undefined>(undefined)
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<Client | null>(null)
  const [bulkAction, setBulkAction] = useState<'archive' | 'delete' | null>(null)
  const [bulkProcessing, setBulkProcessing] = useState(false)
  const [clearAllOpen, setClearAllOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)
  const [monthlyHistoryOpen, setMonthlyHistoryOpen] = useState(false)

  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([])
  const [uploading, setUploading] = useState(false)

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
    { name: '', passport: '', phone: '' },
  ])

  const [simDetails, setSimDetails] = useState<SimDetails>({
    operator: '',
    phone_number: '',
  })

  const [addServiceOpen, setAddServiceOpen] = useState(false)
  const [newServiceName, setNewServiceName] = useState('')
  const [newServiceCategory, setNewServiceCategory] = useState('Davlat xizmatlari')
  const [newServiceKirim, setNewServiceKirim] = useState<number | string>('')
  const [newServiceChiqim, setNewServiceChiqim] = useState<number | string>('')
  const [creatingService, setCreatingService] = useState(false)

  const { data: partitionStats } = usePartitionStats()
  const runSweepMutation = useRunPartitionSweep()

  // Fetch all active clients (filter/search applied cleanly in memory for fast response & accurate block counts)
  const {
    data: rawClients = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useClients({
    status: 'all',
  })

  const { data: profiles } = useProfiles()
  const { data: dynamicServices = SERVICES_LIST } = useServices()
  const createServiceMutation = useCreateService()
  const createClient = useCreateClient()
  const deleteClient = useDeleteClient()
  const archiveClientMutation = useArchiveClient()
  const clearAllClients = useClearAllClients()
  const { currentMonth: monthlyCurrent } = useMonthlyFinancials()

  const userId = profile?.id || (user as any)?.uid || (user as any)?.id || ''
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin'
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isSuperAdminOrAdmin = isSuperAdmin || profile?.role === 'admin'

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

  // Real counts per database block
  const blockCounts = useMemo(() => {
    const active = rawClients.filter((c) => !c.is_archived && !c.deleted_at)
    let gov = 0
    let sim = 0
    let transport = 0

    active.forEach((c) => {
      const b = c.partition_block || determineClientPartitionBlock(c.service_type, undefined, false)
      if (b === 'gov_services') gov++
      else if (b === 'sim_orders') sim++
      else if (b === 'transport_services') transport++
    })

    return {
      all: partitionStats?.activeCount ?? active.length,
      gov,
      sim: Math.max(sim, partitionStats?.simCount ?? 0),
      transport,
      flights: partitionStats?.flightsCount ?? 0,
      archived: partitionStats?.archivedCount ?? 0,
    }
  }, [rawClients, partitionStats])

  // Apply scope, block, status, search, date filter & sort
  const clients = useMemo(() => {
    const q = search.trim().toLowerCase()

    const filtered = rawClients.filter((c) => {
      if (c.deleted_at) return false
      if (c.is_archived && selectedBlock !== 'archived_clients') return false

      if (selectedBlock !== 'all') {
        const b = determineClientPartitionBlock(c.service_type, undefined, c.is_archived || false)
        if ((c.partition_block || b) !== selectedBlock) return false
      }

      if (statusFilter !== 'all') {
        if (statusFilter === 'pending') {
          if (!(c.status === 'pending' || c.payment_status === 'pending')) return false
        } else if (statusFilter === 'completed') {
          if (!(c.status === 'completed' || c.status === 'active' || c.payment_status === 'paid' || c.payment_status === 'completed')) {
            return false
          }
        } else if (c.status !== statusFilter) {
          return false
        }
      }

      if (dateFilter) {
        const d = toSafeDate(c.created_at)
        if (!d || format(d, 'yyyy-MM-dd') !== dateFilter) return false
      } else {
        if (scopeFilter === 'today') {
          if (c.created_at && !isSafeToday(c.created_at)) return false
        } else if (scopeFilter === 'pending') {
          if (!(c.status === 'pending' || c.payment_status === 'pending')) return false
        }
      }

      if (q) {
        const fullName = `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase()
        const phone = (c.phone || '').toLowerCase()
        const srv = (c.service_type || '').toLowerCase()
        const mgr = (c.manager_name || c.creator_name || '').toLowerCase()
        if (!fullName.includes(q) && !phone.includes(q) && !srv.includes(q) && !mgr.includes(q)) {
          return false
        }
      }

      return true
    })

    return [...filtered].sort((a, b) => {
      if (sortBy === 'oldest') {
        return toSafeTimeMs(a.created_at) - toSafeTimeMs(b.created_at)
      }
      if (sortBy === 'amount_desc') {
        return calculateClientFinancials(b).revenue - calculateClientFinancials(a).revenue
      }
      if (sortBy === 'amount_asc') {
        return calculateClientFinancials(a).revenue - calculateClientFinancials(b).revenue
      }
      return toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at)
    })
  }, [rawClients, selectedBlock, statusFilter, dateFilter, scopeFilter, search, sortBy])

  // Reset pagination & selection when filters change
  useEffect(() => {
    setCurrentPage(1)
    setSelectedIds([])
  }, [scopeFilter, statusFilter, search, selectedBlock, dateFilter, sortBy, pageSize])

  const totalItems = clients.length
  const totalPages = Math.ceil(totalItems / pageSize) || 1

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const paginatedClients = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return clients.slice(start, start + pageSize)
  }, [clients, currentPage, pageSize])

  // Real KPI stats computed from active rawClients (so table filtering does not distort KPI summary)
  const kpiMetrics = useMemo(() => {
    const active = rawClients.filter((c) => !c.is_archived && !c.deleted_at)
    const todayList = active.filter((c) => (c.created_at ? isSafeToday(c.created_at) : false))
    const todayCompleted = todayList.filter(
      (c) => c.status === 'completed' || c.status === 'active' || c.payment_status === 'paid' || c.payment_status === 'completed'
    )
    const todayTotalIncome = todayCompleted.reduce((sum, c) => sum + calculateClientFinancials(c).revenue, 0)
    const pendingCashierCount = active.filter((c) => c.status === 'pending' || c.payment_status === 'pending').length

    return {
      todayTotalIncome,
      todayCompletedCount: todayCompleted.length,
      pendingCashierCount,
    }
  }, [rawClients])

  const myStats = useMemo(() => {
    return computeManagerCommissions(userId, profile?.full_name || '', rawClients)
  }, [userId, profile?.full_name, rawClients])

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

  useEffect(() => {
    if (userId && (!form.getValues('assigned_to') || !isAdmin)) {
      form.setValue('assigned_to', userId)
    }
  }, [userId, isAdmin, form])

  const selectedServiceName = form.watch('service_type')
  const currentCost = form.watch('service_cost') || 0
  const currentPrice = form.watch('service_price') || 0
  const currentProfit = currentPrice - currentCost

  const currentServiceObj =
    dynamicServices.find((s) => s.name.toLowerCase() === selectedServiceName?.toLowerCase()) ||
    findServiceByName(selectedServiceName, dynamicServices)
  const isFlightService =
    currentServiceObj?.serviceKind === 'flight' ||
    selectedServiceName?.toLowerCase().includes('avia') ||
    selectedServiceName?.toLowerCase().includes('chipta')
  const isSimService =
    currentServiceObj?.serviceKind === 'sim' || selectedServiceName?.toLowerCase().includes('sim')
  const isGovService = currentServiceObj?.isGov ?? (!isFlightService && !isSimService && currentCost > 0)

  const handleServiceChange = (serviceName: string) => {
    const found =
      dynamicServices.find((s) => s.name === serviceName) || findServiceByName(serviceName, dynamicServices)
    if (found) {
      form.setValue('service_type', found.name)
      if (found.isGov) {
        form.setValue('service_cost', found.chiqim)
        form.setValue('service_price', found.kirim)
      } else if (form.getValues('service_price') === 0) {
        form.setValue('service_cost', found.chiqim || 0)
        form.setValue('service_price', found.kirim || 0)
      }
    } else {
      form.setValue('service_type', serviceName)
    }
  }

  const handleOpenNewClient = () => {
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
    setFlightDetails({
      iata_route: '',
      flight_date: '',
      flight_time: '08:30',
      airline: '',
      flight_number: '',
      pnr: '',
      ticket_number: '',
    })
    setPassengerCount(1)
    setPassengersList([{ name: '', passport: '', phone: '' }])
    setSimDetails({ operator: '', phone_number: '' })
    setAddOpen(true)
  }

  const handleAddNewService = async (e?: React.FormEvent) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault()
    if (!canUserManageSystemData(profile, user?.email)) {
      toast.error("Tizimdagi xizmatlar katalogini faqat administrator o'zgartira oladi!")
      setAddServiceOpen(false)
      return
    }
    if (!newServiceName.trim()) {
      toast.error('Xizmat nomi kiritilishi shart')
      return
    }
    const kirimDigits = String(newServiceKirim).replace(/\D/g, '')
    if (!kirimDigits) {
      toast.error("Mijoz to'lovi (Kirim) kiritilishi shart")
      return
    }
    const price = parseInt(kirimDigits, 10)
    const chiqimDigits = String(newServiceChiqim).replace(/\D/g, '')
    const cost = chiqimDigits ? parseInt(chiqimDigits, 10) : 0

    setCreatingService(true)
    try {
      const created = await createServiceMutation.mutateAsync({
        name: newServiceName.trim(),
        category: newServiceCategory.trim() || 'Davlat xizmatlari',
        kirim: price,
        chiqim: cost,
        isGov: true,
        isCustom: true,
        serviceKind: 'standard',
      })
      form.setValue('service_type', created.name)
      form.setValue('service_cost', created.chiqim)
      form.setValue('service_price', created.kirim)
      setNewServiceName('')
      setNewServiceCategory('Davlat xizmatlari')
      setNewServiceKirim('')
      setNewServiceChiqim('')
      setAddServiceOpen(false)
    } catch (err) {
      console.error('handleAddNewService failed:', err)
    } finally {
      setCreatingService(false)
    }
  }

  const handleFileAdd = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    setPendingFiles((prev) => [...prev, ...files.map((f) => ({ file: f, label: f.name }))])
    e.target.value = ''
  }

  const removePendingFile = (idx: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
  }

  const uploadFiles = async (clientId: string, managerId?: string) => {
    if (!pendingFiles.length || !user) return
    for (const pf of pendingFiles) {
      try {
        const path = buildStoragePath(`clients/${clientId}`, pf.file)
        await addDoc(collection(db, 'client_attachments'), {
          client_id: clientId,
          uploaded_by: userId,
          manager_id: managerId || userId || null,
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
      const assignedManagerId = isAdmin ? data.assigned_to || userId : userId
      const assignedProfile = profiles?.find((p) => p.id === assignedManagerId) || profile
      const managerFullName = assignedProfile?.full_name || profile?.full_name || user?.displayName || 'Menejer'
      const managerPhone = assignedProfile?.phone || profile?.phone || null

      const price = Number(data.service_price) || 0
      const cost = Number(data.service_cost) || 0
      const netProfit = Math.max(0, price - cost)
      const managerCommission = Math.round(netProfit * 0.4)

      const finalPassengers: Array<{ name: string; passport?: string; phone?: string }> =
        passengerCount >= 2
          ? passengersList.slice(0, passengerCount).map((p, idx) => ({
              name:
                p?.name?.trim() ||
                (idx === 0 ? `${data.first_name} ${data.last_name || ''}`.trim() : `Yo'lovchi ${idx + 1}`),
              passport: p?.passport?.trim() || undefined,
              phone: p?.phone?.trim() || (idx === 0 ? data.phone || undefined : undefined),
            }))
          : [
              {
                name: `${data.first_name} ${data.last_name || ''}`.trim(),
                phone: data.phone || undefined,
              },
            ]

      const enrichedFlightDetails: FlightDetails | null = isFlightService
        ? {
            ...flightDetails,
            passenger_count: passengerCount,
            passengers: finalPassengers,
          }
        : null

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
        status: data.status === 'completed' ? 'pending' : (data.status || 'pending'),
        workflow_stage: 'created',
        payment_status: 'pending',
        assigned_to: assignedManagerId,
        created_by: userId,
        manager_name: managerFullName,
        manager_phone: managerPhone,
        creator_name: profile?.full_name || user?.displayName || managerFullName,
        creator_profile: profile
          ? {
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
            }
          : undefined,
        assigned_profile: assignedProfile
          ? {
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
            }
          : undefined,
        notes: data.notes || null,
        flight_details: enrichedFlightDetails,
        sim_details: isSimService ? simDetails : null,
      })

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
            price,
            cost,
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

      await uploadFiles(result.id, assignedManagerId)

      const commissionResult = isSuperAdmin
        ? await persistManagerCommission(assignedManagerId, {
            clientId: result.id,
            clientName: `${data.first_name} ${data.last_name || ''}`.trim(),
            serviceType: data.service_type,
            revenue: price,
            cost,
            netProfit,
            commission: managerCommission,
          })
        : null

      showManagerCommissionToast({
        clientName: `${data.first_name} ${data.last_name || ''}`.trim(),
        serviceType: data.service_type,
        revenue: price,
        cost,
        netProfit,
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
          manager_id: assignedManagerId || userId || null,
          action: 'create',
          entity_type: 'client',
          entity_id: result.id,
          description: `Yangi ariza: ${data.first_name} ${data.last_name} (${data.service_type}) | Sof foyda: ${netProfit} so'm, Menejer ulushi (40%): ${managerCommission} so'm`,
          created_at: new Date().toISOString(),
        })
      } catch {}

      toast.success('Ariza kassa terminaliga yuborildi')
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      setAddOpen(false)
      setPendingFiles([])
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    } finally {
      setUploading(false)
    }
  }

  const onDelete = async () => {
    if (!deleteTarget) return
    if (!canUserManageClient(profile, deleteTarget, user?.email)) {
      toast.error("Siz faqat o'zingiz qo'shgan arizalarni o'chira olasiz!")
      setDeleteTarget(null)
      return
    }
    try {
      await deleteClient.mutateAsync(deleteTarget.id)
      toast.success("Mijoz arizasi o'chirildi")
      setDeleteTarget(null)
    } catch (err: any) {
      toast.error(err.message || "O'chirishda xatolik")
    }
  }

  const onConfirmArchive = async () => {
    if (!archiveTarget) return
    try {
      await archiveClientMutation.mutateAsync({ id: archiveTarget.id, is_archived: true })
      setArchiveTarget(null)
    } catch (err: any) {
      toast.error(err.message || "Arxivga o'tkazishda xatolik")
    }
  }

  // Export CSV (selected or filtered list)
  const exportToCsv = (rows: Client[]) => {
    if (!rows.length) {
      toast.error("Eksport qilish uchun ma'lumot yo'q")
      return
    }
    const headers = [
      'Mijoz',
      'Telefon',
      'Xizmat turi',
      'Kirim',
      'Chiqim',
      'Sof Foyda',
      'Ulush (40%)',
      'Status',
      "Mas'ul menejer",
      'Sana',
    ]
    const csvRows = rows.map((c) => {
      const fin = calculateClientFinancials(c)
      const mgr =
        c.manager_name ||
        c.creator_name ||
        profiles?.find((p) => p.id === c.assigned_to || p.id === c.created_by)?.full_name ||
        'Menejer'
      const statusLabel = c.status === 'pending' || c.payment_status === 'pending' ? 'Kutilmoqda' : 'Bajarildi'
      const safeDate = toSafeDate(c.created_at) ? format(toSafeDate(c.created_at)!, 'dd.MM.yyyy HH:mm') : ''
      return [
        `"${`${c.first_name || ''} ${c.last_name || ''}`.trim().replace(/"/g, '""')}"`,
        `"${(c.phone || '').replace(/"/g, '""')}"`,
        `"${(c.service_type || '').replace(/"/g, '""')}"`,
        fin.revenue,
        fin.cost,
        fin.netProfit,
        fin.commission,
        `"${statusLabel}"`,
        `"${mgr.replace(/"/g, '""')}"`,
        `"${safeDate}"`,
      ].join(',')
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...csvRows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `sak_prime_arizalar_${format(new Date(), 'yyyy-MM-dd')}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success(`${rows.length} ta ariza Excel (CSV) formatida yuklab olindi`)
  }

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const handleToggleSelectAll = () => {
    const pageIds = paginatedClients.map((c) => c.id)
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)))
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])))
    }
  }

  const handleConfirmBulkAction = async () => {
    if (!bulkAction || !selectedIds.length) return
    const selectedClients = clients.filter((c) => selectedIds.includes(c.id))
    const manageable = selectedClients.filter((c) => canUserManageClient(profile, c, user?.email))
    if (!manageable.length) {
      toast.error("Tanlangan arizalarni o'zgartirish uchun ruxsatingiz yo'q")
      setBulkAction(null)
      return
    }

    setBulkProcessing(true)
    try {
      let successCount = 0
      for (const c of manageable) {
        if (bulkAction === 'archive') {
          await archiveClientMutation.mutateAsync({ id: c.id, is_archived: true })
          successCount++
        } else if (bulkAction === 'delete') {
          await deleteClient.mutateAsync(c.id)
          successCount++
        }
      }
      toast.success(
        bulkAction === 'archive'
          ? `${successCount} ta ariza arxivga o'tkazildi`
          : `${successCount} ta ariza o'chirildi`
      )
      setSelectedIds([])
      setBulkAction(null)
    } catch (err: any) {
      toast.error(err?.message || 'Amalni bajarishda xatolik')
    } finally {
      setBulkProcessing(false)
    }
  }

  return (
    <div className="max-w-[1440px] mx-auto space-y-5 pb-8">
      {/* 1. Gradient Hero Page Header */}
      <ClientsPageHero
        todayCommission={myStats.todayCommission}
        isSuperAdminOrAdmin={isSuperAdminOrAdmin}
        onOpenCommissionProfile={() => {
          setSelectedManagerId(userId)
          setProfileModalOpen(true)
        }}
        onOpenNewClient={handleOpenNewClient}
        onOpenClearAll={() => setClearAllOpen(true)}
      />

      {/* 2. Five Financial Overview KPI Cards */}
      <ClientsKpiCards
        monthLabel={monthlyCurrent?.label || 'Shu oy'}
        monthlyRevenue={monthlyCurrent?.revenue || 0}
        monthlyTotalEntered={monthlyCurrent?.totalEntered || 0}
        prevMonthDeltaPct={monthlyCurrent?.prevMonthDeltaPct ?? null}
        todayCommission={myStats.todayCommission}
        todayClientsCount={myStats.todayClientsCount}
        totalCommission={myStats.totalCommission}
        totalClientsCount={myStats.totalClientsCount}
        todayTotalIncome={kpiMetrics.todayTotalIncome}
        todayCompletedCount={kpiMetrics.todayCompletedCount}
        todayPendingCount={kpiMetrics.pendingCashierCount}
        onOpenMonthlyHistory={() => setMonthlyHistoryOpen(true)}
        onOpenManagerProfile={() => {
          setSelectedManagerId(userId)
          setProfileModalOpen(true)
        }}
        onFilterPending={() => {
          setDateFilter('')
          setScopeFilter('pending')
        }}
      />

      {/* 3. Database Partitioning Section */}
      <ClientsPartitionPanel
        selectedBlock={selectedBlock}
        onSelectBlock={(block) => setSelectedBlock(block)}
        onNavigateFlights={() => navigate('/flights')}
        onNavigateArchive={() => navigate('/archive')}
        partitionStats={partitionStats}
        blockCounts={blockCounts}
        isOptimizing={runSweepMutation.isPending}
        onOptimizeBlocks={() => runSweepMutation.mutate()}
      />

      {/* 4. Filter & Control Toolbar */}
      <ClientsFilterToolbar
        scopeFilter={scopeFilter}
        onScopeChange={(scope) => {
          setDateFilter('')
          setScopeFilter(scope)
        }}
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        dateFilter={dateFilter}
        onDateFilterChange={(d) => {
          setDateFilter(d)
          if (d) setScopeFilter('all')
        }}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        isFetching={isFetching}
        onRefresh={() => refetch()}
        onExportCsv={() => exportToCsv(clients)}
        canExport={clients.length > 0}
      />

      {/* 5. Applications Table / Card Grid + Pagination */}
      <ClientsDataView
        clients={clients}
        paginatedClients={paginatedClients}
        isLoading={isLoading}
        error={error}
        onRetry={() => refetch()}
        viewMode={viewMode}
        search={search}
        scopeFilter={scopeFilter}
        userId={userId}
        userEmail={user?.email}
        profile={profile}
        profiles={profiles}
        isSuperAdminOrAdmin={isSuperAdminOrAdmin}
        selectedIds={selectedIds}
        onToggleSelect={handleToggleSelect}
        onToggleSelectAll={handleToggleSelectAll}
        onClearSelection={() => setSelectedIds([])}
        onBulkExportCsv={() => exportToCsv(clients.filter((c) => selectedIds.includes(c.id)))}
        onBulkArchive={() => setBulkAction('archive')}
        onBulkDelete={() => setBulkAction('delete')}
        onNavigateClient={(clientId) => navigate(`/clients/${clientId}`)}
        onNavigateArchive={() => navigate('/archive')}
        onOpenNewClient={handleOpenNewClient}
        onOpenManagerProfile={(mgrId) => {
          setSelectedManagerId(mgrId)
          setProfileModalOpen(true)
        }}
        onEditClient={(c) => setEditingClient(c)}
        onArchiveClient={(c) => setArchiveTarget(c)}
        onDeleteClient={(c) => setDeleteTarget(c)}
        currentPage={currentPage}
        totalPages={totalPages}
        pageSize={pageSize}
        totalItems={totalItems}
        onPageChange={setCurrentPage}
        onPageSizeChange={(size) => {
          setPageSize(size)
          setCurrentPage(1)
        }}
      />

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
              type="button"
              className="btn-secondary"
              onClick={() => {
                setAddOpen(false)
                setPendingFiles([])
              }}
            >
              {t('cancel')}
            </button>
            <button
              type="button"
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

          <div className="pt-2 border-t border-neutral-100">
            <h4 className="text-xs font-bold text-neutral-800 mb-2 flex items-center gap-1.5">
              <User size={13} className="text-primary-600" />
              <span>Mijoz ma'lumotlari</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label font-bold text-neutral-800">Ism *</label>
                <input className="input" placeholder="Masalan: Sardor" {...form.register('first_name')} />
                {form.formState.errors.first_name && (
                  <p className="text-xs text-danger-500 mt-1">{form.formState.errors.first_name.message}</p>
                )}
              </div>

              <div>
                <label className="label font-bold text-neutral-800">Familiya</label>
                <input className="input" placeholder="Masalan: Rahimov" {...form.register('last_name')} />
              </div>

              <div className="sm:col-span-2">
                <label className="label text-neutral-600">Telefon raqami (majburiy emas)</label>
                <input className="input" placeholder="+998 90 123 45 67" {...form.register('phone')} />
              </div>
            </div>
          </div>

          {/* Flight details panel when Avia xizmati selected */}
          {isFlightService && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50 via-indigo-50/40 to-blue-50/40 border border-sky-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sky-900 font-bold text-sm">
                  <div className="w-7 h-7 rounded-lg bg-sky-500 text-white flex items-center justify-center shadow-xs">
                    <Plane size={15} />
                  </div>
                  <span>Aviabilet & Reys Ma'lumotlari</span>
                </div>
                <span className="text-[11px] font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded">
                  Avia bloki
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-sky-900 block mb-1">IATA Yo'nalish</label>
                  <input
                    type="text"
                    className="input text-xs bg-white font-mono uppercase"
                    placeholder="TAS - DXB"
                    value={flightDetails.iata_route || ''}
                    onChange={(e) => setFlightDetails((d) => ({ ...d, iata_route: e.target.value.toUpperCase() }))}
                  />
                </div>
                <FlightDatePicker
                  value={flightDetails.flight_date || ''}
                  onChange={(dateStr) => setFlightDetails((d) => ({ ...d, flight_date: dateStr }))}
                  label="Uchish sanasi"
                />
                <div>
                  <label className="text-xs font-bold text-sky-900 block mb-1">Aviakompaniya</label>
                  <input
                    type="text"
                    className="input text-xs bg-white"
                    placeholder="Uzbekistan Airways"
                    value={flightDetails.airline || ''}
                    onChange={(e) => setFlightDetails((d) => ({ ...d, airline: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-sky-900 block mb-1">PNR / Bron kodi</label>
                  <input
                    type="text"
                    className="input text-xs bg-white font-mono uppercase"
                    placeholder="ABC123"
                    value={flightDetails.pnr || ''}
                    onChange={(e) => setFlightDetails((d) => ({ ...d, pnr: e.target.value.toUpperCase() }))}
                  />
                </div>
              </div>
            </div>
          )}

          {/* SIM details panel */}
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
                    onChange={(e) => setSimDetails((d) => ({ ...d, operator: e.target.value }))}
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
                    onChange={(e) => setSimDetails((d) => ({ ...d, phone_number: e.target.value }))}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Financials & Live Profit Calculation */}
          <div className="p-4 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-emerald-900 block mb-1">Mijoz to'lovi (Kirim) *</label>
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
                      'input font-semibold pr-14',
                      isGovService && !isSuperAdmin
                        ? 'bg-neutral-100 text-neutral-500 cursor-not-allowed border-neutral-300'
                        : 'bg-white text-neutral-700'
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
              </div>
            </div>

            <div className="pt-2 border-t border-emerald-200 space-y-2 bg-emerald-100/70 p-3 rounded-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-950">Sof Foyda:</span>
                <span className="text-sm font-black text-emerald-800 tabular-nums">
                  +{formatUzbekCurrency(Math.max(0, currentProfit))}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-emerald-200/70">
                <div className="flex items-center gap-1.5">
                  <Sparkles size={14} className="text-amber-500 shrink-0" />
                  <span className="text-xs font-black text-neutral-900">Menejerning 40% Ulushi:</span>
                </div>
                <span className="text-sm font-black text-emerald-700 bg-white px-2.5 py-0.5 rounded-lg border border-emerald-300 shadow-xs tabular-nums">
                  +{formatUzbekCurrency(Math.round(Math.max(0, currentProfit) * 0.4))}
                </span>
              </div>
            </div>
          </div>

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
              <div className="flex items-center gap-3 p-3 bg-neutral-50 border border-neutral-200 rounded-xl">
                <div className="w-9 h-9 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm flex-shrink-0">
                  {(profile?.full_name || user?.displayName || 'M').charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-neutral-900 truncate">
                    {profile?.full_name || user?.displayName || 'Menejer'}
                  </p>
                  <p className="text-xs text-neutral-500">{profile?.role === 'manager' ? 'Menejer' : 'Xodim'} (Siz)</p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                  <ShieldCheck size={13} />
                  Mas'ul siz
                </span>
                <input type="hidden" {...form.register('assigned_to')} value={userId} />
              </div>
            )}
          </div>

          <div>
            <label className="label text-neutral-700">Izoh / Qo'shimcha ma'lumot</label>
            <textarea
              className="input text-sm"
              rows={2}
              placeholder="Mijoz arizasi bo'yicha eslatma..."
              {...form.register('notes')}
            />
          </div>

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
              Ariza yuborilgandan so'ng darhol Kassir profilida <strong>"Kutilmoqda"</strong> statusi bilan ko'rinadi.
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
            <button type="button" className="btn-secondary" onClick={() => setAddServiceOpen(false)}>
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
              {SERVICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">Mijoz to'lovi (Kirim narxi) *</label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  className="input text-sm pr-12 font-bold font-mono text-emerald-700"
                  placeholder="50 000"
                  value={newServiceKirim}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '')
                    setNewServiceKirim(digits ? parseInt(digits, 10).toLocaleString('uz-UZ') : '')
                  }}
                  required
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-medium">
                  so'm
                </span>
              </div>
            </div>

            <div>
              <label className="label font-bold text-neutral-800">Tannarx (Chiqim xarajati)</label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  className="input text-sm pr-12 font-mono text-neutral-700"
                  placeholder="0"
                  value={newServiceChiqim}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '')
                    setNewServiceChiqim(digits ? parseInt(digits, 10).toLocaleString('uz-UZ') : '')
                  }}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-medium">
                  so'm
                </span>
              </div>
            </div>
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

      {/* Archive confirm dialog */}
      <ConfirmDialog
        open={!!archiveTarget}
        onClose={() => setArchiveTarget(null)}
        onConfirm={onConfirmArchive}
        loading={archiveClientMutation.isPending}
        title="Arxivga o'tkazish"
        message={`"${archiveTarget?.first_name} ${archiveTarget?.last_name || ''}" arizasini arxiv blokiga o'tkazmoqchimisiz?`}
        confirmLabel="Arxivga o'tkazish"
      />

      {/* Bulk action confirm dialog */}
      <ConfirmDialog
        open={!!bulkAction}
        onClose={() => setBulkAction(null)}
        onConfirm={handleConfirmBulkAction}
        loading={bulkProcessing}
        title={bulkAction === 'archive' ? "Tanlangan arizalarni arxivga o'tkazish" : "Tanlangan arizalarni o'chirish"}
        message={
          bulkAction === 'archive'
            ? `Tanlangan ${selectedIds.length} ta arizani arxiv blokiga o'tkazmoqchimisiz?`
            : `Tanlangan ${selectedIds.length} ta arizani o'chirmoqchimisiz?`
        }
        confirmLabel={bulkAction === 'archive' ? "Arxivga o'tkazish" : "O'chirish"}
        variant={bulkAction === 'delete' ? 'danger' : undefined}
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
      <MonthlyHistoryModal open={monthlyHistoryOpen} onClose={() => setMonthlyHistoryOpen(false)} />
    </div>
  )
}
