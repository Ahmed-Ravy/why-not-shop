import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Eye,
  Save,
  ToggleLeft,
  ToggleRight,
  XCircle,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  fetchAllPaymentMethods,
  fetchAllPaymentTransactions,
  reviewPaymentTransaction,
} from '../../services/paymentService'
import type { PaymentMethod, PaymentTransaction } from '../../types/database'

export interface AdminDeposit {
  id: string
  user_id: string
  method: string
  amount: number
  sender_number: string
  transaction_ref: string
  proof_url: string | null
  status: 'pending' | 'needs_review' | 'approved' | 'rejected'
  admin_note: string | null
  review_reason?: string | null
  created_at: string
  profiles?: { email: string; full_name: string | null } | null
}

export function AdminDepositsTab({
  deposits,
  isAdmin,
  busyId,
  onApprove,
  onReject,
  onViewProof,
  onStatus,
  onError,
}: {
  deposits: AdminDeposit[]
  isAdmin: boolean
  busyId: string | null
  onApprove: (id: string) => void
  onReject: (id: string) => void
  onViewProof: (path: string) => void
  onStatus: (msg: string) => void
  onError: (msg: string) => void
}) {
  const [methods, setMethods] = useState<PaymentMethod[]>([])
  const [methodDrafts, setMethodDrafts] = useState<
    Record<string, { account_number: string; min_amount: string }>
  >({})
  const [gatewayTxns, setGatewayTxns] = useState<PaymentTransaction[]>([])
  const [savingCode, setSavingCode] = useState<string | null>(null)
  const [reviewingId, setReviewingId] = useState<string | null>(null)

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    Promise.all([
      fetchAllPaymentMethods().catch(() => [] as PaymentMethod[]),
      fetchAllPaymentTransactions().catch(() => [] as PaymentTransaction[]),
    ]).then(([list, txns]) => {
      if (!active) return
      setMethods(list)
      setGatewayTxns(txns)
      const drafts: Record<string, { account_number: string; min_amount: string }> = {}
      list.forEach((m) => {
        drafts[m.code] = {
          account_number: m.account_number ?? '',
          min_amount: String(m.min_amount ?? 20),
        }
      })
      setMethodDrafts(drafts)
    })
    return () => {
      active = false
    }
  }, [isAdmin])

  const handleToggleMethod = async (m: PaymentMethod) => {
    setSavingCode(m.code)
    const { error } = await supabase.rpc('admin_update_payment_method', {
      p_code: m.code,
      p_is_enabled: !m.is_enabled,
    })
    if (error) {
      onError(error.message)
    } else {
      setMethods((prev) =>
        prev.map((x) => (x.code === m.code ? { ...x, is_enabled: !m.is_enabled } : x)),
      )
      onStatus(`${m.display_name} ${!m.is_enabled ? 'enabled' : 'disabled'}.`)
    }
    setSavingCode(null)
  }

  const handleSaveMethod = async (m: PaymentMethod) => {
    const d = methodDrafts[m.code]
    if (!d) return
    setSavingCode(m.code)
    const { error } = await supabase.rpc('admin_update_payment_method', {
      p_code: m.code,
      p_is_enabled: m.is_enabled,
      p_account_number: d.account_number.trim() || null,
      p_min_amount: Number(d.min_amount) || 20,
    })
    if (error) {
      onError(error.message)
    } else {
      onStatus(`Saved ${m.display_name}.`)
    }
    setSavingCode(null)
  }

  const handleReviewTxn = async (
    txnId: string,
    action: 'approve' | 'reject',
  ) => {
    setReviewingId(txnId)
    try {
      await reviewPaymentTransaction(
        txnId,
        action,
        action === 'approve' ? 'Approved by Admin' : 'Rejected by Admin',
      )
      const txns = await fetchAllPaymentTransactions()
      setGatewayTxns(txns)
      onStatus(`Payment ${action === 'approve' ? 'approved' : 'rejected'}.`)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Review failed.')
    }
    setReviewingId(null)
  }

  const heldTxns = gatewayTxns.filter(
    (t) => t.status === 'needs_review' || t.status === 'pending',
  )

  return (
    <div className="space-y-6">
      {/* Payment Methods */}
      {isAdmin && methods.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
          <h3 className="text-sm font-bold text-white">Payment Methods</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {methods.map((m) => {
              const d = methodDrafts[m.code] ?? {
                account_number: m.account_number ?? '',
                min_amount: String(m.min_amount ?? 20),
              }
              return (
                <div
                  key={m.code}
                  className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-white">{m.display_name}</p>
                      <p className="text-[10px] text-zinc-400">
                        {m.mode.toUpperCase()}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingCode === m.code}
                      onClick={() => handleToggleMethod(m)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-bold ${
                        m.is_enabled
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {m.is_enabled ? (
                        <>
                          <ToggleRight className="h-4 w-4" /> On
                        </>
                      ) : (
                        <>
                          <ToggleLeft className="h-4 w-4" /> Off
                        </>
                      )}
                    </button>
                  </div>

                  {m.mode === 'manual' && (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={d.account_number}
                        onChange={(e) =>
                          setMethodDrafts((prev) => ({
                            ...prev,
                            [m.code]: { ...d, account_number: e.target.value },
                          }))
                        }
                        placeholder="Account Number / ID"
                        className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-white"
                      />
                      <input
                        type="number"
                        min="1"
                        value={d.min_amount}
                        onChange={(e) =>
                          setMethodDrafts((prev) => ({
                            ...prev,
                            [m.code]: { ...d, min_amount: e.target.value },
                          }))
                        }
                        className="w-16 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-white"
                      />
                      <button
                        type="button"
                        disabled={savingCode === m.code}
                        onClick={() => handleSaveMethod(m)}
                        className="rounded-lg bg-purple-600 px-2 text-white hover:bg-purple-500"
                      >
                        <Save className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Auto-Gateway Exceptions / Hold Queue */}
      {isAdmin && heldTxns.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-amber-300">
            Held Gateway Payments ({heldTxns.length})
          </h3>
          {heldTxns.map((t) => (
            <div
              key={t.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <p className="font-bold text-white">
                  ৳ {Number(t.amount).toFixed(2)} • {t.method_code} •{' '}
                  <span className="uppercase text-amber-300">{t.status}</span>
                </p>
                <p className="text-zinc-300">
                  Invoice: {t.invoice_id}
                  {t.transaction_ref ? ` • TrxID: ${t.transaction_ref}` : ''}
                </p>
                {t.review_reason && (
                  <p className="text-amber-300">{t.review_reason}</p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={reviewingId === t.id}
                  onClick={() => handleReviewTxn(t.id, 'approve')}
                  className="rounded-xl bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={reviewingId === t.id}
                  onClick={() => handleReviewTxn(t.id, 'reject')}
                  className="rounded-xl bg-red-600/20 px-3 py-1.5 font-bold text-red-300 hover:bg-red-600/30"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Manual Deposit Queue */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white">Deposit Queue</h3>
        {deposits.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
            No deposits found.
          </div>
        ) : (
          deposits.map((d) => (
            <div
              key={d.id}
              className={`flex flex-col justify-between gap-4 rounded-2xl border bg-zinc-950 p-4 sm:flex-row sm:items-center ${
                d.status === 'needs_review'
                  ? 'border-amber-500/40'
                  : 'border-zinc-800'
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-extrabold text-white">
                    ৳ {Number(d.amount).toFixed(2)}
                  </span>
                  <span className="rounded bg-purple-500/15 px-2 py-0.5 text-xs font-semibold text-purple-300">
                    {d.method}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-xs uppercase ${
                      d.status === 'needs_review'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {d.status}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  User:{' '}
                  <span className="text-zinc-200">
                    {d.profiles?.email ?? d.user_id}
                  </span>
                </p>
                <p className="text-xs text-zinc-400">
                  Sender: <span className="text-zinc-200">{d.sender_number}</span> •
                  TrxID:{' '}
                  <span className="font-mono text-zinc-200">{d.transaction_ref}</span>
                </p>
                {d.review_reason && (
                  <p className="text-xs text-amber-300">{d.review_reason}</p>
                )}
                {d.proof_url && (
                  <button
                    type="button"
                    onClick={() => onViewProof(d.proof_url!)}
                    className="mt-1 inline-flex items-center gap-1 text-xs text-purple-400 hover:underline"
                  >
                    <Eye className="h-3.5 w-3.5" /> View Payment Proof
                  </button>
                )}
              </div>

              {(d.status === 'pending' || d.status === 'needs_review') &&
                isAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => onApprove(d.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => onReject(d.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-red-600/20 px-3.5 py-2 text-xs font-bold text-red-300 hover:bg-red-600/30 disabled:opacity-40"
                    >
                      <XCircle className="h-4 w-4" /> Reject
                    </button>
                  </div>
                )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
