import { useNavigate } from 'react-router'
import { ArrowLeft, Shield } from 'lucide-react'
import { BRAND } from '../lib/constants'

export function PrivacyPolicyPage() {
  const navigate = useNavigate()
  return (
    <div className="min-h-screen bg-black px-4 pt-6 pb-24 text-white">
      <div className="mx-auto max-w-2xl space-y-5">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Store
        </button>

        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-xs leading-relaxed text-zinc-300">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-purple-400" />
            <h1 className="text-lg font-extrabold text-white">Privacy Policy</h1>
          </div>
          <p>
            {BRAND.name} ({BRAND.url}) respects your privacy. We collect only the account email, optional name/phone number, order history, and wallet ledger records needed to deliver digital products and provide support.
          </p>
          <p>
            <strong className="text-purple-300">Authentication &amp; Security:</strong> Accounts support Google Sign-In with a mandatory website password and enforce single-device active sessions to prevent unauthorized sharing.
          </p>
          <p>
            <strong className="text-purple-300">Payments &amp; Refunds:</strong> Virtual number purchases hold balance temporarily and refund automatically if no OTP arrives. Duplicate transaction references are strictly blocked.
          </p>
          <p>
            <strong className="text-purple-300">Contact:</strong> For privacy or account requests, reach us on WhatsApp ({BRAND.whatsapp}) or Telegram ({BRAND.telegram}).
          </p>
        </div>
      </div>
    </div>
  )
}
