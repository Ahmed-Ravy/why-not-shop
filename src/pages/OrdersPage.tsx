import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Package, CheckCircle2, Inbox, Wallet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { CopyableCredentialBox } from '../components/ui/CopyableCredentialBox'

type OrdersFilter = 'all' | 'completed' | 'received'

interface OrderItemRow {
  id: string
  product_title: string
  variant_name?: string | null
  customer_input?: string | null
  delivered_data?: string | null
  quantity: number
  unit_price: number
}

interface OrderRow {
  id: string
  total_amount: number
  status: string
  customer_note: string | null
  admin_note?: string | null
  delivery_data: string | null
  created_at: string
  order_items?: OrderItemRow[]
}

const STATUS_TABS = [
  'all',
  'pending',
  'processing',
  'completed',
  'received',
  'cancelled',
  'refunded',
] as const

export function OrdersPage({ filter }: { filter: OrdersFilter }) {
  const navigate = useNavigate()
  const { user, availableBalance, heldBalance, loading: authLoading } = useAuth()
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [statusTab, setStatusTab] = useState<string>(filter === 'all' ? 'all' : filter)
  const [loading, setLoading] = useState(false)
  const [markingId, setMarkingId] = useState<string | null>(null)

  const reloadOrders = useCallback(async (uid: string) => {
    setLoading(true)
    let query = supabase
      .from('orders')
      .select(
        '*, order_items(id, product_title, variant_name, customer_input, delivered_data, quantity, unit_price)',
      )
      .eq('user_id', uid)
      .order('created_at', { ascending: false })

    if (filter === 'completed') {
      query = query.eq('status', 'completed')
    } else if (filter === 'received') {
      query = query.in('status', ['completed', 'received'])
    }

    const { data } = await query
    if (data) setOrders(data as unknown as OrderRow[])
    setLoading(false)
  }, [filter])

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth')
      return
    }
    if (!user?.id) return
    let active = true
    let query = supabase
      .from('orders')
      .select(
        '*, order_items(id, product_title, variant_name, customer_input, delivered_data, quantity, unit_price)',
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (filter === 'completed') {
      query = query.eq('status', 'completed')
    } else if (filter === 'received') {
      query = query.in('status', ['completed', 'received'])
    }

    query.then(({ data }) => {
      if (active && data) setOrders(data as unknown as OrderRow[])
    })
    return () => {
      active = false
    }
  }, [authLoading, user, filter, navigate])

  const filteredOrders = useMemo(() => {
    if (filter !== 'all' || statusTab === 'all') return orders
    return orders.filter((o) => o.status === statusTab)
  }, [orders, filter, statusTab])

  const handleMarkReceived = async (orderId: string) => {
    if (!user) return
    setMarkingId(orderId)
    const { error } = await supabase
      .from('orders')
      .update({ status: 'received' })
      .eq('id', orderId)
      .eq('user_id', user.id)
      .eq('status', 'completed')

    if (!error) {
      await reloadOrders(user.id)
    }
    setMarkingId(null)
  }

  const pageTitle =
    filter === 'completed'
      ? 'Completed Orders'
      : filter === 'received'
        ? 'Received & Delivered'
        : 'My Orders & History'

  const PageIcon =
    filter === 'completed'
      ? CheckCircle2
      : filter === 'received'
        ? Inbox
        : Package

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PageIcon className="h-5 w-5 text-purple-400" />
            <h1 className="text-xl font-extrabold">{pageTitle}</h1>
          </div>

          <button
            type="button"
            onClick={() => navigate('/add-balance')}
            className="flex items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/40 px-3 py-1.5 text-xs hover:bg-purple-900/40"
          >
            <Wallet className="h-4 w-4 text-purple-400" />
            <span className="font-bold text-white">
              ৳ {availableBalance.toFixed(2)}
            </span>
            {heldBalance > 0 && (
              <span className="text-[10px] text-amber-300">
                (Hold: ৳ {heldBalance.toFixed(0)})
              </span>
            )}
          </button>
        </div>

        {/* Reference-style Order Status Filter Tabs */}
        {filter === 'all' && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {STATUS_TABS.map((tab) => {
              const count =
                tab === 'all'
                  ? orders.length
                  : orders.filter((o) => o.status === tab).length
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusTab(tab)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold capitalize transition ${
                    statusTab === tab
                      ? 'bg-purple-600 text-white'
                      : 'border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab} ({count})
                </button>
              )
            })}
          </div>
        )}

        {loading ? (
          <p className="text-xs text-zinc-400">Loading orders...</p>
        ) : filteredOrders.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-center">
            <p className="text-sm text-zinc-400">No orders in this section yet.</p>
            <button
              type="button"
              onClick={() => navigate('/products')}
              className="mt-4 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500"
            >
              Shop Now
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOrders.map((order) => (
              <div
                key={order.id}
                className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-white">
                      #ORD-{order.id.slice(0, 6).toUpperCase()} • ৳{' '}
                      {Number(order.total_amount).toFixed(2)}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {new Date(order.created_at).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase ${
                      order.status === 'completed' || order.status === 'received'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : order.status === 'cancelled' || order.status === 'refunded'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-purple-500/15 text-purple-300'
                    }`}
                  >
                    {order.status}
                  </span>
                </div>

                {order.order_items && order.order_items.length > 0 && (
                  <div className="space-y-2 rounded-xl bg-zinc-900/70 p-3 text-xs">
                    {order.order_items.map((item) => (
                      <div key={item.id} className="space-y-1">
                        <div className="flex justify-between gap-2">
                          <span className="font-medium text-zinc-200">
                            {item.product_title}
                            {item.variant_name ? ` (${item.variant_name})` : ''} ×{' '}
                            {item.quantity}
                          </span>
                          <span className="shrink-0 text-zinc-400">
                            ৳ {(Number(item.unit_price) * item.quantity).toFixed(2)}
                          </span>
                        </div>
                        {item.customer_input && (
                          <p className="text-[11px] text-purple-300">
                            Submitted: {item.customer_input}
                          </p>
                        )}
                        {item.delivered_data && (
                          <CopyableCredentialBox
                            title="Delivered Account / Credentials"
                            data={item.delivered_data}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {order.delivery_data &&
                  !(order.order_items ?? []).some((i) => i.delivered_data) && (
                    <CopyableCredentialBox
                      title="Digital Delivery Info"
                      data={order.delivery_data}
                    />
                  )}

                {order.admin_note && (
                  <p className="text-[11px] text-zinc-400">
                    Admin Note: <span className="text-zinc-200">{order.admin_note}</span>
                  </p>
                )}

                {order.status === 'completed' && (
                  <button
                    type="button"
                    disabled={markingId === order.id}
                    onClick={() => handleMarkReceived(order.id)}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                  >
                    {markingId === order.id ? 'Updating...' : 'Mark as Received'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
