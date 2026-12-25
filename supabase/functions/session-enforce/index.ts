import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin = createClient(supabaseUrl, serviceKey)

    const token = authHeader.replace('Bearer ', '')
    const {
      data: { user },
      error: userErr,
    } = await admin.auth.getUser(token)
    if (userErr || !user) {
      return Response.json({ error: 'Invalid session' }, { status: 401, headers: corsHeaders })
    }

    const body = await req.json()
    const tokenHash = String(body?.token_hash ?? '')
    const deviceLabel = String(body?.device_label ?? 'Unknown Device').slice(0, 120)

    if (tokenHash.length < 32) {
      return Response.json({ error: 'Invalid token hash' }, { status: 400, headers: corsHeaders })
    }

    // Revoke all previous active DB sessions for this user
    await admin
      .from('user_sessions')
      .update({
        is_active: false,
        revoked_at: new Date().toISOString(),
        revoked_reason: 'new_device_login',
      })
      .eq('user_id', user.id)
      .eq('is_active', true)
      .neq('session_token_hash', tokenHash)

    await admin.from('user_sessions').upsert(
      {
        user_id: user.id,
        session_token_hash: tokenHash,
        device_label: deviceLabel,
        is_active: true,
        last_seen_at: new Date().toISOString(),
        revoked_at: null,
        revoked_reason: null,
      },
      { onConflict: 'session_token_hash' },
    )

    // Best-effort global signout of other refresh tokens via GoTrue Admin API
    // Uses the current JWT so the calling device remains signed in.
    try {
      await fetch(`${supabaseUrl}/auth/v1/logout?scope=others`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          apikey: serviceKey,
        },
      })
    } catch {
      // Non-fatal: DB session guard + Realtime already enforces single device
    }

    return Response.json({ ok: true }, { headers: corsHeaders })
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Server error' },
      { status: 500, headers: corsHeaders },
    )
  }
})
