import { parse, print } from 'graphql'
import { io } from 'socket.io-client'

const config = import.meta.env
export const staySearch = parse(`query SearchStays($destination: String!) {
  stays(destination: $destination) { name city image type rate score text features capacity rooms distance categories }
}`)

export async function queryGraphQL<T>(
  document: ReturnType<typeof parse>,
  variables: Record<string, unknown>,
  signal?: AbortSignal,
) {
  if (!config.VITE_GRAPHQL_URL) throw new Error('GraphQL endpoint is not configured')
  const response = await fetch(config.VITE_GRAPHQL_URL, {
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
