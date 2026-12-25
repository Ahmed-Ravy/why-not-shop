import { useEffect, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../hooks/useAuth'

export function SessionAndPasswordGuard({ children }: { children: ReactNode }) {
  const { user, needsPasswordSetup, sessionNotice, clearSessionNotice } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (
      user &&
      needsPasswordSetup &&
      location.pathname !== '/set-password' &&
      location.pathname !== '/auth'
    ) {
      navigate('/set-password', { replace: true })
    }
  }, [user, needsPasswordSetup, location.pathname, navigate])

  return (
    <>
      {sessionNotice && (
        <div className="fixed inset-x-4 top-16 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-zinc-950/95 px-4 py-3 text-xs text-amber-200 shadow-2xl backdrop-blur-md">
          <span>{sessionNotice}</span>
          <button
            type="button"
            onClick={clearSessionNotice}
            className="shrink-0 rounded-lg bg-amber-500/20 px-2 py-1 font-bold text-amber-200 hover:bg-amber-500/30"
          >
            OK
          </button>
        </div>
      )}
      {children}
    </>
  )
}
