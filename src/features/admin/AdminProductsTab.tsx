import { useState, type FormEvent } from 'react'
import { Database, Eye, EyeOff, ImagePlus, Save, Star, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { validateImageFile } from '../../lib/constants'
import type {
  Category,
  CredentialFormat,
  DeliveryMode,
  Product,
  ProductVariant,
} from '../../types/database'

const IMAGE_BUCKET = 'product-images'

async function uploadProductImage(file: File): Promise<string> {
  const ext =
    file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage
    .from(IMAGE_BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: '3600' })
  if (error) throw new Error(error.message)
  return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl
}

function imagePathFromUrl(url: string | null): string | null {
  if (!url) return null
  const marker = `/${IMAGE_BUCKET}/`
  const i = url.indexOf(marker)
  return i === -1 ? null : url.slice(i + marker.length)
}

interface ProductEditDraft {
  title: string
  description: string
  category_id: string
  badge_label: string
  price: string
  purchase_cost: string
  stock: string
  delivery_mode: DeliveryMode
  credential_format: CredentialFormat
  google_sheet_tab: string
  is_active: boolean
  is_featured: boolean
}

interface VariantEditDraft {
  price: string
  purchase_cost: string
  stock: string
  is_active: boolean
}

export function AdminProductsTab({
  products,
  categories,
  variantsByProduct,
  vaultCounts,
  isAdmin,
  onReload,
  onJumpToInventory,
  onStatus,
  onError,
}: {
  products: Product[]
  categories: Category[]
  variantsByProduct: Record<string, ProductVariant[]>
  vaultCounts: Record<string, number>
  isAdmin: boolean
  onReload: () => Promise<void>
  onJumpToInventory: (productId: string) => void
  onStatus: (msg: string) => void
  onError: (msg: string) => void
}) {
  const [title, setTitle] = useState('')
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '')
  const [price, setPrice] = useState('250')
  const [purchaseCost, setPurchaseCost] = useState('120')
  const [stock, setStock] = useState('20')
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('manual')
  const [credentialFormat, setCredentialFormat] =
    useState<CredentialFormat>('text')
  const [badgeLabel, setBadgeLabel] = useState('')
  const [googleSheetTab, setGoogleSheetTab] = useState('')
  const [description, setDescription] = useState('')
  const [newImageFile, setNewImageFile] = useState<File | null>(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, ProductEditDraft>>({})
  const [variantDrafts, setVariantDrafts] = useState<Record<string, VariantEditDraft>>({})

  const effectiveCategoryId = categoryId || categories[0]?.id || ''

  const getDraft = (p: Product): ProductEditDraft =>
    drafts[p.id] ?? {
      title: p.title,
      description: p.description ?? '',
      category_id: p.category_id ?? '',
      badge_label: p.badge_label ?? '',
      price: String(Number(p.price)),
      purchase_cost: String(Number(p.purchase_cost)),
      stock: String(p.stock),
      delivery_mode: p.delivery_mode,
      credential_format: p.credential_format,
      google_sheet_tab: p.google_sheet_tab ?? '',
      is_active: p.is_active,
      is_featured: p.is_featured,
    }

  const updateDraft = (p: Product, patch: Partial<ProductEditDraft>) => {
    const current = getDraft(p)
    setDrafts((prev) => ({
      ...prev,
      [p.id]: { ...current, ...patch },
    }))
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      onError('Product title is required.')
      return
    }
    const parsedPrice = Number(price)
    const parsedCost = Number(purchaseCost)
    const parsedStock = Math.floor(Number(stock))
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      onError('Enter a valid selling price (0 or more).')
      return
    }
    if (Number.isNaN(parsedCost) || parsedCost < 0) {
      onError('Enter a valid purchase cost (0 or more).')
      return
    }
    if (Number.isNaN(parsedStock) || parsedStock < 0) {
      onError('Enter a valid stock quantity (0 or more).')
      return
    }

    setCreating(true)
    const slug = `${title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}-${Date.now().toString().slice(-4)}`

    let imageUrl: string | null = null
    if (newImageFile) {
      const problem = validateImageFile(newImageFile)
      if (problem) {
        onError(problem)
        setCreating(false)
        return
      }
      try {
        imageUrl = await uploadProductImage(newImageFile)
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Image upload failed.')
        setCreating(false)
        return
      }
    }

    const { data, error } = await supabase
      .from('products')
      .insert({
        title: title.trim(),
        slug,
        category_id: effectiveCategoryId || null,
        description: description.trim() || 'Digital product / online service',
        price: parsedPrice,
        purchase_cost: parsedCost,
        stock: parsedStock,
        delivery_type: deliveryMode === 'manual' ? 'manual' : 'instant',
        delivery_mode: deliveryMode,
        credential_format: credentialFormat,
        google_sheet_tab:
          deliveryMode === 'auto_sheet' ? googleSheetTab.trim() || null : null,
        badge_label: badgeLabel.trim() || null,
        image_url: imageUrl,
        is_featured: true,
        is_active: true,
        sort_order: 10,
      })
      .select('id')

    if (error) {
      onError(error.message)
    } else if (!data || data.length === 0) {
      onError('Product could not be created. Admin permission is required.')
    } else {
      onStatus(
        deliveryMode === 'manual'
          ? 'New product added and is live on storefront!'
          : 'New auto-delivery product added! Add credentials in Stock / Sheets tab so it shows In Stock.',
      )
      setTitle('')
      setDescription('')
      setBadgeLabel('')
      setGoogleSheetTab('')
      setNewImageFile(null)
      setFileInputKey((k) => k + 1)
      await onReload()
    }
    setCreating(false)
  }

  const handleSave = async (p: Product) => {
    const d = getDraft(p)
    const nextTitle = d.title.trim()
    if (!nextTitle) {
      onError('Product title cannot be empty.')
      return
    }
    const nextPrice = Number(d.price)
    const nextCost = Number(d.purchase_cost)
    const nextStock = Math.floor(Number(d.stock))
    if (Number.isNaN(nextPrice) || nextPrice < 0) {
      onError('Enter a valid selling price.')
      return
    }
    if (Number.isNaN(nextCost) || nextCost < 0) {
      onError('Enter a valid purchase cost.')
      return
    }
    if (Number.isNaN(nextStock) || nextStock < 0) {
      onError('Enter a valid stock number.')
      return
    }

    setBusyId(p.id)
    const { data, error } = await supabase
      .from('products')
      .update({
        title: nextTitle,
        description: d.description.trim() || null,
        category_id: d.category_id || null,
        badge_label: d.badge_label.trim() || null,
        price: nextPrice,
        purchase_cost: nextCost,
        stock: nextStock,
        delivery_mode: d.delivery_mode,
        delivery_type: d.delivery_mode === 'manual' ? 'manual' : 'instant',
        credential_format: d.credential_format,
        google_sheet_tab:
          d.delivery_mode === 'auto_sheet' ? d.google_sheet_tab.trim() || null : null,
        is_active: d.is_active,
        is_featured: d.is_featured,
      })
      .eq('id', p.id)
      .select('id')

    if (error) {
      onError(error.message)
    } else if (!data || data.length === 0) {
      onError(
        'Update was blocked! Only accounts with role "admin" can update products.',
      )
    } else {
      // Clear local draft so fresh DB values render
      setDrafts((prev) => {
        const next = { ...prev }
        delete next[p.id]
        return next
      })
      onStatus(`Updated "${nextTitle}" — now live on Home & Products page!`)
      await onReload()
    }
    setBusyId(null)
  }

  const handleSaveVariant = async (p: Product, v: ProductVariant) => {
    const vd = variantDrafts[v.id] ?? {
      price: String(Number(v.price)),
      purchase_cost: String(Number(v.purchase_cost)),
      stock: String(v.stock),
      is_active: v.is_active,
    }
    const nextPrice = Number(vd.price)
    const nextCost = Number(vd.purchase_cost)
    const nextStock = Math.floor(Number(vd.stock))
    if (
      Number.isNaN(nextPrice) ||
      nextPrice < 0 ||
      Number.isNaN(nextCost) ||
      nextCost < 0 ||
      Number.isNaN(nextStock) ||
      nextStock < 0
    ) {
      onError('Enter valid non-negative price, cost, and stock for the plan.')
      return
    }

    setBusyId(v.id)
    const { data, error } = await supabase
      .from('product_variants')
      .update({
        price: nextPrice,
        purchase_cost: nextCost,
        stock: nextStock,
        is_active: vd.is_active,
      })
      .eq('id', v.id)
      .select('id')

    if (error) {
      onError(error.message)
    } else if (!data || data.length === 0) {
      onError('Variant update blocked! Admin role is required.')
    } else {
      // Sync parent product's base display price to lowest active variant price
      const siblings = variantsByProduct[p.id] ?? []
      const activePrices = siblings
        .map((s) =>
          s.id === v.id
            ? { active: vd.is_active, price: nextPrice }
            : { active: s.is_active, price: Number(s.price) },
        )
        .filter((x) => x.active)
        .map((x) => x.price)
      if (activePrices.length > 0) {
        const minPrice = Math.min(...activePrices)
        await supabase.from('products').update({ price: minPrice }).eq('id', p.id)
      }
      setVariantDrafts((prev) => {
        const next = { ...prev }
        delete next[v.id]
        return next
      })
      onStatus(`Updated plan "${v.name}" for "${p.title}" (৳${nextPrice}).`)
      await onReload()
    }
    setBusyId(null)
  }

  const handleChangeImage = async (p: Product, file: File | undefined) => {
    if (!file) return
    const problem = validateImageFile(file)
    if (problem) {
      onError(problem)
      return
    }
    setBusyId(p.id)
    try {
      const url = await uploadProductImage(file)
      const { data, error } = await supabase
        .from('products')
        .update({ image_url: url })
        .eq('id', p.id)
        .select('id')
      if (error) throw new Error(error.message)
      if (!data || data.length === 0) {
        throw new Error('Image update blocked! Admin role is required.')
      }
      const oldPath = imagePathFromUrl(p.image_url)
      if (oldPath) await supabase.storage.from(IMAGE_BUCKET).remove([oldPath])
      onStatus(`Image updated for "${p.title}".`)
      await onReload()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Image upload failed.')
    }
    setBusyId(null)
  }

  const handleDelete = async (p: Product) => {
    if (!window.confirm(`Delete "${p.title}" permanently?`)) return
    setBusyId(p.id)
    const { data, error } = await supabase
      .from('products')
      .delete()
      .eq('id', p.id)
      .select('id')
    if (error) onError(error.message)
    else if (!data || data.length === 0) onError('Only admins can delete products.')
    else {
      const oldPath = imagePathFromUrl(p.image_url)
      if (oldPath) await supabase.storage.from(IMAGE_BUCKET).remove([oldPath])
      onStatus(`Deleted "${p.title}".`)
      await onReload()
    }
    setBusyId(null)
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreate}
        className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-5"
      >
        <h2 className="text-sm font-bold text-white">
          Add New Product / Service (Auto or Manual)
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Product Title"
            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white"
          />
          <select
            value={effectiveCategoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={badgeLabel}
            onChange={(e) => setBadgeLabel(e.target.value)}
            placeholder="Badge (e.g. Best Seller)"
            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div>
            <label className="mb-1 block text-[10px] text-zinc-400">Sell (৳)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] text-zinc-400">Cost (৳)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={purchaseCost}
              onChange={(e) => setPurchaseCost(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] text-zinc-400">
              {deliveryMode === 'manual' ? 'Stock' : 'Initial (Vault=0)'}
            </label>
            <input
              type="number"
              min="0"
              value={stock}
              disabled={deliveryMode !== 'manual'}
              onChange={(e) => setStock(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white disabled:opacity-40"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] text-zinc-400">
              Delivery Mode
            </label>
            <select
              value={deliveryMode}
              onChange={(e) => setDeliveryMode(e.target.value as DeliveryMode)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
            >
              <option value="manual">Manual</option>
              <option value="auto_stock">Auto (Vault)</option>
              <option value="auto_sheet">Auto (Sheets)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] text-zinc-400">Format</label>
            <select
              value={credentialFormat}
              onChange={(e) =>
                setCredentialFormat(e.target.value as CredentialFormat)
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
            >
              <option value="text">Text</option>
              <option value="uid_pass_2fa">UID|Pass|2FA</option>
              <option value="gmail_pass">Gmail|Pass</option>
              <option value="user_pass_token">User|Pass|Token</option>
            </select>
          </div>
        </div>

        {deliveryMode === 'auto_sheet' && (
          <input
            type="text"
            value={googleSheetTab}
            onChange={(e) => setGoogleSheetTab(e.target.value)}
            placeholder="Google Sheet Tab Name (e.g. BM_New)"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs text-white"
          />
        )}

        <input
          key={fileInputKey}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => setNewImageFile(e.target.files?.[0] ?? null)}
          className="block w-full text-xs text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-purple-600/25 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-purple-200"
        />

        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short product description..."
          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white"
        />

        <button
          type="submit"
          disabled={creating}
          className="rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40"
        >
          {creating ? 'Saving...' : '+ Add Product'}
        </button>
      </form>

      <div className="space-y-4">
        {products.map((p) => {
          const d = getDraft(p)
          const isAuto =
            d.delivery_mode === 'auto_stock' || d.delivery_mode === 'auto_sheet'
          const liveVaultCount = vaultCounts[p.id] ?? 0
          const variants = variantsByProduct[p.id] ?? []

          return (
            <div
              key={p.id}
              className={`space-y-3 rounded-2xl border bg-zinc-950 p-4 text-xs ${
                d.is_active ? 'border-zinc-800' : 'border-zinc-800/50 opacity-75'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-900">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt={p.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImagePlus className="h-4 w-4 text-zinc-600" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">{p.title}</p>
                    <p className="text-[11px] text-zinc-400">
                      Mode:{' '}
                      <span className="text-purple-300">{p.delivery_mode}</span> •
                      Live Stock:{' '}
                      <span className="font-bold text-emerald-300">
                        {isAuto ? `${liveVaultCount} (Vault)` : p.stock}
                      </span>
                      {!p.is_active && (
                        <span className="ml-2 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                          HIDDEN
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateDraft(p, { is_featured: !d.is_featured })}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      d.is_featured
                        ? 'bg-purple-600/25 text-purple-200'
                        : 'bg-zinc-900 text-zinc-500'
                    }`}
                  >
                    <Star className="h-3 w-3" />
                    {d.is_featured ? 'Featured' : 'Normal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDraft(p, { is_active: !d.is_active })}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      d.is_active
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-red-500/15 text-red-300'
                    }`}
                  >
                    {d.is_active ? (
                      <>
                        <Eye className="h-3 w-3" /> Visible
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3 w-3" /> Hidden
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Editable Title, Category, Badge, Description */}
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={d.title}
                  onChange={(e) => updateDraft(p, { title: e.target.value })}
                  placeholder="Title"
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                />
                <select
                  value={d.category_id}
                  onChange={(e) => updateDraft(p, { category_id: e.target.value })}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={d.badge_label}
                  onChange={(e) => updateDraft(p, { badge_label: e.target.value })}
                  placeholder="Badge (optional)"
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                />
              </div>

              <input
                type="text"
                value={d.description}
                onChange={(e) => updateDraft(p, { description: e.target.value })}
                placeholder="Product description..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
              />

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 sm:items-end">
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">
                    {variants.length > 0 ? 'Base Price (৳)' : 'Sell Price (৳)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={d.price}
                    onChange={(e) => updateDraft(p, { price: e.target.value })}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">Cost (৳)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={d.purchase_cost}
                    onChange={(e) =>
                      updateDraft(p, { purchase_cost: e.target.value })
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">
                    {isAuto ? 'Vault Stock' : 'Manual Stock'}
                  </label>
                  {isAuto ? (
                    <button
                      type="button"
                      onClick={() => onJumpToInventory(p.id)}
                      className="inline-flex h-[32px] w-full items-center justify-center gap-1 rounded-lg border border-purple-500/30 bg-purple-600/15 px-2 text-[11px] font-bold text-purple-200 hover:bg-purple-600/25"
                    >
                      <Database className="h-3 w-3" /> {liveVaultCount} • Manage
                    </button>
                  ) : (
                    <input
                      type="number"
                      min="0"
                      value={d.stock}
                      onChange={(e) => updateDraft(p, { stock: e.target.value })}
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-white"
                    />
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">Mode</label>
                  <select
                    value={d.delivery_mode}
                    onChange={(e) =>
                      updateDraft(p, { delivery_mode: e.target.value as DeliveryMode })
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-white"
                  >
                    <option value="manual">Manual</option>
                    <option value="auto_stock">Auto Vault</option>
                    <option value="auto_sheet">Auto Sheets</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-zinc-400">Format</label>
                  <select
                    value={d.credential_format}
                    onChange={(e) =>
                      updateDraft(p, {
                        credential_format: e.target.value as CredentialFormat,
                      })
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-white"
                  >
                    <option value="text">Text</option>
                    <option value="uid_pass_2fa">UID|Pass|2FA</option>
                    <option value="gmail_pass">Gmail|Pass</option>
                    <option value="user_pass_token">User|Pass|Token</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={busyId === p.id}
                  onClick={() => handleSave(p)}
                  className="inline-flex h-[32px] items-center justify-center gap-1 rounded-lg bg-purple-600 px-3 font-bold text-white hover:bg-purple-500 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" /> Save
                </button>
              </div>

              {isAuto && (
                <p className="text-[10px] text-amber-300/90">
                  Note: For Auto Vault / Auto Sheets products, live stock shown on the Home page is counted from real available credentials inside the{' '}
                  <button
                    type="button"
                    onClick={() => onJumpToInventory(p.id)}
                    className="font-bold underline"
                  >
                    Stock / Sheets
                  </button>{' '}
                  tab (not Manual Stock).
                </p>
              )}

              {/* Variants (e.g. YouTube Premium 1M / 3M / 6M) */}
              {variants.length > 0 && (
                <div className="space-y-2 rounded-xl border border-purple-500/20 bg-zinc-900/50 p-3">
                  <p className="text-[11px] font-bold text-purple-300">
                    Duration Plans / Variants (1M / 3M / 6M)
                  </p>
                  {variants.map((v) => {
                    const vd = variantDrafts[v.id] ?? {
                      price: String(Number(v.price)),
                      purchase_cost: String(Number(v.purchase_cost)),
                      stock: String(v.stock),
                      is_active: v.is_active,
                    }
                    return (
                      <div
                        key={v.id}
                        className="grid grid-cols-2 gap-2 border-b border-zinc-800/70 pb-2 last:border-none last:pb-0 sm:grid-cols-5 sm:items-end"
                      >
                        <div className="flex items-center gap-2 text-xs font-bold text-white">
                          <span>{v.name}</span>
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-zinc-400">
                            Sell (৳)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={vd.price}
                            onChange={(e) =>
                              setVariantDrafts((prev) => ({
                                ...prev,
                                [v.id]: { ...vd, price: e.target.value },
                              }))
                            }
                            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-zinc-400">
                            Cost (৳)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={vd.purchase_cost}
                            onChange={(e) =>
                              setVariantDrafts((prev) => ({
                                ...prev,
                                [v.id]: { ...vd, purchase_cost: e.target.value },
                              }))
                            }
                            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-zinc-400">
                            Stock
                          </label>
                          <input
                            type="number"
                            min="0"
                            disabled={p.delivery_mode !== 'manual'}
                            value={vd.stock}
                            onChange={(e) =>
                              setVariantDrafts((prev) => ({
                                ...prev,
                                [v.id]: { ...vd, stock: e.target.value },
                              }))
                            }
                            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-white disabled:opacity-40"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busyId === v.id}
                          onClick={() => handleSaveVariant(p, v)}
                          className="inline-flex h-[30px] items-center justify-center gap-1 rounded-lg bg-purple-600/80 px-2.5 text-[11px] font-bold text-white hover:bg-purple-500 disabled:opacity-40"
                        >
                          <Save className="h-3 w-3" /> Save Plan
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 font-bold text-zinc-200 hover:bg-zinc-800">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {p.image_url ? 'Change Image' : 'Upload Image'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={busyId === p.id}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      handleChangeImage(p, file)
                    }}
                  />
                </label>
                {isAdmin && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handleDelete(p)}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600/20 px-3 py-1.5 font-bold text-red-300 hover:bg-red-600/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
