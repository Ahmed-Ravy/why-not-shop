import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Layers,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react'
import { fetchAdminOverview } from '../../services/adminService'
import type { AdminDashboardOverview } from '../../types/database'
import { SalesChart } from '../../components/ui/SalesChart'

export function AdminOverviewTab({
  onJumpTab,
}: {
  onJumpTab: (tab: string) => void
}) {
  const [days, setDays] = useState(7)
  const [data, setData] = useState<AdminDashboardOverview | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchAdminOverview(days)
      .then((res) => {
        if (active) {
          setData(res)
          setError(null)
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load overview.')
      })
    return () => {
      active = false
    }
  }, [days])

  if (error) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
        {error} (Apply migrations 00006–00010 in Supabase SQL Editor if not done yet.)
      </div>
    )
  }

  if (!data) {
    return <div className="h-48 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-950" />
  }

  const statCards = [
    { label: 'Total Orders', value: String(data.total_orders), icon: ShoppingBag },
    { label: 'Total Sales', value: `৳ ${Number(data.total_sales).toFixed(0)}`, icon: Layers },
    { label: 'Total Profit', value: `৳ ${Number(data.total_profit).toFixed(0)}`, icon: TrendingUp },
    { label: 'Total Users', value: String(data.total_users), icon: Users },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white">Dashboard Overview</h2>
        <div className="flex items-center gap-1.5">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                days === d
                  ? 'bg-purple-600 text-white'
                  : 'border border-zinc-800 bg-zinc-950 text-zinc-400'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statCards.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
          >
            <Icon className="h-4 w-4 text-purple-400" />
            <p className="mt-2 text-[11px] text-zinc-400">{label}</p>
            <p className="mt-1 text-xl font-extrabold text-white">{value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
        <h3 className="mb-3 text-sm font-bold text-white">
          Sales Overview (Last {days} Days)
        </h3>
        <SalesChart data={data.sales_series} />
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { label: 'Pending Deposits', value: data.pending_deposits, tab: 'deposits' },
          { label: 'Pending Orders', value: data.pending_orders, tab: 'orders' },
          { label: 'Open Tickets', value: data.open_tickets, tab: 'support' },
          { label: 'Sheet Sync Queue', value: data.pending_sheet_deletes, tab: 'inventory' },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onJumpTab(item.tab)}
            className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-left text-xs hover:border-purple-500/40"
          >
            <span className="text-zinc-400">{item.label}</span>
            <span className="inline-flex items-center gap-1 font-bold text-purple-300">
              {item.value > 0 && <AlertCircle className="h-3 w-3 text-amber-400" />}
              {item.value}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
