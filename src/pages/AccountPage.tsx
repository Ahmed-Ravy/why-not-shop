import { useState, useEffect, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Wallet, ShieldCheck, LogOut, Save, UserCircle } from 'lucide-react'
import { useAuth } from '../features/auth/AuthContext'
import { supabase } from '../lib/supabase'

export function AccountPage() {
  const navigate = useNavigate()
  const { user, profile, role, wallet, loading, isStaff, refreshUserData, signOut } = useAuth()
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!loading && !user) {
      navigate('/auth')
    }
  }, [loading, user, navigate])

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name ?? '')
      setPhone(profile.phone ?? '')
    }
  }, [profile])

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-zinc-400">
        Loading account...
      </div>
    )
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSavedMsg(null)
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: fullName.trim(), phone: phone.trim() })
      .eq('id', user.id)

    if (!error) {
      await refreshUserData()
      setSavedMsg('Profile updated successfully!')
    }
    setSaving(false)
  }

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <UserCircle className="h-10 w-10 text-purple-400" />
            <div>
              <h1 className="text-lg font-bold">{profile?.full_name || 'Customer'}</h1>
              <p className="text-xs text-zinc-400">{user.email}</p>
            </div>
          </div>
          <span className="rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1 text-xs font-medium text-purple-300 uppercase">
            {role}
          </span>
        </div>

        {/* Wallet Card */}
        <div className="rounded-2xl border border-purple-500/30 bg-gradient-to-br from-purple-950/60 via-zinc-950 to-zinc-950 p-5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-medium text-purple-300">
              <Wallet className="h-4 w-4" /> Available Wallet Balance
            </span>
            <button
              type="button"
              onClick={() => navigate('/add-balance')}
              className="rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500"
            >
              + Add Balance
            </button>
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight text-white">
            ৳ {Number(wallet?.balance ?? 0).toFixed(2)}
          </p>
        </div>

        {/* Admin Dashboard Shortcut (Visible only to Admin/Support) */}
        {isStaff && (
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="flex w-full items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-left transition hover:bg-emerald-500/20"
          >
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <div>
                <p className="text-sm font-semibold text-emerald-300">Admin Control Panel</p>
                <p className="text-xs text-emerald-400/80">Manage deposits, orders, products & users</p>
              </div>
            </div>
            <span className="text-xs font-semibold text-emerald-300">Open →</span>
          </button>
        )}

        {/* Profile Edit Form */}
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5"
        >
          <h2 className="text-sm font-semibold text-zinc-200">Profile Details</h2>
          {savedMsg && (
            <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {savedMsg}
            </p>
          )}
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-800 py-2.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        <button
          type="button"
          onClick={async () => {
            await signOut()
            navigate('/')
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 py-2.5 text-sm font-medium text-red-300 hover:bg-red-500/20"
        >
          <LogOut className="h-4 w-4" /> Sign Out
        </button>
      </div>
    </div>
  )
}