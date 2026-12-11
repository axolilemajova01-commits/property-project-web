import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import { Splash } from './Brand'
import { AuthScreen } from './Auth'
import { useAccount, type Account } from './account'
import { Guest } from './Guest'
import { useBookings } from './features/dispatch/bookings'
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
  return section === 'property' || section === 'admin' || (section === 'guest' && accountPages.has(page))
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
  const [propertyList, setProperties] = useStored('ntlo-properties', properties)
  const [rooms, setRooms] = useStored('ntlo-rooms', baseRooms)
  const [blocks, setBlocks] = useStored<Record<string, boolean>>('ntlo-blocks', {})
  // Browsers that opened earlier versions still store the removed sample properties: drop them once.
  useEffect(() => {
    const retired = new Set(['Thaba View Lodge', 'Morningside Suites', 'Jacaranda House', 'Riverside BNB'])
    setProperties(list =>
      list.some(item => retired.has(item.name)) ? list.filter(item => !retired.has(item.name)) : list,
    )
    setRooms(list =>
      list.some(room => retired.has(room.property)) ? list.filter(room => !retired.has(room.property)) : list,
    )
  }, [setProperties, setRooms])
  const bookingView =
    account?.role === 'guest' && role === 'guest'
      ? 'guest'
      : account?.role === 'provider' && role === 'property'
        ? 'property'
        : account?.role === 'admin' && role === 'admin'
          ? 'admin'
          : undefined
  const { requests, dispatch, loaded, error } = useBookings(account?.id, bookingView)
  const owned = useMemo(() => {
    if (role !== 'property' || account?.role !== 'provider') return null
    return new Set([
      ...account.properties,
      ...propertyList.filter(item => item.owner === account.id).map(item => item.name),
    ])
  }, [role, account, propertyList])
  const myProperties = useMemo(
    () => (owned ? propertyList.filter(item => owned.has(item.name)) : propertyList),
    [owned, propertyList],
  )
  const myRooms = useMemo(
    () => (owned ? rooms.filter(room => owned.has(room.property)) : rooms),
    [owned, rooms],
  )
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
  // The guest pages are for guest accounts. Providers and admins always land in their own workspace.
  const elsewhere = !auth && !preview && role === 'guest' && account && account.role !== 'guest'
  // A workspace address this visitor can't open: log in first, or for a guest, go to the guest home.
  const section = hash.slice(1).split('/')[0]
  const closed = ready && !auth && (section === 'property' || section === 'admin') && section !== role
  useEffect(() => {
    if (elsewhere) location.replace('#' + homeFor(account))
    else if (closed) location.replace(account ? '#guest/home' : '#login')
  }, [elsewhere, closed, account])
  if (showSplash) return <Splash onContinue={dismissSplash} />
  if (locked || elsewhere || closed) return null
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
          requests={requests}
          bookingsLoaded={loaded}
          bookingsError={error}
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
          requestsInFlight={requests}
          bookingsLoaded={loaded}
          bookingsError={error}
          dispatch={dispatch}
          reference={reference}
          propertyList={myProperties}
          propertyNames={propertyList.map(item => item.name)}
          setProperties={setProperties}
          rooms={myRooms}
          setRooms={setRooms}
          blocks={blocks}
          setBlocks={setBlocks}
          key={role + ':' + (account?.id ?? 'preview')}
          role={role}
          page={page}
          go={go}
          dark={dark}
          toggle={toggle}
          // Only previews switch between sides; an account stays in its own workspace.
          switchRole={
            preview
              ? () => {
                  location.hash = 'guest/home'
                }
              : undefined
          }
        />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
