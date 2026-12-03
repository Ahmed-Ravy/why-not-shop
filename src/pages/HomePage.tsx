import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  Search,
  ShoppingCart,
  Sparkles,
  Plus,
  Minus,
  Trash2,
  X,
  Wallet,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Category, Product } from '../types/database'
import { useAuth } from '../features/auth/AuthContext'
import { useCart } from '../features/cart/CartContext'

export function HomePage() {
  const navigate = useNavigate()
  const { user, wallet, isStaff } = useAuth()
  const {
    items,
    totalItems,
    subtotal,
    addToCart,
    updateQuantity,
    removeFromCart,
  } = useCart()

  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [cartOpen, setCartOpen] = useState(false)

  useEffect(() => {
    async function loadStoreData() {
      setLoading(true)
      const [catRes, prodRes] = await Promise.all([
        supabase
          .from('categories')
          .select('*')
          .eq('is_active', true)
          .order('name'),
        supabase
          .from('products')
          .select('*')
          .eq('is_active', true)
          .order('is_featured', { ascending: false })
          .order('created_at', { ascending: false }),
      ])

      if (catRes.data) setCategories(catRes.data as Category[])
      if (prodRes.data) setProducts(prodRes.data as Product[])
      setLoading(false)
    }

    loadStoreData()
  }, [])

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesCat =
        selectedCategory === 'all' || p.category_id === selectedCategory
      const q = searchQuery.trim().toLowerCase()
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q)
      return matchesCat && matchesSearch
    })
  }, [products, selectedCategory, searchQuery])

  return (
    <div className="min-h-screen bg-black pb-24 text-white">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-black/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div>
            <span className="text-base font-extrabold tracking-wide text-purple-400">
              WHY NOT SHOP
            </span>
            <p className="text-[11px] text-zinc-400">
              Digital Products &amp; Services
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isStaff && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                Admin
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => navigate('/add-balance')}
                className="flex items-center gap-1.5 rounded-lg border border-purple-500/30 bg-purple-950/50 px-2.5 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-900/50"
              >
                <Wallet className="h-3.5 w-3.5 text-purple-400" />
                <span>৳ {Number(wallet?.balance ?? 0).toFixed(0)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/auth')}
                className="rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500"
              >
                Login
              </button>
            )}

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-200 hover:border-purple-500/50"
              aria-label="Open Cart"
            >
              <ShoppingCart className="h-4 w-4" />
              {totalItems > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-purple-600 px-1 text-[10px] font-bold text-white">
                  {totalItems}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-5">
        {/* Hero Banner */}
        <section className="rounded-2xl border border-purple-500/25 bg-gradient-to-br from-purple-950/60 via-zinc-950 to-zinc-950 p-5 sm:p-7">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1 text-xs font-medium text-purple-300">
            <Sparkles className="h-3.5 w-3.5" /> Instant Wallet Checkout
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Premium Digital Products &amp; Instant Services
          </h1>
          <p className="mt-2 max-w-xl text-sm text-zinc-400">
            Add balance via bKash, Nagad, or Binance, then order digital subscriptions, software &amp; services directly from your wallet.
          </p>
        </section>

        {/* Search & Category Filter */}
        <section className="space-y-3">
          <div className="relative">
            <Search className="absolute top-3 left-3.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search digital products, subscriptions, services..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-4 pl-10 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                selectedCategory === 'all'
                  ? 'bg-purple-600 text-white'
                  : 'border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              All Items
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  selectedCategory === cat.id
                    ? 'bg-purple-600 text-white'
                    : 'border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </section>

        {/* Products Grid */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Most Popular</h2>
            <span className="text-xs text-zinc-400">
              {filteredProducts.length} items
            </span>
          </div>

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-48 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-950"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-center text-sm text-zinc-400">
              No matching products found.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-950 p-4 transition hover:border-purple-500/40"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`View details of ${product.title}`}
                    onClick={() => navigate(`/product/${product.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') navigate(`/product/${product.id}`)
                    }}
                    className="cursor-pointer"
                  >
                    <div className="mb-3 flex h-28 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-purple-950/40 to-zinc-900">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Sparkles className="h-8 w-8 text-purple-400/70" />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="rounded bg-purple-500/10 px-2 py-0.5 font-medium text-purple-300 uppercase">
                        {product.delivery_type}
                      </span>
                      <span className="text-zinc-400">
                        Stock: {product.stock}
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
                      ৳ {Number(product.price).toFixed(0)}
                    </span>
                    <button
                      type="button"
                      disabled={product.stock <= 0}
                      onClick={() => addToCart(product, 1)}
                      className="rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {product.stock > 0 ? 'Add to Cart' : 'Out of Stock'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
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
                items.map(({ product, quantity }) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {product.title}
                      </p>
                      <p className="text-xs text-purple-300">
                        ৳ {(Number(product.price) * quantity).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateQuantity(product.id, quantity - 1)}
                        className="rounded-lg border border-zinc-700 p-1 hover:bg-zinc-800"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(product.id, quantity + 1)}
                        className="rounded-lg border border-zinc-700 p-1 hover:bg-zinc-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromCart(product.id)}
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