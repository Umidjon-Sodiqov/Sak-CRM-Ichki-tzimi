import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

// Normalize phone to format: 998901234567 (12 digits with country code)
function normalizePhone(phone: string): string {
  let cleanPhone = phone.replace(/[\s\-\(\)\+]/g, "");

  // Add 998 prefix if missing (assuming Uzbekistan numbers)
  if (cleanPhone.length === 9) {
    cleanPhone = "998" + cleanPhone;
  } else if (cleanPhone.length === 10 && cleanPhone.startsWith("9")) {
    // Handle case like 9012345678 -> 998901234567
    cleanPhone = "998" + cleanPhone.substring(1);
  }

  return cleanPhone;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    let { phone, message } = body;

    if (!phone || !message) {
      return new Response(JSON.stringify({ error: "Telefon va xabar talab qilinadi" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const devsmsToken = Deno.env.get("DEVSMS_TOKEN");
    const eskizToken = Deno.env.get("ESKIZ_TOKEN");
    const smsProvider = Deno.env.get("SMS_PROVIDER") || "devsms";

    // Normalize phone number
    const cleanPhone = normalizePhone(phone);

    // Validate Uzbek phone format (12 digits starting with 998)
    if (!/^998\d{9}$/.test(cleanPhone)) {
      return new Response(JSON.stringify({
        error: `Telefon raqam noto'g'ri formatda. Kutilgan: 998901234567, keldi: ${cleanPhone}`
      }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // DevSMS Provider
    if (smsProvider === "devsms" && devsmsToken) {
      const res = await fetch("https://devsms.uz/api/send_sms.php", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${devsmsToken}`,
        },
        body: JSON.stringify({
          phone: cleanPhone,
          message: message,
        }),
      });

      const data = await res.json();
      console.log("DevSMS response:", JSON.stringify(data));

      // Check for success - DevSMS returns different response formats
      if (res.ok && (data.success || data.status === "success" || data.id || data.message_id)) {
        return new Response(JSON.stringify({
          success: true,
          message: "SMS muvaffaqiyatli yuborildi!",
          provider: "devsms",
          phone: cleanPhone,
          status: data.status || "sent",
          id: data.id || data.message_id || null,
        }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } else {
        return new Response(JSON.stringify({
          error: data.error || data.message || "SMS yuborishda xatolik",
          details: data,
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Eskiz Provider (fallback)
    if (smsProvider === "eskiz" && eskizToken) {
      const res = await fetch("https://notify.eskiz.uz/api/message/sms/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${eskizToken}`,
        },
        body: JSON.stringify({
          mobile_phone: cleanPhone,
          message: message,
          from: "4546",
        }),
      });

      const data = await res.json();

      if (res.ok && (data.status === "waiting" || data.status === "accepted" || data.id)) {
        return new Response(JSON.stringify({
          success: true,
          message: "SMS muvaffaqiyatli yuborildi!",
          provider: "eskiz",
          phone: cleanPhone,
          status: data.status || "sent",
          id: data.id || null,
        }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } else {
        return new Response(JSON.stringify({
          error: data.message || "SMS yuborishda xatolik",
          details: data,
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Mock mode - just log
    console.log(`[TEST SMS MOCK] To: ${cleanPhone} | Message: ${message}`);

    return new Response(JSON.stringify({
      success: true,
      message: "Test rejimida SMS yuborildi (Mock mode)",
      provider: "mock",
      phone: cleanPhone,
      note: smsProvider === "devsms"
        ? "DEVSMS_TOKEN sozlanmagan. Supabase Edge Functions -> Secrets bo'limidan qo'shing."
        : smsProvider === "eskiz"
        ? "ESKIZ_TOKEN sozlanmagan. Supabase Edge Functions -> Secrets bo'limidan qo'shing."
        : "SMS_PROVIDER 'devsms' yoki 'eskiz' ga sozlang.",
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Test SMS error:", error);
    return new Response(JSON.stringify({ error: error.message || "Server xatosi" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
