import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  MessageSquare,
  Bell,
  Shield,
  Sparkles,
  Send,
  Check,
  Wallet,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { ContactSupportBar } from '../components/ui/ContactSupportBar'

type SectionTab = 'support' | 'notifications' | 'policies'

interface SupportTicketRow {
  id: string
  subject: string
  message: string
  admin_reply: string | null
  status: string
  created_at: string
}

interface NotificationRow {
  id: string
  title: string
  body: string
  is_read: boolean
  created_at: string
}

export function FeaturesPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, availableBalance } = useAuth()

  const initialTab = searchParams.get('tab')
  const [tab, setTab] = useState<SectionTab>(
    initialTab === 'notifications' || initialTab === 'policies'
      ? initialTab
      : 'support',
  )
  const [tickets, setTickets] = useState<SupportTicketRow[]>([])
  const [notifications, setNotifications] = useState<NotificationRow[]>([])
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  const reloadSupport = useCallback(async (uid: string) => {
    const [tRes, nRes] = await Promise.all([
      supabase
        .from('support_tickets')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false }),
      supabase
        .from('notifications')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false }),
    ])
    if (tRes.data) setTickets(tRes.data as SupportTicketRow[])
    if (nRes.data) setNotifications(nRes.data as NotificationRow[])
  }, [])

  useEffect(() => {
    if (!user?.id) return
    let active = true
    Promise.all([
      supabase
        .from('support_tickets')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
    ]).then(([tRes, nRes]) => {
      if (!active) return
      if (tRes.data) setTickets(tRes.data as SupportTicketRow[])
      if (nRes.data) setNotifications(nRes.data as NotificationRow[])
    })
    return () => {
      active = false
    }
  }, [user?.id])

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) {
      navigate('/auth')
      return
    }
    if (!subject.trim() || !message.trim()) return

    setSubmitting(true)
    setFeedback(null)
    const { error } = await supabase.from('support_tickets').insert({
      user_id: user.id,
      subject: subject.trim(),
      message: message.trim(),
      status: 'open',
    })

    if (!error) {
      setSubject('')
      setMessage('')
      setFeedback('Support ticket submitted! Our team will reply soon.')
      await reloadSupport(user.id)
    }
    setSubmitting(false)
  }

  const handleMarkNotificationRead = async (id: string) => {
    if (!user) return
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('user_id', user.id)

    if (!error) {
      await reloadSupport(user.id)
    }
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length

  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-purple-400" />
            <h1 className="text-xl font-extrabold">Support, Alerts &amp; Policies</h1>
          </div>

          {user && (
            <button
              type="button"
              onClick={() => navigate('/add-balance')}
              className="flex items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/40 px-3 py-1.5"
            >
              <Wallet className="h-4 w-4 text-purple-400" />
              <span className="text-sm font-bold text-white">
                ৳ {availableBalance.toFixed(2)}
              </span>
            </button>
          )}
        </div>

        <ContactSupportBar compact />

        {/* Section Tabs */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setTab('support')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
              tab === 'support'
                ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <MessageSquare className="h-4 w-4" /> Support
          </button>

          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
              tab === 'notifications'
                ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <Bell className="h-4 w-4" />
            Alerts {unreadCount > 0 && `(${unreadCount})`}
          </button>

          <button
            type="button"
            onClick={() => setTab('policies')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
              tab === 'policies'
                ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <Shield className="h-4 w-4" /> Policies
          </button>
        </div>

        {/* SUPPORT TAB */}
        {tab === 'support' && (
          <div className="space-y-5">
            {!user ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center">
                <p className="text-sm text-zinc-400">
                  Please sign in to submit and track support tickets.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/auth')}
                  className="mt-3 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white"
                >
                  Sign In
                </button>
              </div>
            ) : (
              <>
                <form
                  onSubmit={handleCreateTicket}
                  className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-5"
                >
                  <h2 className="text-sm font-bold">Open a Support Ticket</h2>
                  {feedback && (
                    <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                      {feedback}
                    </p>
                  )}
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Subject (e.g. Deposit verification or Order help)"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white"
                  />
                  <textarea
                    rows={3}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your issue or question..."
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {submitting ? 'Sending...' : 'Submit Ticket'}
                  </button>
                </form>

                <div className="space-y-2.5">
                  {tickets.map((t) => (
                    <div
                      key={t.id}
                      className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-white">{t.subject}</p>
                        <span className="rounded-full bg-purple-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-purple-300">
                          {t.status}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400">{t.message}</p>
                      {t.admin_reply && (
                        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-200">
                          <span className="font-semibold">Admin Reply:</span> {t.admin_reply}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* NOTIFICATIONS TAB */}
        {tab === 'notifications' && (
          <div className="space-y-2.5">
            {!user ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                Sign in to view your notifications.
              </div>
            ) : notifications.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`flex items-start justify-between gap-3 rounded-2xl border p-4 ${
                    n.is_read
                      ? 'border-zinc-800 bg-zinc-950'
                      : 'border-purple-500/40 bg-purple-950/20'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-white">{n.title}</p>
                    <p className="mt-1 text-xs text-zinc-300">{n.body}</p>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {new Date(n.created_at).toLocaleString()}
                    </p>
                  </div>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkNotificationRead(n.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-purple-600/25 px-2.5 py-1 text-[11px] font-semibold text-purple-200 hover:bg-purple-600/40"
                    >
                      <Check className="h-3 w-3" /> Read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* POLICIES TAB */}
        {tab === 'policies' && (
          <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-xs text-zinc-300">
            <h2 className="text-base font-bold text-white">
              Store Policies &amp; Guidelines
            </h2>
            <p>
              <strong className="text-purple-300">Wallet Deposits:</strong> Add balance via enabled bKash, Nagad, or Binance methods. Duplicate transaction IDs are rejected automatically.
            </p>
            <p>
              <strong className="text-purple-300">Auto &amp; Manual Delivery:</strong> Facebook IDs (Google Sheets synced), Ready YT Gmails, VPN &amp; Gmail accounts are delivered automatically after checkout. Own-Gmail YouTube Premium orders require manual admin approval.
            </p>
            <p>
              <strong className="text-purple-300">Virtual Number Auto-Refund:</strong> Funds are held temporarily until OTP arrives. If no OTP is received before timeout, the order cancels automatically and 100% of the held balance refunds to your wallet.
            </p>
            <p>
              <strong className="text-purple-300">Single Device Security:</strong> Each user account may be active on only one device at a time. New sign-ins automatically sign out previous devices.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
