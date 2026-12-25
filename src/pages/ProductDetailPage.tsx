import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  Check,
  Minus,
  Plus,
  ShoppingCart,
  Sparkles,
} from 'lucide-react'
import {
  fetchPublicProductById,
  fetchPublicProductVariants,
} from '../services/catalogService'
import { supabase } from '../lib/supabase'
import { validateGmailAddress } from '../lib/validation'
import type { PublicProduct, PublicProductVariant } from '../types/database'
import { useCart } from '../hooks/useCart'

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { addToCart, totalItems } = useCart()

  const [product, setProduct] = useState<PublicProduct | null>(null)
  const [variants, setVariants] = useState<PublicProductVariant[]>([])
  const [selectedVariantId, setSelectedVariantId] = useState<string>('')
  const [customerInput, setCustomerInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshProduct = useCallback(async (pid: string) => {
    try {
      const [prod, vars] = await Promise.all([
        fetchPublicProductById(pid),
        fetchPublicProductVariants(pid),
      ])
      setProduct(prod)
      setVariants(vars)
      setSelectedVariantId((prev) =>
        prev && vars.some((v) => v.id === prev) ? prev : vars[0]?.id ?? '',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!id) return
    refreshProduct(id)

    const onFocus = () => refreshProduct(id)
    window.addEventListener('focus', onFocus)

    const channel = supabase
      .channel(`product-detail-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products', filter: `id=eq.${id}` }, () => refreshProduct(id))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants', filter: `product_id=eq.${id}` }, () => refreshProduct(id))
      .subscribe()

    return () => {
      window.removeEventListener('focus', onFocus)
      supabase.removeChannel(channel)
    }
  }, [id, refreshProduct])

  const selectedVariant = variants.find((v) => v.id === selectedVariantId) ?? null
  const displayPrice = selectedVariant
    ? Number(selectedVariant.price)
    : Number(product?.price ?? 0)
  const displayStock = selectedVariant
    ? Number(selectedVariant.stock)
    : Number(product?.stock ?? 0)
  const inStock = displayStock > 0

  const validateAndBuildPayload = () => {
    if (!product || !inStock) return null
    setError(null)
    let normalizedInput: string | null = customerInput.trim() || null
    if (product.requires_customer_input) {
      const label = product.customer_input_label || 'required info'
      if (label.toLowerCase().includes('gmail')) {
        const gmailCheck = validateGmailAddress(customerInput)
        if (!gmailCheck.valid) {
          setError(gmailCheck.error ?? 'Enter a valid @gmail.com address.')
          return null
        }
        normalizedInput = gmailCheck.normalized
      } else if (!normalizedInput) {
        setError(`Please enter ${label}.`)
        return null
      }
    }
    return {
      product,
      variantId: selectedVariant?.id ?? null,
      variantName: selectedVariant?.name ?? null,
      unitPrice: displayPrice,
      maxStock: displayStock,
      quantity,
      customerInput: normalizedInput,
    }
  }

  const handleAdd = () => {
    const payload = validateAndBuildPayload()
    if (!payload) return
    addToCart(payload)
    setAdded(true)
  }

  const handleBuyNow = () => {
    const payload = validateAndBuildPayload()
    if (!payload) return
    addToCart(payload)
    navigate('/checkout')
  }

  const expectsGmail = Boolean(
    product?.customer_input_label?.toLowerCase().includes('gmail'),
  )

  return (
    <div className="min-h-screen bg-black px-4 pt-5 pb-28 text-white">
      <div className="mx-auto max-w-3xl space-y-5">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>

        {id && loading ? (
          <div className="h-80 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-950" />
        ) : !product ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-center">
            <p className="text-sm text-zinc-300">This product is not available.</p>
            <button
              type="button"
              onClick={() => navigate('/products')}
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
                  {product.delivery_mode === 'manual'
                    ? 'Manual Approval'
                    : product.delivery_mode === 'auto_sheet'
                      ? 'Auto Delivery (Google Sheets)'
                      : 'Instant Auto Delivery'}
                </span>
                <span
                  className={inStock ? 'text-emerald-300' : 'font-semibold text-red-400'}
                >
                  {inStock ? `In stock: ${displayStock}` : 'Out of stock'}
                </span>
              </div>

              <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                {product.title}
              </h1>

              <p className="text-sm leading-relaxed whitespace-pre-line text-zinc-300">
                {product.description || 'Digital product / online service'}
              </p>

              {product.credential_format !== 'text' && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-3.5 py-2.5 text-xs text-zinc-300">
                  Delivery Format:{' '}
                  <span className="font-mono font-semibold text-purple-300">
                    {product.credential_format === 'uid_pass_2fa'
                      ? 'UID | Password | 2FA'
                      : product.credential_format === 'gmail_pass'
                        ? 'Gmail | Password'
                        : 'Gmail/Username | Password | Token'}
                  </span>
                </div>
              )}

              {variants.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-zinc-300">
                    Select Duration / Plan
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedVariantId(v.id)
                          setQuantity(1)
                        }}
                        className={`rounded-xl border p-3 text-center transition ${
                          selectedVariantId === v.id
                            ? 'border-purple-500 bg-purple-600/20 text-white'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        <p className="text-xs font-bold">{v.name}</p>
                        <p className="mt-0.5 text-xs text-purple-300">
                          ৳ {Number(v.price).toFixed(0)}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {product.requires_customer_input && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                    {product.customer_input_label || 'Required Information'} *
                  </label>
                  <input
                    type={expectsGmail ? 'email' : 'text'}
                    required
                    value={customerInput}
                    onChange={(e) => {
                      setCustomerInput(e.target.value)
                      if (error) setError(null)
                    }}
                    placeholder={
                      expectsGmail ? 'e.g. yourname@gmail.com' : 'Enter required details'
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-zinc-400">
                    Order stays Pending until Admin activates &amp; approves it.
                  </p>
                </div>
              )}

              {error && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between border-t border-zinc-800 pt-4">
                <span className="text-2xl font-extrabold text-white">
                  ৳ {displayPrice.toFixed(0)}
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
                    disabled={!inStock || quantity >= displayStock}
                    onClick={() =>
                      setQuantity((q) => Math.min(displayStock, q + 1))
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
