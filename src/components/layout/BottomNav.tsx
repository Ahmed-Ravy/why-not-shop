import { NavLink } from 'react-router'
import {
  Home,
  Wallet,
  User,
  Package,
  CheckCircle2,
  Inbox,
  Sparkles,
} from 'lucide-react'

const navItems = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/add-balance', label: 'Add Balance', icon: Wallet },
  { to: '/account', label: 'Account', icon: User },
  { to: '/orders', label: 'Orders', icon: Package },
  { to: '/completed', label: 'Completed', icon: CheckCircle2 },
  { to: '/received', label: 'Received', icon: Inbox },
  { to: '/features', label: 'Features', icon: Sparkles },
]

export function BottomNav() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-4xl items-center justify-between overflow-x-auto px-1 py-1.5">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex min-w-[54px] flex-col items-center gap-0.5 rounded-lg px-1.5 py-1 text-[10px] font-medium transition ${
                isActive
                  ? 'bg-purple-600/15 text-purple-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}