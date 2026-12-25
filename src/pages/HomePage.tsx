import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowRight,
  Headphones,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Wallet,
  X,
  Zap,
} from 'lucide-react'
import { TopHeader } from '../components/layout/TopHeader'
import { CategoryLogo } from '../components/ui/CategoryLogo'
import { ContactSupportBar } from '../components/ui/ContactSupportBar'
import { useAuth } from '../hooks/useAuth'
import { useCart } from '../hooks/useCart'
import {
  fetchPublicCategories,
  fetchPublicProducts,
} from '../services/catalogService'
import { supabase } from '../lib/supabase'
import type { Category, PublicProduct } from '../types/database'

const TRUST_ITEMS = [
  { icon: Zap, title: 'Instant Delivery', subtitle: 'Auto & Manual' },
  { icon: ShieldCheck, title: '100% Secure', subtitle: 'Your data is safe' },
  { icon: Headphones, title: '24/7 Support', subtitle: 'WhatsApp & Telegram' },
  { icon: RefreshCw, title: 'Auto Refund', subtitle: 'If OTP Not Received' },
]

const PRIMARY_SLUGS = [
  'facebook',
  'virtual-number',
  'youtube-premium',
  'vpn',
  'gmail',
]

export function HomePage() {
  const navigate = useNavigate()
  const { user, availableBalance, heldBalance } = useAuth()
  const { items, totalItems, subtotal, addToCart, updateQuantity, removeFromCart } =
    useCart()

  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<PublicProduct[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [cartOpen, setCartOpen] = useState(false)
  const [unreadAlerts, setUnreadAlerts] = useState(0)

  useEffect(() => {
    let active = true
    const runFetch = () => {
      Promise.all([fetchPublicCategories(), fetchPublicProducts()])
        .then(([cats, prods]) => {
          if (!active) return
          setCategories(cats)
          setProducts(prods)
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false)
        })
    }

    runFetch()

    const onFocus = () => runFetch()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runFetch()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    const channel = supabase
      .channel('home-catalog-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, runFetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, runFetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, runFetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'digital_inventory' }, runFetch)
      .subscribe()

    return () => {
      active = false
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
      supabase.removeChannel(channel)
    }
  }, [])

  useEffect(() => {
    if (!user) return
    let active = true
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false)
      .then(({ count }) => {
        if (active) setUnreadAlerts(count ?? 0)
      })
    return () => {
      active = false
    }
  }, [user])

  // Show strictly the 5 requested primary categories with logos on the Home grid
  const primaryCategories = categories.filter(
    (c) => !c.parent_id && PRIMARY_SLUGS.includes(c.slug),
  )
  const mainCategories =
    primaryCategories.length > 0
      ? [...primaryCategories].sort(
          (a, b) => PRIMARY_SLUGS.indexOf(a.slug) - PRIMARY_SLUGS.indexOf(b.slug),
        )
      : categories.filter((c) => !c.parent_id).slice(0, 5)

  // Prioritize core 5-category products ahead of legacy products; show all active matches
  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const coreCatIds = new Set(
      categories
        .filter((c) => {
          if (PRIMARY_SLUGS.includes(c.slug)) return true
          if (!c.parent_id) return false
          const parent = categories.find((p) => p.id === c.parent_id)
          return parent ? PRIMARY_SLUGS.includes(parent.slug) : false
        })
        .map((c) => c.id),
    )

    return products
      .filter((p) => {
        if (!q) return true
        return (
          p.title.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        const aCore = a.category_id && coreCatIds.has(a.category_id) ? 0 : 1
        const bCore = b.category_id && coreCatIds.has(b.category_id) ? 0 : 1
        if (aCore !== bCore) return aCore - bCore
        const aOrder = a.sort_order > 0 ? a.sort_order : 50
        const bOrder = b.sort_order > 0 ? b.sort_order : 50
        if (aOrder !== bOrder) return aOrder - bOrder
        return b.created_at.localeCompare(a.created_at)
      })
  }, [products, categories, searchQuery])

  const handleCategoryClick = (slug: string) => {
    if (slug === 'virtual-number') {
      navigate('/virtual-numbers')
    } else {
      navigate(`/products/${slug}`)
    }
  }

  return (
    <div className="min-h-screen bg-black pb-24 text-white">
      <TopHeader onOpenCart={() => setCartOpen(true)} unreadAlerts={unreadAlerts} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-5">
        {/* Hero Banner (existing black/zinc/purple palette + reference structure) */}
        <section className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-purple-500/25 bg-gradient-to-br from-purple-950/60 via-zinc-950 to-zinc-950 p-5 sm:p-7 lg:col-span-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1 text-xs font-medium text-purple-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Trusted Digital Product Shop
            </div>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Premium Digital Products &amp; Services
            </h1>
            <p className="mt-2 max-w-xl text-sm text-zinc-400">
              Facebook ID, Virtual Number (Live OTP), YouTube Premium, VPN, Gmail &amp; more — all in one secure platform.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/products')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-purple-500"
              >
                Shop Now <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/virtual-numbers')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-bold text-zinc-200 transition hover:border-purple-500/50"
              >
                Virtual Numbers
              </button>
            </div>
          </div>

          {/* Quick Wallet Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-purple-500/25 bg-gradient-to-br from-purple-950/40 via-zinc-950 to-zinc-950 p-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-300">
                  <Wallet className="h-4 w-4" /> My Wallet
                </span>
                {heldBalance > 0 && (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    Hold: ৳ {heldBalance.toFixed(0)}
                  </span>
                )}
              </div>
              <p className="mt-3 text-3xl font-extrabold text-white">
                ৳ {user ? availableBalance.toFixed(2) : '0.00'}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {user
                  ? 'Available for instant checkout & Live OTP'
                  : 'Sign in to add balance & place orders'}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => navigate(user ? '/add-balance' : '/auth')}
                className="rounded-xl bg-purple-600 py-2 text-xs font-bold text-white hover:bg-purple-500"
              >
                {user ? '+ Add Balance' : 'Login / Join'}
              </button>
              <button
                type="button"
                onClick={() => navigate(user ? '/wallet-history' : '/products')}
                className="rounded-xl border border-zinc-800 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 hover:border-purple-500/40"
              >
                {user ? 'History' : 'Browse'}
              </button>
            </div>
          </div>
        </section>

        {/* Trust Highlights Strip */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {TRUST_ITEMS.map(({ icon: Icon, title, subtitle }) => (
            <div
              key={title}
              className="flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950 p-3"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-600/15 text-purple-400">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-white">{title}</p>
                <p className="truncate text-[10px] text-zinc-400">{subtitle}</p>
              </div>
            </div>
          ))}
        </section>

        {/* 5 Main Categories with Logos + All Products */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Categories</h2>
            <button
              type="button"
              onClick={() => navigate('/products')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-purple-400 hover:text-purple-300"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {mainCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryClick(cat.slug)}
                className="flex flex-col items-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-center transition hover:border-purple-500/50 hover:bg-purple-950/15"
              >
                <CategoryLogo logoKey={cat.logo_key} size="lg" />
                <div>
                  <p className="text-xs font-bold text-white">{cat.name}</p>
                  <p className="mt-0.5 text-[10px] text-zinc-400">
                    {cat.subtitle || 'Explore'}
                  </p>
                </div>
              </button>
            ))}

            <button
              type="button"
              onClick={() => navigate('/products')}
              className="flex flex-col items-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-center transition hover:border-purple-500/50 hover:bg-purple-950/15"
            >
              <CategoryLogo logoKey="all" size="lg" />
              <div>
                <p className="text-xs font-bold text-white">All Products</p>
                <p className="mt-0.5 text-[10px] text-zinc-400">Explore All</p>
              </div>
            </button>
          </div>
        </section>

        {/* Search */}
        <section className="relative">
          <Search className="absolute top-3 left-3.5 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Facebook ID, YouTube Premium, VPN, Gmail..."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-4 pl-10 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
          />
        </section>

        {/* Products Grid */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Popular Products</h2>
            <button
              type="button"
              onClick={() => navigate('/products')}
              className="text-xs font-semibold text-purple-400 hover:text-purple-300"
            >
              {visibleProducts.length} items →
            </button>
          </div>

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-52 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-950"
                />
              ))}
            </div>
          ) : visibleProducts.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-center text-sm text-zinc-400">
              No matching products found.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {visibleProducts.map((product) => {
                const cat = categories.find((c) => c.id === product.category_id)
                const hasVariants = (product.variant_count ?? 0) > 0
                const inStock = hasVariants || product.stock > 0
                return (
                  <div
                    key={product.id}
                    className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-950 p-4 transition hover:border-purple-500/40"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/product/${product.id}`)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') navigate(`/product/${product.id}`)
                      }}
                      className="cursor-pointer"
                    >
                      <div className="relative mb-3 flex h-28 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-purple-950/40 to-zinc-900">
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <CategoryLogo logoKey={cat?.logo_key} size="lg" />
                        )}
                        {product.badge_label && (
                          <span className="absolute top-2 right-2 rounded-full bg-purple-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
                            {product.badge_label}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="rounded bg-purple-500/10 px-2 py-0.5 font-medium text-purple-300 uppercase">
                          {product.delivery_mode === 'manual' ? 'Manual' : 'Auto'}
                        </span>
                        <span
                          className={
                            inStock
                              ? 'rounded-full bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-300'
                              : 'rounded-full bg-red-500/10 px-2 py-0.5 font-semibold text-red-400'
                          }
                        >
                          {hasVariants
                            ? 'Multiple Plans'
                            : inStock
                              ? `In Stock (${product.stock})`
                              : 'Out of Stock'}
                        </span>
                      </div>

                      <h3 className="mt-2 line-clamp-1 text-sm font-bold text-white">
                        {product.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                        {product.description}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3">
                      <span className="text-base font-extrabold text-white">
                        {hasVariants ? 'From ' : ''}৳ {Number(product.price).toFixed(0)}
                      </span>
                      {hasVariants || product.requires_customer_input ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/product/${product.id}`)}
                          className="rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-purple-500"
                        >
                          Select Option
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!inStock}
                          onClick={() =>
                            addToCart({
                              product,
                              unitPrice: Number(product.price),
                              maxStock: product.stock,
                              quantity: 1,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ShoppingCart className="h-3.5 w-3.5" />
                          {inStock ? 'Buy Now' : 'Out'}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* Contact & Support Footer */}
        <ContactSupportBar />
        <div className="pb-2 text-center text-[11px] text-zinc-500">
          <button
            type="button"
            onClick={() => navigate('/privacy')}
            className="hover:text-zinc-300"
          >
            Privacy Policy
          </button>
          <span className="mx-2">•</span>
          <span>© {new Date().getFullYear()} WHY NOT SHOP</span>
        </div>
      </main>

      {/* Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-950 p-5 text-white">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h2 className="text-base font-bold">Shopping Cart ({totalItems})</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto py-4">
              {items.length === 0 ? (
                <p className="py-12 text-center text-sm text-zinc-400">
                  Your cart is empty. Add digital products to get started.
                </p>
              ) : (
                items.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {item.product.title}
                        {item.variantName ? ` (${item.variantName})` : ''}
                      </p>
                      {item.customerInput && (
                        <p className="truncate text-[11px] text-zinc-400">
                          {item.customerInput}
                        </p>
                      )}
                      <p className="text-xs text-purple-300">
                        ৳ {(Number(item.unitPrice) * item.quantity).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.key, item.quantity - 1)}
                        className="rounded-lg border border-zinc-700 p-1 hover:bg-zinc-800"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.key, item.quantity + 1)}
                        className="rounded-lg border border-zinc-700 p-1 hover:bg-zinc-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.key)}
                        className="ml-1 rounded-lg p-1 text-red-400 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-zinc-800 pt-4">
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-zinc-400">Subtotal</span>
                <span className="text-lg font-extrabold text-white">
                  ৳ {subtotal.toFixed(2)}
                </span>
              </div>
              <button
                type="button"
                disabled={items.length === 0}
                onClick={() => {
                  setCartOpen(false)
                  navigate('/checkout')
                }}
                className="w-full rounded-xl bg-purple-600 py-3 text-sm font-bold text-white transition hover:bg-purple-500 disabled:opacity-40"
              >
                Proceed to Wallet Checkout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
