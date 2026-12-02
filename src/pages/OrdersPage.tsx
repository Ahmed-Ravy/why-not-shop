import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Package, CheckCircle2, Inbox, KeyRound, Wallet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../features/auth/AuthContext'

type OrdersFilter = 'all' | 'completed' | 'received'

interface OrderItemRow {
  id: string
  product_title: string
  quantity: number
  unit_price: number
}

interface OrderRow {
  id: string
  total_amount: number
  status: string
  customer_note: string | null
  delivery_data: string | null
  created_at: string
  order_items?: OrderItemRow[]
}

export function OrdersPage({ filter }: { filter: OrdersFilter }) {
  const navigate = useNavigate()
  const { user, wallet, loading: authLoading } = useAuth()
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [loading, setLoading] = useState(false)
  const [markingId, setMarkingId] = useState<string | null>(null)

  const loadOrders = useCallback(async () => {
    if (!user) return
    setLoading(true)
    let query = supabase
      .from('orders')
      .select('*, order_items(id, product_title, quantity, unit_price)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (filter === 'completed') {
      query = query.eq('status', 'completed')
    } else if (filter === 'received') {
      query = query.eq('status', 'received')
    }

    const { data } = await query
    if (data) setOrders(data as unknown as OrderRow[])
    setLoading(false)
  }, [user, filter])

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth')
    } else if (user) {
      loadOrders()
    }
  }, [authLoading, user, navigate, loadOrders])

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
      await loadOrders()
    }
    setMarkingId(null)
  }

  const pageTitle =
    filter === 'completed'
      ? 'Completed Orders'
      : filter === 'received'
        ? 'Received Orders'
        : 'All Orders & Delivery'

  const PageIcon =
    filter === 'completed'
      ? CheckCircle2
      : filter === 'received'
        ? Inbox
        : Package

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PageIcon className="h-5 w-5 text-purple-400" />
            <h1 className="text-xl font-extrabold">{pageTitle}</h1>
          </div>

          <button
            type="button"
            onClick={() => navigate('/add-balance')}
            className="flex items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/40 px-3 py-1.5 hover:bg-purple-900/40"
          >
            <Wallet className="h-4 w-4 text-purple-400" />
            <span className="text-xs text-zinc-300">Balance:</span>
            <span className="text-sm font-bold text-white">
              ৳ {Number(wallet?.balance ?? 0).toFixed(2)}
            </span>
          </button>
        </div>

        {loading ? (
          <p className="text-xs text-zinc-400">Loading orders...</p>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-center">
            <p className="text-sm text-zinc-400">No orders in this section yet.</p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-4 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500"
            >
              Shop Now
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <div
                key={order.id}
                className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-white">
                      Order #{order.id.slice(0, 8)} • ৳{' '}
                      {Number(order.total_amount).toFixed(2)}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {new Date(order.created_at).toLocaleString()}
                    </p>
                  </div>
                  <span className="rounded-full bg-purple-500/15 px-3 py-1 text-xs font-semibold uppercase text-purple-300">
                    {order.status}
                  </span>
                </div>

                {order.order_items && order.order_items.length > 0 && (
                  <div className="space-y-1 rounded-xl bg-zinc-900/70 p-3 text-xs">
                    {order.order_items.map((item) => (
                      <div key={item.id} className="flex justify-between">
                        <span className="text-zinc-200">
                          {item.product_title} × {item.quantity}
                        </span>
                        <span className="text-zinc-400">
                          ৳ {(Number(item.unit_price) * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {order.delivery_data && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-emerald-300">
                      <KeyRound className="h-3.5 w-3.5" /> Digital Delivery Info
                    </p>
                    <p className="mt-1 font-mono text-emerald-100 select-all">
                      {order.delivery_data}
                    </p>
                  </div>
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