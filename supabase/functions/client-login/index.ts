import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

// Simple hash comparison (bcrypt would be better but requires deno-compatible lib)
async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const passwordData = encoder.encode(password);
  const hashParts = hash.split(':');

  if (hashParts.length !== 2) {
    // Legacy simple hash comparison
    const passwordHash = await hashPassword(password);
    return passwordHash === hash;
  }

  const [salt, storedHash] = hashParts;
  const saltedPassword = password + salt;
  const hashedData = await crypto.subtle.digest('SHA-256', encoder.encode(saltedPassword));
  const hashedArray = Array.from(new Uint8Array(hashedData));
  const computedHash = hashedArray.map(b => b.toString(16).padStart(2, '0')).join('');

  return computedHash === storedHash;
}

async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const salt = crypto.randomUUID().slice(0, 16);
  const saltedPassword = password + salt;
  const hashedData = await crypto.subtle.digest('SHA-256', encoder.encode(saltedPassword));
  const hashedArray = Array.from(new Uint8Array(hashedData));
  const hash = hashedArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hash}`;
}

function generateToken(): string {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  return Array.from(randomBytes).map(b => b.toString(16).padStart(2, '0')).join('');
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
    const { identifier, password } = body;

    if (!identifier || !password) {
      return new Response(JSON.stringify({ error: "Identifier and password required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Normalize phone number (remove spaces, dashes, parentheses)
    const normalizePhone = (phone: string) => {
      return phone.replace(/[\s\-\(\)]/g, '');
    };

    // Find client by phone or passport/PINFL
    const normalizedIdentifier = normalizePhone(identifier);

    // Try to find client first
    const { data: clients, error: clientError } = await supabase
      .from('clients')
      .select('id, first_name, last_name, phone, passport_number, pinfl, status')
      .or(`phone.ilike.%${normalizedIdentifier}%,passport_number.ilike.%${identifier}%,pinfl.ilike.%${identifier}`)
      .is('deleted_at', null)
      .limit(1);

    if (clientError || !clients || clients.length === 0) {
      return new Response(JSON.stringify({ error: "Client not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const client = clients[0];

    // Find client_user
    const { data: clientUser, error: userError } = await supabase
      .from('client_users')
      .select('*')
      .eq('client_id', client.id)
      .eq('active', true)
      .maybeSingle();

    if (userError || !clientUser) {
      return new Response(JSON.stringify({ error: "Account not activated. Please contact support." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify password
    const validPassword = await verifyPassword(password, clientUser.password_hash);

    if (!validPassword) {
      return new Response(JSON.stringify({ error: "Invalid password" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Generate session token
    const token = generateToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    // Store session
    await supabase.from('client_sessions').insert({
      client_user_id: clientUser.id,
      ip_address: req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || null,
      user_agent: req.headers.get('user-agent') || null,
    });

    // Update last login
    await supabase
      .from('client_users')
      .update({ last_login: new Date().toISOString() })
      .eq('id', clientUser.id);

    // Return session info
    return new Response(JSON.stringify({
      success: true,
      token: token,
      client_id: client.id,
      client_name: `${client.first_name} ${client.last_name}`,
      phone: client.phone,
      temporary_password: clientUser.temporary_password,
      expires_at: expiresAt.toISOString(),
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error('Login error:', error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
