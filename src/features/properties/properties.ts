import { useCallback, useEffect, useState } from 'react'
import type { AuditEntry, ManagedProperty, PropertyRoom } from '../../shared'

export type PropertyInput = Pick<ManagedProperty, 'name' | 'city' | 'type' | 'description' | 'features'>
export type RoomInput = Omit<PropertyRoom, 'id' | 'units' | 'photos'> & {
  /** Every room of the type. New rooms have no id; a room left out is removed. */
  units: { id?: string; number: string }[]
}
export type Decision = 'Verified' | 'Rejected' | 'More information requested'

const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

async function propertyFetch<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal) {
  let response: Response
  try {
    response = await fetch(base + '/properties' + path, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: body ? { 'Content-Type': body instanceof File ? body.type : 'application/json' } : undefined,
      body: body instanceof File ? body : body ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch {
    throw new Error('Could not reach Ntlo. Check your connection and try again.')
  }
  const result = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (response.ok) return result
  if (response.status === 401) throw new Error('Your session has expired. Please sign in again.')
  throw new Error(
    (response.status < 500 && result.error) || 'Ntlo is unavailable right now. Try again in a moment.',
  )
}

type Loaded = { accountId: string; properties: ManagedProperty[]; audit: AuditEntry[] }

/** The properties a workspace manages: a provider's own, or every property for an admin. */
export function useProperties(accountId: string | undefined, admin: boolean) {
  const [state, setState] = useState<Loaded>()
  const [error, setError] = useState('')
  // Each saved change bumps this, which restarts loading so an older response can't overwrite the change.
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!accountId) return
    const id = accountId
    const controller = new AbortController()
    let timer: number
    async function refresh() {
      try {
        const [{ properties }, { entries }] = await Promise.all([
          propertyFetch<{ properties: ManagedProperty[] }>('', 'GET', undefined, controller.signal),
          admin
            ? propertyFetch<{ entries: AuditEntry[] }>('/audit', 'GET', undefined, controller.signal)
            : { entries: [] },
        ])
        if (controller.signal.aborted) return
        setState({ accountId: id, properties, audit: entries })
        setError('')
      } catch {
        if (!controller.signal.aborted) setError('Could not load properties. Retrying automatically…')
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 15_000)
      }
    }
    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [accountId, admin, version])

  const save = useCallback(async (path: string, method: string, body?: unknown) => {
    const { property } = await propertyFetch<{ property: ManagedProperty }>(path, method, body)
    setState(current => {
      if (!current) return current
      const known = current.properties.some(item => item.id === property.id)
      return {
        ...current,
        properties: known
          ? current.properties.map(item => (item.id === property.id ? property : item))
          : [...current.properties, property],
      }
    })
    setVersion(value => value + 1)
    return property
  }, [])

  /** Loads again now, e.g. after accepting a request has filled a room. */
  const refresh = useCallback(() => setVersion(value => value + 1), [])

  const current = state && state.accountId === accountId ? state : undefined
  return {
    properties: current?.properties ?? [],
    audit: current?.audit ?? [],
    loaded: !accountId || Boolean(current),
    error,
    refresh,
    /** Registers a property, or with an id changes one and sends it back for review. */
    saveProperty: (input: PropertyInput, id?: string) => save(id ? '/' + id : '', id ? 'PUT' : 'POST', input),
    saveRoom: (propertyId: string, input: RoomInput, roomId?: string) =>
      save('/' + propertyId + '/rooms' + (roomId ? '/' + roomId : ''), roomId ? 'PUT' : 'POST', input),
    /** Closes or reopens rooms of one type, from the first night to the last. */
    setBlock: (
      propertyId: string,
      roomId: string,
      change: { unitIds: string[]; from: string; to: string; blocked: boolean },
    ) => save('/' + propertyId + '/rooms/' + roomId + '/blocks', 'PUT', change),
    /** Adds a photo of the property, or of a room type. */
    addPhoto: (propertyId: string, roomId: string | null, file: File) =>
      save('/' + propertyId + '/photos' + (roomId ? '?room=' + roomId : ''), 'POST', file),
    orderPhotos: (propertyId: string, roomId: string | null, photoIds: string[]) =>
      save('/' + propertyId + '/photos/order', 'PUT', { roomId, photoIds }),
    removePhoto: (propertyId: string, photoId: string) =>
      save('/' + propertyId + '/photos/' + photoId, 'DELETE'),
    /** Moves a guest from one room to another of the same type. */
    moveStay: (propertyId: string, ref: string, from: string, to: string) =>
      save('/' + propertyId + '/stays/' + ref + '/room', 'PUT', { from, to }),
    decide: (propertyId: string, status: Decision, reason: string) =>
      save('/' + propertyId + '/decision', 'POST', { status, reason }),
  }
}
