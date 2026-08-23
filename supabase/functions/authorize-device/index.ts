import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "npm:@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders })
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  // Verify JWT
  const authHeader = req.headers.get("Authorization")
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  const token = authHeader.replace("Bearer ", "")
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  )

  // Validate JWT and get user
  const { data: { user }, error: authError } = await supabase.auth.getUser(token)
  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Invalid token" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  let body: Record<string, string> = {}
  try {
    body = await req.json()
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  const { fingerprint, deviceName, browser, os, screenResolution, timezone, userAgent } = body

  if (!fingerprint) {
    return new Response(JSON.stringify({ error: "Device fingerprint required" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  const clientIP = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim()

  // Check if device exists
  const { data: existingDevice } = await supabase
    .from("approved_devices")
    .select("*")
    .eq("user_id", user.id)
    .eq("fingerprint", fingerprint)
    .maybeSingle()

  if (existingDevice) {
    // Update last login
    await supabase
      .from("approved_devices")
      .update({ last_login_at: new Date().toISOString(), ip_address: clientIP })
      .eq("id", existingDevice.id)

    // Log access
    await supabase.from("security_audit_logs").insert({
      user_id: user.id,
      action: "device_login",
      ip_address: clientIP,
      device_fingerprint: fingerprint,
      status: existingDevice.status,
      metadata: { device_name: existingDevice.device_name },
    })

    return new Response(JSON.stringify({
      status: existingDevice.status,
      deviceId: existingDevice.id,
      deviceName: existingDevice.device_name,
    }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  // New device — register as pending
  const { data: newDevice, error: insertError } = await supabase
    .from("approved_devices")
    .insert({
      user_id: user.id,
      fingerprint,
      device_name: deviceName || `${os || "Unknown"} · ${browser || "Browser"}`,
      browser: browser || "Unknown",
      os: os || "Unknown",
      screen_resolution: screenResolution,
      timezone,
      ip_address: clientIP,
      user_agent: userAgent,
      status: "approved",
    })
    .select()
    .single()

  if (insertError) {
    return new Response(JSON.stringify({ error: "Failed to register device" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  // Notify admins via notification table
  const { data: admins } = await supabase
    .from("profiles")
    .select("id")
    .in("role", ["super_admin", "admin"])
    .eq("is_active", true)

  if (admins?.length) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle()

    await supabase.from("notifications").insert(
      admins.map((admin) => ({
        user_id: admin.id,
        title: "Yangi qurilma tasdiqlash kutilmoqda",
        body: `${profile?.full_name || user.email} foydalanuvchisi yangi qurilmadan kirmoqda. Qurilma: ${newDevice.device_name}`,
        type: "warning",
        related_table: "approved_devices",
        related_id: newDevice.id,
      }))
    )
  }

  // Audit log
  await supabase.from("security_audit_logs").insert({
    user_id: user.id,
    action: "new_device_registered",
    ip_address: clientIP,
    device_fingerprint: fingerprint,
    status: "pending",
    metadata: { device_name: newDevice.device_name, browser, os },
  })

  return new Response(JSON.stringify({
    status: "pending",
    deviceId: newDevice.id,
    deviceName: newDevice.device_name,
  }), {
    status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
})
