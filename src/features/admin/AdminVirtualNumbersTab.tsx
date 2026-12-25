import { useEffect, useState } from 'react'
import { Phone, Save, ToggleLeft, ToggleRight } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { VirtualNumberOrder, VirtualNumberService } from '../../types/database'

export function AdminVirtualNumbersTab({
  onStatus,
  onError,
}: {
  onStatus: (msg: string) => void
  onError: (msg: string) => void
}) {
  const [services, setServices] = useState<VirtualNumberService[]>([])
  const [orders, setOrders] = useState<VirtualNumberOrder[]>([])
  const [drafts, setDrafts] = useState<
    Record<string, { selling_price: string; service_charge: string; provider_cost: string }>
  >({})
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      supabase.from('virtual_number_services').select('*').order('sort_order'),
      supabase.from('virtual_number_orders').select('*').order('created_at', { ascending: false }).limit(30),
    ]).then(([sRes, oRes]) => {
      if (!active) return
      const list = (sRes.data ?? []) as VirtualNumberService[]
      setServices(list)
      const map: Record<string, { selling_price: string; service_charge: string; provider_cost: string }> = {}
      list.forEach((s) => {
        map[s.id] = {
          selling_price: String(s.selling_price),
          service_charge: String(s.service_charge),
          provider_cost: String(s.provider_cost),
        }
      })
      setDrafts(map)
      setOrders((oRes.data ?? []) as VirtualNumberOrder[])
    })
    return () => {
      active = false
    }
  }, [])

  const handleSave = async (s: VirtualNumberService) => {
    const d = drafts[s.id]
    if (!d) return
    setBusyId(s.id)
    const { error } = await supabase
      .from('virtual_number_services')
      .update({
        selling_price: Number(d.selling_price) || 0,
        service_charge: Number(d.service_charge) || 0,
        provider_cost: Number(d.provider_cost) || 0,
      })
      .eq('id', s.id)
    if (error) onError(error.message)
    else onStatus(`Updated pricing for ${s.country_name} (${s.service_name}).`)
    setBusyId(null)
  }

  const handleToggle = async (s: VirtualNumberService) => {
    setBusyId(s.id)
    const { error } = await supabase
      .from('virtual_number_services')
      .update({ is_active: !s.is_active })
      .eq('id', s.id)
    if (error) {
      onError(error.message)
    } else {
      setServices((prev) =>
        prev.map((x) => (x.id === s.id ? { ...x, is_active: !s.is_active } : x)),
      )
    }
    setBusyId(null)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white">
          <Phone className="h-4 w-4 text-emerald-400" />
          Country Pricing &amp; Service Charge (GrizzlySMS)
        </h3>
        {services.map((s) => {
          const d = drafts[s.id] ?? {
            selling_price: String(s.selling_price),
            service_charge: String(s.service_charge),
            provider_cost: String(s.provider_cost),
          }
          return (
            <div
              key={s.id}
              className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-white">
                    {s.country_name} • {s.service_name}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Code: {s.country_code} / {s.service_code} • Provider: {s.provider}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => handleToggle(s)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold ${
                    s.is_active
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {s.is_active ? (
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
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">
                    Provider Cost (৳)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={d.provider_cost}
                    onChange={(e) =>
                      setDrafts((p) => ({
                        ...p,
                        [s.id]: { ...d, provider_cost: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">
                    Selling Price (৳)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={d.selling_price}
                    onChange={(e) =>
                      setDrafts((p) => ({
                        ...p,
                        [s.id]: { ...d, selling_price: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">
                    Service Charge (৳)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={d.service_charge}
                    onChange={(e) =>
                      setDrafts((p) => ({
                        ...p,
                        [s.id]: { ...d, service_charge: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => handleSave(s)}
                  className="inline-flex h-[32px] items-center justify-center gap-1 rounded-lg bg-purple-600 px-3 font-bold text-white hover:bg-purple-500"
                >
                  <Save className="h-3.5 w-3.5" /> Save
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Recent Virtual Number Orders & Refund History */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-bold text-white">
          Recent OTP Orders &amp; Refund Log
        </h3>
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-center text-xs text-zinc-400">
            No virtual number orders yet.
          </div>
        ) : (
          orders.map((o) => (
            <div
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs"
            >
              <div>
                <p className="font-bold text-white">
                  {o.country_name} • {o.phone_number || 'Pending'}
                </p>
                <p className="text-[11px] text-zinc-400">
                  OTP: {o.otp_status} {o.otp_code ? `(${o.otp_code})` : ''} • Pay:{' '}
                  {o.payment_status}
                </p>
              </div>
              <span className="font-bold text-purple-300">
                ৳ {Number(o.amount_total).toFixed(0)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
