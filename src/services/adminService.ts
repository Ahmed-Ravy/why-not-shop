import { supabase } from '../lib/supabase'
import type {
  AdminAuditLog,
  AdminDashboardOverview,
  AdminUserSummary,
} from '../types/database'

export async function fetchAdminOverview(
  days = 7,
): Promise<AdminDashboardOverview> {
  const { data, error } = await supabase.rpc('admin_dashboard_overview', {
    p_days: days,
  })
  if (error) throw new Error(error.message)
  return data as AdminDashboardOverview
}

export async function searchAdminUsers(
  query = '',
): Promise<AdminUserSummary[]> {
  const { data, error } = await supabase.rpc('admin_search_users', {
    p_query: query,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as AdminUserSummary[]
}

export async function adjustUserWalletBalance(
  userId: string,
  amount: number,
  description: string,
): Promise<number> {
  const { data, error } = await supabase.rpc('admin_adjust_wallet_balance', {
    p_user_id: userId,
    p_amount: amount,
    p_description: description,
  })
  if (error) throw new Error(error.message)
  return Number(data)
}

export async function forceLogoutUser(userId: string): Promise<number> {
  const { data, error } = await supabase.rpc('admin_force_logout_user', {
    p_user_id: userId,
  })
  if (error) throw new Error(error.message)
  return Number(data)
}

export async function fetchAdminAuditLogs(): Promise<AdminAuditLog[]> {
  const { data, error } = await supabase
    .from('admin_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw new Error(error.message)
  return (data ?? []) as AdminAuditLog[]
}

export async function triggerSheetsSync(
  productId: string,
  direction: 'pull' | 'remove' | 'reconcile' = 'reconcile',
): Promise<{
  added?: number
  removed?: number
  skipped?: number
  message?: string
}> {
  const { data, error } = await supabase.functions.invoke('sheets-sync', {
    body: { product_id: productId, direction },
  })
  if (error) throw new Error(error.message || 'Google Sheets sync failed.')
  if (data?.error) throw new Error(data.error)
  return data
}
