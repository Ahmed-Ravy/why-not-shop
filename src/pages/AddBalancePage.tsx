import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  Wallet,
  Upload,
  CheckCircle2,
  Clock,
  XCircle,
  Loader2,
  ArrowLeft,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../features/auth/AuthContext'

type PaymentMethod = 'bKash' | 'Nagad' | 'Binance'

interface DepositRow {
  id: string
  method: PaymentMethod
  amount: number
  sender_number: string
  transaction_ref: string
  proof_url: string | null
  status: 'pending' | 'approved' | 'rejected'
  admin_note: string | null
  created_at: string
}

const PAYMENT_INSTRUCTIONS: Record<
  PaymentMethod,
  { label: string; account: string; note: string }
> = {
  bKash: {
    label: 'bKash Personal / Send Money',
    account: '01777777777',
    note: 'Send BDT amount (min 20 BDT) and enter the Sender Number + TrxID below.',
  },
  Nagad: {
    label: 'Nagad Personal / Send Money',
    account: '01888888888',
    note: 'Send BDT amount (min 20 BDT) and enter the Sender Number + Transaction ID.',
  },
  Binance: {
    label: 'Binance Pay / USDT Transfer',
    account: 'Binance Pay ID: 123456789',
    note: 'Send equivalent BDT value (min 20 BDT) and enter your Pay ID / Order ID.',
  },
}

export function AddBalancePage() {
  const navigate = useNavigate()
  const { user, wallet, loading: authLoading, refreshUserData } = useAuth()

  const [method, setMethod] = useState<PaymentMethod>('bKash')
  const [amount, setAmount] = useState('100')
  const [senderNumber, setSenderNumber] = useState('')
  const [transactionRef, setTransactionRef] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const [deposits, setDeposits] = useState<DepositRow[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)

  const loadDeposits = useCallback(async () => {
    if (!user) return
    setLoadingHistory(true)
    const { data } = await supabase
      .from('deposits')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (data) setDeposits(data as DepositRow[])
    setLoadingHistory(false)
  }, [user])

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth')
    } else if (user) {
      loadDeposits()
    }
  }, [authLoading, user, navigate, loadDeposits])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    setError(null)
    setSuccessMsg(null)

    const numericAmount = Number(amount)
    if (Number.isNaN(numericAmount) || numericAmount < 20) {
      setError('Minimum deposit amount is 20 BDT.')
      return
    }

    if (!senderNumber.trim() || !transactionRef.trim()) {
      setError('Please enter both Sender Number/Account and Transaction Reference.')
      return
    }

    setSubmitting(true)
    try {
      let proofPath: string | null = null

      if (proofFile) {
        const ext = proofFile.name.split('.').pop()?.toLowerCase() || 'png'
        const filePath = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

        const { error: uploadErr } = await supabase.storage
          .from('payment-proofs')
          .upload(filePath, proofFile, { upsert: false })

        if (uploadErr) throw uploadErr
        proofPath = filePath
      }

      const { error: insertErr } = await supabase.from('deposits').insert({
        user_id: user.id,
        method,
        amount: numericAmount,
        sender_number: senderNumber.trim(),
        transaction_ref: transactionRef.trim(),
        proof_url: proofPath,
        status: 'pending',
      })

      if (insertErr) {
        if (insertErr.message.toLowerCase().includes('duplicate') || insertErr.code === '23505') {
          throw new Error('This Transaction Reference has already been submitted.')
        }
        throw insertErr
      }

      setSuccessMsg(
        'Deposit request submitted! Admin will verify your payment and approve shortly.',
      )
      setSenderNumber('')
      setTransactionRef('')
      setProofFile(null)
      await Promise.all([loadDeposits(), refreshUserData()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit deposit')
    } finally {
      setSubmitting(false)
    }
  }

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-zinc-400">
        Loading wallet...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Store
          </button>
          <div className="flex items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/40 px-3 py-1.5">
            <Wallet className="h-4 w-4 text-purple-400" />
            <span className="text-xs text-zinc-300">Balance:</span>
            <span className="text-sm font-bold text-white">
              ৳ {Number(wallet?.balance ?? 0).toFixed(2)}
            </span>
          </div>
        </div>

        <div>
          <h1 className="text-xl font-extrabold">Add Balance to Wallet</h1>
          <p className="text-xs text-zinc-400">
            Minimum deposit: 20 BDT. Every payment is manually verified by Admin.
          </p>
        </div>

        {/* Method Selector */}
        <div className="grid grid-cols-3 gap-2.5">
          {(['bKash', 'Nagad', 'Binance'] as PaymentMethod[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={`rounded-xl border py-3 text-sm font-bold transition ${
                method === m
                  ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Payment Instruction Box */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs">
          <p className="font-semibold text-purple-300">
            {PAYMENT_INSTRUCTIONS[method].label}
          </p>
          <p className="mt-1 text-base font-bold text-white select-all">
            {PAYMENT_INSTRUCTIONS[method].account}
          </p>
          <p className="mt-1 text-zinc-400">
            {PAYMENT_INSTRUCTIONS[method].note}
          </p>
        </div>

        {/* Deposit Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5"
        >
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
              {successMsg}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Amount (BDT, Min 20)
              </label>
              <input
                type="number"
                min={20}
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Sender Number / Account
              </label>
              <input
                type="text"
                required
                value={senderNumber}
                onChange={(e) => setSenderNumber(e.target.value)}
                placeholder="e.g. 017XXXXXXXX or Pay ID"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Transaction ID / Reference
            </label>
            <input
              type="text"
              required
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="e.g. TRX89A21BC"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Payment Proof Screenshot (Optional)
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 px-4 py-3 text-xs text-zinc-300 hover:border-purple-500">
              <Upload className="h-4 w-4 text-purple-400" />
              <span>
                {proofFile ? proofFile.name : 'Choose image (PNG, JPG, WEBP)'}
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 py-3 text-sm font-bold text-white transition hover:bg-purple-500 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? 'Submitting Request...' : 'Submit Deposit Request'}
          </button>
        </form>

        {/* Deposit History */}
        <section className="space-y-3">
          <h2 className="text-base font-bold">Deposit History</h2>

          {loadingHistory ? (
            <p className="text-xs text-zinc-400">Loading history...</p>
          ) : deposits.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
              No deposit requests yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {deposits.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">
                        ৳ {Number(d.amount).toFixed(2)}
                      </span>
                      <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                        {d.method}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      Ref: <span className="text-zinc-200">{d.transaction_ref}</span> • From: {d.sender_number}
                    </p>
                    {d.admin_note && (
                      <p className="mt-1 text-[11px] text-purple-300">
                        Note: {d.admin_note}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    {d.status === 'approved' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approved
                      </span>
                    )}
                    {d.status === 'pending' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
                        <Clock className="h-3.5 w-3.5" /> Pending
                      </span>
                    )}
                    {d.status === 'rejected' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-300">
                        <XCircle className="h-3.5 w-3.5" /> Rejected
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}