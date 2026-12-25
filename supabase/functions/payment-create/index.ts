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
    const methodCode = String(body?.method_code ?? '')
    const amount = Number(body?.amount ?? 0)

    const { data: method } = await admin
      .from('payment_methods')
      .select('*')
      .eq('code', methodCode)
      .eq('mode', 'auto')
      .eq('is_enabled', true)
      .maybeSingle()

    if (!method) {
      return Response.json(
        { error: 'Selected automatic payment method is not enabled.' },
        { status: 400, headers: corsHeaders },
      )
    }

    if (Number.isNaN(amount) || amount < Number(method.min_amount)) {
      return Response.json(
        { error: `Minimum amount is ${method.min_amount} BDT.` },
        { status: 400, headers: corsHeaders },
      )
    }

    const invoiceId = `WNS-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`

    // Check merchant secrets before calling external gateway
    const isBkash = method.gateway_provider === 'bkash_merchant'
    const isNagad = method.gateway_provider === 'nagad_merchant'
    const bkashReady = Boolean(Deno.env.get('BKASH_APP_KEY') && Deno.env.get('BKASH_APP_SECRET'))
    const nagadReady = Boolean(Deno.env.get('NAGAD_MERCHANT_ID') && Deno.env.get('NAGAD_PRIVATE_KEY'))

    if ((isBkash && !bkashReady) || (isNagad && !nagadReady)) {
      return Response.json(
        {
          error: `${method.display_name} merchant credentials are not configured yet. Please use manual verification or add credentials in Supabase secrets.`,
        },
        { status: 503, headers: corsHeaders },
      )
    }

    await admin.from('payment_transactions').insert({
      user_id: user.id,
      method_code: method.code,
      provider: method.gateway_provider || method.code,
      invoice_id: invoiceId,
      amount,
      currency: 'BDT',
      status: 'initiated',
    })

    // Ready for merchant API checkout URL creation (bKash Tokenized Checkout / Nagad Checkout)
    return Response.json(
      {
        invoice_id: invoiceId,
        message: 'Payment invoice initiated. Complete verification via webhook callback.',
      },
      { headers: corsHeaders },
    )
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Payment initiation error' },
      { status: 500, headers: corsHeaders },
    )
  }
})
