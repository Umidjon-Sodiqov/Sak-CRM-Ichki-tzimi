import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "npm:@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
}

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
)

// Normalize phone to format: 998901234567 (12 digits with country code)
function normalizePhone(phone: string): string {
  let cleanPhone = phone.replace(/[\s\-\(\)\+]/g, "")

  // Add 998 prefix if missing (assuming Uzbekistan numbers)
  if (cleanPhone.length === 9) {
    cleanPhone = "998" + cleanPhone
  } else if (cleanPhone.length === 10 && cleanPhone.startsWith("9")) {
    cleanPhone = "998" + cleanPhone.substring(1)
  }

  return cleanPhone
}

async function sendDevSms(phone: string, message: string, token: string): Promise<{ success: boolean; error?: string }> {
  try {
    const normalizedPhone = normalizePhone(phone)

    const res = await fetch("https://devsms.uz/api/send_sms.php", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
      },
      body: JSON.stringify({
        phone: normalizedPhone,
        message,
      }),
    })

    const data = await res.json()
    console.log("DevSMS response:", JSON.stringify(data))

    if (res.ok && (data.success || data.status === "success" || data.id || data.message_id)) {
      return { success: true }
    }
    return { success: false, error: data.error || data.message || "SMS yuborishda xatolik" }
  } catch (e: any) {
    return { success: false, error: e.message }
  }
}

async function sendEskizSms(phone: string, message: string, token: string): Promise<{ success: boolean; error?: string }> {
  try {
    const normalizedPhone = normalizePhone(phone)

    const res = await fetch("https://notify.eskiz.uz/api/message/sms/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        mobile_phone: normalizedPhone,
        message,
        from: "4546",
      }),
    })
    const data = await res.json()
    if (data.status === "waiting" || data.status === "accepted") return { success: true }
    return { success: false, error: data.message || "SMS yuborishda xatolik" }
  } catch (e: any) {
    return { success: false, error: e.message }
  }
}

async function sendMockSms(phone: string, message: string): Promise<{ success: boolean; error?: string }> {
  console.log(`[MOCK SMS] To: ${normalizePhone(phone)} | Message: ${message}`)
  return { success: true }
}

async function processSmsQueue() {
  // Fetch pending/retrying SMS logs with < 3 attempts
  const { data: pending, error } = await supabase
    .from("sms_logs")
    .select("*")
    .in("status", ["pending", "retrying"])
    .lt("attempts", 3)
    .order("created_at", { ascending: true })
    .limit(50)

  if (error) throw error
  if (!pending || pending.length === 0) return { processed: 0 }

  const provider = Deno.env.get("SMS_PROVIDER") || "devsms"
  const devsmsToken = Deno.env.get("DEVSMS_TOKEN") || ""
  const eskizToken = Deno.env.get("ESKIZ_TOKEN") || ""
  let processed = 0

  for (const smsLog of pending) {
    // Update attempts
    await supabase.from("sms_logs").update({
      status: "retrying",
      attempts: smsLog.attempts + 1,
      last_attempt_at: new Date().toISOString(),
    }).eq("id", smsLog.id)

    let result: { success: boolean; error?: string }

    if (provider === "devsms" && devsmsToken) {
      result = await sendDevSms(smsLog.recipient_phone, smsLog.message_body, devsmsToken)
    } else if (provider === "eskiz" && eskizToken) {
      result = await sendEskizSms(smsLog.recipient_phone, smsLog.message_body, eskizToken)
    } else {
      result = await sendMockSms(smsLog.recipient_phone, smsLog.message_body)
    }

    await supabase.from("sms_logs").update({
      status: result.success ? "sent" : (smsLog.attempts + 1 >= 3 ? "failed" : "retrying"),
      error_message: result.error || null,
      updated_at: new Date().toISOString(),
    }).eq("id", smsLog.id)

    processed++
  }

  return { processed }
}

async function checkExpiringClients() {
  const now = new Date()

  // Get sms_expiry_days_before from settings
  const { data: setting } = await supabase.from("settings").select("value").eq("key", "sms_expiry_days_before").maybeSingle()
  const daysBefore = (setting?.value as number) || 3

  const cutoff = new Date(now.getTime() + daysBefore * 24 * 60 * 60 * 1000)
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000)

  // Find clients expiring within daysBefore days that haven't been notified
  const { data: clients, error } = await supabase
    .from("clients")
    .select("*, assigned_profile:assigned_to(id, full_name)")
    .is("deleted_at", null)
    .lte("end_time", cutoff.toISOString())
    .gte("end_time", tomorrow.toISOString())
    .eq("status", "active")

  if (error) throw error
  if (!clients || clients.length === 0) return { checked: 0 }

  let notified = 0

  for (const client of clients) {
    const idempotencyKey = `client_expiry_${client.id}_${now.toISOString().slice(0, 10)}`

    // Check if already notified today
    const { data: existing } = await supabase
      .from("sms_logs")
      .select("id")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle()

    if (existing) continue // Already sent/queued today

    const messageUz = `Hurmatli mijoz! Sizning CRM tizimidagi faylingiz ${daysBefore} kun ichida eskiradi. Iltimos, belgilangan vaqt ichida yangilang.`
    const adminMessageUz = `Ushbu mijoz fayli eskirish muddatiga yaqinlashdi. Belgilangan vaqt ichida yangilash kerak. Mijoz: ${client.first_name} ${client.last_name} (${client.phone})`

    // Queue SMS to client
    await supabase.from("sms_logs").insert({
      recipient_phone: client.phone,
      message_body: messageUz,
      status: "pending",
      provider: Deno.env.get("SMS_PROVIDER") || "devsms",
      idempotency_key: idempotencyKey,
      client_id: client.id,
      attempts: 0,
    })

    // Create admin notifications
    const { data: admins } = await supabase
      .from("profiles")
      .select("id")
      .in("role", ["super_admin", "admin"])
      .eq("is_active", true)

    if (admins) {
      await supabase.from("notifications").insert(
        admins.map(admin => ({
          user_id: admin.id,
          title: "Mijoz fayli eskirmoqda",
          body: adminMessageUz,
          type: "client_expiry",
          related_table: "clients",
          related_id: client.id,
        }))
      )
    }

    // Also notify the assigned user if different from admins
    if (client.assigned_to) {
      const isAdmin = admins?.some(a => a.id === client.assigned_to)
      if (!isAdmin) {
        await supabase.from("notifications").insert({
          user_id: client.assigned_to,
          title: "Mijoz fayli eskirmoqda",
          body: adminMessageUz,
          type: "client_expiry",
          related_table: "clients",
          related_id: client.id,
        })
      }
    }

    notified++
  }

  return { checked: clients.length, notified }
}

async function checkOverdueTasks() {
  const now = new Date()

  // Mark tasks as overdue if deadline passed
  const { error } = await supabase
    .from("tasks")
    .update({ status: "overdue" })
    .lt("deadline", now.toISOString())
    .in("status", ["new", "in_progress"])
    .is("deleted_at", null)

  if (error) console.error("Overdue tasks update error:", error)

  // Notify assigned users about tasks due in next 2 hours
  const in2h = new Date(now.getTime() + 2 * 60 * 60 * 1000)
  const { data: dueSoon } = await supabase
    .from("tasks")
    .select("*")
    .lte("deadline", in2h.toISOString())
    .gte("deadline", now.toISOString())
    .in("status", ["new", "in_progress"])
    .not("assigned_to", "is", null)
    .is("deleted_at", null)

  if (dueSoon) {
    for (const task of dueSoon) {
      const key = `task_due_${task.id}_${now.toISOString().slice(0, 13)}`
      const { data: existing } = await supabase
        .from("sms_logs")
        .select("id")
        .eq("idempotency_key", key)
        .maybeSingle()

      if (existing) continue

      await supabase.from("notifications").insert({
        user_id: task.assigned_to,
        title: "Vazifa muddati yaqinlashdi",
        body: `"${task.title}" vazifasining muddati 2 soatdan keyin tugaydi.`,
        type: "task_due",
        related_table: "tasks",
        related_id: task.id,
      })

      // Record as idempotency placeholder
      await supabase.from("sms_logs").insert({
        recipient_phone: "task_notification",
        message_body: `Task due notification: ${task.id}`,
        status: "sent",
        provider: "internal",
        idempotency_key: key,
        attempts: 1,
      })
    }
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders })
  }

  try {
    const url = new URL(req.url)
    const action = url.searchParams.get("action") || "all"

    const results: Record<string, unknown> = {}

    if (action === "all" || action === "sms") {
      results.sms = await processSmsQueue()
    }

    if (action === "all" || action === "check_clients") {
      results.clients = await checkExpiringClients()
    }

    if (action === "all" || action === "check_tasks") {
      await checkOverdueTasks()
      results.tasks = "checked"
    }

    return new Response(
      JSON.stringify({ success: true, results, timestamp: new Date().toISOString() }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  } catch (err: any) {
    console.error("Scheduler error:", err)
    return new Response(
      JSON.stringify({ success: false, error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  }
})
