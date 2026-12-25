import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import {
  clearStoredSessionToken,
  createAndStoreSessionToken,
  getDeviceLabel,
  getStoredSessionToken,
  hashSessionToken,
} from '../../lib/session'
import type { Profile, UserRole, Wallet } from '../../types/database'
import { AuthContext } from './authContextDef'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [role, setRole] = useState<UserRole>('customer')
  const [wallet, setWallet] = useState<Wallet | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)
  const currentUserIdRef = useRef<string | null>(null)
  const claimingRef = useRef(false)

  const fetchUserData = useCallback(async (userId: string) => {
    const [profileRes, roleRes, walletRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase.from('wallets').select('*').eq('user_id', userId).maybeSingle(),
    ])

    if (profileRes.data) setProfile(profileRes.data as Profile)
    if (roleRes.data?.role) setRole(roleRes.data.role as UserRole)
    else setRole('customer')
    if (walletRes.data) {
      const w = walletRes.data as Wallet
      setWallet({
        ...w,
        balance: Number(w.balance ?? 0),
        held_balance: Number(w.held_balance ?? 0),
      })
    }
  }, [])

  const registerDeviceSession = useCallback(async () => {
    if (claimingRef.current) return
    claimingRef.current = true
    try {
      const token = createAndStoreSessionToken()
      const tokenHash = await hashSessionToken(token)
      const deviceLabel = getDeviceLabel()
      // Claim single active session server-side (revokes all previous devices)
      await supabase.rpc('claim_active_session', {
        p_token_hash: tokenHash,
        p_device_label: deviceLabel,
      })
      // Also revoke other Supabase refresh tokens via Edge Function when available
      supabase.functions
        .invoke('session-enforce', {
          body: { token_hash: tokenHash, device_label: deviceLabel },
        })
        .catch(() => {
          // Non-fatal if Edge Function not deployed yet; DB RPC already revoked session
        })
    } catch {
      // Ignore if migration 00008 hasn't been applied yet
    } finally {
      claimingRef.current = false
    }
  }, [])

  const forceLocalLogout = useCallback(async (notice: string) => {
    clearStoredSessionToken()
    setSessionNotice(notice)
    setProfile(null)
    setRole('customer')
    setWallet(null)
    await supabase.auth.signOut({ scope: 'local' })
  }, [])

  const verifyCurrentDeviceSession = useCallback(
    async (userId: string) => {
      const token = getStoredSessionToken()
      if (!token) return
      try {
        const tokenHash = await hashSessionToken(token)
        const { data, error } = await supabase.rpc('verify_active_session', {
          p_token_hash: tokenHash,
        })
        if (!error && data === false && currentUserIdRef.current === userId) {
          await forceLocalLogout(
            'Your account was signed in on another device. Only one active device is allowed at a time.',
          )
        }
      } catch {
        // Ignore network/migration issues
      }
    },
    [forceLocalLogout],
  )

  const refreshUserData = useCallback(async () => {
    const uid = currentUserIdRef.current
    if (uid) {
      await fetchUserData(uid)
    }
  }, [fetchUserData])

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (!mounted) return
      setSession(currentSession)
      const currentUser = currentSession?.user ?? null
      setUser(currentUser)
      currentUserIdRef.current = currentUser?.id ?? null
      if (currentUser) {
        const hasToken = Boolean(getStoredSessionToken())
        const initTask = hasToken
          ? verifyCurrentDeviceSession(currentUser.id)
          : registerDeviceSession()
        Promise.all([fetchUserData(currentUser.id), initTask]).finally(() => {
          if (mounted) setLoading(false)
        })
      } else {
        setLoading(false)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!mounted) return
      setSession(newSession)
      const newUser = newSession?.user ?? null
      setUser(newUser)
      currentUserIdRef.current = newUser?.id ?? null

      if (newUser) {
        if (event === 'SIGNED_IN') {
          setSessionNotice(null)
          registerDeviceSession()
        }
        fetchUserData(newUser.id)
      } else {
        setProfile(null)
        setRole('customer')
        setWallet(null)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [fetchUserData, registerDeviceSession, verifyCurrentDeviceSession])

  // Realtime + focus single-device session guard
  useEffect(() => {
    if (!user?.id) return
    const uid = user.id

    const channel = supabase
      .channel(`session-guard-${uid}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'user_sessions',
          filter: `user_id=eq.${uid}`,
        },
        () => {
          verifyCurrentDeviceSession(uid)
        },
      )
      .subscribe()

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        verifyCurrentDeviceSession(uid)
      }
    }
    window.addEventListener('focus', handleVisibility)
    document.addEventListener('visibilitychange', handleVisibility)

    const interval = window.setInterval(() => {
      verifyCurrentDeviceSession(uid)
    }, 30000)

    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener('focus', handleVisibility)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.clearInterval(interval)
    }
  }, [user?.id, verifyCurrentDeviceSession])

  const signOut = async () => {
    const token = getStoredSessionToken()
    if (token) {
      try {
        const tokenHash = await hashSessionToken(token)
        await supabase.rpc('revoke_active_session', { p_token_hash: tokenHash })
      } catch {
        // ignore
      }
    }
    clearStoredSessionToken()
    await supabase.auth.signOut()
  }

  const totalBalance = Number(wallet?.balance ?? 0)
  const heldBalance = Number(wallet?.held_balance ?? 0)
  const availableBalance = Math.max(0, totalBalance - heldBalance)
  const needsPasswordSetup = Boolean(
    user && profile && profile.is_google_signup && !profile.password_set_at,
  )

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        role,
        wallet,
        availableBalance,
        heldBalance,
        loading,
        isAdmin: role === 'admin',
        isStaff: role === 'admin' || role === 'support',
        needsPasswordSetup,
        sessionNotice,
        clearSessionNotice: () => setSessionNotice(null),
        registerDeviceSession,
        refreshUserData,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
