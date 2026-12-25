import { useState } from 'react'
import { Check, Copy, KeyRound } from 'lucide-react'

export function CopyableCredentialBox({
  title = 'Digital Delivery Info',
  data,
}: {
  title?: string
  data: string
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(data)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // clipboard fallback ignored
    }
  }

  return (
    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-semibold text-emerald-300">
          <KeyRound className="h-3.5 w-3.5" /> {title}
        </p>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" /> Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" /> Copy
            </>
          )}
        </button>
      </div>
      <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-emerald-100 select-all">
        {data}
      </pre>
    </div>
  )
}
