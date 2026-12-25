import { MessageCircle, Send } from 'lucide-react'
import { BRAND } from '../../lib/constants'

export function ContactSupportBar({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`rounded-2xl border border-zinc-800 bg-zinc-950 ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-white">Need Help or Bulk Order?</p>
          <p className="text-[11px] text-zinc-400">
            24/7 Direct Support — {BRAND.url}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={BRAND.whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            WhatsApp: {BRAND.whatsapp}
          </a>
          <a
            href={BRAND.telegramHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20"
          >
            <Send className="h-3.5 w-3.5" />
            Telegram: {BRAND.telegram}
          </a>
        </div>
      </div>
    </div>
  )
}
