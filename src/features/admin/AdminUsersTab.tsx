import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { LogOut, Search, Wallet } from 'lucide-react'
import {
  adjustUserWalletBalance,
  forceLogoutUser,
  searchAdminUsers,
} from '../../services/adminService'
import type { AdminUserSummary } from '../../types/database'

export function AdminUsersTab({
  onStatus,
  onError,
}: {
  onStatus: (msg: string) => void
  onError: (msg: string) => void
}) {
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState<AdminUserSummary[]>([])
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)

  const runSearch = useCallback(async (q: string) => {
    try {
      const list = await searchAdminUsers(q)
      setUsers(list)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load users.')
    }
  }, [onError])

  useEffect(() => {
    let active = true
    searchAdminUsers('')
      .then((list) => {
        if (active) setUsers(list)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    runSearch(query)
  }

  const handleAdjustBalance = async (u: AdminUserSummary) => {
    const amt = Number(amounts[u.id] ?? 0)
    if (Number.isNaN(amt) || amt === 0) {
      onError('Enter a non-zero BDT amount (use negative to deduct).')
      return
    }
    setBusyId(u.id)
    try {
      const newBal = await adjustUserWalletBalance(
        u.id,
        amt,
        notes[u.id] || 'Manual balance added by Admin',
      )
      onStatus(`Updated ${u.email} wallet. New balance: ৳ ${newBal.toFixed(2)}.`)
      setAmounts((p) => ({ ...p, [u.id]: '' }))
      setNotes((p) => ({ ...p, [u.id]: '' }))
      await runSearch(query)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Balance adjustment failed.')
    }
    setBusyId(null)
  }

  const handleForceLogout = async (u: AdminUserSummary) => {
    setBusyId(u.id)
    try {
      const count = await forceLogoutUser(u.id)
      onStatus(`Revoked ${count} active session(s) for ${u.email}.`)
      await runSearch(query)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Force logout failed.')
    }
    setBusyId(null)
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSearchSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-2.5 left-3 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search customer by Gmail address or name..."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-9 text-xs text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500"
        >
          Search
        </button>
      </form>

      <div className="space-y-3">
        {users.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
            No customers found.
          </div>
        ) : (
          users.map((u) => (
            <div
              key={u.id}
              className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-white">
                    {u.email}{' '}
                    <span className="ml-1 rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] text-purple-300 uppercase">
                      {u.role}
                    </span>
                  </p>
                  <p className="text-zinc-400">
                    {u.full_name || 'No name'} • Orders: {u.order_count} • Active:{' '}
                    {u.active_device || 'None'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-extrabold text-emerald-300">
                    ৳ {Number(u.balance).toFixed(2)}
                  </p>
                  {Number(u.held_balance) > 0 && (
                    <p className="text-[10px] text-amber-300">
                      Hold: ৳ {Number(u.held_balance).toFixed(2)}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-2 border-t border-zinc-800/80 pt-3 sm:grid-cols-4">
                <input
                  type="number"
                  step="0.01"
                  placeholder="+/- Amount (BDT)"
                  value={amounts[u.id] ?? ''}
                  onChange={(e) =>
                    setAmounts((p) => ({ ...p, [u.id]: e.target.value }))
                  }
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-white"
                />
                <input
                  type="text"
                  placeholder="Note / reason"
                  value={notes[u.id] ?? ''}
                  onChange={(e) =>
                    setNotes((p) => ({ ...p, [u.id]: e.target.value }))
                  }
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-white sm:col-span-2"
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => handleAdjustBalance(u)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-purple-600 px-2.5 py-1.5 font-bold text-white hover:bg-purple-500"
                  >
                    <Wallet className="h-3.5 w-3.5" /> Apply
                  </button>
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => handleForceLogout(u)}
                    title="Force logout active device"
                    className="rounded-lg bg-red-600/20 px-2.5 py-1.5 text-red-300 hover:bg-red-600/30"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
