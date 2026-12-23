import { useCallback, useEffect, useRef, useState } from 'react'
import type { WorkspaceNotification } from '../../shared'

type Loaded = { accountId: string; unread: number; notifications: WorkspaceNotification[] }

const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

async function load(path = '', body?: unknown, signal?: AbortSignal) {
  const response = await fetch(base + '/notifications' + path, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  })
  if (!response.ok) throw new Error('Could not load notifications.')
  return response.json() as Promise<Omit<Loaded, 'accountId'>>
}

/** A provider's or admin's notifications, checked every few seconds. */
export function useNotifications(accountId: string | undefined) {
  const [state, setState] = useState<Loaded>()
  const [failed, setFailed] = useState(false)
  /** The newest one that arrived while this page was open, until it is dismissed. */
  const [arrived, setArrived] = useState<WorkspaceNotification>()
  const newest = useRef<number>(undefined)
  // Marking as read bumps this, so an older response can't bring the unread ones back.
  const revision = useRef(0)

  useEffect(() => {
    if (!accountId) return
    const id = accountId
    const controller = new AbortController()
    let timer: number
    newest.current = undefined
    async function refresh() {
      const started = revision.current
      try {
        const result = await load('', undefined, controller.signal)
        if (controller.signal.aborted || started !== revision.current) return
        const latest = result.notifications[0]
        if (newest.current !== undefined && latest && latest.id > newest.current && !latest.read)
          setArrived(latest)
        newest.current = latest?.id ?? 0
        setState({ accountId: id, ...result })
        setFailed(false)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 5000)
      }
    }
    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      setArrived(undefined)
    }
  }, [accountId])

  const current = state && state.accountId === accountId ? state : undefined
  const upTo = current?.notifications[0]?.id
  /** Marks one as read, or everything shown. */
  const markRead = useCallback(
    async (id?: number) => {
      if (!accountId || !upTo) return
      revision.current++
      try {
        const result = await load('/read', id ? { id } : { upTo })
        revision.current++
        setState({ accountId, ...result })
      } catch {
        /* They stay unread and can be marked again. */
      }
    },
    [accountId, upTo],
  )
  const dismiss = useCallback(() => setArrived(undefined), [])

  return {
    notifications: current?.notifications ?? [],
    unread: current?.unread ?? 0,
    loaded: !accountId || Boolean(current),
    failed,
    arrived,
    dismiss,
    markRead,
  }
}
