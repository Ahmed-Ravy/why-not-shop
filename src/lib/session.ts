const SESSION_TOKEN_KEY = 'wns_device_session_token_v1'

export function getStoredSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY)
  } catch {
    return null
  }
}

export function createAndStoreSessionToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  try {
    localStorage.setItem(SESSION_TOKEN_KEY, token)
  } catch {
    // ignore storage errors
  }
  return token
}

export function clearStoredSessionToken(): void {
  try {
    localStorage.removeItem(SESSION_TOKEN_KEY)
  } catch {
    // ignore storage errors
  }
}

export async function hashSessionToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hashBuffer), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}

export function getDeviceLabel(): string {
  const ua = navigator.userAgent || ''
  const isAndroid = /Android/i.test(ua)
  const isIPhone = /iPhone|iPad|iPod/i.test(ua)
  const isWindows = /Windows/i.test(ua)
  const isMac = /Macintosh/i.test(ua)
  const os = isAndroid
    ? 'Android'
    : isIPhone
      ? 'iOS'
      : isWindows
        ? 'Windows'
        : isMac
          ? 'macOS'
          : 'Device'
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
      ? 'Chrome'
      : /Firefox/i.test(ua)
        ? 'Firefox'
        : /Safari/i.test(ua)
          ? 'Safari'
          : 'Browser'
  return `${os} • ${browser}`
}
