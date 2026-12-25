import { createContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { Profile, UserRole, Wallet } from '../../types/database'

export interface AuthContextType {
  session: Session | null
  user: User | null
  profile: Profile | null
  role: UserRole
  wallet: Wallet | null
  availableBalance: number
  heldBalance: number
  loading: boolean
  isAdmin: boolean
  isStaff: boolean
  needsPasswordSetup: boolean
  sessionNotice: string | null
  clearSessionNotice: () => void
  registerDeviceSession: () => Promise<void>
  refreshUserData: () => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)
