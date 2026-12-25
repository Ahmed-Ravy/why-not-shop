import { useEffect, useState } from 'react'
import { CheckCircle2, Eye, ToggleLeft, ToggleRight, XCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { fetchAllPaymentMethods } from '../../services/paymentService'
import type { PaymentMethod } from '../../types/database'

export interface AdminDeposit {
  id: string
  user_id: string
  method: string
  amount: number
  sender_number: string
  transaction_ref: string
  proof_url: string | null
  status: 'pending' | 'approved' | 'rejected'
  admin_note: string | null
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
  const [savingCode, setSavingCode] = useState<string | null>(null)

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    fetchAllPaymentMethods()
      .then((list) => {
        if (active) setMethods(list)
      })
      .catch(() => {})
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

  return (
    <div className="space-y-6">
      {/* Payment Methods Enable/Disable Control */}
      {isAdmin && methods.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
          <h3 className="text-sm font-bold text-white">
            Payment Methods (Enable / Disable)
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {methods.map((m) => (
              <div
                key={m.code}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs"
              >
                <div>
                  <p className="font-bold text-white">{m.display_name}</p>
                  <p className="text-[10px] text-zinc-400">
                    Mode: {m.mode.toUpperCase()} • Min ৳{m.min_amount}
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
                      <ToggleRight className="h-4 w-4" /> Enabled
                    </>
                  ) : (
                    <>
                      <ToggleLeft className="h-4 w-4" /> Disabled
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Deposit Requests */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white">Manual Deposit Queue</h3>
        {deposits.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
            No deposits found.
          </div>
        ) : (
          deposits.map((d) => (
            <div
              key={d.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-extrabold text-white">
                    ৳ {Number(d.amount).toFixed(2)}
                  </span>
                  <span className="rounded bg-purple-500/15 px-2 py-0.5 text-xs font-semibold text-purple-300">
                    {d.method}
                  </span>
                  <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs uppercase text-zinc-300">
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

              {d.status === 'pending' && isAdmin && (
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
