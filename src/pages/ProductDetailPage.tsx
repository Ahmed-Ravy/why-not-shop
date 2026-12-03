import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  Check,
  Minus,
  Plus,
  ShoppingCart,
  Sparkles,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Product } from '../types/database'
import { useCart } from '../features/cart/CartContext'

// The purchase cost is never requested on the public product page.
type PublicProduct = Omit<Product, 'purchase_cost'>

const PUBLIC_COLUMNS =
  'id, category_id, title, slug, description, price, stock, image_url, delivery_type, is_featured, is_active, created_at, updated_at'

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { addToCart, totalItems } = useCart()

  const [product, setProduct] = useState<PublicProduct | null>(null)
  const [loading, setLoading] = useState(true)
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)

  useEffect(() => {
    let active = true

    async function loadProduct() {
      const { data } = await supabase
        .from('products')
        .select(PUBLIC_COLUMNS)
        .eq('id', id ?? '')
        .maybeSingle()

      if (!active) return
      setProduct((data as unknown as PublicProduct | null) ?? null)
      setLoading(false)
    }

    loadProduct()
    return () => {
      active = false
    }
  }, [id])

  const inStock = (product?.stock ?? 0) > 0

  const handleAdd = () => {
    if (!product || !inStock) return
    addToCart({ ...product, purchase_cost: 0 }, quantity)
    setAdded(true)
  }

  const handleBuyNow = () => {
    if (!product || !inStock) return
    addToCart({ ...product, purchase_cost: 0 }, quantity)
    navigate('/checkout')
  }

  return (
    <div className="min-h-screen bg-black px-4 pt-5 pb-28 text-white">
      <div className="mx-auto max-w-3xl space-y-5">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to store
        </button>

        {loading ? (
          <div className="h-80 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-950" />
        ) : !product ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-center">
            <p className="text-sm text-zinc-300">This product is not available.</p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-4 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500"
            >
              Browse products
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950">
            <div className="flex h-56 items-center justify-center overflow-hidden bg-gradient-to-br from-purple-950/40 to-zinc-900 sm:h-72">
              {product.image_url ? (
                <img
                  src={product.image_url}
                  alt={product.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Sparkles className="h-14 w-14 text-purple-400/70" />
              )}
            </div>

            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="rounded bg-purple-500/10 px-2 py-0.5 font-medium text-purple-300 uppercase">
                  {product.delivery_type} delivery
                </span>
                <span
                  className={inStock ? 'text-emerald-300' : 'font-semibold text-red-400'}
                >
                  {inStock ? `In stock: ${product.stock}` : 'Out of stock'}
                </span>
              </div>

              <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                {product.title}
              </h1>

              <p className="text-sm leading-relaxed whitespace-pre-line text-zinc-300">
                {product.description || 'Digital product / online service'}
              </p>

              <div className="flex items-center justify-between border-t border-zinc-800 pt-4">
                <span className="text-2xl font-extrabold text-white">
                  ৳ {Number(product.price).toFixed(0)}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!inStock || quantity <= 1}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="rounded-lg border border-zinc-700 p-1.5 hover:bg-zinc-800 disabled:opacity-40"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-bold">{quantity}</span>
                  <button
                    type="button"
                    disabled={!inStock || quantity >= product.stock}
                    onClick={() =>
                      setQuantity((q) => Math.min(product.stock, q + 1))
                    }
                    className="rounded-lg border border-zinc-700 p-1.5 hover:bg-zinc-800 disabled:opacity-40"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!inStock}
                  onClick={handleAdd}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-purple-500/50 bg-purple-600/20 py-3 text-sm font-bold text-purple-200 hover:bg-purple-600/30 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ShoppingCart className="h-4 w-4" />
                  {inStock ? 'Add to Cart' : 'Out of Stock'}
                </button>
                <button
                  type="button"
                  disabled={!inStock}
                  onClick={handleBuyNow}
                  className="rounded-xl bg-purple-600 py-3 text-sm font-bold text-white hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Buy Now
                </button>
              </div>

              {added && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="h-4 w-4" /> Added to cart ({totalItems}{' '}
                    {totalItems === 1 ? 'item' : 'items'} total)
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/checkout')}
                    className="font-bold underline"
                  >
                    Go to checkout
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default ProductDetailPage