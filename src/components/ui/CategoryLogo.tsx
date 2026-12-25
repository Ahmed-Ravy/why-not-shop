import {
  LayoutGrid,
  Mail,
  MessageCircle,
  Play,
  Shield,
  Sparkles,
} from 'lucide-react'

export function CategoryLogo({
  logoKey,
  size = 'md',
}: {
  logoKey?: string | null
  size?: 'sm' | 'md' | 'lg'
}) {
  const box =
    size === 'sm'
      ? 'h-8 w-8 rounded-lg'
      : size === 'lg'
        ? 'h-12 w-12 rounded-2xl'
        : 'h-10 w-10 rounded-xl'
  const iconSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5'

  switch (logoKey) {
    case 'facebook':
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-blue-600/20 text-blue-400 ring-1 ring-blue-500/30 ${box}`}
        >
          <span className={`font-black leading-none ${size === 'lg' ? 'text-2xl' : 'text-lg'}`}>
            f
          </span>
        </span>
      )
    case 'whatsapp':
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-emerald-600/20 text-emerald-400 ring-1 ring-emerald-500/30 ${box}`}
        >
          <MessageCircle className={iconSize} />
        </span>
      )
    case 'youtube':
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-red-600/20 text-red-400 ring-1 ring-red-500/30 ${box}`}
        >
          <Play className={`${iconSize} fill-current`} />
        </span>
      )
    case 'vpn':
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/30 ${box}`}
        >
          <Shield className={iconSize} />
        </span>
      )
    case 'gmail':
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/30 ${box}`}
        >
          <Mail className={iconSize} />
        </span>
      )
    case 'all':
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-purple-600/20 text-purple-300 ring-1 ring-purple-500/30 ${box}`}
        >
          <LayoutGrid className={iconSize} />
        </span>
      )
    default:
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-purple-600/20 text-purple-300 ring-1 ring-purple-500/30 ${box}`}
        >
          <Sparkles className={iconSize} />
        </span>
      )
  }
}
