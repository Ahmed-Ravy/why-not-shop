import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { Profile, UserRole, Wallet } from '../../types/database'

interface AuthContextType {
  session: Session | null
  user: User | null
  profile: Profile | null
  role: UserRole
  wallet: Wallet | null
  loading: boolean
  isAdmin: boolean
  isStaff: boolean
  refreshUserData: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [role, setRole] = useState<UserRole>('customer')
  const [wallet, setWallet] = useState<Wallet | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchUserData = useCallback(async (userId: string) => {
    const [profileRes, roleRes, walletRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
      supabase.from('wallets').select('*').eq('user_id', userId).maybeSingle(),
    ])

    if (profileRes.data) setProfile(profileRes.data as Profile)
    if (roleRes.data?.role) setRole(roleRes.data.role as UserRole)
    else setRole('customer')
    if (walletRes.data) setWallet(walletRes.data as Wallet)
  }, [])

  const refreshUserData = useCallback(async () => {
    if (user?.id) {
      await fetchUserData(user.id)
    }
  }, [user?.id, fetchUserData])

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (!mounted) return
      setSession(currentSession)
      setUser(currentSession?.user ?? null)
      if (currentSession?.user) {
        fetchUserData(currentSession.user.id).finally(() => {
          if (mounted) setLoading(false)
        })
      } else {
        setLoading(false)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!mounted) return
      setSession(newSession)
      setUser(newSession?.user ?? null)
      if (newSession?.user) {
        fetchUserData(newSession.user.id)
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
  }, [fetchUserData])

  const signOut = async () => {
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        role,
        wallet,
        loading,
        isAdmin: role === 'admin',
        isStaff: role === 'admin' || role === 'support',
        refreshUserData,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}