import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 })
  }

  try {
    const webhookSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET')
    if (!webhookSecret || req.headers.get('x-webhook-secret') !== webhookSecret) {
      return Response.json({ error: 'Invalid webhook signature' }, { status: 401 })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin = createClient(supabaseUrl, serviceKey)

    const payload = await req.json()
    const invoiceId = String(payload?.invoice_id ?? '').trim()
    const trxId = String(payload?.transaction_ref ?? '').trim()
    const paidAmount = Number(payload?.amount ?? 0)
    const status = String(payload?.status ?? '').toLowerCase()

    if (!invoiceId || !trxId || status !== 'completed') {
      return Response.json({ error: 'Payment not completed or missing reference' }, { status: 400 })
    }

    const { data: credited, error } = await admin.rpc('confirm_gateway_payment', {
      p_invoice_id: invoiceId,
      p_transaction_ref: trxId,
      p_amount: paidAmount,
      p_payload: payload,
    })

    if (error) {
      return Response.json({ error: error.message }, { status: 409 })
    }

    return Response.json({ ok: true, credited })
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Webhook error' },
      { status: 500 },
    )
  }
})
