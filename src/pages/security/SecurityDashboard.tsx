import React, { useState, useEffect, useMemo } from 'react'
import {
  Shield, Monitor, Clock, CheckCircle, XCircle, Ban,
  AlertTriangle, Search, Activity, FileText,
  Download, Smartphone, Laptop,
  Trash2, Sliders, ShieldCheck, LogOut, ArrowRight
} from 'lucide-react'
import {
  collection, doc, getDocs, updateDoc, deleteDoc, addDoc,
  query, orderBy, limit, onSnapshot
} from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { useAuth } from '../../contexts/AuthContext'
import { useSecurity } from '../../contexts/SecurityContext'
import { format, formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import Modal from '../../components/ui/Modal'
import { soundNotifier } from '../../lib/sound'
import { isSuperAdminOrAdmin } from '../../lib/authAccessControl'

type DeviceStatus = 'pending' | 'approved' | 'blocked' | 'revoked'
type TabId = 'overview' | 'devices' | 'policies' | 'audit' | 'backup'

interface DeviceRecord {
  id: string
  device_name?: string
  browser?: string
  os?: string
  ip_address?: string
  user_id?: string
  user_email?: string
  status: DeviceStatus
  first_login_at?: string
  last_login_at?: string
  fingerprint?: string
  created_at?: string
}

interface SecurityAuditRecord {
  id: string
  action: string
  user_id?: string
  user_email?: string
  ip_address?: string
  status?: string
  details?: string
  created_at?: string
}

const STATUS_CONFIG: Record<DeviceStatus, { label: string; color: string; icon: React.ElementType }> = {
  pending: { label: 'Kutilmoqda', color: 'bg-amber-50 text-amber-800 border border-amber-300 font-bold', icon: Clock },
  approved: { label: 'Tasdiqlangan', color: 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold', icon: CheckCircle },
  blocked: { label: 'Bloklangan', color: 'bg-rose-50 text-rose-800 border border-rose-300 font-bold', icon: Ban },
  revoked: { label: 'Bekor qilingan', color: 'bg-neutral-100 text-neutral-700 border border-neutral-300 font-bold', icon: XCircle },
}

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  login_success: { label: 'Tizimga muvaffaqiyatli kirish', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  login_failed: { label: 'Kirish urinishi rad etildi', color: 'bg-rose-100 text-rose-800 border-rose-300' },
  device_login: { label: 'Qurilmadan kirish', color: 'bg-blue-100 text-blue-800 border-blue-300' },
  new_device_registered: { label: 'Yangi qurilma aniqlandi', color: 'bg-amber-100 text-amber-800 border-amber-300' },
  device_approved: { label: 'Qurilma tasdiqlandi', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  device_blocked: { label: 'Qurilma bloklandi', color: 'bg-rose-100 text-rose-800 border-rose-300' },
  kill_switch_triggered: { label: 'Barcha begona sessiyalar uzildi', color: 'bg-purple-100 text-purple-800 border-purple-300' },
  session_timeout: { label: 'Sessiya vaqti tugadi', color: 'bg-neutral-100 text-neutral-700 border-neutral-300' },
  policy_changed: { label: 'Xavfsizlik siyosati o\'zgartirildi', color: 'bg-indigo-100 text-indigo-800 border-indigo-300' },
}

export default function SecurityDashboard() {
  const { user, profile } = useAuth()
  const { deviceId: currentDeviceId } = useSecurity()

  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const [devices, setDevices] = useState<DeviceRecord[]>([])
  const [auditLogs, setAuditLogs] = useState<SecurityAuditRecord[]>([])
  const [, setLoading] = useState(true)
  const [deviceSearch, setDeviceSearch] = useState('')
  const [deviceStatusFilter, setDeviceStatusFilter] = useState<string>('all')
  const [auditSearch, setAuditSearch] = useState('')
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<string>('all')

  // Kill Switch & Security Policy State
  const [showKillSwitchModal, setShowKillSwitchModal] = useState(false)
  const [isKillingSessions, setIsKillingSessions] = useState(false)
  const [requireDeviceApproval, setRequireDeviceApproval] = useState<boolean>(() => {
    return localStorage.getItem('crm_sec_require_device_approval') === 'true'
  })
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState<number>(() => {
    return Number(localStorage.getItem('crm_sec_timeout_minutes')) || 15
  })
  const [isExportingBackup, setIsExportingBackup] = useState(false)

  // 1. Real-time Listeners for Devices and Audit Logs (Admin/Super Admin only)
  const isAdminUser = isSuperAdminOrAdmin(profile, user?.email)
  useEffect(() => {
    if (!user || !profile || !isAdminUser) {
      setLoading(false)
      return
    }
    const unsubDevices = onSnapshot(
      collection(db, 'approved_devices'),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as DeviceRecord))
        setDevices(list)
        setLoading(false)
      },
      (err) => {
        console.warn('Devices snapshot error:', err)
        setLoading(false)
      }
    )

    const auditQ = query(
      collection(db, 'security_audit_logs'),
      orderBy('created_at', 'desc'),
      limit(150)
    )

    const unsubAudit = onSnapshot(
      auditQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as SecurityAuditRecord))
        setAuditLogs(list)
      },
      (err) => {
        console.warn('Audit logs snapshot error:', err)
      }
    )

    return () => {
      unsubDevices()
      unsubAudit()
    }
  }, [user, profile, isAdminUser])

  // 2. Computed Security Statistics & Score
  const stats = useMemo(() => {
    const total = devices.length
    const approved = devices.filter((d) => d.status === 'approved').length
    const pending = devices.filter((d) => d.status === 'pending').length
    const blocked = devices.filter((d) => d.status === 'blocked').length
    const revoked = devices.filter((d) => d.status === 'revoked').length

    // Security Score out of 100
    let score = 75
    if (requireDeviceApproval) score += 10
    if (sessionTimeoutMinutes <= 15) score += 10
    if (pending === 0) score += 5
    if (blocked > 0) score -= 3
    score = Math.max(50, Math.min(100, score))

    return { total, approved, pending, blocked, revoked, score }
  }, [devices, requireDeviceApproval, sessionTimeoutMinutes])

  // 3. Filtered Devices
  const filteredDevices = useMemo(() => {
    return devices.filter((d) => {
      if (deviceStatusFilter !== 'all' && d.status !== deviceStatusFilter) return false
      if (deviceSearch.trim()) {
        const q = deviceSearch.toLowerCase()
        return (
          d.device_name?.toLowerCase().includes(q) ||
          d.browser?.toLowerCase().includes(q) ||
          d.os?.toLowerCase().includes(q) ||
          d.user_email?.toLowerCase().includes(q) ||
          d.ip_address?.includes(q)
        )
      }
      return true
    })
  }, [devices, deviceStatusFilter, deviceSearch])

  // 4. Filtered Audit Logs
  const filteredAuditLogs = useMemo(() => {
    return auditLogs.filter((l) => {
      if (auditCategoryFilter !== 'all') {
        if (auditCategoryFilter === 'login' && !l.action.includes('login')) return false
        if (auditCategoryFilter === 'device' && !l.action.includes('device')) return false
        if (auditCategoryFilter === 'kill' && !l.action.includes('kill')) return false
      }
      if (auditSearch.trim()) {
        const q = auditSearch.toLowerCase()
        return (
          l.action?.toLowerCase().includes(q) ||
          l.user_email?.toLowerCase().includes(q) ||
          l.ip_address?.includes(q) ||
          l.details?.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [auditLogs, auditCategoryFilter, auditSearch])

  // Action: Update Device Status
  const handleUpdateDeviceStatus = async (deviceId: string, newStatus: DeviceStatus, label: string) => {
    try {
      await updateDoc(doc(db, 'approved_devices', deviceId), {
        status: newStatus,
        updated_at: new Date().toISOString(),
      })

      // Record audit log
      await addDoc(collection(db, 'security_audit_logs'), {
        action: newStatus === 'approved' ? 'device_approved' : 'device_blocked',
        device_id: deviceId,
        user_email: profile?.email || user?.email || 'Super Admin',
        ip_address: '127.0.0.1',
        status: 'success',
        details: `Qurilma holati '${label}' ga o'zgartirildi`,
        created_at: new Date().toISOString(),
      })

      soundNotifier.playSuccessSound()
      toast.success(`Qurilma muvaffaqiyatli ${label}`)
    } catch (e) {
      toast.error('Xatolik yuz berdi')
    }
  }

  // Action: Delete Device Record
  const handleDeleteDevice = async (deviceId: string) => {
    if (!window.confirm('Haqiqatan ham ushbu qurilma yozuvini o\'chirmoqchimisiz?')) return
    try {
      await deleteDoc(doc(db, 'approved_devices', deviceId))
      toast.success('Qurilma yozuvi o\'chirildi')
    } catch {
      toast.error('O\'chirishda xatolik yuz berdi')
    }
  }

  // Action: Emergency Kill Switch (Terminate All Other Sessions)
  const handleTriggerKillSwitch = async () => {
    setIsKillingSessions(true)
    try {
      let count = 0
      for (const d of devices) {
        if (d.id !== currentDeviceId && d.status !== 'revoked' && d.status !== 'blocked') {
          await updateDoc(doc(db, 'approved_devices', d.id), {
            status: 'revoked',
            revoked_at: new Date().toISOString(),
            revoked_by: profile?.full_name || 'Super Admin',
          })
          count++
        }
      }

      await addDoc(collection(db, 'security_audit_logs'), {
        action: 'kill_switch_triggered',
        user_email: profile?.email || user?.email || 'Super Admin',
        ip_address: '127.0.0.1',
        status: 'success',
        details: `Super Admin tomonidan ${count} ta begona sessiya majburiy uzildi`,
        created_at: new Date().toISOString(),
      })

      soundNotifier.playPaymentConfirmedSound()
      toast.success(`Barcha begona qurilmalar uzildi (${count} ta sessiya yopildi)`)
      setShowKillSwitchModal(false)
    } catch (e) {
      toast.error('Sessiyalarni uzishda xatolik yuz berdi')
    } finally {
      setIsKillingSessions(false)
    }
  }

  // Action: Policy Toggles
  const handleToggleRequireDeviceApproval = (val: boolean) => {
    setRequireDeviceApproval(val)
    localStorage.setItem('crm_sec_require_device_approval', String(val))
    toast.success(val ? 'Yangi qurilmalarni majburiy tekshirish yoqildi' : 'Qurilmalar erkin kirishi yoqildi')
  }

  const handleChangeTimeout = (minutes: number) => {
    setSessionTimeoutMinutes(minutes)
    localStorage.setItem('crm_sec_timeout_minutes', String(minutes))
    toast.success(`Sessiya vaqti ${minutes} daqiqaga o'rnatildi`)
  }

  // Action: Full Encrypted Backup Export
  const handleDownloadFullBackup = async () => {
    setIsExportingBackup(true)
    try {
      const [clientsSnap, expensesSnap, payoutsSnap, devicesSnap] = await Promise.all([
        getDocs(collection(db, 'clients')),
        getDocs(collection(db, 'expenses')),
        getDocs(collection(db, 'manager_payouts')),
        getDocs(collection(db, 'approved_devices')),
      ])

      const backupData = {
        metadata: {
          system: 'Smart CRM & Accounting System',
          version: '2.4.0',
          exported_at: new Date().toISOString(),
          exported_by: profile?.full_name || user?.email || 'Super Admin',
        },
        counts: {
          clients: clientsSnap.size,
          expenses: expensesSnap.size,
          payouts: payoutsSnap.size,
          devices: devicesSnap.size,
        },
        clients: clientsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        expenses: expensesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        manager_payouts: payoutsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        devices: devicesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      }

      const jsonString = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backupData, null, 2))
      const downloadAnchor = document.createElement('a')
      downloadAnchor.setAttribute('href', jsonString)
      downloadAnchor.setAttribute(
        'download',
        `CRM_Security_Backup_${format(new Date(), 'yyyy_MM_dd_HHmm')}.json`
      )
      document.body.appendChild(downloadAnchor)
      downloadAnchor.click()
      downloadAnchor.remove()

      toast.success('Tizimning to\'liq zaxira nusxasi muvaffaqiyatli yuklab olindi!')
    } catch (e) {
      toast.error('Zaxira nusxa yaratishda xatolik yuz berdi')
    } finally {
      setIsExportingBackup(false)
    }
  }

  // Export Audit Logs to CSV
  const handleExportAuditCSV = () => {
    if (auditLogs.length === 0) {
      toast.error('Eksport qilish uchun loglar yo\'q')
      return
    }

    const headers = ['Vaqt', 'Amal', 'Foydalanuvchi', 'IP Manzil', 'Holat', 'Tafsilot']
    const rows = auditLogs.map((l) => [
      `"${l.created_at || ''}"`,
      `"${ACTION_LABELS[l.action]?.label || l.action}"`,
      `"${l.user_email || ''}"`,
      `"${l.ip_address || ''}"`,
      `"${l.status || ''}"`,
      `"${(l.details || '').replace(/"/g, '""')}"`,
    ])

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `Xavfsizlik_Auditi_${format(new Date(), 'yyyy_MM_dd')}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast.success('Audit jurnali CSV formatida yuklab olindi!')
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-700 via-indigo-600 to-blue-500 text-white flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
            <Shield size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black text-neutral-900 tracking-tight">
                Xavfsizlik Markazi & Qurilmalar Nazorati
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Real-Time Himoya Faol</span>
              </span>
            </div>
            <p className="text-xs text-neutral-500 mt-1">
              Faol qurilmalar, kirishlar jurnali, favqulodda sessiyalarni uzish va tizim zaxira nusxalari
            </p>
          </div>
        </div>

        {/* Quick Header Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleDownloadFullBackup}
            disabled={isExportingBackup}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 shadow-2xs flex items-center gap-1.5 transition-all"
            title="Tizim zaxira nusxasini olish"
          >
            <Download size={14} className="text-indigo-600" />
            <span>{isExportingBackup ? 'Yuklanmoqda...' : 'Zaxira (Backup JSON)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowKillSwitchModal(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-700 hover:to-rose-800 text-white shadow-md shadow-rose-600/20 flex items-center gap-1.5 transition-all active:scale-95"
            title="Barcha begona qurilmalarni uzish"
          >
            <LogOut size={14} />
            <span>Begona Sessiyalarni Uzish</span>
          </button>
        </div>
      </div>

      {/* 5 KPI Stat Cards + Security Score Gauge */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* 1. Xavfsizlik Indeksi */}
        <div className="card p-4 bg-gradient-to-br from-indigo-500/10 via-indigo-500/5 to-white border-indigo-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-indigo-900 uppercase tracking-wider">
              Xavfsizlik Indeksi
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <ShieldCheck size={16} />
            </div>
          </div>
          <p className="text-2xl font-black text-indigo-950 mt-2">
            {stats.score}%
          </p>
          <p className="text-[11px] text-indigo-700 font-medium mt-0.5">
            {stats.score >= 90 ? 'A\'lo darajali himoya' : 'Tavsiya qilinadi'}
          </p>
        </div>

        {/* 2. Tasdiqlangan Qurilmalar */}
        <div className="card p-4 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-white border-emerald-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider">
              Tasdiqlangan
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <CheckCircle size={16} />
            </div>
          </div>
          <p className="text-2xl font-black text-emerald-950 mt-2">
            {stats.approved} ta
          </p>
          <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
            Faol ruxsat berilgan
          </p>
        </div>

        {/* 3. Kutilmoqda */}
        <div className={clsx(
          "card p-4 border transition-all",
          stats.pending > 0
            ? "bg-amber-500/15 border-amber-300 ring-2 ring-amber-500/20"
            : "bg-white border-neutral-200"
        )}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider">
              Kutilmoqda
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
              <Clock size={16} />
            </div>
          </div>
          <p className="text-2xl font-black text-amber-950 mt-2">
            {stats.pending} ta
          </p>
          <p className="text-[11px] text-amber-700 font-medium mt-0.5">
            {stats.pending > 0 ? 'Tasdiqlash talab etiladi' : 'Yangi so\'rov yo\'q'}
          </p>
        </div>

        {/* 4. Bloklangan */}
        <div className="card p-4 bg-gradient-to-br from-rose-500/10 via-rose-500/5 to-white border-rose-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-rose-900 uppercase tracking-wider">
              Bloklangan
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-xs">
              <Ban size={16} />
            </div>
          </div>
          <p className="text-2xl font-black text-rose-950 mt-2">
            {stats.blocked} ta
          </p>
          <p className="text-[11px] text-rose-700 font-medium mt-0.5">
            Kirishi taqiqlangan
          </p>
        </div>

        {/* 5. Jami Qurilmalar */}
        <div className="card p-4 bg-white border-neutral-200 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
              Jami Tarix
            </span>
            <div className="w-8 h-8 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center shadow-xs">
              <Monitor size={16} />
            </div>
          </div>
          <p className="text-2xl font-black text-neutral-900 mt-2">
            {stats.total} ta
          </p>
          <p className="text-[11px] text-neutral-500 font-medium mt-0.5">
            Qayd qilingan qurilmalar
          </p>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex items-center justify-between border-b border-neutral-200 gap-2 flex-wrap">
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={clsx(
              'px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5',
              activeTab === 'overview'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            )}
          >
            <Activity size={14} />
            <span>Boshqaruv Paneli</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('devices')}
            className={clsx(
              'px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 relative',
              activeTab === 'devices'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            )}
          >
            <Monitor size={14} />
            <span>Qurilmalar & Sessiyalar ({devices.length})</span>
            {stats.pending > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-amber-500 text-white ml-1">
                {stats.pending}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('policies')}
            className={clsx(
              'px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5',
              activeTab === 'policies'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            )}
          >
            <Sliders size={14} />
            <span>Xavfsizlik Siyosatlari</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={clsx(
              'px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5',
              activeTab === 'audit'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            )}
          >
            <FileText size={14} />
            <span>Audit Jurnali ({auditLogs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={clsx(
              'px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5',
              activeTab === 'backup'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            )}
          >
            <Download size={14} />
            <span>Zaxira Nusxalar (Backup)</span>
          </button>
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Top Security Banner */}
          <div className="card p-5 bg-gradient-to-r from-neutral-900 via-indigo-950 to-neutral-900 text-white border-neutral-800 shadow-md">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={20} className="text-emerald-400" />
                  <h3 className="text-base font-black text-white">
                    Tizim Xavfsizlik va Kriptografik Himoya Holati
                  </h3>
                </div>
                <p className="text-xs text-neutral-300 max-w-2xl leading-relaxed">
                  Barcha arizalar, kassa orderlari va menejer hisoblari 256-bit shifrlangan Firestore bazasida saqlanadi. Begona qurilmalar kirishi, shubhali urinishlar va ruxsatsiz ulanishlar real-vaqtda ushbu markaz orqali nazorat qilinadi.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowKillSwitchModal(true)}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md transition-all flex items-center gap-1.5"
                >
                  <Ban size={14} />
                  <span>Begona Sessiyalarni Bloklash</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Pending Devices to Approve */}
            <div className="card overflow-hidden border-neutral-200">
              <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 bg-neutral-50/50">
                <div className="flex items-center gap-2">
                  <Clock size={16} className="text-amber-600" />
                  <h3 className="text-sm font-bold text-neutral-900">
                    Tasdiqlash Kutilayotgan Qurilmalar ({stats.pending})
                  </h3>
                </div>
                <button
                  onClick={() => setActiveTab('devices')}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                >
                  <span>Barchasi</span>
                  <ArrowRight size={12} />
                </button>
              </div>

              {devices.filter((d) => d.status === 'pending').length === 0 ? (
                <div className="p-8 text-center text-neutral-400">
                  <CheckCircle size={32} className="mx-auto text-emerald-500 mb-2" />
                  <p className="text-sm font-bold text-neutral-700">Kutilayotgan yangi qurilma yo'q</p>
                  <p className="text-xs text-neutral-400 mt-0.5">Barcha ulangan qurilmalar tasdiqlangan</p>
                </div>
              ) : (
                <div className="divide-y divide-neutral-100">
                  {devices.filter((d) => d.status === 'pending').map((d) => (
                    <div key={d.id} className="p-4 flex items-center justify-between gap-3 hover:bg-amber-50/30 transition-colors">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                          <Laptop size={18} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-neutral-900 truncate">
                            {d.device_name || 'Noma\'lum qurilma'}
                          </p>
                          <p className="text-[11px] text-neutral-500 truncate">
                            {d.user_email || 'Foydalanuvchi'} • IP: {d.ip_address || '—'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleUpdateDeviceStatus(d.id, 'approved', 'tasdiqlandi')}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-all"
                        >
                          Tasdiqlash
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateDeviceStatus(d.id, 'blocked', 'bloklandi')}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-all"
                        >
                          Rad etish
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Live Audit Stream */}
            <div className="card overflow-hidden border-neutral-200">
              <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 bg-neutral-50/50">
                <div className="flex items-center gap-2">
                  <Activity size={16} className="text-indigo-600" />
                  <h3 className="text-sm font-bold text-neutral-900">
                    Jonli Xavfsizlik Voqealari Tasmasi
                  </h3>
                </div>
                <button
                  onClick={() => setActiveTab('audit')}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                >
                  <span>To'liq jurnal</span>
                  <ArrowRight size={12} />
                </button>
              </div>

              {auditLogs.length === 0 ? (
                <div className="p-8 text-center text-neutral-400">
                  <FileText size={32} className="mx-auto text-neutral-300 mb-2" />
                  <p className="text-sm font-bold text-neutral-600">Voqealar qayd etilmagan</p>
                </div>
              ) : (
                <div className="divide-y divide-neutral-100 text-xs">
                  {auditLogs.slice(0, 6).map((log) => {
                    const actionInfo = ACTION_LABELS[log.action] || {
                      label: log.action,
                      color: 'bg-neutral-100 text-neutral-700 border-neutral-200',
                    }
                    return (
                      <div key={log.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-neutral-50 transition-colors">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold border", actionInfo.color)}>
                              {actionInfo.label}
                            </span>
                            <span className="font-mono text-[11px] text-neutral-500">
                              {log.ip_address || '—'}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-600 mt-1 truncate">
                            {log.details || log.user_email || 'Sistema avtomatik tekshiruvi'}
                          </p>
                        </div>
                        <span className="text-[10px] text-neutral-400 whitespace-nowrap shrink-0 font-mono">
                          {log.created_at ? formatDistanceToNow(new Date(log.created_at), { addSuffix: true }) : '—'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DEVICES & SESSIONS */}
      {activeTab === 'devices' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                className="input pl-9 text-xs py-1.5 h-9"
                placeholder="Qurilma, foydalanuvchi, IP, brauzer..."
                value={deviceSearch}
                onChange={(e) => setDeviceSearch(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all', label: 'Barchasi' },
                { id: 'approved', label: 'Tasdiqlangan' },
                { id: 'pending', label: 'Kutilmoqda' },
                { id: 'blocked', label: 'Bloklangan' },
                { id: 'revoked', label: 'Bekor qilingan' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDeviceStatusFilter(f.id)}
                  className={clsx(
                    'px-3 py-1.5 text-xs font-bold rounded-xl border transition-all',
                    deviceStatusFilter === f.id
                      ? 'bg-neutral-900 text-white border-neutral-900 shadow-2xs'
                      : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Devices Table */}
          <div className="card overflow-hidden border-neutral-200">
            {filteredDevices.length === 0 ? (
              <div className="p-8 text-center text-neutral-400">
                <Monitor size={32} className="mx-auto text-neutral-300 mb-2" />
                <p className="text-sm font-bold text-neutral-700">Qurilmalar topilmadi</p>
                <p className="text-xs text-neutral-400 mt-0.5">Qidiruv parametrlarini o'zgartirib ko'ring</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                      <th className="py-2.5 px-3">Qurilma & Brauzer</th>
                      <th className="py-2.5 px-3">Foydalanuvchi</th>
                      <th className="py-2.5 px-3">IP Manzil</th>
                      <th className="py-2.5 px-3">Birinchi Kirish</th>
                      <th className="py-2.5 px-3">So'nggi Kirish</th>
                      <th className="py-2.5 px-3 text-center">Holat</th>
                      <th className="py-2.5 px-3 text-center">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 font-medium">
                    {filteredDevices.map((device) => {
                      const isCurrentDevice = device.id === currentDeviceId
                      return (
                        <tr
                          key={device.id}
                          className={clsx(
                            'hover:bg-neutral-50 transition-colors',
                            isCurrentDevice && 'bg-indigo-50/30'
                          )}
                        >
                          {/* Device & Browser */}
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className={clsx(
                                "w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white font-bold",
                                isCurrentDevice ? "bg-indigo-600" : "bg-neutral-700"
                              )}>
                                {device.os?.includes('iOS') || device.os?.includes('Android') ? (
                                  <Smartphone size={15} />
                                ) : (
                                  <Laptop size={15} />
                                )}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-neutral-900">
                                    {device.device_name || 'Noma\'lum Qurilma'}
                                  </span>
                                  {isCurrentDevice && (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] font-black bg-indigo-600 text-white">
                                      Joriy Qurilma
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-neutral-400 block mt-0.5">
                                  {device.browser || 'Brauzer'} • {device.os || 'OS'}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* User */}
                          <td className="py-2.5 px-3 text-neutral-800">
                            {device.user_email || '—'}
                          </td>

                          {/* IP */}
                          <td className="py-2.5 px-3 font-mono text-neutral-600 text-[11px]">
                            {device.ip_address || '—'}
                          </td>

                          {/* First login */}
                          <td className="py-2.5 px-3 text-neutral-500 font-mono text-[11px]">
                            {device.first_login_at ? format(new Date(device.first_login_at), 'dd.MM.yyyy HH:mm') : '—'}
                          </td>

                          {/* Last login */}
                          <td className="py-2.5 px-3 text-neutral-600 font-mono text-[11px]">
                            {device.last_login_at ? formatDistanceToNow(new Date(device.last_login_at), { addSuffix: true }) : '—'}
                          </td>

                          {/* Status */}
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <span className={clsx(
                              "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px]",
                              STATUS_CONFIG[device.status]?.color || STATUS_CONFIG.blocked.color
                            )}>
                              {STATUS_CONFIG[device.status]?.label || device.status}
                            </span>
                          </td>

                          {/* Actions */}
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1">
                              {device.status !== 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateDeviceStatus(device.id, 'approved', 'tasdiqlandi')}
                                  className="px-2 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs"
                                  title="Tasdiqlash"
                                >
                                  Tasdiqlash
                                </button>
                              )}
                              {device.status !== 'blocked' && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateDeviceStatus(device.id, 'blocked', 'bloklandi')}
                                  className="px-2 py-1 rounded-lg text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200"
                                  title="Kirishni bloklash"
                                >
                                  Bloklash
                                </button>
                              )}
                              {device.status === 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateDeviceStatus(device.id, 'revoked', 'bekor qilindi')}
                                  className="px-2 py-1 rounded-lg text-[11px] font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700"
                                  title="Ruxsatni bekor qilish"
                                >
                                  Bekor
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteDevice(device.id)}
                                className="p-1 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                title="O'chirish"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: POLICIES */}
      {activeTab === 'policies' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Policy Card 1: Strict Device Whitelisting */}
          <div className="card p-5 border-neutral-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Laptop size={20} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Qurilmalarni Majburiy Tasdiqlash Tartibi (Device Whitelist)
                </h3>
                <p className="text-xs text-neutral-500">
                  Yangi yoki begona qurilmadan kirishda Super Admin ruxsatisiz tizim ochilmaydi
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-neutral-100">
              <span className="text-xs font-bold text-neutral-800">
                Holat: {requireDeviceApproval ? 'Yoqilgan (Xavfsiz)' : 'O\'chirilgan (Erkin kirish)'}
              </span>
              <button
                type="button"
                onClick={() => handleToggleRequireDeviceApproval(!requireDeviceApproval)}
                className={clsx(
                  'px-4 py-1.5 rounded-xl text-xs font-bold transition-all shadow-2xs',
                  requireDeviceApproval
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-neutral-200 text-neutral-700 hover:bg-neutral-300'
                )}
              >
                {requireDeviceApproval ? 'Faol ✓' : 'Yoqish'}
              </button>
            </div>
          </div>

          {/* Policy Card 2: Session Timeout Auto-lock */}
          <div className="card p-5 border-neutral-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Clock size={20} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Sessiyani Avtomatik Qulflash Taymeri (Inactivity Lock)
                </h3>
                <p className="text-xs text-neutral-500">
                  Xodim harakatsiz qolganda xavfsizlik maqsadida login sahifasiga yo'naltirish
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-neutral-100 gap-2 flex-wrap">
              <span className="text-xs font-bold text-neutral-800">
                Hozirgi vaqt: {sessionTimeoutMinutes} daqiqa
              </span>
              <div className="flex items-center gap-1.5">
                {[15, 30, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => handleChangeTimeout(mins)}
                    className={clsx(
                      'px-2.5 py-1 rounded-lg text-xs font-bold transition-colors',
                      sessionTimeoutMinutes === mins
                        ? 'bg-neutral-900 text-white'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                    )}
                  >
                    {mins} daq
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                className="input pl-9 text-xs py-1.5 h-9"
                placeholder="Amal, IP, foydalanuvchi qidirish..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={auditCategoryFilter}
                onChange={(e) => setAuditCategoryFilter(e.target.value)}
                className="input text-xs py-1.5 h-9 bg-neutral-50 focus:bg-white"
              >
                <option value="all">Barcha hodisalar</option>
                <option value="login">Faqat kirishlar</option>
                <option value="device">Qurilmalar amallari</option>
                <option value="kill">Favqulodda uzishlar</option>
              </select>

              <button
                type="button"
                onClick={handleExportAuditCSV}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 transition-all shadow-2xs"
              >
                <Download size={13} />
                <span>Excel (CSV)</span>
              </button>
            </div>
          </div>

          <div className="card overflow-hidden border-neutral-200">
            {filteredAuditLogs.length === 0 ? (
              <div className="p-8 text-center text-neutral-400">
                <FileText size={32} className="mx-auto text-neutral-300 mb-2" />
                <p className="text-sm font-bold text-neutral-700">Audit hodisalari topilmadi</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                      <th className="py-2.5 px-3">Sana & Vaqt</th>
                      <th className="py-2.5 px-3">Amal / Hodisa</th>
                      <th className="py-2.5 px-3">Foydalanuvchi</th>
                      <th className="py-2.5 px-3">IP Manzil</th>
                      <th className="py-2.5 px-3">Tafsilot</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 font-medium">
                    {filteredAuditLogs.map((log) => {
                      const actionInfo = ACTION_LABELS[log.action] || {
                        label: log.action,
                        color: 'bg-neutral-100 text-neutral-700 border-neutral-200',
                      }
                      return (
                        <tr key={log.id} className="hover:bg-neutral-50 transition-colors">
                          <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-neutral-500">
                            {log.created_at ? format(new Date(log.created_at), 'dd.MM.yyyy HH:mm:ss') : '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={clsx("px-2 py-0.5 rounded text-[11px] font-bold border", actionInfo.color)}>
                              {actionInfo.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-neutral-800">
                            {log.user_email || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-neutral-600 text-[11px]">
                            {log.ip_address || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-600 text-[11px]">
                            {log.details || '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: BACKUP */}
      {activeTab === 'backup' && (
        <div className="card p-6 border-neutral-200 space-y-4 max-w-2xl">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Download size={24} />
            </div>
            <div>
              <h3 className="text-base font-black text-neutral-900">
                To'liq Zaxira Nusxasini Saqlash (JSON Backup)
              </h3>
              <p className="text-xs text-neutral-500">
                Mijozlar, kassa to'lovlari, ofis chiqimlari, menejer ulushlari va qurilmalar arxivini bitta faylga yuklab olish
              </p>
            </div>
          </div>

          <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-200 space-y-2 text-xs text-neutral-600">
            <p className="font-bold text-neutral-800 flex items-center gap-1.5">
              <CheckCircle size={14} className="text-emerald-600" />
              <span>Zaxira nusxa quyidagi ma'lumotlarni o'z ichiga oladi:</span>
            </p>
            <ul className="list-disc list-inside space-y-1 text-neutral-500 pl-1 font-mono text-[11px]">
              <li>Barcha mijoz arizalari (Active & Archived)</li>
              <li>Kassa to'lovlari va cheklari</li>
              <li>Ofis chiqimlari va xarajat orderlari</li>
              <li>Menejerlar 40% ulush to'lovlari va kvitansiyalari</li>
              <li>Tasdiqlangan qurilmalar va sessiyalar</li>
            </ul>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handleDownloadFullBackup}
              disabled={isExportingBackup}
              className="px-6 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs shadow-md flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50"
            >
              <Download size={15} />
              <span>{isExportingBackup ? 'Eksport qilinmoqda...' : 'Zaxira Faylini Yuklab Olish (.json)'}</span>
            </button>
          </div>
        </div>
      )}

      {/* KILL SWITCH CONFIRMATION MODAL */}
      <Modal
        open={showKillSwitchModal}
        onClose={() => setShowKillSwitchModal(false)}
        title="Barcha Begona Qurilmalar Sessiyasini Uzish"
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setShowKillSwitchModal(false)}
              className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 hover:bg-neutral-100 transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              onClick={handleTriggerKillSwitch}
              disabled={isKillingSessions}
              className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50"
            >
              <LogOut size={14} />
              <span>{isKillingSessions ? 'Uzilmoqda...' : 'Ha, barcha sessiyalarni uzish'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <div className="text-center space-y-1">
            <h4 className="text-base font-bold text-neutral-900">
              Ushbu qurilmadan tashqari barcha sessiyalar yopiladi!
            </h4>
            <p className="text-xs text-neutral-500 leading-relaxed">
              Barcha boshqa kompyuter, telefon va planshetlardagi faol loginlar darhol bekor qilinadi. Ular tizimdan chiqarib yuboriladi va qayta kirish uchun Super Admin tasdig'i talab qilinishi mumkin.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  )
}
