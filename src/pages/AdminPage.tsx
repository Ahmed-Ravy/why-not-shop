import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowLeft,
  BarChart3,
  Database,
  MessageSquare,
  Package,
  Phone,
  Plus,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import type { Category, Product, ProductVariant } from '../types/database'
import { AdminOverviewTab } from '../features/admin/AdminOverviewTab'
import {
  AdminDepositsTab,
  type AdminDeposit,
} from '../features/admin/AdminDepositsTab'
import { AdminProductsTab } from '../features/admin/AdminProductsTab'
import { AdminInventoryTab } from '../features/admin/AdminInventoryTab'
import { AdminVirtualNumbersTab } from '../features/admin/AdminVirtualNumbersTab'
import { AdminOrdersTab, type AdminOrder } from '../features/admin/AdminOrdersTab'
import { AdminUsersTab } from '../features/admin/AdminUsersTab'
import { AdminAuditLogsTab } from '../features/admin/AdminAuditLogsTab'
import { AdminSupportTab, type AdminTicket } from '../features/admin/AdminSupportTab'

type AdminTab =
  | 'overview'
  | 'deposits'
  | 'products'
  | 'inventory'
  | 'virtual_numbers'
  | 'orders'
  | 'users'
  | 'support'
  | 'audit'

export function AdminPage() {
  const navigate = useNavigate()
  const { user, loading: authLoading, isStaff, isAdmin, refreshUserData } = useAuth()

  const [activeTab, setActiveTab] = useState<AdminTab>('overview')
  const [inventoryProductId, setInventoryProductId] = useState<string>('')
  const [deposits, setDeposits] = useState<AdminDeposit[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [variantsByProduct, setVariantsByProduct] = useState<
    Record<string, ProductVariant[]>
  >({})
  const [vaultCounts, setVaultCounts] = useState<Record<string, number>>({})
  const [categories, setCategories] = useState<Category[]>([])
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [tickets, setTickets] = useState<AdminTicket[]>([])
  const [deliveryInputs, setDeliveryInputs] = useState<Record<string, string>>({})
  const [replyInputs, setReplyInputs] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  const loadAllAdminData = useCallback(async () => {
    const [depRes, prodRes, catRes, ordRes, tickRes, varRes, invRes] =
      await Promise.all([
        supabase
          .from('deposits')
          .select('*, profiles:user_id(email, full_name)')
          .order('created_at', { ascending: false }),
        supabase
          .from('products')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: false }),
        supabase.from('categories').select('*').order('sort_order').order('name'),
        supabase
          .from('orders')
          .select(
            '*, profiles:user_id(email, full_name), order_items(id, product_title, variant_name, customer_input, quantity)',
          )
          .order('created_at', { ascending: false }),
        supabase
          .from('support_tickets')
          .select('*, profiles:user_id(email, full_name)')
          .order('created_at', { ascending: false }),
        supabase.from('product_variants').select('*').order('sort_order'),
        supabase
          .from('digital_inventory')
          .select('product_id, status')
          .eq('status', 'available'),
      ])

    const firstError =
      depRes.error || prodRes.error || catRes.error || ordRes.error || tickRes.error
    if (firstError) {
      setErrorBanner(firstError.message)
    }

    if (depRes.data) setDeposits(depRes.data as unknown as AdminDeposit[])
    if (prodRes.data) setProducts(prodRes.data as Product[])
    if (catRes.data) setCategories(catRes.data as Category[])
    if (varRes.data) {
      const grouped: Record<string, ProductVariant[]> = {}
      ;(varRes.data as ProductVariant[]).forEach((v) => {
        grouped[v.product_id] = [...(grouped[v.product_id] ?? []), v]
      })
      setVariantsByProduct(grouped)
    }
    if (invRes.data) {
      const counts: Record<string, number> = {}
      ;(invRes.data as { product_id: string }[]).forEach((row) => {
        counts[row.product_id] = (counts[row.product_id] ?? 0) + 1
      })
      setVaultCounts(counts)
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
  }, [])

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
    let active = true
    Promise.all([
      supabase
        .from('deposits')
        .select('*, profiles:user_id(email, full_name)')
        .order('created_at', { ascending: false }),
      supabase
        .from('products')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase.from('categories').select('*').order('sort_order').order('name'),
      supabase
        .from('orders')
        .select(
          '*, profiles:user_id(email, full_name), order_items(id, product_title, variant_name, customer_input, quantity)',
        )
        .order('created_at', { ascending: false }),
      supabase
        .from('support_tickets')
        .select('*, profiles:user_id(email, full_name)')
        .order('created_at', { ascending: false }),
      supabase.from('product_variants').select('*').order('sort_order'),
      supabase
        .from('digital_inventory')
        .select('product_id, status')
        .eq('status', 'available'),
    ]).then(([depRes, prodRes, catRes, ordRes, tickRes, varRes, invRes]) => {
      if (!active) return
      const firstError =
        depRes.error || prodRes.error || catRes.error || ordRes.error || tickRes.error
      if (firstError) setErrorBanner(firstError.message)
      if (depRes.data) setDeposits(depRes.data as unknown as AdminDeposit[])
      if (prodRes.data) setProducts(prodRes.data as Product[])
      if (catRes.data) setCategories(catRes.data as Category[])
      if (varRes.data) {
        const grouped: Record<string, ProductVariant[]> = {}
        ;(varRes.data as ProductVariant[]).forEach((v) => {
          grouped[v.product_id] = [...(grouped[v.product_id] ?? []), v]
        })
        setVariantsByProduct(grouped)
      }
      if (invRes.data) {
        const counts: Record<string, number> = {}
        ;(invRes.data as { product_id: string }[]).forEach((row) => {
          counts[row.product_id] = (counts[row.product_id] ?? 0) + 1
        })
        setVaultCounts(counts)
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
    })
    return () => {
      active = false
    }
  }, [authLoading, user, isStaff, navigate])

  const setOk = (msg: string) => {
    setErrorBanner(null)
    setStatusBanner(msg)
  }

  const setErr = (msg: string) => {
    setStatusBanner(null)
    setErrorBanner(msg)
  }

  const handleViewProof = async (proofPath: string) => {
    const { data, error } = await supabase.storage
      .from('payment-proofs')
      .createSignedUrl(proofPath, 60)
    if (error || !data?.signedUrl) {
      setErr('Could not open payment proof image.')
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  const handleApproveDeposit = async (depositId: string) => {
    setBusyId(depositId)
    const { error } = await supabase.rpc('approve_deposit', {
      p_deposit_id: depositId,
      p_admin_note: 'Verified and approved by Admin',
    })
    if (error) setErr(error.message)
    else {
      setOk('Deposit approved and wallet balance updated!')
      await Promise.all([loadAllAdminData(), refreshUserData()])
    }
    setBusyId(null)
  }

  const handleRejectDeposit = async (depositId: string) => {
    setBusyId(depositId)
    const { error } = await supabase.rpc('reject_deposit', {
      p_deposit_id: depositId,
      p_admin_note: 'Payment proof / TrxID not matched',
    })
    if (error) setErr(error.message)
    else {
      setOk('Deposit rejected.')
      await loadAllAdminData()
    }
    setBusyId(null)
  }

  const handleManageOrder = async (
    orderId: string,
    action: 'approve' | 'complete' | 'cancel_refund',
  ) => {
    setBusyId(orderId)
    const { error } = await supabase.rpc('admin_manage_order', {
      p_order_id: orderId,
      p_action: action,
      p_delivery_data: deliveryInputs[orderId] ?? null,
      p_admin_note: action === 'cancel_refund' ? 'Cancelled & refunded by Admin' : null,
    })
    if (error) setErr(error.message)
    else {
      setOk(`Order action "${action}" completed.`)
      await Promise.all([loadAllAdminData(), refreshUserData()])
    }
    setBusyId(null)
  }

  const handleTicketUpdate = async (
    ticket: AdminTicket,
    nextStatus: 'answered' | 'closed',
  ) => {
    const reply = (replyInputs[ticket.id] ?? '').trim()
    if (nextStatus === 'answered' && !reply) {
      setErr('Write a reply before sending.')
      return
    }
    setBusyId(ticket.id)
    const { error } = await supabase
      .from('support_tickets')
      .update({ admin_reply: reply || ticket.admin_reply, status: nextStatus })
      .eq('id', ticket.id)
    if (error) setErr(error.message)
    else {
      setOk(nextStatus === 'closed' ? 'Ticket closed.' : 'Reply sent.')
      await loadAllAdminData()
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

  const pendingDeposits = deposits.filter((d) => d.status === 'pending').length
  const openTickets = tickets.filter((t) => t.status === 'open').length

  const tabs: { id: AdminTab; label: string; icon: typeof Wallet }[] = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    {
      id: 'deposits',
      label: `Deposits${pendingDeposits > 0 ? ` (${pendingDeposits})` : ''}`,
      icon: Wallet,
    },
    { id: 'products', label: `Products (${products.length})`, icon: Plus },
    { id: 'inventory', label: 'Stock / Sheets', icon: Database },
    { id: 'virtual_numbers', label: 'OTP Pricing', icon: Phone },
    { id: 'orders', label: `Orders (${orders.length})`, icon: Package },
    { id: 'users', label: 'Users', icon: Users },
    {
      id: 'support',
      label: `Support${openTickets > 0 ? ` (${openTickets})` : ''}`,
      icon: MessageSquare,
    },
    { id: 'audit', label: 'Audit Logs', icon: Shield },
  ]

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-5xl space-y-5">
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

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                activeTab === id
                  ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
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

        {activeTab === 'overview' && (
          <AdminOverviewTab onJumpTab={(t) => setActiveTab(t as AdminTab)} />
        )}
        {activeTab === 'deposits' && (
          <AdminDepositsTab
            deposits={deposits}
            isAdmin={isAdmin}
            busyId={busyId}
            onApprove={handleApproveDeposit}
            onReject={handleRejectDeposit}
            onViewProof={handleViewProof}
            onStatus={setOk}
            onError={setErr}
          />
        )}
        {activeTab === 'products' && (
          <AdminProductsTab
            products={products}
            categories={categories}
            variantsByProduct={variantsByProduct}
            vaultCounts={vaultCounts}
            isAdmin={isAdmin}
            onReload={loadAllAdminData}
            onJumpToInventory={(pid) => {
              setInventoryProductId(pid)
              setActiveTab('inventory')
            }}
            onStatus={setOk}
            onError={setErr}
          />
        )}
        {activeTab === 'inventory' && (
          <AdminInventoryTab
            key={inventoryProductId || 'default'}
            products={products}
            initialProductId={inventoryProductId}
            onStatus={setOk}
            onError={setErr}
          />
        )}
        {activeTab === 'virtual_numbers' && (
          <AdminVirtualNumbersTab onStatus={setOk} onError={setErr} />
        )}
        {activeTab === 'orders' && (
          <AdminOrdersTab
            orders={orders}
            deliveryInputs={deliveryInputs}
            isAdmin={isAdmin}
            busyId={busyId}
            onDeliveryChange={(id, v) =>
              setDeliveryInputs((prev) => ({ ...prev, [id]: v }))
            }
            onManageOrder={handleManageOrder}
          />
        )}
        {activeTab === 'users' && isAdmin && (
          <AdminUsersTab onStatus={setOk} onError={setErr} />
        )}
        {activeTab === 'support' && (
          <AdminSupportTab
            tickets={tickets}
            replyInputs={replyInputs}
            busyId={busyId}
            onReplyChange={(id, v) =>
              setReplyInputs((prev) => ({ ...prev, [id]: v }))
            }
            onUpdateTicket={handleTicketUpdate}
          />
        )}
        {activeTab === 'audit' && isAdmin && <AdminAuditLogsTab />}
      </div>
    </div>
  )
}
