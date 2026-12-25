export interface AdminTicket {
  id: string
  user_id: string
  subject: string
  message: string
  admin_reply: string | null
  status: 'open' | 'answered' | 'closed'
  created_at: string
  profiles?: { email: string; full_name: string | null } | null
}

export function AdminSupportTab({
  tickets,
  replyInputs,
  busyId,
  onReplyChange,
  onUpdateTicket,
}: {
  tickets: AdminTicket[]
  replyInputs: Record<string, string>
  busyId: string | null
  onReplyChange: (id: string, value: string) => void
  onUpdateTicket: (ticket: AdminTicket, status: 'answered' | 'closed') => void
}) {
  return (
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
                  onChange={(e) => onReplyChange(t.id, e.target.value)}
                  rows={3}
                  placeholder="Write your reply to the customer..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => onUpdateTicket(t, 'answered')}
                    className="rounded-lg bg-purple-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40"
                  >
                    Send Reply
                  </button>
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => onUpdateTicket(t, 'closed')}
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
  )
}
