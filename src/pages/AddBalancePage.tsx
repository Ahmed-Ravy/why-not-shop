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
  Zap,
  History,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { validateImageFile } from '../lib/constants'
import {
  validateDepositAmount,
  validateSenderAccount,
  validateTransactionRef,
} from '../lib/validation'
import {
  fetchEnabledPaymentMethods,
  fetchMyPaymentTransactions,
  initiateAutoPayment,
} from '../services/paymentService'
import type { PaymentMethod, PaymentTransaction } from '../types/database'

interface DepositRow {
  id: string
  method: string
  amount: number
  sender_number: string
  transaction_ref: string
  proof_url: string | null
  status: 'pending' | 'approved' | 'rejected'
  admin_note: string | null
  created_at: string
}

const FALLBACK_METHODS: PaymentMethod[] = [
  {
    code: 'bkash',
    display_name: 'bKash (Manual)',
    mode: 'manual',
    gateway_provider: null,
    is_enabled: true,
    account_number: '01777777777',
    instructions: 'Send BDT amount (min 20 BDT) and enter the Sender Number + TrxID.',
    min_amount: 20,
    max_amount: 100000,
    sort_order: 1,
  },
  {
    code: 'nagad',
    display_name: 'Nagad (Manual)',
    mode: 'manual',
    gateway_provider: null,
    is_enabled: true,
    account_number: '01888888888',
    instructions: 'Send BDT amount (min 20 BDT) and enter the Sender Number + TrxID.',
    min_amount: 20,
    max_amount: 100000,
    sort_order: 2,
  },
  {
    code: 'binance',
    display_name: 'Binance Pay',
    mode: 'manual',
    gateway_provider: null,
    is_enabled: true,
    account_number: 'Binance Pay ID: 123456789',
    instructions: 'Send equivalent BDT value (min 20 BDT) and enter your Order ID.',
    min_amount: 20,
    max_amount: 100000,
    sort_order: 3,
  },
]

function mapDepositMethod(code: string): 'bKash' | 'Nagad' | 'Binance' {
  if (code.toLowerCase().includes('nagad')) return 'Nagad'
  if (code.toLowerCase().includes('binance')) return 'Binance'
  return 'bKash'
}

export function AddBalancePage() {
  const navigate = useNavigate()
  const {
    user,
    availableBalance,
    heldBalance,
    loading: authLoading,
    refreshUserData,
  } = useAuth()

  const [methods, setMethods] = useState<PaymentMethod[]>(FALLBACK_METHODS)
  const [selectedCode, setSelectedCode] = useState('bkash')
  const [amount, setAmount] = useState('100')
  const [senderNumber, setSenderNumber] = useState('')
  const [transactionRef, setTransactionRef] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const [deposits, setDeposits] = useState<DepositRow[]>([])
  const [gatewayTxns, setGatewayTxns] = useState<PaymentTransaction[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)

  const reloadHistory = useCallback(async (uid: string) => {
    setLoadingHistory(true)
    const [depRes, gwData] = await Promise.all([
      supabase
        .from('deposits')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false }),
      fetchMyPaymentTransactions(uid).catch(() => [] as PaymentTransaction[]),
    ])
    if (depRes.data) setDeposits(depRes.data as DepositRow[])
    setGatewayTxns(gwData)
    setLoadingHistory(false)
  }, [])

  useEffect(() => {
    let active = true
    fetchEnabledPaymentMethods()
      .then((list) => {
        if (!active || list.length === 0) return
        setMethods(list)
        setSelectedCode(list[0].code)
      })
      .catch(() => {
        // Fallback to default manual methods if migration 00009 isn't applied yet
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth')
      return
    }
    if (!user?.id) return
    let active = true
    Promise.all([
      supabase
        .from('deposits')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      fetchMyPaymentTransactions(user.id).catch(() => [] as PaymentTransaction[]),
    ]).then(([depRes, gwData]) => {
      if (!active) return
      if (depRes.data) setDeposits(depRes.data as DepositRow[])
      setGatewayTxns(gwData)
    })
    return () => {
      active = false
    }
  }, [authLoading, user, navigate])

  const selectedMethod =
    methods.find((m) => m.code === selectedCode) ?? methods[0]

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !selectedMethod) return
    setError(null)
    setSuccessMsg(null)

    const minAmt = Number(selectedMethod.min_amount ?? 20)
    const maxAmt = Number(selectedMethod.max_amount ?? 100000)
    const amountCheck = validateDepositAmount(amount, minAmt, maxAmt)
    if (!amountCheck.valid) {
      setError(amountCheck.error ?? `Minimum deposit amount is ${minAmt} BDT.`)
      return
    }
    const numericAmount = amountCheck.value

    if (selectedMethod.mode === 'manual') {
      const senderCheck = validateSenderAccount(selectedMethod.code, senderNumber)
      if (!senderCheck.valid) {
        setError(senderCheck.error ?? 'Enter a valid sender number.')
        return
      }
      const trxCheck = validateTransactionRef(transactionRef)
      if (!trxCheck.valid) {
        setError(trxCheck.error ?? 'Enter a valid Transaction ID.')
        return
      }
    }

    setSubmitting(true)
    try {
      if (selectedMethod.mode === 'auto') {
        const res = await initiateAutoPayment(selectedMethod.code, numericAmount)
        if (res.redirect_url) {
          window.location.href = res.redirect_url
          return
        }
        setSuccessMsg(
          res.message ||
            'Automatic payment initiated. Balance updates automatically once verified.',
        )
        await Promise.all([reloadHistory(user.id), refreshUserData()])
        return
      }

      const senderCheck = validateSenderAccount(selectedMethod.code, senderNumber)
      const trxCheck = validateTransactionRef(transactionRef)

      let proofPath: string | null = null
      if (proofFile) {
        const problem = validateImageFile(proofFile)
        if (problem) throw new Error(problem)
        const ext =
          proofFile.type === 'image/png'
            ? 'png'
            : proofFile.type === 'image/webp'
              ? 'webp'
              : 'jpg'
        const filePath = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

        const { error: uploadErr } = await supabase.storage
          .from('payment-proofs')
          .upload(filePath, proofFile, {
            contentType: proofFile.type,
            upsert: false,
          })

        if (uploadErr) throw uploadErr
        proofPath = filePath
      }

      const { error: insertErr } = await supabase.from('deposits').insert({
        user_id: user.id,
        method: mapDepositMethod(selectedMethod.code),
        amount: numericAmount,
        sender_number: senderCheck.normalized,
        transaction_ref: trxCheck.normalized,
        proof_url: proofPath,
        status: 'pending',
      })

      if (insertErr) {
        if (
          insertErr.message.toLowerCase().includes('duplicate') ||
          insertErr.code === '23505'
        ) {
          throw new Error('This Transaction Reference has already been submitted.')
        }
        throw insertErr
      }

      setSuccessMsg(
        'Deposit request submitted! Admin will verify your payment shortly.',
      )
      setSenderNumber('')
      setTransactionRef('')
      setProofFile(null)
      await Promise.all([reloadHistory(user.id), refreshUserData()])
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Store
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/wallet-history')}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:border-purple-500/40"
            >
              <History className="h-3.5 w-3.5" /> Ledger
            </button>
            <div className="flex items-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-950/40 px-3 py-1.5 text-xs">
              <Wallet className="h-4 w-4 text-purple-400" />
              <span className="font-bold text-white">
                ৳ {availableBalance.toFixed(2)}
              </span>
              {heldBalance > 0 && (
                <span className="text-[10px] text-amber-300">
                  (Hold: ৳ {heldBalance.toFixed(0)})
                </span>
              )}
            </div>
          </div>
        </div>

        <div>
          <h1 className="text-xl font-extrabold">Add Balance to Wallet</h1>
          <p className="text-xs text-zinc-400">
            Duplicate Transaction IDs are automatically blocked. Payment methods are controlled from Admin Panel.
          </p>
        </div>

        {/* Dynamic Payment Method Selector */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {methods.map((m) => (
            <button
              key={m.code}
              type="button"
              onClick={() => setSelectedCode(m.code)}
              className={`rounded-xl border px-3 py-3 text-center text-xs font-bold transition ${
                selectedCode === m.code
                  ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              <span className="flex items-center justify-center gap-1">
                {m.mode === 'auto' && <Zap className="h-3 w-3 text-emerald-400" />}
                {m.display_name}
              </span>
              <span className="mt-0.5 block text-[10px] font-normal text-zinc-500">
                {m.mode === 'auto' ? 'Auto Approve' : 'Manual Verify'}
              </span>
            </button>
          ))}
        </div>

        {/* Payment Instruction Box */}
        {selectedMethod && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs">
            <p className="font-semibold text-purple-300">
              {selectedMethod.display_name}
            </p>
            {selectedMethod.account_number && (
              <p className="mt-1 text-base font-bold text-white select-all">
                {selectedMethod.account_number}
              </p>
            )}
            <p className="mt-1 text-zinc-400">
              {selectedMethod.instructions ||
                `Minimum deposit ${selectedMethod.min_amount} BDT.`}
            </p>
          </div>
        )}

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
                Amount (BDT, Min {selectedMethod?.min_amount ?? 20})
              </label>
              <input
                type="number"
                min={selectedMethod?.min_amount ?? 20}
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
              />
            </div>

            {selectedMethod?.mode === 'manual' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {selectedMethod.code.toLowerCase().includes('binance')
                    ? 'Sender Binance Pay ID / Email'
                    : 'Sender Mobile Number (013–019, 11 digits)'}
                </label>
                <input
                  type={
                    selectedMethod.code.toLowerCase().includes('binance')
                      ? 'text'
                      : 'tel'
                  }
                  inputMode={
                    selectedMethod.code.toLowerCase().includes('binance')
                      ? 'text'
                      : 'tel'
                  }
                  maxLength={
                    selectedMethod.code.toLowerCase().includes('binance') ? 60 : 14
                  }
                  required
                  value={senderNumber}
                  onChange={(e) => {
                    const val = selectedMethod.code.toLowerCase().includes('binance')
                      ? e.target.value
                      : e.target.value.replace(/[^\d+\s-]/g, '')
                    setSenderNumber(val)
                    if (error) setError(null)
                  }}
                  placeholder={
                    selectedMethod.code.toLowerCase().includes('binance')
                      ? 'e.g. 123456789 or you@email.com'
                      : 'e.g. 01748129364'
                  }
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          {selectedMethod?.mode === 'manual' && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Transaction ID / Reference (6–32 letters/numbers)
                </label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={transactionRef}
                  onChange={(e) => {
                    setTransactionRef(e.target.value.replace(/[^A-Za-z0-9_-]/g, ''))
                    if (error) setError(null)
                  }}
                  placeholder="e.g. TRX89A21BC"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Payment Proof Screenshot (JPG, PNG, WEBP — max 2 MB)
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 px-4 py-3 text-xs text-zinc-300 hover:border-purple-500">
                  <Upload className="h-4 w-4 text-purple-400" />
                  <span>{proofFile ? proofFile.name : 'Choose image'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null
                      if (f) {
                        const problem = validateImageFile(f)
                        if (problem) {
                          setError(problem)
                          e.target.value = ''
                          return
                        }
                      }
                      setError(null)
                      setProofFile(f)
                    }}
                  />
                </label>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 py-3 text-sm font-bold text-white transition hover:bg-purple-500 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {selectedMethod?.mode === 'auto'
              ? submitting
                ? 'Connecting to Gateway...'
                : `Pay ৳ ${amount} Automatically`
              : submitting
                ? 'Submitting Request...'
                : 'Submit Deposit Request'}
          </button>
        </form>

        {/* Automatic Gateway Transactions */}
        {gatewayTxns.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-base font-bold">Automatic Payment Transactions</h2>
            {gatewayTxns.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs"
              >
                <div>
                  <p className="font-bold text-white">
                    ৳ {Number(t.amount).toFixed(2)} • {t.method_code}
                  </p>
                  <p className="text-zinc-400">
                    Invoice: {t.invoice_id}
                    {t.transaction_ref ? ` • TrxID: ${t.transaction_ref}` : ''}
                  </p>
                </div>
                <span className="rounded-full bg-purple-500/15 px-2.5 py-1 text-[10px] font-bold uppercase text-purple-300">
                  {t.status}
                </span>
              </div>
            ))}
          </section>
        )}

        {/* Manual Deposit History */}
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
                      Ref: <span className="text-zinc-200">{d.transaction_ref}</span> • From:{' '}
                      {d.sender_number}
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
