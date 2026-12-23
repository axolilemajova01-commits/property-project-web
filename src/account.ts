import { useCallback, useEffect, useState } from 'react'

export type AccountRole = 'guest' | 'provider' | 'admin'
export type Account = {
  id: string
  name: string
  email: string
  phone: string | null
  role: AccountRole
  /** Properties a provider owns. Empty for guests and admins. */
  properties: string[]
}
export type AuthError = { message: string; fields: Record<string, string>; status?: number }
export type SignUpInput = { name: string; email: string; password: string; role: 'guest' | 'provider' }

// Empty in development: Vite proxies /auth to the API, so the session cookie stays first-party.
const base = import.meta.env.VITE_API_URL ?? ''

async function call(path: string, init?: RequestInit): Promise<{ user: Account }> {
  let response: Response
  try {
    response = await fetch(base + '/auth/' + path, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
      ...init,
    })
  } catch {
    throw {
      message: 'Could not reach Ntlo. Check your connection and try again.',
      fields: {},
    } satisfies AuthError
  }
  const body = (await response.json().catch(() => ({}))) as {
    user?: Account
    error?: string
    fields?: Record<string, string>
  }
  if (!response.ok || !body.user) {
    const message =
      response.status >= 500 || response.status === 404
        ? 'Ntlo is unavailable right now. Try again in a moment.'
        : (body.error ?? 'Something went wrong. Try again.')
    throw { message, fields: body.fields ?? {}, status: response.status } satisfies AuthError
  }
  return { user: body.user }
}

/** The signed-in account, loaded from the API session cookie. */
export function useAccount() {
  const [account, setAccount] = useState<Account | null>(null)
  const [ready, setReady] = useState(false)
  /** The API couldn't say who this is, which is not the same as being signed out. */
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    // Logging in while offline answers the question, so stop asking.
    if (account) return
    if (ready && !offline) return
    let active = true
    let timer: number
    async function check() {
      try {
        const { user } = await call('me')
        if (!active) return
        setAccount(user)
        setOffline(false)
      } catch (error) {
        if (!active) return
        const unknown = (error as AuthError).status !== 401
        setOffline(unknown)
        if (unknown) timer = window.setTimeout(check, 5000)
      }
      setReady(true)
    }
    // Once offline, the first check has just failed: wait before the next.
    if (offline) timer = window.setTimeout(check, 5000)
    else void check()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [account, ready, offline])

  const logIn = useCallback(async (email: string, password: string) => {
    const { user } = await call('login', { method: 'POST', body: JSON.stringify({ email, password }) })
    setAccount(user)
    setOffline(false)
    return user
  }, [])

  const signUp = useCallback(async (input: SignUpInput) => {
    const { user } = await call('signup', { method: 'POST', body: JSON.stringify(input) })
    setAccount(user)
    setOffline(false)
    return user
  }, [])

  /** Saves the phone number; an empty one removes it. */
  const savePhone = useCallback(async (phone: string) => {
    const { user } = await call('me', { method: 'PUT', body: JSON.stringify({ phone }) })
    setAccount(user)
    return user
  }, [])

  const logOut = useCallback(async () => {
    const response = await fetch(base + '/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(15_000),
    }).catch(() => undefined)
    // Still signed in on the server, so don't pretend otherwise.
    if (!response?.ok) throw new Error('You’re still logged in. We couldn’t reach Ntlo to log you out.')
    setAccount(null)
  }, [])

  return { account, ready, offline, logIn, signUp, savePhone, logOut }
}
