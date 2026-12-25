import { Bell, ShoppingCart, Wallet } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useAuth } from '../../hooks/useAuth'
import { useCart } from '../../hooks/useCart'
import { BRAND } from '../../lib/constants'

export function TopHeader({
  onOpenCart,
  unreadAlerts = 0,
}: {
  onOpenCart?: () => void
  unreadAlerts?: number
}) {
  const navigate = useNavigate()
  const { user, availableBalance, isStaff } = useAuth()
  const { totalItems } = useCart()

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-black/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-left"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-600 text-sm font-black text-white shadow-lg shadow-purple-900/40">
            W
          </span>
          <div>
            <span className="block text-sm font-extrabold tracking-wide text-purple-400">
              {BRAND.name}
            </span>
            <p className="hidden text-[10px] text-zinc-400 sm:block">
              {BRAND.tagline}
            </p>
          </div>
        </button>

        <nav className="hidden items-center gap-4 text-xs font-medium text-zinc-400 md:flex">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="hover:text-white"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => navigate('/products')}
            className="hover:text-white"
          >
            All Products
          </button>
          <button
            type="button"
            onClick={() => navigate('/virtual-numbers')}
            className="hover:text-white"
          >
            Virtual Numbers
          </button>
          <button
            type="button"
            onClick={() => navigate('/features')}
            className="hover:text-white"
          >
            Support
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {isStaff && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              Admin
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={() => navigate('/features?tab=notifications')}
              aria-label="Notifications"
              className="relative rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-200 hover:border-purple-500/50"
            >
              <Bell className="h-4 w-4" />
              {unreadAlerts > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-purple-600 px-1 text-[9px] font-bold text-white">
                  {unreadAlerts}
                </span>
              )}
            </button>
          )}

          {user ? (
            <button
              type="button"
              onClick={() => navigate('/add-balance')}
              className="flex items-center gap-1.5 rounded-lg border border-purple-500/30 bg-purple-950/50 px-2.5 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-900/50"
            >
              <Wallet className="h-3.5 w-3.5 text-purple-400" />
              <span>৳ {availableBalance.toFixed(0)}</span>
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

          {onOpenCart && (
            <button
              type="button"
              onClick={onOpenCart}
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
          )}
        </div>
      </div>
    </header>
  )
}
