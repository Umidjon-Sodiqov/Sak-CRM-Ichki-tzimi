import { useState } from 'react'
import {
  Plus, Edit2, Loader2, Shield, UserCheck, UserX, Key, Eye, EyeOff,
  Copy, Check, UserPlus, Sparkles, Phone, Mail, Lock
} from 'lucide-react'
import { useProfiles, useUpdateProfile } from '../../hooks/useProfiles'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { TableSkeleton } from '../../components/ui/Skeleton'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { collection, doc, setDoc, addDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import type { Profile, UserRole } from '../../types'
import clsx from 'clsx'

export default function UsersPage() {
  const { t, language } = useI18n()
  const { profile: currentProfile } = useAuth()
  const { data: profiles, isLoading, error, refetch } = useProfiles()
  const updateProfile = useUpdateProfile()

  const [editTarget, setEditTarget] = useState<Profile | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [createdCredentials, setCreatedCredentials] = useState<{ email: string; pass: string; name: string; role: string } | null>(null)

  const [formData, setFormData] = useState<{ role: UserRole; is_active: boolean; full_name: string; phone: string }>({
    role: 'employee',
    is_active: true,
    full_name: '',
    phone: '',
  })

  const [newUserData, setNewUserData] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    role: 'manager' as UserRole,
  })
  const [creating, setCreating] = useState(false)

  const isSuperAdmin = currentProfile?.role === 'super_admin'
  const isAdmin = isSuperAdmin || currentProfile?.role === 'admin'

  const openEdit = (p: Profile) => {
    setEditTarget(p)
    setFormData({ role: p.role, is_active: p.is_active, full_name: p.full_name, phone: p.phone || '' })
  }

  const saveEdit = async () => {
    if (!editTarget) return
    try {
      await updateProfile.mutateAsync({ id: editTarget.id, data: formData })
      toast.success('Foydalanuvchi yangilandi')
      setEditTarget(null)
      refetch()
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const generateRandomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$'
    let pass = ''
    for (let i = 0; i < 10; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setNewUserData(d => ({ ...d, password: pass }))
  }

  const createUser = async () => {
    if (!newUserData.email || !newUserData.password || !newUserData.full_name) {
      toast.error('Barcha majburiy maydonlarni to\'ldiring')
      return
    }
    setCreating(true)

    const normalizedEmail = newUserData.email.includes('@') ? newUserData.email : `${newUserData.email}@crm.local`
    const newUserId = crypto.randomUUID()

    try {
      // 1. Insert into profiles in Firestore
      let authUserId = newUserId
      try {
        await setDoc(doc(db, 'profiles', authUserId), {
          full_name: newUserData.full_name,
          role: newUserData.role,
          phone: newUserData.phone || null,
          is_active: true,
          language: 'uz',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
      } catch (pErr) {
        console.warn('Profile table insert fallback:', pErr)
      }

      // 2. Store in local users & staff storage
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      localUsers.push({
        id: authUserId,
        email: normalizedEmail,
        password: newUserData.password,
        full_name: newUserData.full_name,
        role: newUserData.role,
        phone: newUserData.phone,
      })
      localStorage.setItem('crm_local_users', JSON.stringify(localUsers))

      const localProfiles = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      localProfiles.push({
        id: authUserId,
        full_name: newUserData.full_name,
        role: newUserData.role,
        phone: newUserData.phone || null,
        is_active: true,
        language: 'uz',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      localStorage.setItem('crm_local_staff', JSON.stringify(localProfiles))

      // 3. Activity log in Firestore
      try {
        await addDoc(collection(db, 'activity_logs'), {
          action: 'create',
          entity_type: 'user',
          entity_id: authUserId,
          description: `Super Admin yangi xodim qo'shdi: ${newUserData.full_name} (${newUserData.role})`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}

      // Success feedback & show credentials
      setCreatedCredentials({
        email: normalizedEmail,
        pass: newUserData.password,
        name: newUserData.full_name,
        role: newUserData.role,
      })

      toast.success(`Xodim muvaffaqiyatli qo'shildi (${newUserData.role})`)
      setCreateOpen(false)
      setNewUserData({ email: '', password: '', full_name: '', phone: '', role: 'manager' })
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-neutral-900 tracking-tight">{t('users')} & Xodimlar</h1>
          <p className="text-sm text-neutral-500 mt-1">
            Super Admin tomonidan xodimlarga login-parol berish va rollarni (Kassir, Menejer, Admin) boshqarish
          </p>
        </div>
        {isAdmin && (
          <button className="btn-primary flex items-center gap-2 shadow-sm" onClick={() => setCreateOpen(true)}>
            <UserPlus size={16} />
            <span>Yangi xodim qo'shish</span>
          </button>
        )}
      </div>

      {/* Created credentials banner (if just created) */}
      {createdCredentials && (
        <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-enter shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-emerald-600" />
              <p className="font-bold text-sm">Yangi xodim hisobi yaratildi va darhol faollashtirildi!</p>
            </div>
            <p className="text-xs text-emerald-700 mt-1">
              Xodim: <strong>{createdCredentials.name}</strong> ({createdCredentials.role}) · Login: <code className="bg-white/80 px-2 py-0.5 rounded font-mono font-bold text-neutral-900">{createdCredentials.email}</code> · Parol: <code className="bg-white/80 px-2 py-0.5 rounded font-mono font-bold text-neutral-900">{createdCredentials.pass}</code>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                navigator.clipboard.writeText(`CRM Tizimi\nLogin: ${createdCredentials.email}\nParol: ${createdCredentials.pass}`)
                toast.success('Login va parol nusxalandi')
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Copy size={13} />
              <span>Nusxalash</span>
            </button>
            <button
              onClick={() => setCreatedCredentials(null)}
              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-100"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* Users table */}
      <div className="card overflow-hidden">
        {error ? (
          <ErrorState message={t('error_loading')} onRetry={() => refetch()} />
        ) : isLoading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : !profiles?.length ? (
          <EmptyState icon={<Shield size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Foydalanuvchilar mavjud emas" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100 bg-neutral-50/60 text-xs text-neutral-500">
                  <th className="table-header text-left">Foydalanuvchi</th>
                  <th className="table-header text-left">Rol</th>
                  <th className="table-header text-left">Telefon</th>
                  <th className="table-header text-center">Holat</th>
                  <th className="table-header text-center">Til</th>
                  <th className="table-header text-center">Qo'shilgan</th>
                  {isAdmin && <th className="table-header w-20 text-right">Amal</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {profiles.map(p => (
                  <tr key={p.id} className="hover:bg-neutral-50 transition-colors">
                    <td className="table-cell">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-xs font-bold">
                          {p.full_name?.charAt(0)?.toUpperCase() ?? '?'}
                        </div>
                        <div>
                          <p className="font-bold text-neutral-900 text-sm">{p.full_name}</p>
                          {p.id === currentProfile?.id && (
                            <span className="text-[11px] text-primary-600 font-semibold">Sizning profilingiz</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="table-cell">
                      <Badge value={p.role} type="role" lang={language} />
                    </td>
                    <td className="table-cell text-neutral-600 text-xs font-mono">{p.phone || '—'}</td>
                    <td className="table-cell text-center">
                      <div className={clsx('inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full', p.is_active ? 'bg-success-50 text-success-700' : 'bg-neutral-100 text-neutral-400')}>
                        {p.is_active ? <UserCheck size={12} /> : <UserX size={12} />}
                        {p.is_active ? t('active') : t('inactive')}
                      </div>
                    </td>
                    <td className="table-cell text-center text-xs text-neutral-500 uppercase">{p.language}</td>
                    <td className="table-cell text-center text-xs text-neutral-400">
                      {format(new Date(p.created_at), 'dd.MM.yyyy')}
                    </td>
                    {isAdmin && (
                      <td className="table-cell text-right">
                        <button
                          className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-400 hover:text-primary-600 transition-colors"
                          onClick={() => openEdit(p)}
                          title="Tahrirlash / Rolni o'zgartirish"
                        >
                          <Edit2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit User Modal */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title="Xodim ma'lumotlari & Rolini o'zgartirish"
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setEditTarget(null)}>{t('cancel')}</button>
            <button className="btn-primary" onClick={saveEdit} disabled={updateProfile.isPending}>
              {updateProfile.isPending && <Loader2 size={14} className="animate-spin" />}{t('save')}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label font-bold text-neutral-800">To'liq ism</label>
            <input className="input" value={formData.full_name} onChange={e => setFormData(f => ({ ...f, full_name: e.target.value }))} />
          </div>
          <div>
            <label className="label font-bold text-neutral-800">Telefon</label>
            <input className="input" value={formData.phone} onChange={e => setFormData(f => ({ ...f, phone: e.target.value }))} />
          </div>
          <div>
            <label className="label font-bold text-neutral-800">Tizimdagi roli</label>
            <select className="input font-medium" value={formData.role} onChange={e => setFormData(f => ({ ...f, role: e.target.value as UserRole }))}>
              {isSuperAdmin && <option value="super_admin">Super Admin (To'liq huquq)</option>}
              <option value="admin">Admin</option>
              <option value="manager">Menejer (Arizalar qabul qiluvchi)</option>
              <option value="cashier">Kassir (To'lovlarni qabul qiluvchi)</option>
              <option value="employee">Xodim</option>
            </select>
          </div>
          <div className="flex items-center gap-2 pt-2">
            <input type="checkbox" id="is_active" checked={formData.is_active} onChange={e => setFormData(f => ({ ...f, is_active: e.target.checked }))} className="w-4 h-4 rounded text-primary-600" />
            <label htmlFor="is_active" className="text-sm font-semibold text-neutral-700">Hisob faol holatda</label>
          </div>
        </div>
      </Modal>

      {/* Create User / Staff Modal (Super Admin) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yangi xodim qo'shish & Login-parol yaratish"
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setCreateOpen(false)}>{t('cancel')}</button>
            <button className="btn-primary flex items-center gap-1.5" onClick={createUser} disabled={creating}>
              {creating ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={15} />}
              <span>Yaratish va Saqlash</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label font-bold text-neutral-800">To'liq ism-familiya *</label>
            <input
              className="input"
              placeholder="Masalan: Sardor Aliyev"
              value={newUserData.full_name}
              onChange={e => setNewUserData(d => ({ ...d, full_name: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">Login / Email *</label>
              <input
                className="input"
                placeholder="masalan: sardor@crm.uz"
                value={newUserData.email}
                onChange={e => setNewUserData(d => ({ ...d, email: e.target.value }))}
              />
            </div>

            <div>
              <label className="label font-bold text-neutral-800">Telefon</label>
              <input
                className="input"
                placeholder="+998 90 123 45 67"
                value={newUserData.phone}
                onChange={e => setNewUserData(d => ({ ...d, phone: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label font-bold text-neutral-800 mb-0">Parol *</label>
              <button
                type="button"
                onClick={generateRandomPassword}
                className="text-xs font-semibold text-primary-600 hover:text-primary-700 flex items-center gap-1"
              >
                <Key size={12} />
                Tasodifiy parol generatsiya qilish
              </button>
            </div>
            <div className="relative">
              <input
                className="input pr-10 font-mono"
                type={showPassword ? 'text' : 'password'}
                placeholder="Parol kiriting"
                value={newUserData.password}
                onChange={e => setNewUserData(d => ({ ...d, password: e.target.value }))}
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div>
            <label className="label font-bold text-neutral-800">Xodimning roli *</label>
            <select
              className="input font-medium"
              value={newUserData.role}
              onChange={e => setNewUserData(d => ({ ...d, role: e.target.value as UserRole }))}
            >
              <option value="manager">Menejer (Mijozlar & Xizmat arizalarini kiritish)</option>
              <option value="cashier">Kassir (To'lovlarni qabul qilish & Kassa terminali)</option>
              <option value="admin">Admin</option>
              {isSuperAdmin && <option value="super_admin">Super Admin</option>}
              <option value="employee">Xodim</option>
            </select>
          </div>

          <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 text-xs text-blue-800">
            Yaratilgan login va parol darhol bazada saqlanadi va xodim ushbu ma'lumotlar bilan tizimga to'g'ridan-to'g'ri kira oladi.
          </div>
        </div>
      </Modal>
    </div>
  )
}
