import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import { Splash } from './Brand'
import { AuthScreen } from './Auth'
import { useAccount, type Account } from './account'
import { Guest } from './Guest'
import {
  applyDispatch,
  expireOffers,
  type DispatchAction,
  type Inventory,
  type StayRequest,
} from './features/dispatch/model'
import { Operations, baseRooms, properties } from './Operations'
import { useStored } from './ui'
import './style.css'

type Role = 'guest' | 'property' | 'admin'
// Off unless VITE_ENABLE_PREVIEWS=true, so the role switcher can't bypass sign-in by accident.
const preview = import.meta.env.VITE_ENABLE_PREVIEWS === 'true'
/** Property and Admin open for their own accounts, or for anyone while previews are on. */
function canOpen(role: Role, account: Account | null) {
  return (
    role === 'guest' ||
    preview ||
    (role === 'property' && account?.role === 'provider') ||
    (role === 'admin' && account?.role === 'admin')
  )
}
function readRoute(hash: string, account: Account | null) {
  const [section, page, reference] = hash.slice(1).split('/')
  const auth: 'login' | 'signup' | undefined =
    section === 'login' || section === 'signup' ? section : undefined
  const role: Role =
    (section === 'property' || section === 'admin') && canOpen(section, account) ? section : 'guest'
  return {
    auth,
    role,
    reference: section === role ? reference : undefined,
    page: section === role && page ? page : role === 'guest' ? 'home' : 'overview',
  }
}
/** Guest pages that belong to an account: everything except browsing, searching and help. */
const accountPages = new Set([
  'trips',
  'trip',
  'notifications',
  'profile',
  'request',
  'review',
  'confirmation',
  'matching',
])
function needsAccount(path: string) {
  const [section, page] = path.split('/')
  return section === 'guest' && accountPages.has(page)
}
function homeFor(account: Account) {
  return account.role === 'provider'
    ? 'property/overview'
    : account.role === 'admin'
      ? 'admin/overview'
      : 'guest/home'
}
function shouldShowSplash() {
  try {
    return sessionStorage.getItem('ntlo-intro-seen') !== 'yes'
  } catch {
    return true
  }
}
function App() {
  const { account, ready, logIn, signUp, logOut } = useAccount()
  const [hash, setHash] = useState(() => location.hash)
  const { auth, role, page, reference } = useMemo(() => readRoute(hash, account), [hash, account])
  // Where to return after logging in or leaving the auth screens.
  const returnTo = useRef(auth ? 'guest/home' : hash.slice(1) || 'guest/home')
  const [dark, setDark] = useStored('ntlo-dark', true)
  const [showSplash, setShowSplash] = useState(shouldShowSplash)
  const [requests, setRequests] = useStored<StayRequest[]>('ntlo-dispatch', [])
  const [propertyList, setProperties] = useStored('ntlo-properties', properties)
  const [rooms, setRooms] = useStored('ntlo-rooms', baseRooms)
  const [blocks, setBlocks] = useStored<Record<string, boolean>>('ntlo-blocks', {})
  // Requests saved before they were tied to an account can't be shown to anyone, so drop them.
  useEffect(() => {
    setRequests(items => (items.every(item => item.guestId) ? items : items.filter(item => item.guestId)))
  }, [setRequests])
  // Each account sees only its own records. A provider owns the properties the API lists for
  // them plus any they've registered here; admins (and preview mode) see everything.
  const owned = useMemo(() => {
    if (role !== 'property' || account?.role !== 'provider') return null
    return new Set([
      ...account.properties,
      ...propertyList.filter(item => item.owner === account.id).map(item => item.name),
    ])
  }, [role, account, propertyList])
  const myRequests = useMemo(
    () =>
      role === 'guest'
        ? requests.filter(item => item.guestId === account?.id)
        : owned
          ? requests.filter(item => item.provider && owned.has(item.provider.name))
          : requests,
    [role, requests, account, owned],
  )
  const myProperties = useMemo(
    () => (owned ? propertyList.filter(item => owned.has(item.name)) : propertyList),
    [owned, propertyList],
  )
  const myRooms = useMemo(
    () => (owned ? rooms.filter(room => owned.has(room.property)) : rooms),
    [owned, rooms],
  )
  const inventory = useMemo<Inventory>(() => {
    const blockedDates: Inventory['blockedDates'] = {}
    const propertyByRoom = new Map(rooms.map(room => [room.id, room.property]))
    for (const [key, blocked] of Object.entries(blocks)) {
      const [room, date] = key.split(':')
      const property = propertyByRoom.get(room)
      if (blocked && property && date) (blockedDates[property] ??= []).push(date)
    }
    return {
      verified: propertyList.filter(item => item.status === 'Verified').map(item => item.name),
      blockedDates,
    }
  }, [propertyList, rooms, blocks])
  const dispatch = useCallback(
    (action: DispatchAction) => {
      const at = Date.now()
      setRequests(items => applyDispatch(items, action, at, inventory))
    },
    [inventory, setRequests],
  )
  useEffect(() => {
    const deadlines = requests.flatMap(item => (item.deadline === undefined ? [] : [item.deadline]))
    if (!deadlines.length) return
    const timer = window.setTimeout(
      () => setRequests(items => expireOffers(items, Date.now(), inventory)),
      Math.max(0, Math.min(...deadlines) - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [requests, inventory, setRequests])
  const dismissSplash = useCallback(() => {
    try {
      sessionStorage.setItem('ntlo-intro-seen', 'yes')
    } catch {
      /* Storage can be disabled. */
    }
    setShowSplash(false)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111311' : '#f5f2eb')
  }, [dark])
  useEffect(() => {
    if (!showSplash) return
    const timer = window.setTimeout(dismissSplash, 1800)
    return () => window.clearTimeout(timer)
  }, [showSplash, dismissSplash])
  useEffect(() => {
    const update = () => {
      const next = location.hash
      const section = next.slice(1).split('/')[0]
      if (section !== 'login' && section !== 'signup') returnTo.current = next.slice(1) || 'guest/home'
      setHash(next)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const signOut = useCallback(async () => {
    await logOut()
    // Don't leave this person's search filled in for whoever uses the browser next.
    try {
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith('ntlo-search-')) sessionStorage.removeItem(key)
    } catch {
      /* Storage can be disabled. */
    }
    location.hash = 'guest/home'
  }, [logOut])
  const go = useCallback(
    (next: string) => {
      location.hash = role + '/' + next
    },
    [role],
  )
  const toggle = () => setDark(value => !value)
  // Signed-out visitors who open an account page are sent to log in, then brought back.
  const locked = !auth && role === 'guest' && !account && accountPages.has(page)
  useEffect(() => {
    // Sending a request is usually someone's first step, so offer sign-up; the screen links to log in.
    if (ready && locked) location.replace(page === 'matching' ? '#signup' : '#login')
  }, [ready, locked, page])
  if (showSplash) return <Splash onContinue={dismissSplash} />
  if (locked) return null
  if (auth)
    return (
      <AuthScreen
        mode={auth}
        onLogIn={logIn}
        onSignUp={signUp}
        onSwitch={next => {
          location.hash = next
        }}
        onBack={() => {
          // Going back to a page that needs an account would just return here.
          location.hash = needsAccount(returnTo.current) ? 'guest/home' : returnTo.current
        }}
        onDone={user => {
          const back = returnTo.current
          location.hash = user.role === 'guest' && back.startsWith('guest') ? back : homeFor(user)
        }}
      />
    )
  return (
    <>
      {preview && (
        <div className="preview-strip">
          <span>Preview mode</span>
          <label>
            Preview as{' '}
            <select
              value={role}
              onChange={e => {
                const next = e.target.value
                location.hash =
                  next +
                  '/' +
                  (next === 'guest'
                    ? requests[0]
                      ? (requests[0].status === 'Confirmed' ? 'trip/' : 'request/') + requests[0].ref
                      : 'home'
                    : 'overview')
              }}
            >
              <option value="guest">Guest</option>
              <option value="property">Property</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>
      )}
      {role === 'guest' ? (
        <Guest
          // Remount per account so nothing from the previous person stays on screen.
          key={account?.id ?? 'signed-out'}
          account={account}
          onLogOut={signOut}
          requests={myRequests}
          dispatch={dispatch}
          reference={reference}
          page={page}
          go={go}
          dark={dark}
          toggle={toggle}
        />
      ) : (
        <Operations
          account={account}
          onLogOut={signOut}
          requestsInFlight={myRequests}
          dispatch={dispatch}
          reference={reference}
          propertyList={myProperties}
          propertyNames={propertyList.map(item => item.name)}
          setProperties={setProperties}
          rooms={myRooms}
          setRooms={setRooms}
          blocks={blocks}
          setBlocks={setBlocks}
          key={role}
          role={role}
          page={page}
          go={go}
          dark={dark}
          toggle={toggle}
          switchRole={() => {
            location.hash = 'guest/home'
          }}
        />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
