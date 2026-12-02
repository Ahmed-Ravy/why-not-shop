import { useEffect, useState } from 'react'

function App() {
  const [status, setStatus] = useState('Checking Supabase connection...')

  useEffect(() => {
    const url = import.meta.env.VITE_SUPABASE_URL as string
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

    fetch(`${url}/auth/v1/health`, { headers: { apikey: key } })
      .then((res) =>
        setStatus(
          res.ok
            ? 'Supabase connected ✅'
            : `Connection failed (status ${res.status})`,
        ),
      )
      .catch(() => setStatus('Could not reach Supabase ❌'))
  }, [])

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-black">
      <h1 className="text-3xl font-bold text-purple-500">WHY NOT SHOP</h1>
      <p className="text-gray-300">{status}</p>
    </div>
  )
}

export default App