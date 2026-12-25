import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Search, ShoppingCart } from 'lucide-react'
import { TopHeader } from '../components/layout/TopHeader'
import { CategoryLogo } from '../components/ui/CategoryLogo'
import { useCart } from '../hooks/useCart'
import { supabase } from '../lib/supabase'
import {
  fetchPublicCategories,
  fetchPublicProducts,
} from '../services/catalogService'
import type { Category, PublicProduct } from '../types/database'

export function ProductsPage() {
  const { categorySlug } = useParams<{ categorySlug?: string }>()
  const navigate = useNavigate()
  const { addToCart } = useCart()

  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<PublicProduct[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const selectedSlug = categorySlug ?? 'all'

  const refreshCatalog = useCallback(async () => {
    try {
      const [cats, prods] = await Promise.all([
        fetchPublicCategories(),
        fetchPublicProducts(),
      ])
      setCategories(cats)
      setProducts(prods)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshCatalog()
    const onFocus = () => refreshCatalog()
    const onVis = () => {
      if (document.visibilityState === 'visible') refreshCatalog()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVis)

    const channel = supabase
      .channel('products-page-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, refreshCatalog)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, refreshCatalog)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'digital_inventory' }, refreshCatalog)
      .subscribe()

    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVis)
      supabase.removeChannel(channel)
    }
  }, [refreshCatalog])

  const mainCategories = useMemo(
    () => categories.filter((c) => !c.parent_id),
    [categories],
  )

  const activeCategory = useMemo(
    () => categories.find((c) => c.slug === selectedSlug) ?? null,
    [categories, selectedSlug],
  )

  const subCategories = useMemo(() => {
    if (!activeCategory) return []
    const rootId = activeCategory.parent_id ?? activeCategory.id
    return categories.filter((c) => c.parent_id === rootId)
  }, [categories, activeCategory])

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const allowedIds = new Set<string>()
    if (selectedSlug !== 'all' && activeCategory) {
      allowedIds.add(activeCategory.id)
      categories
        .filter((c) => c.parent_id === activeCategory.id)
        .forEach((child) => allowedIds.add(child.id))
    }
    return products.filter((p) => {
      const catMatch =
        selectedSlug === 'all' ||
        (p.category_id ? allowedIds.has(p.category_id) : false)
      const searchMatch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q)
      return catMatch && searchMatch
    })
  }, [products, categories, selectedSlug, activeCategory, searchQuery])

  return (
    <div className="min-h-screen bg-black pb-24 text-white">
      <TopHeader />
      <main className="mx-auto max-w-6xl space-y-5 px-4 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold">
              {activeCategory ? activeCategory.name : 'All Products'}
            </h1>
            <p className="text-xs text-zinc-400">
              {activeCategory?.description ||
                'Browse Facebook IDs, YouTube Premium, VPN & Gmail accounts'}
            </p>
          </div>
          <span className="text-xs text-zinc-400">
            {filteredProducts.length} items
          </span>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute top-3 left-3.5 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products..."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-4 pl-10 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
          />
        </div>

        {/* Main Categories */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => navigate('/products')}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              selectedSlug === 'all'
                ? 'bg-purple-600 text-white'
                : 'border border-zinc-800 bg-zinc-950 text-zinc-300'
            }`}
          >
            All
          </button>
          {mainCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() =>
                cat.slug === 'virtual-number'
                  ? navigate('/virtual-numbers')
                  : navigate(`/products/${cat.slug}`)
              }
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                selectedSlug === cat.slug || activeCategory?.parent_id === cat.id
                  ? 'bg-purple-600 text-white'
                  : 'border border-zinc-800 bg-zinc-950 text-zinc-300'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Sub-categories */}
        {subCategories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {subCategories.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => navigate(`/products/${sub.slug}`)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  selectedSlug === sub.slug
                    ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
                }`}
              >
                {sub.name}
              </button>
            ))}
          </div>
        )}

        {/* Product Grid */}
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
            No products found in this category yet.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filteredProducts.map((product) => {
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
                    <div className="mb-3 flex h-28 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-purple-950/40 to-zinc-900">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <CategoryLogo logoKey={cat?.logo_key} size="lg" />
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="rounded bg-purple-500/10 px-2 py-0.5 font-medium text-purple-300 uppercase">
                        {product.delivery_mode === 'manual' ? 'Manual' : 'Auto'}
                      </span>
                      <span className={inStock ? 'text-emerald-300' : 'text-red-400'}>
                        {hasVariants ? '1M/3M/6M' : `Stock: ${product.stock}`}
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
                        className="rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500"
                      >
                        Choose
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!inStock}
                        onClick={() => {
                          addToCart({
                            product,
                            unitPrice: Number(product.price),
                            maxStock: product.stock,
                          })
                          navigate('/checkout')
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-40"
                      >
                        <ShoppingCart className="h-3.5 w-3.5" /> Buy
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
