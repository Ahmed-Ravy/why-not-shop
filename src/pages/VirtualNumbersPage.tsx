import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  Clock,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react'
import { TopHeader } from '../components/layout/TopHeader'
import { CopyableCredentialBox } from '../components/ui/CopyableCredentialBox'
import { useAuth } from '../hooks/useAuth'
import {
  cancelVirtualNumberOrder,
  checkVirtualNumberOtp,
  fetchMyVirtualNumberOrders,
  fetchVirtualNumberServices,
  requestVirtualNumber,
} from '../services/virtualNumberService'
import type {
  PublicVirtualNumberService,
  VirtualNumberOrder,
} from '../types/database'

export function VirtualNumbersPage() {
  const navigate = useNavigate()
  const { user, availableBalance, heldBalance, refreshUserData } = useAuth()

  const [services, setServices] = useState<PublicVirtualNumberService[]>([])
  const [orders, setOrders] = useState<VirtualNumberOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const reloadOrders = useCallback(async (uid: string) => {
    const data = await fetchMyVirtualNumberOrders(uid)
    setOrders(data)
  }, [])

  useEffect(() => {
    let active = true
    fetchVirtualNumberServices()
      .then((list) => {
        if (active) setServices(list)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!user?.id) return
    let active = true
    fetchMyVirtualNumberOrders(user.id).then((list) => {
      if (active) setOrders(list)
    })
    return () => {
      active = false
    }
  }, [user?.id])

  // Auto-poll active waiting numbers every 10s
  useEffect(() => {
    if (!user?.id) return
    const hasWaiting = orders.some((o) => o.otp_status === 'waiting')
    if (!hasWaiting) return

    const timer = window.setInterval(async () => {
      const waiting = orders.filter((o) => o.otp_status === 'waiting')
      for (const ord of waiting) {
        try {
          await checkVirtualNumberOtp(ord.id)
        } catch {
          // silent background poll
        }
      }
      await Promise.all([reloadOrders(user.id), refreshUserData()])
    }, 10000)

    return () => window.clearInterval(timer)
  }, [orders, user?.id, reloadOrders, refreshUserData])

  const handleOrderNumber = async (service: PublicVirtualNumberService) => {
    if (!user) {
      navigate('/auth')
      return
    }
    setError(null)
    setNotice(null)
    const total = Number(service.total_price)
    if (availableBalance < total) {
      setError(`Insufficient balance. Need ৳ ${total.toFixed(2)} available.`)
      return
    }

    setBusyId(service.id)
    try {
      await requestVirtualNumber(service.id)
      setNotice(
        `Number ordered! ৳ ${total.toFixed(2)} is temporarily held. Full auto-refund if OTP does not arrive.`,
      )
      await Promise.all([reloadOrders(user.id), refreshUserData()])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Virtual number provider API is not configured yet.',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleCheckOtp = async (orderId: string) => {
    if (!user) return
    setBusyId(orderId)
    setError(null)
    try {
      await checkVirtualNumberOtp(orderId)
      await Promise.all([reloadOrders(user.id), refreshUserData()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh OTP.')
    } finally {
      setBusyId(null)
    }
  }

  const handleCancel = async (orderId: string) => {
    if (!user) return
    setBusyId(orderId)
    setError(null)
    try {
      await cancelVirtualNumberOrder(orderId)
      setNotice('Number cancelled and full held balance refunded to your wallet.')
      await Promise.all([reloadOrders(user.id), refreshUserData()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel order.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="min-h-screen bg-black pb-24 text-white">
      <TopHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-4 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-extrabold">
              <MessageCircle className="h-5 w-5 text-emerald-400" />
              Virtual Numbers &amp; Live OTP
            </h1>
            <p className="text-xs text-zinc-400">
              Pay-per-Success: Balance is held temporarily. Full auto-refund if no OTP arrives.
            </p>
          </div>
          {user && (
            <div className="flex items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/40 px-3 py-1.5 text-xs">
              <Wallet className="h-4 w-4 text-purple-400" />
              <span>Available: ৳ {availableBalance.toFixed(2)}</span>
              {heldBalance > 0 && (
                <span className="text-amber-300">• Hold: ৳ {heldBalance.toFixed(2)}</span>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs text-emerald-200 sm:grid-cols-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" /> Charged only on OTP success
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0" /> Auto-cancel after timeout
          </div>
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 shrink-0" /> 100% Automatic Wallet Refund
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
            {notice}
          </div>
        )}

        {/* Country List */}
        <section className="space-y-3">
          <h2 className="text-base font-bold">Available Countries (WhatsApp)</h2>
          {loading ? (
            <div className="h-32 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-950" />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {services.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-white">
                        {s.country_name}
                      </span>
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        {s.service_name}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-400">
                      Number: ৳ {Number(s.selling_price).toFixed(0)} + Service fee: ৳{' '}
                      {Number(s.service_charge).toFixed(0)}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-zinc-800 pt-3">
                    <span className="text-lg font-extrabold text-white">
                      ৳ {Number(s.total_price).toFixed(0)}
                    </span>
                    <button
                      type="button"
                      disabled={busyId === s.id}
                      onClick={() => handleOrderNumber(s)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40"
                    >
                      {busyId === s.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Get Number
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Active & Past Virtual Number Orders */}
        {user && (
          <section className="space-y-3">
            <h2 className="text-base font-bold">My Virtual Number Orders</h2>
            {orders.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                No virtual number orders yet.
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-white">
                          {ord.country_name} • {ord.service_name}
                        </p>
                        <p className="font-mono text-xs text-purple-300 select-all">
                          {ord.phone_number || 'Assigning number...'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase">
                        <span className="rounded-full bg-zinc-800 px-2.5 py-1 text-zinc-200">
                          OTP: {ord.otp_status}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-1 ${
                            ord.payment_status === 'captured'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : ord.payment_status === 'refunded'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-purple-500/15 text-purple-300'
                          }`}
                        >
                          {ord.payment_status} • ৳ {Number(ord.amount_total).toFixed(0)}
                        </span>
                      </div>
                    </div>

                    {ord.otp_code && (
                      <CopyableCredentialBox title="Received OTP Code" data={ord.otp_code} />
                    )}

                    {ord.refund_reason && (
                      <p className="text-[11px] text-amber-300">
                        Refund note: {ord.refund_reason}
                      </p>
                    )}

                    {ord.otp_status === 'waiting' && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === ord.id}
                          onClick={() => handleCheckOtp(ord.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-purple-600/25 px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-600/40"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Check OTP
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ord.id}
                          onClick={() => handleCancel(ord.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-red-600/20 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-600/30"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel &amp; Refund
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  )
}
