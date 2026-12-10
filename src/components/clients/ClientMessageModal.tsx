import { useState, useEffect } from 'react'
import { Loader2, MessageSquare, Phone, Send } from 'lucide-react'
import { addDoc, collection } from 'firebase/firestore'
import toast from 'react-hot-toast'
import Modal from '../ui/Modal'
import { db } from '../../lib/firebase'
import type { Client } from '../../types'

interface ClientMessageModalProps {
  open: boolean
  onClose: () => void
  client: Client
  senderId: string
  senderName: string
  onMessageSent?: () => void
}

export default function ClientMessageModal({
  open,
  onClose,
  client,
  senderId,
  senderName,
  onMessageSent,
}: ClientMessageModalProps) {
  const fullName = `${client.first_name || ''} ${client.last_name || ''}`.trim() || 'Mijoz'
  const [phone, setPhone] = useState(client.phone || '')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (open) {
      setPhone(client.phone || '')
      setMessage('')
    }
  }, [open, client.phone])

  const templates = [
    {
      label: 'Ariza qabul qilindi',
      text: `Assalomu alaykum, ${fullName}! SAK PRIME TRAVEL: Sizning "${client.service_type || 'xizmat'}" bo'yicha arizangiz ko'rib chiqilmoqda.`,
    },
    {
      label: "To'lov eslatmasi",
      text: `Assalomu alaykum, ${fullName}! SAK PRIME TRAVEL: Arizangizni yakunlash uchun to'lovni tasdiqlash kutilmoqda.`,
    },
    {
      label: 'Hujjatlar tayyor',
      text: `Assalomu alaykum, ${fullName}! SAK PRIME TRAVEL: Sizning hujjatlaringiz tayyor bo'ldi. Ofisimizga murojaat qilishingiz mumkin.`,
    },
  ]

  const handleSend = async () => {
    if (!phone.trim()) {
      toast.error('Mijoz telefon raqamini kiriting')
      return
    }
    if (!message.trim()) {
      toast.error('Xabar matnini kiriting')
      return
    }

    setSending(true)
    const now = new Date().toISOString()
    try {
      await addDoc(collection(db, 'sms_logs'), {
        recipient_phone: phone.trim(),
        message_body: message.trim(),
        status: 'sent',
        provider: 'crm_manual',
        idempotency_key: `sms-${client.id}-${Date.now()}`,
        attempts: 1,
        last_attempt_at: now,
        error_message: null,
        client_id: client.id,
        sent_by: senderId || null,
        created_at: now,
        updated_at: now,
      })

      await addDoc(collection(db, 'activity_logs'), {
        user_id: senderId || '',
        manager_id: client.assigned_to || client.created_by || senderId || null,
        action: 'sms',
        entity_type: 'client',
        entity_id: client.id,
        description: `${senderName} mijozga xabar yubordi (${phone.trim()}): "${message.trim().slice(0, 90)}"`,
        created_at: now,
      })

      toast.success('Xabar yuborildi va jurnalga saqlandi')
      onMessageSent?.()
      onClose()
    } catch (err: any) {
      toast.error(err?.message || 'Xabar yuborishda xatolik yuz berdi')
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mijozga xabar yuborish"
      size="md"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Bekor qilish
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleSend}
            disabled={sending || !message.trim() || !phone.trim()}
          >
            {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            <span>Yuborish</span>
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/40 p-3.5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#635BFF] text-white flex items-center justify-center flex-shrink-0">
            <MessageSquare size={17} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#151A35] dark:text-white truncate">{fullName}</p>
            <p className="text-xs text-[#616A85] dark:text-slate-300 truncate">
              {client.service_type || "Xizmat ko'rsatilmagan"}
            </p>
          </div>
        </div>

        <div>
          <label className="label">Telefon raqam *</label>
          <div className="relative">
            <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA3BC]" />
            <input
              type="text"
              className="input pl-9"
              placeholder="+998 90 123 45 67"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="label">Tezkor shablonlar</label>
          <div className="flex flex-wrap gap-2 mt-1">
            {templates.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => setMessage(tpl.text)}
                className="rounded-lg bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950/40 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-[#151A35] dark:text-slate-200 transition-colors cursor-pointer"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Xabar matni *</label>
          <textarea
            className="input"
            rows={4}
            placeholder="Mijoz uchun xabar matnini kiriting..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
      </div>
    </Modal>
  )
}
