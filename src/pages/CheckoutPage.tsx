import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Wallet, ArrowLeft, Loader2, ShoppingBag } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useCart } from '../hooks/useCart'
import {
  fetchPublicProductById,
  fetchPublicProductVariants,
} from '../services/catalogService'

export function CheckoutPage() {
  const navigate = useNavigate()
  const { user, availableBalance, heldBalance, loading: authLoading, refreshUserData } =
    useAuth()
  const { items, subtotal, addToCart, removeFromCart, clearCart } = useCart()

  const [customerNote, setCustomerNote] = useState('')
  const [placing, setPlacing] = useState(false)
  const [syncNotice, setSyncNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth')
    }
  }, [authLoading, user, navigate])

  // Re-sync cart prices & stock from live DB so Admin updates are always reflected
  useEffect(() => {
    if (items.length === 0) return
    let active = true
    ;(async () => {
      let changed = false
      for (const item of items) {
        try {
          const liveProd = await fetchPublicProductById(item.product.id)
          if (!active) return
          if (!liveProd) {
            removeFromCart(item.key)
            changed = true
            continue
          }
          let livePrice = Number(liveProd.price)
          let liveStock = Number(liveProd.stock)
          if (item.variantId) {
            const vars = await fetchPublicProductVariants(liveProd.id)
            const matched = vars.find((v) => v.id === item.variantId)
            if (matched) {
              livePrice = Number(matched.price)
              liveStock = Number(matched.stock)
            }
          }
          if (livePrice !== Number(item.unitPrice) || liveStock !== Number(item.maxStock)) {
            if (liveStock > 0) {
              addToCart({
                product: liveProd,
                variantId: item.variantId,
                variantName: item.variantName,
                unitPrice: livePrice,
                maxStock: liveStock,
                quantity: 0,
                customerInput: item.customerInput,
              })
            }
            changed = true
          }
        } catch {
          // ignore transient errors; server RPC validates price/stock authoritatively
        }
      }
      if (active && changed) {
        setSyncNotice('Cart prices/stock were refreshed with the latest store updates.')
      }
    })()
    return () => {
      active = false
    }
    // Run once on mount to avoid looping
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hasEnoughBalance = availableBalance >= subtotal

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || items.length === 0) return

    setError(null)
    if (!hasEnoughBalance) {
      setError('Insufficient available wallet balance. Please add balance first.')
      return
    }

    setPlacing(true)
    try {
      const payloadItems = items.map((i) => ({
        product_id: i.product.id,
        variant_id: i.variantId ?? null,
        quantity: i.quantity,
        customer_input: i.customerInput ?? null,
      }))

      const { error: rpcErr } = await supabase.rpc('place_wallet_order', {
        p_items: payloadItems,
        p_customer_note: customerNote.trim() || null,
      })

      if (rpcErr) throw new Error(rpcErr.message)

      // Trigger post-delivery Google Sheets row removal if any auto_sheet items sold
      supabase.functions
        .invoke('sheets-sync', { body: { direction: 'remove' } })
        .catch(() => {
          // Safe fallback: DB already marked row as pending_delete for retry
        })

      clearCart()
      await refreshUserData()
      navigate('/orders')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to place order')
    } finally {
      setPlacing(false)
    }
  }

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-zinc-400">
        Loading checkout...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Store
          </button>
          <div className="flex items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/40 px-3 py-1.5">
            <Wallet className="h-4 w-4 text-purple-400" />
            <span className="text-xs text-zinc-300">Available:</span>
            <span className="text-sm font-bold text-white">
              ৳ {availableBalance.toFixed(2)}
            </span>
            {heldBalance > 0 && (
              <span className="text-[10px] text-amber-300">
                (Hold: ৳ {heldBalance.toFixed(0)})
              </span>
            )}
          </div>
        </div>

        <h1 className="text-xl font-extrabold">Wallet Checkout</h1>

        {syncNotice && (
          <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-4 py-2.5 text-xs text-purple-200">
            {syncNotice}
          </div>
        )}

        {items.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-center">
            <ShoppingBag className="mx-auto h-8 w-8 text-zinc-500" />
            <p className="mt-2 text-sm text-zinc-400">Your cart is empty.</p>
            <button
              type="button"
              onClick={() => navigate('/products')}
              className="mt-4 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500"
            >
              Browse Products
            </button>
          </div>
        ) : (
          <form onSubmit={handlePlaceOrder} className="space-y-4">
            <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
              <h2 className="text-sm font-bold text-zinc-200">Order Summary</h2>
              {items.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between border-b border-zinc-800/70 pb-2.5 text-xs last:border-none last:pb-0"
                >
                  <div>
                    <p className="font-semibold text-white">
                      {item.product.title}
                      {item.variantName ? ` (${item.variantName})` : ''}
                    </p>
                    <p className="text-zinc-400">
                      ৳ {Number(item.unitPrice).toFixed(0)} × {item.quantity}
                    </p>
                    {item.customerInput && (
                      <p className="text-purple-300">Info: {item.customerInput}</p>
                    )}
                  </div>
                  <span className="font-bold text-purple-300">
                    ৳ {(Number(item.unitPrice) * item.quantity).toFixed(2)}
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between border-t border-zinc-800 pt-3 text-sm font-extrabold">
                <span>Total Payable</span>
                <span className="text-lg text-white">৳ {subtotal.toFixed(2)}</span>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Delivery Email / Account Note (Optional)
              </label>
              <input
                type="text"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="e.g. Optional note for Admin"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                {error}
              </div>
            )}

            {!hasEnoughBalance ? (
              <button
                type="button"
                onClick={() => navigate('/add-balance')}
                className="w-full rounded-xl bg-amber-600 py-3 text-sm font-bold text-white hover:bg-amber-500"
              >
                Insufficient Balance — Add Balance (Need ৳{' '}
                {(subtotal - availableBalance).toFixed(2)} more)
              </button>
            ) : (
              <button
                type="submit"
                disabled={placing}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 py-3 text-sm font-bold text-white transition hover:bg-purple-500 disabled:opacity-50"
              >
                {placing && <Loader2 className="h-4 w-4 animate-spin" />}
                {placing
                  ? 'Processing Wallet Payment...'
                  : `Pay ৳ ${subtotal.toFixed(2)} from Wallet`}
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
