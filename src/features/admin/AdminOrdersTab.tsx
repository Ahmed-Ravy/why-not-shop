import { RotateCcw } from 'lucide-react'

export interface AdminOrder {
  id: string
  user_id: string
  total_amount: number
  status: string
  customer_note: string | null
  admin_note?: string | null
  delivery_data: string | null
  created_at: string
  profiles?: { email: string; full_name: string | null } | null
  order_items?: {
    id: string
    product_title: string
    variant_name?: string | null
    customer_input?: string | null
    quantity: number
  }[]
}

export function AdminOrdersTab({
  orders,
  deliveryInputs,
  isAdmin,
  busyId,
  onDeliveryChange,
  onManageOrder,
}: {
  orders: AdminOrder[]
  deliveryInputs: Record<string, string>
  isAdmin: boolean
  busyId: string | null
  onDeliveryChange: (id: string, value: string) => void
  onManageOrder: (orderId: string, action: 'approve' | 'complete' | 'cancel_refund') => void
}) {
  return (
    <div className="space-y-3">
      {orders.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
          No orders yet.
        </div>
      ) : (
        orders.map((o) => (
          <div
            key={o.id}
            className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-white">
                  #ORD-{o.id.slice(0, 6).toUpperCase()} • ৳{' '}
                  {Number(o.total_amount).toFixed(2)}
                </p>
                <p className="text-zinc-400">
                  {o.profiles?.email ?? o.user_id} •{' '}
                  <span className="font-semibold uppercase text-purple-300">
                    {o.status}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {o.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busyId === o.id}
                    onClick={() => onManageOrder(o.id, 'approve')}
                    className="rounded-lg bg-purple-600/25 px-3 py-1.5 font-bold text-purple-200 hover:bg-purple-600/40"
                  >
                    Approve
                  </button>
                )}
                {o.status !== 'completed' &&
                  o.status !== 'received' &&
                  o.status !== 'refunded' &&
                  o.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => onManageOrder(o.id, 'complete')}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
                    >
                      Complete
                    </button>
                  )}
                {isAdmin &&
                  o.status !== 'refunded' &&
                  o.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => onManageOrder(o.id, 'cancel_refund')}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600/20 px-3 py-1.5 font-bold text-amber-300 hover:bg-amber-600/30"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Cancel &amp; Refund
                    </button>
                  )}
              </div>
            </div>

            {o.order_items && o.order_items.length > 0 && (
              <div className="space-y-1 rounded-xl bg-zinc-900/70 p-2.5">
                {o.order_items.map((item) => (
                  <p key={item.id} className="text-zinc-200">
                    {item.product_title}
                    {item.variant_name ? ` (${item.variant_name})` : ''} ×{' '}
                    {item.quantity}
                    {item.customer_input && (
                      <span className="ml-2 text-purple-300">
                        [Customer Input: {item.customer_input}]
                      </span>
                    )}
                  </p>
                ))}
              </div>
            )}

            <input
              type="text"
              value={deliveryInputs[o.id] ?? ''}
              onChange={(e) => onDeliveryChange(o.id, e.target.value)}
              placeholder="Enter delivery details / activation status..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
          </div>
        ))
      )}
    </div>
  )
}
