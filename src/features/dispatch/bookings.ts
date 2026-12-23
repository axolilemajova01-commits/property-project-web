import { useCallback, useEffect, useMemo, useState } from 'react'
import type { StayDetails, StayRequest } from '../../shared'

export type BookingView = 'guest' | 'property' | 'admin'
export type BookingAction =
  | { type: 'submit'; key: string; details: StayDetails }
  | { type: 'accept' | 'decline' | 'swap'; ref: string; provider: string }
  /** A property cancelling a confirmed booking gives a reason. */
  | { type: 'cancel'; ref: string; provider: string; reason?: string }
  | { type: 'confirm'; ref: string; name: string }

const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

async function bookingFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(base + '/bookings' + path, {
    ...options,
    credentials: 'include',
    cache: 'no-store',
  })
  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Please sign in again.')
    if (response.status === 403) throw new Error('You do not have access to this booking.')
    if (response.status === 404 || response.status === 409) {
      throw new Error('This request has changed or is no longer available. Check its latest status.')
    }
    if (response.status === 400 || response.status === 422) {
      throw new Error('Check your booking details and try again.')
    }
    throw new Error('The booking service is unavailable. Please try again.')
  }
  return response.json() as Promise<T>
}

export function useBookings(accountId: string | undefined, view: BookingView | undefined) {
  const scope = useMemo(() => ({ accountId, view, revision: 0, active: false }), [accountId, view])
  const [snapshot, setSnapshot] = useState<{
    scope: typeof scope
    requests: StayRequest[]
    loaded: boolean
    error?: string
  }>()

  useEffect(() => {
    if (!scope.accountId || !scope.view) return
    scope.active = true
    const controller = new AbortController()
    let timer: number
    async function refresh() {
      const revision = scope.revision
      try {
        const { requests } = await bookingFetch<{ requests: StayRequest[] }>('?view=' + scope.view, {
          signal: controller.signal,
        })
        if (!controller.signal.aborted && revision === scope.revision) {
          setSnapshot({ scope, requests, loaded: true })
        }
      } catch {
        if (!controller.signal.aborted && revision === scope.revision) {
          setSnapshot(previous => ({
            scope,
            requests: previous?.scope === scope ? previous.requests : [],
            loaded: previous?.scope === scope && previous.loaded,
            error: 'Could not refresh bookings. Retrying automatically…',
          }))
        }
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 3000)
      }
    }
    void refresh()
    return () => {
      scope.active = false
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [scope])

  const dispatch = useCallback(
    async (action: BookingAction) => {
      if (!scope.accountId || !scope.view) throw new Error('Sign in to manage bookings.')
      const path = action.type === 'submit' ? '' : '/' + encodeURIComponent(action.ref) + '/actions'
      const { request } = await bookingFetch<{ request: StayRequest }>(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      })
      scope.revision++
      setSnapshot(previous => {
        if (!scope.active) return previous
        const current = previous?.scope === scope ? previous : undefined
        const requests = current?.requests ?? []
        const known = requests.some(item => item.ref === request.ref)
        return {
          scope,
          loaded: current?.loaded ?? false,
          requests: known
            ? requests.map(item => (item.ref === request.ref ? request : item))
            : [request, ...requests],
          error: current?.error,
        }
      })
      return request
    },
    [scope],
  )

  const current = snapshot?.scope === scope ? snapshot : undefined
  return {
    requests: current?.requests ?? [],
    loaded: !scope.view || Boolean(current?.loaded),
    error: current?.error,
    dispatch,
  }
}
