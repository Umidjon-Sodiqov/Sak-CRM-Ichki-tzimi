import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "npm:@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
}

const MAX_ATTEMPTS = 5
const WINDOW_MINUTES = 60

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders })
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  )

  // Get client IP
  const forwardedFor = req.headers.get("x-forwarded-for")
  const clientIP = forwardedFor ? forwardedFor.split(",")[0].trim() : "unknown"
  const userAgent = req.headers.get("user-agent") || "unknown"

  let body: { key?: string } = {}
  try {
    body = await req.json()
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  const { key } = body

  if (!key) {
    return new Response(JSON.stringify({ error: "Access key is required" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  // --- Rate limiting check ---
  const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString()
  const { data: recentAttempts } = await supabase
    .from("access_key_attempts")
    .select("id, success")
    .eq("ip_address", clientIP)
    .eq("success", false)
    .gte("attempted_at", windowStart)

  const failedCount = recentAttempts?.length ?? 0

  if (failedCount >= MAX_ATTEMPTS) {
    // Log the blocked attempt
    await supabase.from("security_audit_logs").insert({
      action: "access_key_blocked",
      ip_address: clientIP,
      status: "blocked",
      metadata: { failed_attempts: failedCount, window_minutes: WINDOW_MINUTES },
    })

    return new Response(JSON.stringify({
      error: "Too many failed attempts. Try again in 1 hour.",
      blocked: true,
      remainingMinutes: WINDOW_MINUTES,
    }), {
      status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  // --- Validate key ---
  const companyKey = Deno.env.get("COMPANY_ACCESS_KEY") || "SAK-PRIME-2024"
  const isValid = key.trim() === companyKey.trim()

  // Log attempt
  await supabase.from("access_key_attempts").insert({
    ip_address: clientIP,
    success: isValid,
    user_agent: userAgent,
  })

  // Security audit log
  await supabase.from("security_audit_logs").insert({
    action: isValid ? "access_key_success" : "access_key_failed",
    ip_address: clientIP,
    status: isValid ? "success" : "failed",
    metadata: { user_agent: userAgent },
  })

  if (!isValid) {
    const remaining = MAX_ATTEMPTS - failedCount - 1
    return new Response(JSON.stringify({
      error: "Invalid access key.",
      remainingAttempts: Math.max(0, remaining),
    }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }

  // Return success with expiry (24 hours)
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000
  return new Response(JSON.stringify({
    success: true,
    expiresAt,
    message: "Access granted",
  }), {
    status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
})
