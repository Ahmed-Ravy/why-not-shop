import { supabase } from '../lib/supabase'
import type {
  PublicVirtualNumberService,
  VirtualNumberOrder,
} from '../types/database'

export async function fetchVirtualNumberServices(): Promise<
  PublicVirtualNumberService[]
> {
  const { data, error } = await supabase
    .from('public_virtual_number_services')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('country_name', { ascending: true })

  if (error) throw error
  return (data ?? []) as PublicVirtualNumberService[]
}

export async function fetchMyVirtualNumberOrders(
  userId: string,
): Promise<VirtualNumberOrder[]> {
  const { data, error } = await supabase
    .from('virtual_number_orders')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as VirtualNumberOrder[]
}

export async function requestVirtualNumber(serviceId: string): Promise<{
  order: VirtualNumberOrder
}> {
  const { data, error } = await supabase.functions.invoke('virtual-numbers', {
    body: {
      action: 'buy',
      service_id: serviceId,
      idempotency_key: crypto.randomUUID(),
    },
  })
  if (error) throw new Error(error.message || 'Virtual number service unavailable.')
  if (data?.error) throw new Error(data.error)
  return data
}

export async function checkVirtualNumberOtp(vnOrderId: string): Promise<{
  order: VirtualNumberOrder
}> {
  const { data, error } = await supabase.functions.invoke('virtual-numbers', {
    body: { action: 'status', vn_order_id: vnOrderId },
  })
  if (error) throw new Error(error.message || 'Could not check OTP status.')
  if (data?.error) throw new Error(data.error)
  return data
}

export async function cancelVirtualNumberOrder(vnOrderId: string): Promise<{
  order: VirtualNumberOrder
}> {
  const { data, error } = await supabase.functions.invoke('virtual-numbers', {
    body: { action: 'cancel', vn_order_id: vnOrderId },
  })
  if (error) throw new Error(error.message || 'Could not cancel virtual number.')
  if (data?.error) throw new Error(data.error)
  return data
}
