import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const GRIZZLY_BASE = 'https://api.grizzlysms.com/stubs/handler_api.php'
const SMSPINVERIFY_BASE = 'https://api.smspinverify.com/json'

async function grizzlyGetNumber(apiKey: string, serviceCode: string, countryCode: string) {
  const apiUrl = new URL(GRIZZLY_BASE)
  apiUrl.searchParams.set('api_key', apiKey)
  apiUrl.searchParams.set('action', 'getNumber')
  apiUrl.searchParams.set('service', serviceCode)
  apiUrl.searchParams.set('country', countryCode)
  const text = (await (await fetch(apiUrl.toString())).text()).trim()
  if (!text.startsWith('ACCESS_NUMBER:')) {
    return { ok: false as const, error: text }
  }
  const [, activationId, phoneNumber] = text.split(':')
  return { ok: true as const, activationId, phoneNumber }
}

async function smsPinVerifyGetNumber(apiKey: string, appName: string, countryName: string) {
  const apiUrl = new URL(`${SMSPINVERIFY_BASE}/get_number.php`)
  apiUrl.searchParams.set('customer', apiKey)
  apiUrl.searchParams.set('app', appName)
  apiUrl.searchParams.set('country', countryName)
  apiUrl.searchParams.set('shownid', '1')
  const json = await (await fetch(apiUrl.toString())).json().catch(() => null)
  if (!json || json.success === false) {
    return { ok: false as const, error: json?.error || 'SMSPinVerify unavailable' }
  }
  const raw = String(json.number ?? json.data?.number ?? '')
  const [phoneNumber, activationId] = raw.includes('|') ? raw.split('|') : [raw, raw]
  if (!phoneNumber) return { ok: false as const, error: 'NO_NUMBERS' }
  return { ok: true as const, activationId, phoneNumber }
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
    const grizzlyKey = Deno.env.get('GRIZZLYSMS_API_KEY')
    const smsPinKey = Deno.env.get('SMSPINVERIFY_API_KEY')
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
    const action = String(body?.action ?? '')

    if (action === 'buy') {
      const serviceId = String(body?.service_id ?? '')
      const idempotencyKey = String(body?.idempotency_key ?? crypto.randomUUID())

      const { data: svc, error: svcErr } = await admin
        .from('virtual_number_services')
        .select('*')
        .eq('id', serviceId)
        .eq('is_active', true)
        .maybeSingle()
      if (svcErr || !svc) {
        return Response.json({ error: 'Service not available' }, { status: 404, headers: corsHeaders })
      }

      const useSmsPin = svc.provider === 'smspinverify'
      if (useSmsPin && !smsPinKey) {
        return Response.json(
          { error: 'SMSPINVERIFY_API_KEY is not configured in Supabase secrets.' },
          { status: 503, headers: corsHeaders },
        )
      }
      if (!useSmsPin && !grizzlyKey) {
        return Response.json(
          { error: 'GRIZZLYSMS_API_KEY is not configured in Supabase secrets.' },
          { status: 503, headers: corsHeaders },
        )
      }

      // 1) Atomically HOLD wallet balance first
      const { data: vnOrderId, error: holdErr } = await admin.rpc('hold_wallet_for_number', {
        p_user_id: user.id,
        p_service_id: serviceId,
        p_idempotency_key: idempotencyKey,
      })
      if (holdErr || !vnOrderId) {
        return Response.json(
          { error: holdErr?.message || 'Insufficient wallet balance' },
          { status: 400, headers: corsHeaders },
        )
      }

      // 2) Provision live number from configured provider
      const result = useSmsPin
        ? await smsPinVerifyGetNumber(smsPinKey!, svc.service_name, svc.country_name)
        : await grizzlyGetNumber(grizzlyKey!, svc.service_code, svc.country_code)

      if (!result.ok) {
        await admin.rpc('refund_number_hold', {
          p_vn_order_id: vnOrderId,
          p_otp_status: 'failed',
          p_reason: `Provider unavailable (${result.error}). Full hold refunded.`,
        })
        return Response.json(
          { error: `No number available (${result.error}). Wallet hold refunded.` },
          { status: 409, headers: corsHeaders },
        )
      }

      const { data: updatedOrder } = await admin
        .from('virtual_number_orders')
        .update({
          provider_activation_id: result.activationId,
          phone_number: result.phoneNumber,
        })
        .eq('id', vnOrderId)
        .select('*')
        .single()

      return Response.json({ order: updatedOrder }, { headers: corsHeaders })
    }

    if (action === 'status' || action === 'cancel') {
      const vnOrderId = String(body?.vn_order_id ?? '')
      const { data: ord } = await admin
        .from('virtual_number_orders')
        .select('*')
        .eq('id', vnOrderId)
        .eq('user_id', user.id)
        .maybeSingle()

      if (!ord) {
        return Response.json({ error: 'Order not found' }, { status: 404, headers: corsHeaders })
      }
      if (ord.otp_status !== 'waiting') {
        return Response.json({ order: ord }, { headers: corsHeaders })
      }

      const isExpired = new Date(ord.expires_at).getTime() <= Date.now()
      if (action === 'cancel' || isExpired) {
        if (ord.provider !== 'smspinverify' && grizzlyKey && ord.provider_activation_id) {
          const cancelUrl = new URL(GRIZZLY_BASE)
          cancelUrl.searchParams.set('api_key', grizzlyKey)
          cancelUrl.searchParams.set('action', 'setStatus')
          cancelUrl.searchParams.set('id', ord.provider_activation_id)
          cancelUrl.searchParams.set('status', '8')
          await fetch(cancelUrl.toString()).catch(() => {})
        }
        await admin.rpc('refund_number_hold', {
          p_vn_order_id: ord.id,
          p_otp_status: isExpired ? 'expired' : 'cancelled',
          p_reason: isExpired
            ? 'OTP timeout expired — full hold auto-refunded'
            : 'Cancelled by customer — full hold refunded',
        })
        const { data: refunded } = await admin
          .from('virtual_number_orders')
          .select('*')
          .eq('id', ord.id)
          .single()
        return Response.json({ order: refunded }, { headers: corsHeaders })
      }

      if (ord.provider === 'grizzlysms' && grizzlyKey && ord.provider_activation_id) {
        const statusUrl = new URL(GRIZZLY_BASE)
        statusUrl.searchParams.set('api_key', grizzlyKey)
        statusUrl.searchParams.set('action', 'getStatus')
        statusUrl.searchParams.set('id', ord.provider_activation_id)
        const text = (await (await fetch(statusUrl.toString())).text()).trim()

        if (text.startsWith('STATUS_OK:')) {
          const otpCode = text.slice('STATUS_OK:'.length).trim()
          await admin.rpc('capture_number_charge', {
            p_vn_order_id: ord.id,
            p_otp_code: otpCode,
          })
          const doneUrl = new URL(GRIZZLY_BASE)
          doneUrl.searchParams.set('api_key', grizzlyKey)
          doneUrl.searchParams.set('action', 'setStatus')
          doneUrl.searchParams.set('id', ord.provider_activation_id)
          doneUrl.searchParams.set('status', '6')
          await fetch(doneUrl.toString()).catch(() => {})
        } else if (text === 'STATUS_CANCEL') {
          await admin.rpc('refund_number_hold', {
            p_vn_order_id: ord.id,
            p_otp_status: 'cancelled',
            p_reason: 'Cancelled by provider — full hold auto-refunded',
          })
        }
      }

      const { data: latest } = await admin
        .from('virtual_number_orders')
        .select('*')
        .eq('id', ord.id)
        .single()
      return Response.json({ order: latest }, { headers: corsHeaders })
    }

    return Response.json({ error: 'Invalid action' }, { status: 400, headers: corsHeaders })
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Virtual number error' },
      { status: 500, headers: corsHeaders },
    )
  }
})
