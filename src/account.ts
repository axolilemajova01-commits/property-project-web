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
export type AuthError = { message: string; fields: Record<string, string> }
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
    throw { message, fields: body.fields ?? {} } satisfies AuthError
  }
  return { user: body.user }
}

/** The signed-in account, loaded from the API session cookie. */
export function useAccount() {
  const [account, setAccount] = useState<Account | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    call('me')
      .then(({ user }) => {
        if (active) setAccount(user)
      })
      .catch(() => {
        /* Signed out, or the API isn't running: the prototype still works. */
      })
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  const logIn = useCallback(async (email: string, password: string) => {
    const { user } = await call('login', { method: 'POST', body: JSON.stringify({ email, password }) })
    setAccount(user)
    return user
  }, [])

  const signUp = useCallback(async (input: SignUpInput) => {
    const { user } = await call('signup', { method: 'POST', body: JSON.stringify(input) })
    setAccount(user)
    return user
  }, [])

  const logOut = useCallback(async () => {
    await fetch(base + '/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).catch(() => undefined)
    setAccount(null)
  }, [])

  return { account, ready, logIn, signUp, logOut }
}
