import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { ArrowLeft, History, Wallet } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { fetchMyWalletTransactions } from '../services/paymentService'
import type { WalletTransaction } from '../types/database'

export function WalletHistoryPage() {
  const navigate = useNavigate()
  const { user, availableBalance, heldBalance, loading: authLoading } = useAuth()
  const [txns, setTxns] = useState<WalletTransaction[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth')
      return
    }
    if (!user?.id) return
    let active = true
    fetchMyWalletTransactions(user.id)
      .then((list) => {
        if (active) setTxns(list)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [authLoading, user, navigate])

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/account')}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Account
          </button>
          <div className="flex items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/40 px-3 py-1.5 text-xs">
            <Wallet className="h-4 w-4 text-purple-400" />
            <span className="font-bold">৳ {availableBalance.toFixed(2)}</span>
            {heldBalance > 0 && (
              <span className="text-amber-300">(Hold: ৳ {heldBalance.toFixed(0)})</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-purple-400" />
          <h1 className="text-xl font-extrabold">Wallet Transaction History</h1>
        </div>

        {loading ? (
          <div className="h-32 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-950" />
        ) : txns.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
            No wallet transactions yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {txns.map((t) => {
              const positive = Number(t.amount) > 0
              return (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs"
                >
                  <div>
                    <p className="font-bold text-white uppercase">
                      {t.type.replace('_', ' ')}
                    </p>
                    <p className="mt-0.5 text-zinc-400">
                      {t.description || 'Wallet movement'}
                    </p>
                    <p className="mt-0.5 text-[10px] text-zinc-500">
                      {new Date(t.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`text-sm font-extrabold ${
                        positive ? 'text-emerald-300' : 'text-zinc-100'
                      }`}
                    >
                      {positive ? '+' : ''}৳ {Number(t.amount).toFixed(2)}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      Bal: ৳ {Number(t.balance_after).toFixed(2)}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
