import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Plus, Search, RefreshCw, Phone, Calendar, Paperclip, Loader2,
  Clock, CheckCircle2, DollarSign, TrendingUp, Sparkles, User, Briefcase,
  Layers, Lock, ShieldCheck, Tag, Trash2, AlertTriangle, Plane, Smartphone,
  Radio, Ticket, Globe, Compass
} from 'lucide-react'
import { useClients, useCreateClient, useDeleteClient, useClearAllClients } from '../../hooks/useClients'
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
  const [addOpen, setAddOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null)
  const [clearAllOpen, setClearAllOpen] = useState(false)
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([])
  const [uploading, setUploading] = useState(false)

  // Flight specific details state
  const [flightDetails, setFlightDetails] = useState<FlightDetails>({
    iata_route: '',
    flight_date: '',
    airline: '',
    flight_number: '',
    pnr: '',
    ticket_number: '',
  })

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

  const { data: clients, isLoading, error, refetch } = useClients({
    status: statusFilter,
    search: search || undefined,
  })
  const { data: profiles } = useProfiles()
  const { data: dynamicServices = SERVICES_LIST } = useServices()
  const createServiceMutation = useCreateService()
  const createClient = useCreateClient()
  const deleteClient = useDeleteClient()
  const clearAllClients = useClearAllClients()

  const userId = profile?.id || (user as any)?.uid || (user as any)?.id || ''
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin'

  const initialService = dynamicServices[0] || SERVICES_LIST[0]

  const form = useForm<ClientForm>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      phone: '',
      service_type: initialService.name,
      service_cost: initialService.chiqim,
      service_price: initialService.kirim,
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

  // Handle adding new custom service
  const handleAddNewService = async (e: React.FormEvent) => {
    e.preventDefault()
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

  // Realtime subscription for client updates (e.g. when Cashier marks as completed)
  useEffect(() => {
    if (!user) return

    const unsubscribe = onSnapshot(
      collection(db, 'clients'),
      () => {
        qc.invalidateQueries({ queryKey: ['clients'] })
        qc.invalidateQueries({ queryKey: ['cashier-clients'] })
        qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      },
      (error) => {
        console.warn('Clients snapshot listener error:', error)
      }
    )

    return () => {
      unsubscribe()
    }
  }, [user, qc])

  // Statistics calculation for current manager & team
  const todayClients = (clients || []).filter((c) => isToday(new Date(c.created_at)))
  const todayCompleted = todayClients.filter((c) => c.status === 'completed' || c.status === 'active')
  const todayTotalIncome = todayCompleted.reduce((sum, c) => sum + Number(c.service_price || c.amount || 0), 0)
  const todayPendingCount = todayClients.filter((c) => c.status === 'pending').length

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

      const result = await createClient.mutateAsync({
        first_name: data.first_name,
        last_name: data.last_name || '',
        phone: data.phone || null,
        service_type: data.service_type,
        service_cost: Number(data.service_cost) || 0,
        service_price: Number(data.service_price) || 0,
        amount: Number(data.service_price) || 0,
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
        flight_details: isFlightService ? flightDetails : null,
        sim_details: isSimService ? simDetails : null,
      })

      await uploadFiles(result.id)

      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: userId,
          action: 'create',
          entity_type: 'client',
          entity_id: result.id,
          description: `Yangi ariza: ${data.first_name} ${data.last_name} (${data.service_type}${isFlightService && flightDetails.iata_route ? ` - ${flightDetails.iata_route}` : ''})`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}

      toast.success('Ariza kassa terminaliga yuborildi (Kutilmoqda)')
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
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
          <h1 className="text-2xl font-black text-neutral-900 tracking-tight">Mijozlar & Arizalar</h1>
          <p className="text-sm text-neutral-500 mt-1">
            Xizmat turlari bo'yicha arizalarni qabul qilish va kassir orqali to'lovni tasdiqlash
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          {isAdmin && (
            <button
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1.5 transition-all shadow-sm"
              onClick={() => setClearAllOpen(true)}
              title="Bazadagi barcha mijozlarni o'chirish va 0 ga tenglashtirish"
            >
              <Trash2 size={15} className="text-rose-600" />
              <span>Bazani 0 ga tenglashtirish</span>
            </button>
          )}

          <button
            className="btn-primary flex items-center gap-2 shadow-sm hover:shadow"
            onClick={() => {
              const defaultSrv = dynamicServices[0] || SERVICES_LIST[0]
              handleServiceChange(defaultSrv.name)
              if (userId) form.setValue('assigned_to', userId)
              setAddOpen(true)
            }}
          >
            <Plus size={18} />
            <span>Yangi ariza qo'shish</span>
          </button>
        </div>
      </div>

      {/* Live Manager Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-4 bg-white flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center flex-shrink-0">
            <DollarSign size={24} />
          </div>
          <div>
            <p className="text-xs font-semibold text-neutral-400 uppercase">Bugungi jami tushum</p>
            <p className="text-xl font-black text-neutral-900">{formatUzbekCurrency(todayTotalIncome)}</p>
            <p className="text-[11px] text-emerald-600 font-medium mt-0.5">{todayCompleted.length} ta to'langan ariza</p>
          </div>
        </div>

        <div className="card p-4 bg-white flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
            <Clock size={24} className="animate-pulse" />
          </div>
          <div>
            <p className="text-xs font-semibold text-neutral-400 uppercase">Kassada kutilmoqda</p>
            <p className="text-xl font-black text-amber-600">{todayPendingCount} ta ariza</p>
            <p className="text-[11px] text-neutral-400 mt-0.5">Kassir to'lovni kutmoqda</p>
          </div>
        </div>

        <div className="card p-4 bg-white flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
            <CheckCircle2 size={24} />
          </div>
          <div>
            <p className="text-xs font-semibold text-neutral-400 uppercase">Jami arizalar</p>
            <p className="text-xl font-black text-neutral-900">{clients?.length ?? 0} ta</p>
            <p className="text-[11px] text-neutral-400 mt-0.5">Tizimdagi umumiy soni</p>
          </div>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            className="input pl-9 text-sm"
            placeholder="Ism, telefon yoki xizmat turi bo'yicha qidiruv..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          {statuses.map((s) => (
            <button
              key={s.value}
              onClick={() => setStatusFilter(s.value)}
              className={clsx(
                'px-3.5 py-1.5 text-xs font-bold rounded-xl border transition-all',
                statusFilter === s.value
                  ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                  : 'bg-white text-neutral-600 border-neutral-200 hover:border-primary-300'
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button className="btn-ghost btn-sm ml-auto" onClick={() => refetch()} title="Yangilash">
          <RefreshCw size={15} />
        </button>
      </div>

      {/* Table of Clients */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : !clients?.length ? (
          <EmptyState
            icon={<Briefcase size={28} className="text-neutral-400" />}
            title={search ? 'Mijoz topilmadi' : "Hali bu bo'limda ma'lumot yo'q"}
            description={search ? 'Qidiruv shartini o\'zgartiring' : 'Birinchi arizani qo\'shing'}
            action={!search ? (
              <button className="btn-primary btn-sm" onClick={() => setAddOpen(true)}>
                <Plus size={14} /> Yangi ariza qo'shish
              </button>
            ) : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100 bg-neutral-50/60 text-xs text-neutral-500">
                  <th className="table-header text-left">Mijoz (F.I.O)</th>
                  <th className="table-header text-left">Telefon</th>
                  <th className="table-header text-left">Xizmat & Detallar</th>
                  <th className="table-header text-right">Kirim (To'lov)</th>
                  <th className="table-header text-right">Chiqim</th>
                  <th className="table-header text-center">Status</th>
                  <th className="table-header text-left">Mas'ul / Menejer</th>
                  <th className="table-header text-center">Vaqt</th>
                  <th className="table-header w-16 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {clients.map((client) => {
                  const isPending = client.status === 'pending' || client.payment_status === 'pending'
                  const price = Number(client.service_price || client.amount || 0)
                  const cost = Number(client.service_cost || 0)
                  const isFlight = client.service_type?.toLowerCase().includes('avia') || !!client.flight_details
                  const isSim = client.service_type?.toLowerCase().includes('sim') || !!client.sim_details

                  return (
                    <tr
                      key={client.id}
                      className={clsx(
                        'transition-colors cursor-pointer',
                        isPending ? 'bg-amber-50/20 hover:bg-amber-50/60' : 'hover:bg-neutral-50'
                      )}
                      onClick={() => navigate(`/clients/${client.id}`)}
                    >
                      {/* Mijoz */}
                      <td className="table-cell">
                        <div className="flex items-center gap-2.5">
                          <div className={clsx(
                            "w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0",
                            isFlight ? "bg-sky-100 text-sky-700" : isSim ? "bg-purple-100 text-purple-700" : "bg-primary-100 text-primary-700"
                          )}>
                            {isFlight ? <Plane size={14} /> : isSim ? <Smartphone size={14} /> : client.first_name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold text-neutral-900 text-sm">
                              {client.first_name} {client.last_name || ''}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Telefon */}
                      <td className="table-cell">
                        {client.phone ? (
                          <div className="flex items-center gap-1.5 text-neutral-700 text-xs font-mono">
                            <Phone size={12} className="text-neutral-400" />
                            {client.phone}
                          </div>
                        ) : (
                          <span className="text-xs text-neutral-400">—</span>
                        )}
                      </td>

                      {/* Xizmat turi & Avia/SIM badges */}
                      <td className="table-cell max-w-[280px]">
                        <p className="text-xs font-semibold text-neutral-800 line-clamp-1">
                          {client.service_type || 'Xizmat'}
                        </p>

                        {/* Avia bilet maxsus reys/IATA nishoni */}
                        {(client.flight_details?.iata_route || client.flight_details?.flight_date) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {client.flight_details.iata_route && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
                                <Plane size={11} className="text-sky-600" />
                                {client.flight_details.iata_route}
                              </span>
                            )}
                            {client.flight_details.flight_date && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded">
                                <Calendar size={10} className="text-sky-500" />
                                {client.flight_details.flight_date}
                              </span>
                            )}
                            {client.flight_details.airline && (
                              <span className="text-[10px] text-neutral-600 bg-neutral-100 px-1.5 py-0.5 rounded">
                                {client.flight_details.airline}
                              </span>
                            )}
                            {client.flight_details.pnr && (
                              <span className="text-[10px] font-mono font-bold bg-neutral-100 text-neutral-600 px-1.5 py-0.5 rounded">
                                PNR: {client.flight_details.pnr}
                              </span>
                            )}
                          </div>
                        )}

                        {/* SIM karta operator nishoni */}
                        {client.sim_details?.operator && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                              <Smartphone size={11} className="text-purple-600" />
                              {client.sim_details.operator}
                            </span>
                            {client.sim_details.phone_number && (
                              <span className="text-[10px] font-mono text-neutral-600 bg-neutral-100 px-1.5 py-0.5 rounded">
                                {client.sim_details.phone_number}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Kirim */}
                      <td className="table-cell text-right">
                        <span className="text-sm font-black text-emerald-600">
                          {formatUzbekCurrency(price)}
                        </span>
                      </td>

                      {/* Chiqim */}
                      <td className="table-cell text-right">
                        <span className="text-xs text-neutral-500">
                          {formatUzbekCurrency(cost)}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="table-cell text-center">
                        {isPending ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
                            <Clock size={11} className="animate-spin" />
                            Kutilmoqda
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 size={11} />
                            Bajarildi
                          </span>
                        )}
                      </td>

                      {/* Mas'ul hodim */}
                      <td className="table-cell text-xs font-medium text-neutral-800">
                        {client.manager_name || client.creator_name || client.creator_profile?.full_name || client.assigned_profile?.full_name || profiles?.find(p => p.id === client.assigned_to || p.id === client.created_by)?.full_name || 'Menejer'}
                      </td>

                      {/* Vaqt */}
                      <td className="table-cell text-center text-xs text-neutral-400 whitespace-nowrap">
                        {format(new Date(client.created_at), 'HH:mm · dd.MM')}
                      </td>

                      {/* Delete */}
                      <td className="table-cell text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-400 hover:text-danger-500 transition-colors"
                          onClick={() => setDeleteTarget(client)}
                          title={t('delete')}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
                          </svg>
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Client Modal */}
      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false)
          setPendingFiles([])
        }}
        title="Yangi ariza qo'shish"
        size="lg"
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
          {/* Section: Client Identity */}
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

          {/* Section: Service Selection & Dynamic Service Add */}
          <div className="pt-2 border-t border-neutral-100">
            <div className="flex items-center justify-between mb-1.5">
              <label className="label font-bold text-neutral-800 mb-0">Xizmat turini tanlang *</label>
              <button
                type="button"
                onClick={() => setAddServiceOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-bold text-primary-600 hover:text-primary-700 bg-primary-50 hover:bg-primary-100 px-2.5 py-1 rounded-lg transition-colors border border-primary-200"
              >
                <Plus size={13} />
                <span>Davlat xizmati qo'shish</span>
              </button>
            </div>

            {/* Service dropdown */}
            <select
              className="input text-sm font-medium bg-white"
              value={selectedServiceName}
              onChange={(e) => handleServiceChange(e.target.value)}
            >
              {dynamicServices.map((srv) => (
                <option key={srv.id} value={srv.name}>
                  {srv.name} {srv.isGov ? '(Davlat to\'lovi)' : srv.serviceKind === 'flight' ? '✈️ (Avia bilet)' : srv.serviceKind === 'sim' ? '📱 (Sim karta)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* DEDICATED AVIA BILET FORM PANEL */}
          {isFlightService && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50 via-indigo-50/40 to-blue-50/50 border border-sky-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sky-900 font-bold text-sm">
                  <div className="w-7 h-7 rounded-lg bg-sky-500 text-white flex items-center justify-center shadow-xs">
                    <Plane size={15} />
                  </div>
                  <span>Aviachipta & IATA Ma'lumotlari</span>
                </div>
                <span className="text-[11px] font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded">
                  Erkin narx / Reys
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-sky-900 flex items-center gap-1 mb-1">
                    <Compass size={12} className="text-sky-600" />
                    IATA Yo'nalish kodi *
                  </label>
                  <input
                    type="text"
                    className="input text-xs uppercase font-mono font-bold bg-white"
                    placeholder="Masalan: TAS - DXB, TAS - IST, SKD - JED"
                    value={flightDetails.iata_route}
                    onChange={(e) => setFlightDetails(d => ({ ...d, iata_route: e.target.value.toUpperCase() }))}
                  />
                  <p className="text-[10px] text-sky-700 mt-1">Shahar / Aeroport IATA kodlari (TAS, DXB, IST, JED, MOW)</p>
                </div>

                <div>
                  <FlightDatePicker
                    value={flightDetails.flight_date || ''}
                    onChange={(dateStr) => setFlightDetails(d => ({ ...d, flight_date: dateStr }))}
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-sky-900 flex items-center gap-1 mb-1">
                    <Globe size={12} className="text-sky-600" />
                    Aviakompaniya / Reys
                  </label>
                  <input
                    type="text"
                    className="input text-xs bg-white"
                    placeholder="Masalan: Uzbekistan Airways (HY-101) / Flydubai"
                    value={flightDetails.airline}
                    onChange={(e) => setFlightDetails(d => ({ ...d, airline: e.target.value }))}
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-sky-900 flex items-center gap-1 mb-1">
                    <Ticket size={12} className="text-sky-600" />
                    PNR / Bron kodi (Ticket №)
                  </label>
                  <input
                    type="text"
                    className="input text-xs uppercase font-mono font-bold bg-white"
                    placeholder="Masalan: 6X7Y8Z"
                    value={flightDetails.pnr}
                    onChange={(e) => setFlightDetails(d => ({ ...d, pnr: e.target.value.toUpperCase() }))}
                  />
                </div>
              </div>

              <p className="text-[11px] text-sky-800 italic bg-sky-100/60 p-2 rounded-lg">
                ✈️ Eslatma: Avia bilet narxi ushbu buyurtmaga biriktiriladi va tizim katalogida qotirib saqlanib qolinmaydi.
              </p>
            </div>
          )}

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
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-emerald-950 uppercase tracking-wider">
                Moliyaviy Hisob-Kitob & Sof Foyda
              </span>
              {isGovService ? (
                <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                  🏛️ Davlat to'lovi (Qat'iy stavka)
                </span>
              ) : (
                <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                  Erkin / Dinamik narx
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-emerald-900 block mb-1">
                  Mijoz to'lovi (Kirim) *
                </label>
                <input
                  type="number"
                  className="input font-bold text-emerald-700 bg-white"
                  placeholder="0"
                  {...form.register('service_price', { valueAsNumber: true })}
                />
                <p className="text-[10px] text-emerald-800 mt-1">Mijozdan olinadigan jami to'lov</p>
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-800 block mb-1">
                  Tannarx (Chiqim)
                </label>
                <input
                  type="number"
                  className="input font-semibold text-neutral-700 bg-white"
                  placeholder="0"
                  {...form.register('service_cost', { valueAsNumber: true })}
                />
                <p className="text-[10px] text-neutral-600 mt-1">Avia/xizmat tannarxi yoki davlat boji</p>
              </div>
            </div>

            <div className="pt-2 border-t border-emerald-200 flex items-center justify-between bg-emerald-100/60 p-3 rounded-xl">
              <span className="text-xs font-bold text-emerald-950">Sof Foyda (Daromad):</span>
              <span className="text-base font-black text-emerald-700">
                +{formatUzbekCurrency(currentProfit)}
              </span>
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
        message="Haqiqatan ham bazadagi BARCHA mijozlar, kutilayotgan va bajarilgan arizalar ro'yxatini butunlay tozalab, 0 ga tenglashtirmoqchimisiz? Bu amal barcha xodimlar va kassa ekranlarida aks etadi."
        confirmLabel="Ha, barchasini 0 ga tenglashtir"
        variant="danger"
      />
    </div>
  )
}
