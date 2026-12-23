import { useEffect, useState, type ReactNode } from 'react'
import { House } from 'lucide-react'
import { BrandMark } from './Brand'

const apiBase = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])
  return [value, setValue] as const
}
/** Like useStored, but kept only for this browser tab, so a half-filled search survives a trip to log in. */
export function useDraft<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* Storage can be disabled. */
    }
  }, [key, value])
  return [value, setValue] as const
}
export function Logo({ go }: { go: () => void }) {
  return (
    <button className="logo" onClick={go} aria-label="Ntlo home">
      <BrandMark />
      <span className="brand-wordmark">NTLO</span>
    </button>
  )
}
/** A property's photo, or a plain placeholder for properties that don't have one yet. */
export function Photo({
  src,
  alt,
  sizes = '(max-width: 740px) 100vw, 640px',
}: {
  src: string
  alt: string
  /** How wide it is shown, so the browser can pick the small or the large file. */
  sizes?: string
}) {
  // Uploaded photos come from the API in two sizes; the sample ones are part of this app.
  if (src.startsWith('/media/')) {
    const large = apiBase + src
    const small = large.replace('.webp', '-small.webp')
    return (
      <img src={large} srcSet={small + ' 640w, ' + large + ' 1600w'} sizes={sizes} alt={alt} loading="lazy" />
    )
  }
  if (src) return <img src={src} alt={alt} loading="lazy" />
  return (
    <div className="photo-empty">
      <House size={28} aria-hidden="true" />
    </div>
  )
}
const tones: Record<string, string> = {
  Confirmed: 'good',
  Accepted: 'good',
  Verified: 'good',
  Pending: 'waiting',
  'Awaiting provider': 'waiting',
  'More information requested': 'waiting',
  Rejected: 'bad',
  Suspended: 'bad',
  'No match': 'bad',
}
/** A request or property status, as a coloured word. Statuses that need nothing from anyone stay grey. */
export function StatusText({ status }: { status: string }) {
  return <span className={'status ' + (tones[status] ?? '')}>{status}</span>
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="panel empty">{children}</div>
}
export function PageTitle({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: ReactNode
}) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  )
}
