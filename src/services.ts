import { parse, print } from 'graphql'
import { io } from 'socket.io-client'
import type { Stay } from './shared'

const config = import.meta.env
const stayFields =
  'id name city image photos type rate score text features capacity rooms categories roomTypes { name category capacity count rate photos } latitude longitude distance'
const staySearch = parse(`query SearchStays($latitude: Float, $longitude: Float, $radiusKm: Float) {
  stays(latitude: $latitude, longitude: $longitude, radiusKm: $radiusKm) { ${stayFields} }
}`)
// In development Vite proxies /graphql to the API.
const endpoint = config.VITE_GRAPHQL_URL || '/graphql'

let everyStay: Promise<Stay[]> | undefined
/** Every verified property, loaded once per page visit. */
export function loadStays() {
  everyStay ??= queryGraphQL<{ stays: Stay[] }>(staySearch, {}).then(
    result => result.stays,
    error => {
      everyStay = undefined // Let the next call try again.
      throw error
    },
  )
  return everyStay
}
/** Verified properties within radiusKm of a point, nearest first. */
export async function staysNear(latitude: number, longitude: number, radiusKm: number, signal?: AbortSignal) {
  return (await queryGraphQL<{ stays: Stay[] }>(staySearch, { latitude, longitude, radiusKm }, signal)).stays
}

export async function queryGraphQL<T>(
  document: ReturnType<typeof parse>,
  variables: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: print(document), variables }),
    signal,
  })
  if (!response.ok) throw new Error('Could not reach the Ntlo service')
  const result: { data?: T; errors?: unknown[] } = await response.json()
  if (result.errors?.length || !result.data) throw new Error('Could not load Ntlo records')
  return result.data
}

export function connectRealtime() {
  return config.VITE_SOCKET_URL ? io(config.VITE_SOCKET_URL, { transports: ['websocket'] }) : null
}
