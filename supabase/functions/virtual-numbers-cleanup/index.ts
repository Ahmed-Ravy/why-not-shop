import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const GRIZZLY_BASE = 'https://api.grizzlysms.com/stubs/handler_api.php'

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET')
  if (cronSecret && req.headers.get('x-cron-secret') !== cronSecret) {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const grizzlyKey = Deno.env.get('GRIZZLYSMS_API_KEY')
  const admin = createClient(supabaseUrl, serviceKey)

  const { data: expiredOrders } = await admin
    .from('virtual_number_orders')
    .select('id, provider_activation_id')
    .eq('otp_status', 'waiting')
    .eq('payment_status', 'held')
    .lte('expires_at', new Date().toISOString())
    .limit(100)

  let refundedCount = 0
  for (const ord of expiredOrders ?? []) {
    if (grizzlyKey && ord.provider_activation_id) {
      const url = new URL(GRIZZLY_BASE)
      url.searchParams.set('api_key', grizzlyKey)
      url.searchParams.set('action', 'setStatus')
      url.searchParams.set('id', ord.provider_activation_id)
      url.searchParams.set('status', '8')
      await fetch(url.toString()).catch(() => {})
    }
    const { error } = await admin.rpc('refund_number_hold', {
      p_vn_order_id: ord.id,
      p_otp_status: 'expired',
      p_reason: 'OTP timeout expired — automatic server refund',
    })
    if (!error) refundedCount++
  }

  return Response.json({ ok: true, refundedCount })
})
