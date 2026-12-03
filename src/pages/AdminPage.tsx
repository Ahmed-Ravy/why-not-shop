import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Plus,
  Package,
  Wallet,
  RotateCcw,
  ArrowLeft,
  Eye,
  Save,
  Trash2,
  ImagePlus,
  MessageSquare,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../features/auth/AuthContext'
import type { Category, Product } from '../types/database'

type AdminTab = 'deposits' | 'products' | 'orders' | 'support'

interface AdminDeposit {
  id: string
  user_id: string
  method: string
  amount: number
  sender_number: string
  transaction_ref: string
  proof_url: string | null
  status: 'pending' | 'approved' | 'rejected'
  admin_note: string | null
  created_at: string
  profiles?: { email: string; full_name: string | null } | null
}

interface AdminOrder {
  id: string
  user_id: string
  total_amount: number
  status: string
  customer_note: string | null
  delivery_data: string | null
  created_at: string
  profiles?: { email: string; full_name: string | null } | null
}

interface AdminTicket {
  id: string
  user_id: string
  subject: string
  message: string
  admin_reply: string | null
  status: 'open' | 'answered' | 'closed'
  created_at: string
  profiles?: { email: string; full_name: string | null } | null
}

interface ProductEditDraft {
  price: string
  purchase_cost: string
  add_stock: string
  exact_stock: string
}

const IMAGE_BUCKET = 'product-images'
const MAX_IMAGE_BYTES = 2 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Only JPG, PNG or WEBP images are allowed.'
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image must be 2 MB or smaller.'
  }
  return null
}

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

export function AdminPage() {
  const navigate = useNavigate()
  const { user, loading: authLoading, isStaff, isAdmin, refreshUserData } = useAuth()

  const [activeTab, setActiveTab] = useState<AdminTab>('deposits')
  const [deposits, setDeposits] = useState<AdminDeposit[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [tickets, setTickets] = useState<AdminTicket[]>([])
  const [replyInputs, setReplyInputs] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  // New product form state
  const [title, setTitle] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [price, setPrice] = useState('250')
  const [purchaseCost, setPurchaseCost] = useState('120')
  const [stock, setStock] = useState('20')
  const [deliveryType, setDeliveryType] = useState<'instant' | 'manual'>('instant')
  const [description, setDescription] = useState('')
  const [creatingProduct, setCreatingProduct] = useState(false)
  const [newImageFile, setNewImageFile] = useState<File | null>(null)
  const [fileInputKey, setFileInputKey] = useState(0)

  // Per-product edit drafts (price, cost, custom add stock, exact stock)
  const [productDrafts, setProductDrafts] = useState<Record<string, ProductEditDraft>>({})

  // Order delivery edit state
  const [deliveryInputs, setDeliveryInputs] = useState<Record<string, string>>({})

  const syncProductDrafts = (prods: Product[]) => {
    setProductDrafts((prev) => {
      const next: Record<string, ProductEditDraft> = {}
      prods.forEach((p) => {
        next[p.id] = {
          price: String(Number(p.price)),
          purchase_cost: String(Number(p.purchase_cost)),
          add_stock: prev[p.id]?.add_stock ?? '2',
          exact_stock: String(p.stock),
        }
      })
      return next
    })
  }

  const loadAllAdminData = useCallback(async () => {
    setErrorBanner(null)
    const [depRes, prodRes, catRes, ordRes, tickRes] = await Promise.all([
      supabase
        .from('deposits')
        .select('*, profiles:user_id(email, full_name)')
        .order('created_at', { ascending: false }),
      supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase.from('categories').select('*').order('name'),
      supabase
        .from('orders')
        .select('*, profiles:user_id(email, full_name)')
        .order('created_at', { ascending: false }),
      supabase
        .from('support_tickets')
        .select('*, profiles:user_id(email, full_name)')
        .order('created_at', { ascending: false }),
    ])

    if (depRes.data) setDeposits(depRes.data as unknown as AdminDeposit[])
    if (prodRes.data) {
      const prods = prodRes.data as Product[]
      setProducts(prods)
      syncProductDrafts(prods)
    }
    if (catRes.data) {
      const cats = catRes.data as Category[]
      setCategories(cats)
      if (!categoryId && cats.length > 0) setCategoryId(cats[0].id)
    }
    if (ordRes.data) {
      const ords = ordRes.data as unknown as AdminOrder[]
      setOrders(ords)
      const map: Record<string, string> = {}
      ords.forEach((o) => {
        map[o.id] = o.delivery_data ?? ''
      })
      setDeliveryInputs(map)
    }
    if (tickRes.data) {
      const tix = tickRes.data as unknown as AdminTicket[]
      setTickets(tix)
      const replies: Record<string, string> = {}
      tix.forEach((t) => {
        replies[t.id] = t.admin_reply ?? ''
      })
      setReplyInputs(replies)
    }
  }, [categoryId])

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      navigate('/auth')
      return
    }
    if (!isStaff) {
      navigate('/')
      return
    }
    loadAllAdminData()
  }, [authLoading, user, isStaff, navigate, loadAllAdminData])

  const updateDraftField = (
    productId: string,
    field: keyof ProductEditDraft,
    value: string,
  ) => {
    setProductDrafts((prev) => ({
      ...prev,
      [productId]: {
        price: prev[productId]?.price ?? '0',
        purchase_cost: prev[productId]?.purchase_cost ?? '0',
        add_stock: prev[productId]?.add_stock ?? '2',
        exact_stock: prev[productId]?.exact_stock ?? '0',
        [field]: value,
      },
    }))
  }

  const handleSaveProductDetails = async (product: Product) => {
    const draft = productDrafts[product.id]
    if (!draft) return

    const nextPrice = Number(draft.price)
    const nextCost = Number(draft.purchase_cost)
    const nextStock = Math.max(0, Math.floor(Number(draft.exact_stock)))

    if (Number.isNaN(nextPrice) || nextPrice < 0) {
      setErrorBanner('Please enter a valid sell price.')
      return
    }
    if (Number.isNaN(nextCost) || nextCost < 0) {
      setErrorBanner('Please enter a valid purchase cost.')
      return
    }
    if (Number.isNaN(nextStock)) {
      setErrorBanner('Please enter a valid stock number.')
      return
    }

    setBusyId(product.id)
    setErrorBanner(null)
    setStatusBanner(null)

    const { error } = await supabase
      .from('products')
      .update({
        price: nextPrice,
        purchase_cost: nextCost,
        stock: nextStock,
      })
      .eq('id', product.id)

    if (error) {
      setErrorBanner(error.message)
    } else {
      setStatusBanner(`Updated "${product.title}" (Price: ৳${nextPrice}, Stock: ${nextStock}).`)
      await loadAllAdminData()
    }
    setBusyId(null)
  }

  const handleAddCustomStock = async (product: Product) => {
    const draft = productDrafts[product.id]
    const qtyToAdd = Math.floor(Number(draft?.add_stock ?? 0))

    if (Number.isNaN(qtyToAdd) || qtyToAdd <= 0) {
      setErrorBanner('Enter a positive number (e.g. 2) to add stock.')
      return
    }

    setBusyId(product.id)
    setErrorBanner(null)
    setStatusBanner(null)

    const nextStock = product.stock + qtyToAdd
    const { error } = await supabase
      .from('products')
      .update({ stock: nextStock })
      .eq('id', product.id)

    if (error) {
      setErrorBanner(error.message)
    } else {
      setStatusBanner(`Added +${qtyToAdd} to "${product.title}". New stock: ${nextStock}.`)
      await loadAllAdminData()
    }
    setBusyId(null)
  }

  const handleChangeImage = async (product: Product, file: File | undefined) => {
    if (!file) return
    const problem = validateImageFile(file)
    if (problem) {
      setErrorBanner(problem)
      return
    }
    setBusyId(product.id)
    setErrorBanner(null)
    setStatusBanner(null)
    try {
      const url = await uploadProductImage(file)
      const { error } = await supabase
        .from('products')
        .update({ image_url: url })
        .eq('id', product.id)
      if (error) throw new Error(error.message)
      const oldPath = imagePathFromUrl(product.image_url)
      if (oldPath) await supabase.storage.from(IMAGE_BUCKET).remove([oldPath])
      setStatusBanner(`Image updated for "${product.title}".`)
      await loadAllAdminData()
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Image upload failed.')
    }
    setBusyId(null)
  }

  const handleDeleteProduct = async (product: Product) => {
    const sure = window.confirm(
      `Delete "${product.title}" permanently? Past orders will keep their history.`,
    )
    if (!sure) return
    setBusyId(product.id)
    setErrorBanner(null)
    setStatusBanner(null)

    const { data, error } = await supabase
      .from('products')
      .delete()
      .eq('id', product.id)
      .select('id')

    if (error) {
      setErrorBanner(error.message)
    } else if (!data || data.length === 0) {
      setErrorBanner('Delete was not allowed. Only an admin can delete products.')
    } else {
      const oldPath = imagePathFromUrl(product.image_url)
      if (oldPath) await supabase.storage.from(IMAGE_BUCKET).remove([oldPath])
      setStatusBanner(`Deleted "${product.title}".`)
      await loadAllAdminData()
    }
    setBusyId(null)
  }

  const handleViewProof = async (proofPath: string) => {
    const { data, error } = await supabase.storage
      .from('payment-proofs')
      .createSignedUrl(proofPath, 60)
    if (error || !data?.signedUrl) {
      setErrorBanner('Could not open payment proof image.')
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  const handleApproveDeposit = async (depositId: string) => {
    setBusyId(depositId)
    setErrorBanner(null)
    setStatusBanner(null)
    const { error } = await supabase.rpc('approve_deposit', {
      p_deposit_id: depositId,
      p_admin_note: 'Verified and approved by Admin',
    })
    if (error) {
      setErrorBanner(error.message)
    } else {
      setStatusBanner('Deposit approved and wallet balance updated!')
      await Promise.all([loadAllAdminData(), refreshUserData()])
    }
    setBusyId(null)
  }

  const handleRejectDeposit = async (depositId: string) => {
    setBusyId(depositId)
    setErrorBanner(null)
    setStatusBanner(null)
    const { error } = await supabase.rpc('reject_deposit', {
      p_deposit_id: depositId,
      p_admin_note: 'Payment proof / TrxID not matched',
    })
    if (error) {
      setErrorBanner(error.message)
    } else {
      setStatusBanner('Deposit rejected.')
      await loadAllAdminData()
    }
    setBusyId(null)
  }

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setCreatingProduct(true)
    setErrorBanner(null)
    setStatusBanner(null)

    const slug = `${title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}-${Date.now().toString().slice(-4)}`

    let imageUrl: string | null = null
    if (newImageFile) {
      const problem = validateImageFile(newImageFile)
      if (problem) {
        setErrorBanner(problem)
        setCreatingProduct(false)
        return
      }
      try {
        imageUrl = await uploadProductImage(newImageFile)
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Image upload failed.')
        setCreatingProduct(false)
        return
      }
    }

    const { error } = await supabase.from('products').insert({
      title: title.trim(),
      image_url: imageUrl,
      slug,
      category_id: categoryId || null,
      description: description.trim() || 'Digital product / online service',
      price: Number(price) || 0,
      purchase_cost: Number(purchaseCost) || 0,
      stock: Number(stock) || 0,
      delivery_type: deliveryType,
      is_featured: true,
      is_active: true,
    })

    if (error) {
      setErrorBanner(error.message)
    } else {
      setStatusBanner('New product added to storefront!')
      setTitle('')
      setDescription('')
      setNewImageFile(null)
      setFileInputKey((k) => k + 1)
      await loadAllAdminData()
    }
    setCreatingProduct(false)
  }

  const handleUpdateOrder = async (orderId: string, nextStatus: string) => {
    setBusyId(orderId)
    setErrorBanner(null)
    setStatusBanner(null)

    const { error } = await supabase
      .from('orders')
      .update({
        status: nextStatus,
        delivery_data: deliveryInputs[orderId] ?? null,
      })
      .eq('id', orderId)

    if (error) {
      setErrorBanner(error.message)
    } else {
      setStatusBanner(`Order updated to ${nextStatus}.`)
      await loadAllAdminData()
    }
    setBusyId(null)
  }

  const handleTicketUpdate = async (
    ticket: AdminTicket,
    nextStatus: 'answered' | 'closed',
  ) => {
    const reply = (replyInputs[ticket.id] ?? '').trim()
    if (nextStatus === 'answered' && !reply) {
      setErrorBanner('Write a reply before sending.')
      return
    }
    setBusyId(ticket.id)
    setErrorBanner(null)
    setStatusBanner(null)

    const { data, error } = await supabase
      .from('support_tickets')
      .update({ admin_reply: reply || ticket.admin_reply, status: nextStatus })
      .eq('id', ticket.id)
      .select('id')

    if (error) {
      setErrorBanner(error.message)
    } else if (!data || data.length === 0) {
      setErrorBanner('Ticket was not updated. Staff access is required.')
    } else {
      setStatusBanner(
        nextStatus === 'closed' ? 'Ticket closed.' : 'Reply sent to the customer.',
      )
      await loadAllAdminData()
    }
    setBusyId(null)
  }

  const handleRefundOrder = async (orderId: string) => {
    setBusyId(orderId)
    setErrorBanner(null)
    setStatusBanner(null)
    const { error } = await supabase.rpc('refund_order', {
      p_order_id: orderId,
      p_reason: 'Refunded by Admin',
    })
    if (error) {
      setErrorBanner(error.message)
    } else {
      setStatusBanner('Order refunded back to customer wallet!')
      await Promise.all([loadAllAdminData(), refreshUserData()])
    }
    setBusyId(null)
  }

  if (authLoading || !user || !isStaff) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-zinc-400">
        Verifying admin access...
      </div>
    )
  }

  const pendingCount = deposits.filter((d) => d.status === 'pending').length
  const openTickets = tickets.filter((t) => t.status === 'open').length

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Storefront
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" /> Admin Dashboard
          </span>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setActiveTab('deposits')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
              activeTab === 'deposits'
                ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <Wallet className="h-4 w-4" />
            Deposits {pendingCount > 0 && `(${pendingCount})`}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
              activeTab === 'products'
                ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <Plus className="h-4 w-4" />
            Products ({products.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
              activeTab === 'orders'
                ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <Package className="h-4 w-4" />
            Orders ({orders.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('support')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
              activeTab === 'support'
                ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            Support {openTickets > 0 && `(${openTickets})`}
          </button>
        </div>

        {statusBanner && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
            {statusBanner}
          </div>
        )}
        {errorBanner && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {errorBanner}
          </div>
        )}

        {/* TAB 1: DEPOSITS */}
        {activeTab === 'deposits' && (
          <div className="space-y-3">
            {deposits.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                No deposits found.
              </div>
            ) : (
              deposits.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-extrabold text-white">
                        ৳ {Number(d.amount).toFixed(2)}
                      </span>
                      <span className="rounded bg-purple-500/15 px-2 py-0.5 text-xs font-semibold text-purple-300">
                        {d.method}
                      </span>
                      <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs uppercase text-zinc-300">
                        {d.status}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      User: <span className="text-zinc-200">{d.profiles?.email ?? d.user_id}</span>
                    </p>
                    <p className="text-xs text-zinc-400">
                      Sender: <span className="text-zinc-200">{d.sender_number}</span> • TrxID:{' '}
                      <span className="font-mono text-zinc-200">{d.transaction_ref}</span>
                    </p>
                    {d.proof_url && (
                      <button
                        type="button"
                        onClick={() => handleViewProof(d.proof_url!)}
                        className="mt-1 inline-flex items-center gap-1 text-xs text-purple-400 hover:underline"
                      >
                        <Eye className="h-3.5 w-3.5" /> View Payment Proof
                      </button>
                    )}
                  </div>

                  {d.status === 'pending' && isAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => handleApproveDeposit(d.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => handleRejectDeposit(d.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-red-600/20 px-3.5 py-2 text-xs font-bold text-red-300 hover:bg-red-600/30 disabled:opacity-40"
                      >
                        <XCircle className="h-4 w-4" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 2: PRODUCTS */}
        {activeTab === 'products' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateProduct}
              className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-5"
            >
              <h2 className="text-sm font-bold text-white">Add New Product / Service</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Product Title (e.g. Canva Pro 1 Year)"
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
                />
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Sell Price (৳)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Purchase Cost (৳)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={purchaseCost}
                    onChange={(e) => setPurchaseCost(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Stock</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Delivery</label>
                  <select
                    value={deliveryType}
                    onChange={(e) =>
                      setDeliveryType(e.target.value as 'instant' | 'manual')
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                  >
                    <option value="instant">Instant</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">
                  Product Image (JPG, PNG or WEBP, max 2 MB)
                </label>
                <input
                  key={fileInputKey}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setNewImageFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-purple-600/25 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-purple-200"
                />
              </div>

              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short product description..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white"
              />

              <button
                type="submit"
                disabled={creatingProduct}
                className="rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40"
              >
                {creatingProduct ? 'Saving...' : '+ Add Product'}
              </button>
            </form>

            <div className="space-y-3">
              {products.map((p) => {
                const draft = productDrafts[p.id] ?? {
                  price: String(Number(p.price)),
                  purchase_cost: String(Number(p.purchase_cost)),
                  add_stock: '2',
                  exact_stock: String(p.stock),
                }

                return (
                  <div
                    key={p.id}
                    className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-900">
                          {p.image_url ? (
                            <img
                              src={p.image_url}
                              alt={p.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImagePlus className="h-5 w-5 text-zinc-600" />
                          )}
                        </div>
                      <div>
                        <p className="text-sm font-bold text-white">{p.title}</p>
                        <p className="text-xs text-zinc-400">
                          Current Price: ৳{Number(p.price).toFixed(0)} • Cost: ৳
                          {Number(p.purchase_cost).toFixed(0)} • Current Stock:{' '}
                          <span className="font-bold text-purple-300">{p.stock}</span>
                        </p>
                      </div>
                      </div>

                      {/* Quick Custom Stock Add (e.g. 2) */}
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="1"
                          value={draft.add_stock}
                          onChange={(e) =>
                            updateDraftField(p.id, 'add_stock', e.target.value)
                          }
                          aria-label="Quantity to add"
                          className="w-16 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-center text-xs font-bold text-white focus:border-purple-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handleAddCustomStock(p)}
                          className="rounded-lg bg-purple-600/25 px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-600/40 disabled:opacity-40"
                        >
                          + Add Stock
                        </button>
                      </div>
                    </div>

                    {/* Edit Price, Purchase Cost & Exact Stock */}
                    <div className="grid grid-cols-1 gap-2.5 border-t border-zinc-800/80 pt-3 sm:grid-cols-4 sm:items-end">
                      <div>
                        <label className="mb-1 block text-[11px] text-zinc-400">
                          Sell Price (৳)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={draft.price}
                          onChange={(e) =>
                            updateDraftField(p.id, 'price', e.target.value)
                          }
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] text-zinc-400">
                          Purchase Cost (৳)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={draft.purchase_cost}
                          onChange={(e) =>
                            updateDraftField(p.id, 'purchase_cost', e.target.value)
                          }
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] text-zinc-400">
                          Exact Stock
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={draft.exact_stock}
                          onChange={(e) =>
                            updateDraftField(p.id, 'exact_stock', e.target.value)
                          }
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handleSaveProductDetails(p)}
                        className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-xl bg-purple-600 px-3 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40"
                      >
                        <Save className="h-3.5 w-3.5" /> Save Changes
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800">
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
                          onClick={() => handleDeleteProduct(p)}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600/20 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-600/30 disabled:opacity-40"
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
        )}

        {/* TAB 3: ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                No orders yet.
              </div>
            ) : (
              orders.map((o) => (
                <div
                  key={o.id}
                  className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-white">
                        Order #{o.id.slice(0, 8)} • ৳ {Number(o.total_amount).toFixed(2)}
                      </p>
                      <p className="text-xs text-zinc-400">
                        Customer: {o.profiles?.email ?? o.user_id} • Status:{' '}
                        <span className="font-semibold uppercase text-purple-300">
                          {o.status}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {o.status !== 'completed' && o.status !== 'refunded' && (
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => handleUpdateOrder(o.id, 'completed')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                        >
                          Mark Completed
                        </button>
                      )}
                      {isAdmin && o.status !== 'refunded' && (
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => handleRefundOrder(o.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600/20 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-600/30"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Refund
                        </button>
                      )}
                    </div>
                  </div>

                  <input
                    type="text"
                    value={deliveryInputs[o.id] ?? ''}
                    onChange={(e) =>
                      setDeliveryInputs((prev) => ({
                        ...prev,
                        [o.id]: e.target.value,
                      }))
                    }
                    placeholder="Enter digital key / activation details for customer..."
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
                  />
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 4: SUPPORT */}
        {activeTab === 'support' && (
          <div className="space-y-3">
            {tickets.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                No support tickets yet.
              </div>
            ) : (
              tickets.map((t) => (
                <div
                  key={t.id}
                  className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-white">{t.subject}</p>
                      <p className="text-xs text-zinc-400">
                        {t.profiles?.email ?? t.user_id} •{' '}
                        {new Date(t.created_at).toLocaleString()}
                      </p>
                    </div>
                    <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs uppercase text-zinc-300">
                      {t.status}
                    </span>
                  </div>

                  <p className="rounded-xl bg-zinc-900 px-3 py-2 text-xs whitespace-pre-line text-zinc-200">
                    {t.message}
                  </p>

                  {t.status !== 'closed' && (
                    <>
                      <textarea
                        value={replyInputs[t.id] ?? ''}
                        onChange={(e) =>
                          setReplyInputs((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        rows={3}
                        placeholder="Write your reply to the customer..."
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => handleTicketUpdate(t, 'answered')}
                          className="rounded-lg bg-purple-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40"
                        >
                          Send Reply
                        </button>
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => handleTicketUpdate(t, 'closed')}
                          className="rounded-lg bg-zinc-800 px-3.5 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                        >
                          Close Ticket
                        </button>
                      </div>
                    </>
                  )}

                  {t.status === 'closed' && t.admin_reply && (
                    <p className="text-xs text-purple-300">Reply: {t.admin_reply}</p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}