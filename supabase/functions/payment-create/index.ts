import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

async function createBkashPayment(opts: {
  baseUrl: string
  appKey: string
  appSecret: string
  username: string
  password: string
  amount: number
  invoiceId: string
  callbackUrl: string
}): Promise<{ paymentID: string; bkashURL: string }> {
  const tokenRes = await fetch(`${opts.baseUrl}/tokenized/checkout/token/grant`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      username: opts.username,
      password: opts.password,
    },
    body: JSON.stringify({ app_key: opts.appKey, app_secret: opts.appSecret }),
  })
  const tokenJson = await tokenRes.json()
  if (!tokenRes.ok || !tokenJson.id_token) {
    throw new Error(tokenJson.statusMessage || 'bKash token grant failed')
  }

  const createRes = await fetch(`${opts.baseUrl}/tokenized/checkout/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: tokenJson.id_token,
      'X-APP-Key': opts.appKey,
    },
    body: JSON.stringify({
      mode: '0011',
      payerReference: opts.invoiceId,
      callbackURL: opts.callbackUrl,
      amount: opts.amount.toFixed(2),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: opts.invoiceId,
    }),
  })
  const createJson = await createRes.json()
  if (!createRes.ok || !createJson.bkashURL || !createJson.paymentID) {
    throw new Error(createJson.statusMessage || 'bKash payment creation failed')
  }
  return { paymentID: createJson.paymentID, bkashURL: createJson.bkashURL }
}

async function createUddoktaPayCheckout(opts: {
  baseUrl: string
  apiKey: string
  amount: number
  invoiceId: string
  fullName: string
  email: string
  returnUrl: string
  webhookUrl: string
}): Promise<{ paymentUrl: string }> {
  const res = await fetch(`${opts.baseUrl}/api/checkout-v2`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'RT-UDDOKTAPAY-API-KEY': opts.apiKey,
    },
    body: JSON.stringify({
      full_name: opts.fullName,
      email: opts.email,
      amount: opts.amount.toFixed(2),
      metadata: { invoice_id: opts.invoiceId },
      redirect_url: opts.returnUrl,
      cancel_url: opts.returnUrl,
      webhook_url: opts.webhookUrl,
    }),
  })
  const json = await res.json()
  if (!res.ok || !json.status || !json.payment_url) {
    throw new Error(json.message || 'UddoktaPay checkout creation failed')
  }
  return { paymentUrl: json.payment_url }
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
    const returnUrl = String(body?.return_url ?? `${supabaseUrl}`)
    const orderPayload = body?.order_payload ?? null

    const { data: method } = await admin
      .from('payment_methods')
      .select('*')
      .eq('code', methodCode)
      .eq('mode', 'auto')
      .eq('is_enabled', true)
      .maybeSingle()

    if (!method) {
      return Response.json(
        { error: 'Selected payment method is not enabled.' },
        { status: 400, headers: corsHeaders },
      )
    }

    if (
      Number.isNaN(amount) ||
      amount < Number(method.min_amount) ||
      amount > Number(method.max_amount ?? 100000)
    ) {
      return Response.json(
        { error: `Amount must be between ${method.min_amount} and ${method.max_amount ?? 100000} BDT.` },
        { status: 400, headers: corsHeaders },
      )
    }

    const invoiceId = `WNS-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`
    const webhookBase = `${supabaseUrl}/functions/v1/payment-webhook`

    if (method.gateway_provider === 'bkash_merchant') {
      const appKey = Deno.env.get('BKASH_APP_KEY')
      const appSecret = Deno.env.get('BKASH_APP_SECRET')
      const username = Deno.env.get('BKASH_USERNAME')
      const password = Deno.env.get('BKASH_PASSWORD')
      const baseUrl =
        Deno.env.get('BKASH_BASE_URL') ||
        'https://tokenized.sandbox.bka.sh/v1.2.0-beta'

      if (!appKey || !appSecret || !username || !password) {
        return Response.json(
          {
            error:
              'Missing bKash merchant secrets (BKASH_APP_KEY, BKASH_APP_SECRET, BKASH_USERNAME, BKASH_PASSWORD).',
          },
          { status: 503, headers: corsHeaders },
        )
      }

      const callbackUrl = `${webhookBase}?provider=bkash&invoice_id=${encodeURIComponent(invoiceId)}&return_url=${encodeURIComponent(returnUrl)}`
      const { paymentID, bkashURL } = await createBkashPayment({
        baseUrl,
        appKey,
        appSecret,
        username,
        password,
        amount,
        invoiceId,
        callbackUrl,
      })

      await admin.from('payment_transactions').insert({
        user_id: user.id,
        method_code: method.code,
        provider: 'bkash_merchant',
        invoice_id: invoiceId,
        amount,
        currency: 'BDT',
        status: 'pending',
        order_payload: orderPayload,
        provider_payload: { paymentID },
      })

      return Response.json(
        { invoice_id: invoiceId, redirect_url: bkashURL },
        { headers: corsHeaders },
      )
    }

    if (method.gateway_provider === 'uddoktapay') {
      const apiKey = Deno.env.get('UDDOKTAPAY_API_KEY')
      const baseUrl = (Deno.env.get('UDDOKTAPAY_BASE_URL') || '').replace(/\/$/, '')
      if (!apiKey || !baseUrl) {
        return Response.json(
          {
            error:
              'Missing UddoktaPay secrets (UDDOKTAPAY_API_KEY, UDDOKTAPAY_BASE_URL).',
          },
          { status: 503, headers: corsHeaders },
        )
      }

      const { data: profile } = await admin
        .from('profiles')
        .select('full_name, email')
        .eq('id', user.id)
        .maybeSingle()

      const { paymentUrl } = await createUddoktaPayCheckout({
        baseUrl,
        apiKey,
        amount,
        invoiceId,
        fullName: profile?.full_name || 'Customer',
        email: profile?.email || user.email || 'customer@whynotshop.local',
        returnUrl,
        webhookUrl: `${webhookBase}?provider=uddoktapay`,
      })

      await admin.from('payment_transactions').insert({
        user_id: user.id,
        method_code: method.code,
        provider: 'uddoktapay',
        invoice_id: invoiceId,
        amount,
        currency: 'BDT',
        status: 'pending',
        order_payload: orderPayload,
      })

      return Response.json(
        { invoice_id: invoiceId, redirect_url: paymentUrl },
        { headers: corsHeaders },
      )
    }

    if (method.gateway_provider === 'nagad_merchant') {
      const merchantId = Deno.env.get('NAGAD_MERCHANT_ID')
      const privateKey = Deno.env.get('NAGAD_PRIVATE_KEY')
      if (!merchantId || !privateKey) {
        return Response.json(
          {
            error:
              'Missing Nagad merchant secrets (NAGAD_MERCHANT_ID, NAGAD_PRIVATE_KEY).',
          },
          { status: 503, headers: corsHeaders },
        )
      }
      return Response.json(
        {
          error:
            'Nagad RSA signing requires Nagad Merchant Sandbox credentials & public key verification.',
        },
        { status: 501, headers: corsHeaders },
      )
    }

    return Response.json(
      { error: `Unsupported provider: ${method.gateway_provider}` },
      { status: 400, headers: corsHeaders },
    )
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Payment initiation error' },
      { status: 500, headers: corsHeaders },
    )
  }
})
