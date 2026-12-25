import { useEffect, useState } from 'react'
import { Shield } from 'lucide-react'
import { fetchAdminAuditLogs } from '../../services/adminService'
import type { AdminAuditLog } from '../../types/database'

export function AdminAuditLogsTab() {
  const [logs, setLogs] = useState<AdminAuditLog[]>([])

  useEffect(() => {
    let active = true
    fetchAdminAuditLogs()
      .then((list) => {
        if (active) setLogs(list)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-bold text-white">
        <Shield className="h-4 w-4 text-purple-400" /> Admin Action Audit Logs
      </h3>
      {logs.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
          No audit logs recorded yet.
        </div>
      ) : (
        logs.map((l) => (
          <div
            key={l.id}
            className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-purple-300 uppercase">
                {l.action}
              </span>
              <span className="text-[10px] text-zinc-500">
                {new Date(l.created_at).toLocaleString()}
              </span>
            </div>
            <p className="mt-1 text-zinc-300">
              Actor: {l.actor_email || l.actor_id} • Target: {l.target_type} (
              {l.target_id?.slice(0, 8) || '-'})
            </p>
            <pre className="mt-1 overflow-x-auto font-mono text-[10px] text-zinc-500">
              {JSON.stringify(l.details)}
            </pre>
          </div>
        ))
      )}
    </div>
  )
}
