import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

async function executeBkashPayment(paymentID: string) {
  const appKey = Deno.env.get('BKASH_APP_KEY')!
  const appSecret = Deno.env.get('BKASH_APP_SECRET')!
  const username = Deno.env.get('BKASH_USERNAME')!
  const password = Deno.env.get('BKASH_PASSWORD')!
  const baseUrl =
    Deno.env.get('BKASH_BASE_URL') ||
    'https://tokenized.sandbox.bka.sh/v1.2.0-beta'

  const tokenRes = await fetch(`${baseUrl}/tokenized/checkout/token/grant`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      username,
      password,
    },
    body: JSON.stringify({ app_key: appKey, app_secret: appSecret }),
  })
  const tokenJson = await tokenRes.json()
  if (!tokenRes.ok || !tokenJson.id_token) {
    throw new Error(tokenJson.statusMessage || 'bKash token grant failed')
  }

  const execRes = await fetch(`${baseUrl}/tokenized/checkout/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: tokenJson.id_token,
      'X-APP-Key': appKey,
    },
    body: JSON.stringify({ paymentID }),
  })
  return await execRes.json()
}

Deno.serve(async (req) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const admin = createClient(supabaseUrl, serviceKey)
  const url = new URL(req.url)
  const provider = url.searchParams.get('provider')

  // 1) bKash Tokenized Checkout browser callback (GET) -> verify server-side via execute API
  if (req.method === 'GET' && provider === 'bkash') {
    const paymentID = url.searchParams.get('paymentID') || ''
    const status = url.searchParams.get('status') || ''
    const invoiceId = url.searchParams.get('invoice_id') || ''
    const returnUrl = url.searchParams.get('return_url') || '/add-balance'

    if (status === 'success' && paymentID && invoiceId) {
      try {
        const execJson = await executeBkashPayment(paymentID)
        if (execJson.transactionStatus === 'Completed') {
          await admin.rpc('confirm_gateway_payment', {
            p_invoice_id: invoiceId,
            p_transaction_ref: String(execJson.trxID || ''),
            p_amount: Number(execJson.amount || 0),
            p_payload: execJson,
          })
        } else {
          await admin
            .from('payment_transactions')
            .update({
              status: 'needs_review',
              review_reason: `bKash execute status: ${execJson.transactionStatus || execJson.statusMessage || 'unknown'}`,
              provider_payload: execJson,
            })
            .eq('invoice_id', invoiceId)
        }
      } catch (err) {
        await admin
          .from('payment_transactions')
          .update({
            status: 'needs_review',
            review_reason: err instanceof Error ? err.message : 'bKash execute error',
          })
          .eq('invoice_id', invoiceId)
      }
    } else if (invoiceId) {
      await admin
        .from('payment_transactions')
        .update({ status: status === 'cancel' ? 'cancelled' : 'failed' })
        .eq('invoice_id', invoiceId)
        .in('status', ['initiated', 'pending'])
    }

    const redirectTarget = new URL(returnUrl, req.url)
    redirectTarget.searchParams.set('payment', status || 'done')
    return Response.redirect(redirectTarget.toString(), 302)
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 })
  }

  try {
    // 2) UddoktaPay IPN webhook (server-side verify-payment call)
    if (provider === 'uddoktapay') {
      const apiKey = Deno.env.get('UDDOKTAPAY_API_KEY')
      const baseUrl = (Deno.env.get('UDDOKTAPAY_BASE_URL') || '').replace(/\/$/, '')
      if (!apiKey || !baseUrl || req.headers.get('rt-uddoktapay-api-key') !== apiKey) {
        return Response.json({ error: 'Invalid UddoktaPay signature' }, { status: 401 })
      }
      const body = await req.json()
      const gatewayInvoiceId = String(body?.invoice_id ?? '')
      const verifyRes = await fetch(`${baseUrl}/api/verify-payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'RT-UDDOKTAPAY-API-KEY': apiKey,
        },
        body: JSON.stringify({ invoice_id: gatewayInvoiceId }),
      })
      const verified = await verifyRes.json()
      const ourInvoiceId = String(verified?.metadata?.invoice_id ?? '')
      if (verified?.status !== 'COMPLETED' || !ourInvoiceId) {
        return Response.json({ ok: false, status: verified?.status }, { status: 200 })
      }

      const { data, error } = await admin.rpc('confirm_gateway_payment', {
        p_invoice_id: ourInvoiceId,
        p_transaction_ref: String(verified.transaction_id || ''),
        p_amount: Number(verified.amount || 0),
        p_payload: verified,
      })
      if (error) return Response.json({ error: error.message }, { status: 409 })
      return Response.json({ ok: true, result: data })
    }

    // 3) Signed Webhook (Generic Gateway OR Personal bKash/Nagad SMS Forwarder)
    const webhookSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET')
    if (!webhookSecret || req.headers.get('x-webhook-secret') !== webhookSecret) {
      return Response.json({ error: 'Invalid webhook signature' }, { status: 401 })
    }

    const payload = await req.json()

    // 3a) Personal bKash / Nagad SMS Forwarder auto-match
    if (payload?.source === 'sms') {
      const { data, error } = await admin.rpc('auto_match_sms_deposit', {
        p_method: String(payload?.method ?? ''),
        p_transaction_ref: String(payload?.transaction_ref ?? ''),
        p_amount: Number(payload?.amount ?? 0),
        p_sender_number: payload?.sender_number ? String(payload.sender_number) : null,
        p_raw_sms: payload?.raw_sms ? String(payload.raw_sms).slice(0, 500) : null,
      })
      if (error) return Response.json({ error: error.message }, { status: 409 })
      return Response.json({ ok: true, result: data })
    }

    // 3b) Generic verified gateway webhook
    const invoiceId = String(payload?.invoice_id ?? '').trim()
    const trxId = String(payload?.transaction_ref ?? '').trim()
    const paidAmount = Number(payload?.amount ?? 0)
    const status = String(payload?.status ?? '').toLowerCase()

    if (!invoiceId || status !== 'completed') {
      return Response.json({ error: 'Payment not completed or missing invoice' }, { status: 400 })
    }

    const { data, error } = await admin.rpc('confirm_gateway_payment', {
      p_invoice_id: invoiceId,
      p_transaction_ref: trxId,
      p_amount: paidAmount,
      p_payload: payload,
    })

    if (error) {
      return Response.json({ error: error.message }, { status: 409 })
    }

    return Response.json({ ok: true, result: data })
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Webhook error' },
      { status: 500 },
    )
  }
})
