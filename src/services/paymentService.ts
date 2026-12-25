import { supabase } from '../lib/supabase'
import type {
  PaymentMethod,
  PaymentTransaction,
  WalletTransaction,
} from '../types/database'

export async function fetchEnabledPaymentMethods(): Promise<PaymentMethod[]> {
  const { data, error } = await supabase
    .from('payment_methods')
    .select('*')
    .eq('is_enabled', true)
    .order('sort_order', { ascending: true })

  if (error) throw error
  return (data ?? []) as PaymentMethod[]
}

export async function fetchAllPaymentMethods(): Promise<PaymentMethod[]> {
  const { data, error } = await supabase
    .from('payment_methods')
    .select('*')
    .order('sort_order', { ascending: true })

  if (error) throw error
  return (data ?? []) as PaymentMethod[]
}

export async function fetchMyWalletTransactions(
  userId: string,
): Promise<WalletTransaction[]> {
  const { data, error } = await supabase
    .from('wallet_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw error
  return (data ?? []) as WalletTransaction[]
}

export async function fetchMyPaymentTransactions(
  userId: string,
): Promise<PaymentTransaction[]> {
  const { data, error } = await supabase
    .from('payment_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) throw error
  return (data ?? []) as PaymentTransaction[]
}

export async function fetchAllPaymentTransactions(): Promise<
  PaymentTransaction[]
> {
  const { data, error } = await supabase
    .from('payment_transactions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw new Error(error.message)
  return (data ?? []) as PaymentTransaction[]
}

export async function reviewPaymentTransaction(
  txnId: string,
  action: 'approve' | 'reject',
  note?: string,
): Promise<void> {
  const { error } = await supabase.rpc('admin_review_payment_transaction', {
    p_txn_id: txnId,
    p_action: action,
    p_note: note ?? null,
  })
  if (error) throw new Error(error.message)
}

export async function initiateAutoPayment(
  methodCode: string,
  amount: number,
): Promise<{ redirect_url?: string; invoice_id?: string; message?: string }> {
  const { data, error } = await supabase.functions.invoke('payment-create', {
    body: {
      method_code: methodCode,
      amount,
      return_url: `${window.location.origin}/add-balance`,
    },
  })
  if (error) {
    throw new Error(
      error.message || 'Automatic payment gateway is not configured yet.',
    )
  }
  if (data?.error) throw new Error(data.error)
  return data
}
