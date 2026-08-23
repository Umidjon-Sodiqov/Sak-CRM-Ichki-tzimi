import { useState } from 'react'
import { Plus, Search, Filter, Loader2, Edit2, Trash2, CheckCircle2, Clock } from 'lucide-react'
import { useTasks, useCreateTask, useUpdateTask, useDeleteTask } from '../../hooks/useTasks'
import { useProfiles } from '../../hooks/useProfiles'
import { useClients } from '../../hooks/useClients'
import { useI18n } from '../../i18n'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { TableSkeleton } from '../../components/ui/Skeleton'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { format, isPast, isToday } from 'date-fns'
import toast from 'react-hot-toast'
import { collection, addDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import type { Task, TaskStatus } from '../../types'
import clsx from 'clsx'

const taskSchema = z.object({
  title: z.string().min(1, 'Sarlavha kiritilishi shart'),
  description: z.string().optional(),
  status: z.enum(['new', 'in_progress', 'completed', 'overdue']).default('new'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  deadline: z.string().optional(),
  assigned_to: z.string().optional().nullable(),
  client_id: z.string().optional().nullable(),
})

type TaskForm = z.infer<typeof taskSchema>

const statuses = [
  { value: 'all', label: 'Barchasi' },
  { value: 'new', label: 'Yangi' },
  { value: 'in_progress', label: 'Jarayonda' },
  { value: 'completed', label: 'Bajarilgan' },
  { value: 'overdue', label: 'Muddati o\'tgan' },
]

export default function TasksPage() {
  const { t, language } = useI18n()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [addOpen, setAddOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<Task | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null)

  const { data: tasks, isLoading, error, refetch } = useTasks({
    status: statusFilter,
    search: search || undefined,
  })
  const { data: profiles } = useProfiles()
  const { data: clients } = useClients()
  const createTask = useCreateTask()
  const updateTask = useUpdateTask()
  const deleteTask = useDeleteTask()

  const form = useForm<TaskForm>({
    resolver: zodResolver(taskSchema),
    defaultValues: { status: 'new', priority: 'medium' },
  })

  const onSubmit = async (data: TaskForm) => {
    try {
      if (editTarget) {
        await updateTask.mutateAsync({ id: editTarget.id, data: { ...data, assigned_to: data.assigned_to || null, client_id: data.client_id || null } })
        toast.success('Vazifa yangilandi')
        setEditTarget(null)
      } else {
        const result = await createTask.mutateAsync({ ...data, assigned_to: data.assigned_to || null, client_id: data.client_id || null })
        try {
          await addDoc(collection(db, 'activity_logs'), {
            action: 'create',
            entity_type: 'task',
            entity_id: (result as any).id,
            description: `Yangi vazifa yaratildi: ${data.title}`,
            created_at: new Date().toISOString(),
          })
        } catch (e) {}
        toast.success('Vazifa yaratildi')
        setAddOpen(false)
      }
      form.reset()
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const openEdit = (task: Task) => {
    setEditTarget(task)
    form.reset({
      title: task.title,
      description: task.description || '',
      status: task.status,
      priority: task.priority,
      deadline: task.deadline ? task.deadline.slice(0, 16) : '',
      assigned_to: task.assigned_to || '',
      client_id: task.client_id || '',
    })
    setAddOpen(true)
  }

  const onDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteTask.mutateAsync(deleteTarget.id)
      toast.success('Vazifa o\'chirildi')
      setDeleteTarget(null)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const quickStatusChange = async (task: Task, newStatus: TaskStatus) => {
    try {
      await updateTask.mutateAsync({ id: task.id, data: { status: newStatus } })
      toast.success('Status yangilandi')
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-neutral-900">{t('tasks')}</h1>
          <p className="text-sm text-neutral-400 mt-0.5">{tasks?.length ?? 0} ta vazifa</p>
        </div>
        <button className="btn-primary" onClick={() => { setEditTarget(null); form.reset({ status: 'new', priority: 'medium' }); setAddOpen(true) }}>
          <Plus size={16} />{t('add_task')}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input type="text" className="input pl-9" placeholder="Qidirish..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-2 flex-wrap">
          {statuses.map(s => (
            <button
              key={s.value}
              onClick={() => setStatusFilter(s.value)}
              className={clsx('px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors', statusFilter === s.value ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-neutral-600 border-neutral-200 hover:border-primary-300')}
            >{s.label}</button>
          ))}
        </div>
      </div>

      {/* Task list */}
      <div className="card overflow-hidden">
        {error ? (
          <ErrorState message={t('error_loading')} onRetry={() => refetch()} />
        ) : isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : !tasks?.length ? (
          <EmptyState icon={<CheckCircle2 size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Vazifalar qo'shilmagan" action={<button className="btn-primary btn-sm" onClick={() => setAddOpen(true)}><Plus size={14} />Vazifa qo'shish</button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100">
                  <th className="table-header">Vazifa</th>
                  <th className="table-header">Status</th>
                  <th className="table-header">Muhimlik</th>
                  <th className="table-header">Muddat</th>
                  <th className="table-header">Mas'ul</th>
                  <th className="table-header">Mijoz</th>
                  <th className="table-header w-24">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50">
                {tasks.map(task => {
                  const isOverdue = task.deadline && isPast(new Date(task.deadline)) && task.status !== 'completed'
                  const isDeadlineToday = task.deadline && isToday(new Date(task.deadline))
                  return (
                    <tr key={task.id} className="hover:bg-neutral-50 transition-colors">
                      <td className="table-cell">
                        <p className={clsx('font-medium', task.status === 'completed' ? 'line-through text-neutral-400' : 'text-neutral-900')}>{task.title}</p>
                        {task.description && <p className="text-xs text-neutral-400 mt-0.5 truncate max-w-xs">{task.description}</p>}
                      </td>
                      <td className="table-cell">
                        <select
                          value={task.status}
                          onChange={e => quickStatusChange(task, e.target.value as TaskStatus)}
                          className="text-xs border-0 bg-transparent focus:outline-none cursor-pointer"
                          onClick={e => e.stopPropagation()}
                        >
                          <option value="new">Yangi</option>
                          <option value="in_progress">Jarayonda</option>
                          <option value="completed">Bajarilgan</option>
                          <option value="overdue">Muddati o'tgan</option>
                        </select>
                      </td>
                      <td className="table-cell"><Badge value={task.priority} type="task_priority" lang={language} /></td>
                      <td className="table-cell">
                        {task.deadline ? (
                          <div className={clsx('flex items-center gap-1.5 text-xs', isOverdue ? 'text-danger-500 font-medium' : isDeadlineToday ? 'text-warning-600 font-medium' : 'text-neutral-500')}>
                            <Clock size={12} />
                            {format(new Date(task.deadline), 'dd.MM.yyyy HH:mm')}
                          </div>
                        ) : '-'}
                      </td>
                      <td className="table-cell text-neutral-500 text-xs">{(task.assignee as any)?.full_name || '-'}</td>
                      <td className="table-cell text-neutral-500 text-xs">
                        {(task.client as any) ? `${(task.client as any).first_name} ${(task.client as any).last_name}` : '-'}
                      </td>
                      <td className="table-cell">
                        <div className="flex items-center gap-1">
                          <button className="p-1.5 rounded hover:bg-neutral-100 text-neutral-400 hover:text-primary-500 transition-colors" onClick={() => openEdit(task)}>
                            <Edit2 size={13} />
                          </button>
                          <button className="p-1.5 rounded hover:bg-neutral-100 text-neutral-400 hover:text-danger-500 transition-colors" onClick={() => setDeleteTarget(task)}>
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

      {/* Add/Edit Modal */}
      <Modal
        open={addOpen}
        onClose={() => { setAddOpen(false); setEditTarget(null); form.reset() }}
        title={editTarget ? t('edit_task') : t('add_task')}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => { setAddOpen(false); setEditTarget(null); form.reset() }}>{t('cancel')}</button>
            <button className="btn-primary" onClick={form.handleSubmit(onSubmit)} disabled={createTask.isPending || updateTask.isPending}>
              {(createTask.isPending || updateTask.isPending) && <Loader2 size={14} className="animate-spin" />}
              {t('save')}
            </button>
          </>
        }
      >
        <form className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="label">Sarlavha *</label>
            <input className="input" {...form.register('title')} />
            {form.formState.errors.title && <p className="text-xs text-danger-500 mt-1">{form.formState.errors.title.message}</p>}
          </div>
          <div>
            <label className="label">Status</label>
            <select className="input" {...form.register('status')}>
              <option value="new">Yangi</option>
              <option value="in_progress">Jarayonda</option>
              <option value="completed">Bajarilgan</option>
              <option value="overdue">Muddati o'tgan</option>
            </select>
          </div>
          <div>
            <label className="label">Muhimlik</label>
            <select className="input" {...form.register('priority')}>
              <option value="low">Past</option>
              <option value="medium">O'rta</option>
              <option value="high">Yuqori</option>
              <option value="urgent">Shoshilinch</option>
            </select>
          </div>
          <div>
            <label className="label">Muddat</label>
            <input className="input" type="datetime-local" {...form.register('deadline')} />
          </div>
          <div>
            <label className="label">Mas'ul</label>
            <select className="input" {...form.register('assigned_to')}>
              <option value="">Tanlanmagan</option>
              {profiles?.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Mijoz (ixtiyoriy)</label>
            <select className="input" {...form.register('client_id')}>
              <option value="">Tanlanmagan</option>
              {clients?.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label">Tavsif</label>
            <textarea className="input" rows={3} {...form.register('description')} />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={onDelete}
        loading={deleteTask.isPending}
        message={`"${deleteTarget?.title}" vazifasini o'chirmoqchimisiz?`}
      />
    </div>
  )
}
