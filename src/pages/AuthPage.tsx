import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Lock, Mail, User, ArrowLeft, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { validateEmailAddress } from '../lib/validation'

type AuthMode = 'login' | 'register' | 'reset' | 'update'

export function AuthPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<AuthMode>(() =>
    window.location.hash.includes('type=recovery') ? 'update' : 'login',
  )
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setMode('update')
        setError(null)
        setMessage(null)
      }
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setMessage(null)
    setLoading(true)

    try {
      if (mode !== 'update') {
        const emailCheck = validateEmailAddress(email)
        if (!emailCheck.valid) {
          throw new Error(emailCheck.error ?? 'Enter a valid email address.')
        }
      }
      if (mode === 'login') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        })
        if (signInErr) throw signInErr
        navigate('/account')
      } else if (mode === 'register') {
        if (password.length < 6) {
          throw new Error('Password is required (at least 6 characters).')
        }
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: { full_name: fullName.trim() || email.split('@')[0] },
          },
        })
        if (signUpErr) throw signUpErr
        if (data.session) {
          navigate('/account')
        } else {
          setMessage(
            'Account created! Please check your email to confirm your account.',
          )
        }
      } else if (mode === 'update') {
        if (password !== confirmPassword) {
          throw new Error('The two passwords do not match.')
        }
        const { error: updateErr } = await supabase.auth.updateUser({ password })
        if (updateErr) throw updateErr
        try {
          await supabase.rpc('mark_password_set')
        } catch {
          // ignore if migration 00008 hasn't been applied yet
        }
        window.history.replaceState(null, '', '/auth')
        navigate('/account')
      } else {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
          email,
          { redirectTo: `${window.location.origin}/auth` },
        )
        if (resetErr) throw resetErr
        setMessage('Password reset link sent to your email.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    setError(null)
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/account` },
    })
    if (oauthErr) setError(oauthErr.message)
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-black px-4 py-10 text-white">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mb-4 inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Store
        </button>

        <div className="mb-6">
          <span className="text-xs font-semibold tracking-wider text-purple-400 uppercase">
            WHY NOT SHOP
          </span>
          <h1 className="mt-1 text-2xl font-bold">
            {mode === 'login' && 'Welcome Back'}
            {mode === 'register' && 'Create Your Account'}
            {mode === 'reset' && 'Reset Password'}
            {mode === 'update' && 'Set a New Password'}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {mode === 'login' && 'One active device allowed per account at a time.'}
            {mode === 'register' && 'Name is optional, website password is required.'}
            {mode === 'reset' && 'Enter your email to receive a password reset link.'}
            {mode === 'update' && 'Choose a new password for your account.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
            {message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Full Name (Optional)
              </label>
              <div className="relative">
                <User className="absolute top-3 left-3.5 h-4 w-4 text-zinc-500" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 pr-4 pl-10 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode !== 'update' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Gmail / Email Address
              </label>
              <div className="relative">
                <Mail className="absolute top-3 left-3.5 h-4 w-4 text-zinc-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 pr-4 pl-10 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode !== 'reset' && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300">
                  {mode === 'update' ? 'New Password' : 'Website Password *'}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset')
                      setError(null)
                      setMessage(null)
                    }}
                    className="text-xs text-purple-400 hover:text-purple-300"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute top-3 left-3.5 h-4 w-4 text-zinc-500" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 pr-4 pl-10 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode === 'update' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="absolute top-3 left-3.5 h-4 w-4 text-zinc-500" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 pr-4 pl-10 text-sm text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-500 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'login' && 'Sign In'}
            {mode === 'register' && 'Create Account'}
            {mode === 'reset' && 'Send Reset Link'}
            {mode === 'update' && 'Update Password'}
          </button>
        </form>

        {(mode === 'login' || mode === 'register') && (
          <>
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-zinc-800" />
              <span className="text-xs text-zinc-500">OR</span>
              <div className="h-px flex-1 bg-zinc-800" />
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
            >
              Continue with Google (Gmail)
            </button>
            <p className="mt-2 text-center text-[10px] text-zinc-500">
              After Google sign-up, you will be prompted to set a website password.
            </p>
          </>
        )}

        <div className="mt-6 text-center text-xs text-zinc-400">
          {mode === 'login' ? (
            <>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('register')
                  setError(null)
                  setMessage(null)
                }}
                className="font-semibold text-purple-400 hover:text-purple-300"
              >
                Sign Up
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setError(null)
                  setMessage(null)
                }}
                className="font-semibold text-purple-400 hover:text-purple-300"
              >
                Sign In
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
