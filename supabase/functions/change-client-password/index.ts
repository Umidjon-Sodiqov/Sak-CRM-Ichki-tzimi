import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const salt = crypto.randomUUID().slice(0, 16);
  const saltedPassword = password + salt;
  const hashedData = await crypto.subtle.digest('SHA-256', encoder.encode(saltedPassword));
  const hashedArray = Array.from(new Uint8Array(hashedData));
  const hash = hashedArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hash}`;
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

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  try {
    const body = await req.json();
    const { client_id, password, old_password } = body;

    if (!client_id || !password) {
      return new Response(JSON.stringify({ error: "client_id and password required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Password requirements
    if (password.length < 6) {
      return new Response(JSON.stringify({ error: "Parol kamida 6 ta belgidan iborat bo'lishi kerak" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get client_user
    const { data: clientUser, error: userError } = await supabase
      .from('client_users')
      .select('*')
      .eq('client_id', client_id)
      .eq('active', true)
      .maybeSingle();

    if (userError || !clientUser) {
      return new Response(JSON.stringify({ error: "Foydalanuvchi topilmadi" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // If old_password provided, verify it
    if (old_password) {
      const encoder = new TextEncoder();
      const hashParts = clientUser.password_hash.split(':');
      if (hashParts.length === 2) {
        const [salt, storedHash] = hashParts;
        const saltedPassword = old_password + salt;
        const hashedData = await crypto.subtle.digest('SHA-256', encoder.encode(saltedPassword));
        const hashedArray = Array.from(new Uint8Array(hashedData));
        const computedHash = hashedArray.map(b => b.toString(16).padStart(2, '0')).join('');

        if (computedHash !== storedHash) {
          return new Response(JSON.stringify({ error: "Joriy parol noto'g'ri" }), {
            status: 401,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }
    }

    // Hash new password
    const passwordHash = await hashPassword(password);

    // Update password
    const { error: updateError } = await supabase
      .from('client_users')
      .update({
        password_hash: passwordHash,
        temporary_password: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', clientUser.id);

    if (updateError) {
      console.error('Update error:', updateError);
      return new Response(JSON.stringify({ error: "Parolni yangilab bo'lmadi" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      message: "Parol muvaffaqiyatli o'zgartirildi",
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error('Change password error:', error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
