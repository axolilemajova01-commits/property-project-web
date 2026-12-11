import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Bell,
  BedDouble,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  House,
  MapPin,
  Search,
  ShieldCheck,
  Star,
  BriefcaseBusiness,
  UserRound,
  Users,
} from 'lucide-react'
import { addDays, amenities, categories, dateLabel, localDate, money, type Stay } from './data'
import { connectRealtime, loadStays, staysNear } from './services'
import {
  distanceKm,
  findPlace,
  nightsFor,
  places,
  priceFor,
  suitableStays,
  type StayRequest,
} from './features/dispatch/model'
import { PlaceField } from './PlaceField'
import type { BookingAction } from './features/dispatch/bookings'
import { RequestHistory } from './features/dispatch/RequestHistory'
import type { Account } from './account'
import { Badge, Empty, Logo, PageTitle, Theme, useDraft, useStored } from './ui'

const distanceOptions = [5, 10, 25, 50]
/** "4.2 km" close by, "511 km" far away. */
const km = (distance: number) => (distance < 10 ? distance.toFixed(1) : Math.round(distance)) + ' km'
/** The searchable place closest to a property, so its card opens a search that finds it. */
function nearestPlace(stay: Stay) {
  return places.reduce((best, place) => (distanceKm(place, stay) < distanceKm(best, stay) ? place : best))
}
/** Search limits: book up to a year ahead, for at most 30 nights, with up to 12 guests in up to 6 rooms. */
const maxDaysAhead = 365
const maxNights = 30
const maxGuests = 12
const maxRooms = 6
type Search = { destination: string; start: string; end: string; guests: number; rooms: number }
/** Returns what's wrong with a search, or an empty string when it can be sent. */
function checkSearch({ destination, start, end, guests, rooms }: Search, today: string) {
  if (!destination) return 'Choose a destination.'
  if (!findPlace(destination)) return 'Choose a town, city or suburb from the suggestions.'
  if (!start || !end) return 'Choose your check-in and check-out dates.'
  if (start < today) return 'Check-in can’t be in the past.'
  if (start > addDays(today, maxDaysAhead)) return 'You can book up to a year ahead.'
  if (end <= start) return 'Check-out must be after check-in.'
  if (end > addDays(start, maxNights)) return 'Stays can be up to ' + maxNights + ' nights.'
  if (!(guests >= 1 && guests <= maxGuests)) return 'Choose between 1 and ' + maxGuests + ' guests.'
  if (!(rooms >= 1 && rooms <= Math.min(maxRooms, guests))) return 'Each room needs at least one guest.'
  return ''
}
export function Guest({
  account,
  onLogOut,
  page,
  reference,
  go,
  dark,
  toggle,
  requests,
  dispatch,
  bookingsLoaded,
  bookingsError,
}: {
  account: Account | null
  onLogOut: () => void
  page: string
  reference?: string
  go: (page: string) => void
  dark: boolean
  toggle: () => void
  requests: StayRequest[]
  dispatch: (action: BookingAction) => Promise<StayRequest>
  bookingsLoaded: boolean
  bookingsError?: string
}) {
  const [destination, setDestination] = useDraft('ntlo-search-destination', '')
  const [start, setStart] = useDraft('ntlo-search-start', '')
  const [end, setEnd] = useDraft('ntlo-search-end', '')
  const [guests, setGuests] = useDraft('ntlo-search-guests', 2)
  const [rooms, setRooms] = useDraft('ntlo-search-rooms', 1)
  const [category, setCategory] = useDraft('ntlo-search-category', 'Comfort')
  const [options, setOptions] = useDraft<string[]>('ntlo-search-options', [])
  const [distance, setDistance] = useDraft('ntlo-search-distance', '10')
  const [feedback, setFeedback] = useState('')
  const [tripTab, setTripTab] = useState('Upcoming')
  const [lastRead, setLastRead] = useStored('ntlo-read', '')
  // Name and email come from the account; the phone number is kept per account on this device.
  const [profile, setProfile] = useStored('ntlo-profile-' + (account?.id ?? 'guest'), { phone: '' })
  const [notice, setNotice] = useState('')
  const [profileSaved, setProfileSaved] = useState(false)
  useEffect(() => {
    if (start && start < localDate()) {
      setStart('')
      setEnd('')
    }
  }, [start, setStart, setEnd])
  const [catalogue, setCatalogue] = useState<Stay[]>()
  const [catalogueError, setCatalogueError] = useState(false)
  useEffect(() => {
    let current = true
    loadStays().then(
      list => current && setCatalogue(list),
      () => current && setCatalogueError(true),
    )
    return () => {
      current = false
    }
  }, [])
  const place = findPlace(destination)
  const searchProblem = checkSearch({ destination, start, end, guests, rooms }, localDate())
  const active = requests.find(item => item.ref === reference)
  const match = active?.provider
  const trips = [
    ...requests.flatMap(item =>
      item.status === 'Confirmed' && item.provider
        ? [{ ...item, stay: item.provider, total: priceFor(item), name: item.guestName ?? 'Guest' }]
        : [],
    ),
  ]
  const trip = reference ? trips.find(item => item.ref === reference) : trips[0]
  const requestNotices = requests.filter(
    item => item.history.length > 2 || item.status !== 'Awaiting provider',
  )
  const latestUpdate = requestNotices.map(item => item.ref + ':' + item.history.length).join(',')
  const today = localDate()
  useEffect(() => {
    const socket = connectRealtime()
    if (!socket) return
    socket.on('notification', (message: unknown) => {
      if (typeof message === 'string') setNotice(message)
    })
    return () => {
      socket.disconnect()
    }
  }, [])
  const submission = useRef<{ criteria: string; key: string } | undefined>(undefined)
  const [bookingPending, setBookingPending] = useState(false)
  const [bookingError, setBookingError] = useState('')
  useEffect(() => {
    if (page !== 'matching') return
    if (searchProblem || !place) {
      setFeedback(searchProblem || 'Choose a destination from the suggestions.')
      go('requirements')
      return
    }
    const details = {
      destination: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
      start,
      end,
      guests,
      rooms,
      category,
      options,
      distance: Number(distance),
    }
    const criteria = JSON.stringify(details)
    if (submission.current?.criteria !== criteria) {
      submission.current = { criteria, key: crypto.randomUUID() }
    }
    const { key } = submission.current
    let active = true
    void dispatch({ type: 'submit', key, details }).then(
      request => {
        if (!active) return
        submission.current = undefined
        go('request/' + request.ref)
      },
      error => {
        if (!active) return
        setFeedback(error instanceof Error ? error.message : 'Could not send your request. Please try again.')
        go('requirements')
      },
    )
    return () => {
      active = false
    }
  }, [page, searchProblem, place, start, end, guests, rooms, options, category, distance, go, dispatch])

  async function runBookingAction(action: BookingAction) {
    setBookingPending(true)
    setBookingError('')
    try {
      return await dispatch(action)
    } catch (error) {
      setBookingError(error instanceof Error ? error.message : 'Could not update your booking.')
    } finally {
      setBookingPending(false)
    }
  }

  function search(event: FormEvent) {
    event.preventDefault()
    // The requirements page shows the problem, if any, above its button.
    setFeedback(searchProblem)
    go('requirements')
  }
  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (bookingPending || active?.status !== 'Accepted') return
    const name = String(new FormData(event.currentTarget).get('guest')).trim()
    if (!name) return
    const confirmed = await runBookingAction({ type: 'confirm', ref: active.ref, name })
    if (confirmed?.status === 'Confirmed') go('confirmation/' + confirmed.ref)
  }

  function fields() {
    return (
      <>
        <PlaceField
          value={destination}
          onChange={value => {
            setDestination(value)
            setFeedback('')
          }}
        />
        <label className="search-field">
          <CalendarDays />
          <span>
            Check-in
            <input
              aria-label="Check-in"
              type="date"
              required
              min={today}
              max={addDays(today, maxDaysAhead)}
              value={start}
              onChange={e => {
                const next = e.target.value
                setStart(next)
                setFeedback('')
                // Keep check-out valid: default to one night, and keep it within the longest stay.
                if (next && (!end || end <= next || end > addDays(next, maxNights))) setEnd(addDays(next, 1))
              }}
            />
          </span>
        </label>
        <label className="search-field">
          <CalendarDays />
          <span>
            Check-out
            <input
              aria-label="Check-out"
              type="date"
              required
              min={start ? addDays(start, 1) : addDays(today, 1)}
              max={addDays(start || today, maxNights)}
              value={end}
              onChange={e => {
                setEnd(e.target.value)
                setFeedback('')
              }}
            />
          </span>
        </label>
        <label className="search-field">
          <Users />
          <span>
            Guests
            <select
              aria-label="Guests"
              value={guests}
              onChange={e => {
                const next = Number(e.target.value)
                setGuests(next)
                // Each room needs at least one guest.
                if (rooms > next) setRooms(next)
              }}
            >
              {Array.from({ length: maxGuests }, (_, i) => (
                <option value={i + 1} key={i}>
                  {i + 1} {i === 0 ? 'guest' : 'guests'}
                </option>
              ))}
            </select>
          </span>
          <ChevronDown className="select-chevron" size={14} />
        </label>
      </>
    )
  }
  const staySummary = (
    <>
      <p>
        <CalendarDays size={16} /> {dateLabel(start)} → {dateLabel(end)}
      </p>
      <p>
        <Users size={16} /> {guests} guests · {rooms} {rooms === 1 ? 'room' : 'rooms'}
      </p>
    </>
  )
  const notifications = () => {
    setLastRead(latestUpdate)
    go('notifications')
  }
  let content
  switch (page) {
    case 'home':
      content = (
        <>
          <section className="hero wrap">
            <div className="hero-copy">
              <div className="eyebrow">
                <span /> STAY SOMEWHERE SPECIAL
              </div>
              <h1>
                Find your kind
                <br />
                of <em>stay.</em>
              </h1>
              <p>
                Tell us what you need. We’ll find a verified property
                <br className="desktop" /> and ask them to host your stay.
              </p>
            </div>
            <form className="search-bar" onSubmit={search}>
              {fields()}
              <button className="primary">
                <Search size={17} /> Find accommodation
              </button>
            </form>
          </section>
          <section className="wrap explore" id="explore">
            <div className="section-head">
              <div>
                <div className="eyebrow">
                  <span /> FIND YOUR NEXT GETAWAY
                </div>
                <h2>Explore stays</h2>
                <p>Explore the kinds of stays Ntlo can match you with.</p>
              </div>
              <button className="outline" onClick={() => go('explore')}>
                View all stays <ArrowRight size={16} />
              </button>
            </div>
            {stayCards(catalogue?.slice(0, 3))}
          </section>
          <section className="wrap how">
            <h2>How Ntlo works</h2>
            <div className="grid three">
              {[
                [MapPin, 'Tell us where', 'Choose your destination, dates and requirements.'],
                [
                  Search,
                  'Find a match',
                  'Ntlo checks your requirements and sends the request to an eligible property.',
                ],
                [
                  Check,
                  'Confirm your stay',
                  'Once a property accepts, review the full price and confirm your stay.',
                ],
              ].map(([Icon, title, body]) => {
                const Symbol = Icon as typeof MapPin
                return (
                  <article className="panel" key={String(title)}>
                    <Symbol />
                    <h3>{String(title)}</h3>
                    <p>{String(body)}</p>
                  </article>
                )
              })}
            </div>
          </section>
        </>
      )
      break
    case 'explore':
      content = (
        <div className="wrap inner">
          <PageTitle title="Explore stays" description="Browse verified accommodation across South Africa." />
          {stayCards(catalogue)}
        </div>
      )
      break
    case 'requirements':
      content = (
        <div className="wrap inner">
          <PageTitle
            title="Make the stay yours"
            description="Tell us what you need from your accommodation."
          />
          <div className="split">
            <form
              className="panel form-stack"
              onSubmit={e => {
                e.preventDefault()
                setFeedback(searchProblem)
                if (!searchProblem) go('matching')
              }}
            >
              <h2>Stay details</h2>
              <div className="grid two requirements-fields">
                {fields()}
                <label>
                  Rooms
                  <select value={rooms} onChange={e => setRooms(Number(e.target.value))}>
                    {Array.from({ length: Math.min(maxRooms, guests) }, (_, i) => (
                      <option value={i + 1} key={i}>
                        {i + 1} {i === 0 ? 'room' : 'rooms'}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Maximum distance
                  <select value={distance} onChange={e => setDistance(e.target.value)}>
                    {distanceOptions.map(km => (
                      <option key={km} value={km}>
                        {km} km
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <fieldset>
                <legend>Room category</legend>
                <div className="grid two">
                  {categories.map((label, i) => (
                    <label className="choice" key={label}>
                      <input
                        type="radio"
                        name="category"
                        checked={category === label}
                        onChange={() => setCategory(label)}
                      />
                      <span>
                        <b>{label}</b>
                        <small>
                          {
                            [
                              'The essentials',
                              'More room to relax',
                              'An elevated stay',
                              'Space for your group',
                            ][i]
                          }
                        </small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>Additional requirements</legend>
                <div className="chips">
                  {amenities.map(option => (
                    <label key={option}>
                      <input
                        type="checkbox"
                        checked={options.includes(option)}
                        onChange={e =>
                          setOptions(
                            e.target.checked
                              ? [...options, option]
                              : options.filter(value => value !== option),
                          )
                        }
                      />{' '}
                      {option}
                    </label>
                  ))}
                </div>
              </fieldset>
              {feedback && (
                <p role="alert" className="error">
                  {feedback}
                </p>
              )}
              <button className="primary">
                {account ? 'Request a stay' : 'Sign up to send your request'} <ArrowRight size={18} />
              </button>
              {!account && (
                <small>Already have an account? You can log in instead. We’ll keep your search.</small>
              )}
            </form>
            <aside className="panel sticky form-stack">
              <h2>{place?.name ?? 'Your stay'}</h2>
              {staySummary}
              <p>
                Within {distance} km · {category}
              </p>
              {matchPreview()}
            </aside>
          </div>
        </div>
      )
      break
    case 'matching':
      content = (
        <div className="wrap inner center">
          <div className="panel feature">
            <div className="spinner" />
            <h1>Finding eligible properties</h1>
            <p role="status">Checking your dates and stay requirements.</p>
            {staySummary}
          </div>
        </div>
      )
      break
    case 'request':
    case 'review': {
      if (!active) {
        content = (
          <div className="wrap inner">
            <Empty>
              <h2>Request unavailable</h2>
              <button className="primary" onClick={() => go('trips')}>
                View your requests
              </button>
            </Empty>
          </div>
        )
        break
      }
      if (active.status === 'Confirmed') {
        content = (
          <div className="wrap inner">
            <PageTitle title="Stay confirmed" description={active.ref} />
            <button className="primary" onClick={() => go('trip/' + active.ref)}>
              View booking
            </button>
          </div>
        )
        break
      }
      const accepted = active.status === 'Accepted' && match
      const review = page === 'review' && accepted
      const title = accepted
        ? review
          ? 'Review your booking'
          : 'A property accepted your request'
        : active.status === 'Awaiting provider'
          ? 'Waiting for a property to accept'
          : active.status === 'Cancelled'
            ? 'Request cancelled'
            : 'No property accepted your request'
      function update(type: 'cancel' | 'swap') {
        if (!bookingPending && active && match)
          void runBookingAction({ type, ref: active.ref, provider: match.name })
      }
      content = (
        <div className="wrap inner request-panel">
          <PageTitle title={title} description={active.ref + ' · ' + active.destination} />
          <div className="split">
            <div>
              {accepted ? (
                <article className="panel details">
                  <img src={accepted.image} alt={accepted.name} />
                  <div>
                    <Badge>
                      <ShieldCheck size={15} /> Verified provider
                    </Badge>
                    <h2>{accepted.name}</h2>
                    <p>
                      <MapPin size={16} /> {accepted.city} · ★ {accepted.score}
                    </p>
                    <p>{accepted.text}</p>
                    <h3>Why this fits</h3>
                    <p>
                      <BedDouble size={16} /> {active.category}
                      {accepted.distance !== undefined &&
                        ' · ' + km(accepted.distance) + ' from ' + active.destination}
                    </p>
                    <div className="chips">
                      {accepted.features.map(feature => (
                        <Badge key={feature}>{feature}</Badge>
                      ))}
                    </div>
                  </div>
                </article>
              ) : (
                <div className="panel form-stack">
                  <Badge>{active.status}</Badge>
                  <p>
                    {active.status === 'Awaiting provider'
                      ? active.fallback
                        ? 'We’re checking an alternate property at the same price. Your original accepted match is available if the swap fails.'
                        : 'We’ve sent your request to an eligible provider. If they decline or miss the deadline, we’ll try the next eligible provider.'
                      : active.status === 'Cancelled'
                        ? 'This request is closed.'
                        : 'Try different dates or requirements to find more eligible properties.'}
                  </p>
                  {active.deadline && (
                    <p>
                      Response due{' '}
                      {new Date(active.deadline).toLocaleTimeString('en-ZA', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  )}
                  {active.status === 'Awaiting provider' ? (
                    <button className="outline" disabled={bookingPending} onClick={() => update('cancel')}>
                      Cancel request
                    </button>
                  ) : (
                    <button className="primary" onClick={() => go('home')}>
                      Find accommodation
                    </button>
                  )}
                </div>
              )}
              <div className="panel">
                <RequestHistory request={active} />
              </div>
            </div>
            <aside className="panel sticky form-stack">
              <h2>{accepted ? money(priceFor(active)) + ' total' : 'Stay details'}</h2>
              <p>
                <CalendarDays size={16} /> {dateLabel(active.start)} → {dateLabel(active.end)}
              </p>
              <p>
                <Users size={16} /> {active.guests} guests · {active.rooms} room(s)
              </p>
              {accepted && (
                <>
                  <p>
                    {money(accepted.rate)} × {nightsFor(active)} night(s) × {active.rooms} room(s)
                  </p>
                  <p>Additional fees · {money(0)}</p>
                  {review ? (
                    <form className="form-stack" onSubmit={confirm}>
                      <label>
                        Guest name
                        <input required name="guest" defaultValue={account?.name} />
                      </label>
                      <p>No payment is taken yet.</p>
                      <button className="primary" disabled={bookingPending}>
                        {bookingPending ? 'Confirming…' : 'Confirm booking'}
                      </button>
                    </form>
                  ) : (
                    <>
                      <button className="primary" onClick={() => go('review/' + active.ref)}>
                        Review booking <ArrowRight size={17} />
                      </button>
                      {!active.swapped &&
                        active.candidates.some(
                          stay => stay.rate === accepted.rate && !active.tried.includes(stay.name),
                        ) && (
                          <button
                            className="outline"
                            disabled={bookingPending}
                            onClick={() => update('swap')}
                          >
                            Request same-price swap
                          </button>
                        )}
                      <button className="outline" disabled={bookingPending} onClick={() => update('cancel')}>
                        Cancel request
                      </button>
                    </>
                  )}
                </>
              )}
            </aside>
          </div>
        </div>
      )
      break
    }
    case 'confirmation':
    case 'trip':
      content = (
        <div className="wrap inner">
          {trip ? (
            <>
              <PageTitle
                title={page === 'confirmation' ? 'Your stay is confirmed' : trip.stay.name}
                description={trip.ref}
              />
              <div className="split">
                <article className="panel details">
                  <img src={trip.stay.image} alt={trip.stay.name} />
                  <div>
                    <h2>{trip.stay.name}</h2>
                    <p>{trip.stay.city}, South Africa</p>
                    <p>
                      {dateLabel(trip.start)} → {dateLabel(trip.end)}
                    </p>
                    <p>
                      {trip.name} · {trip.guests} guests · {trip.rooms} room(s) · {trip.category}
                    </p>
                  </div>
                </article>
                <aside className="panel form-stack">
                  <Badge>Confirmed</Badge>
                  <h2>{money(trip.total)}</h2>
                  <p>No payment taken yet</p>
                  {active && <RequestHistory request={active} />}
                  {page === 'confirmation' && (
                    <button className="primary" onClick={() => go('trip/' + trip.ref)}>
                      View booking
                    </button>
                  )}
                  <button className="outline" onClick={() => go(page === 'confirmation' ? 'home' : 'trips')}>
                    {page === 'confirmation' ? 'Back to home' : 'Back to My Trips'}
                  </button>
                  {page === 'trip' && (
                    <button className="outline" onClick={() => go('help')}>
                      Get support
                    </button>
                  )}
                </aside>
              </div>
            </>
          ) : (
            <Empty>
              <h2>No trip selected</h2>
              <button className="primary" onClick={() => go('trips')}>
                My Trips
              </button>
            </Empty>
          )}
        </div>
      )
      break
    case 'trips': {
      const list = trips.filter(
        item => tripTab === (item.start > today ? 'Upcoming' : item.end > today ? 'Current' : 'Completed'),
      )
      content = (
        <div className="wrap inner">
          <PageTitle title="My Trips" description="Your stay requests and bookings." />
          {requests.some(item => item.status !== 'Confirmed') && (
            <section className="request-panel">
              <h2>Stay requests</h2>
              {requests
                .filter(item => item.status !== 'Confirmed')
                .map(item => (
                  <article className="panel trip-row" key={item.ref}>
                    <Badge>{item.status}</Badge>
                    <div>
                      <h3>{item.destination}</h3>
                      <p>
                        {item.ref} · {dateLabel(item.start)} → {dateLabel(item.end)}
                      </p>
                    </div>
                    <button className="outline" onClick={() => go('request/' + item.ref)}>
                      Track request
                    </button>
                  </article>
                ))}
            </section>
          )}
          <div className="tabs">
            {['Upcoming', 'Current', 'Completed', 'Cancelled'].map(tab => (
              <button className={tab === tripTab ? 'selected' : ''} onClick={() => setTripTab(tab)} key={tab}>
                {tab}
              </button>
            ))}
          </div>
          {list.length ? (
            list.map(item => (
              <article className="panel trip-row" key={item.ref}>
                <img src={item.stay.image} alt="" />
                <div>
                  <Badge>Confirmed</Badge>
                  <h3>{item.stay.name}</h3>
                  <p>
                    {item.stay.city} · {item.ref} · {dateLabel(item.start)} → {dateLabel(item.end)}
                  </p>
                </div>
                <button className="outline" onClick={() => go('trip/' + item.ref)}>
                  View details
                </button>
              </article>
            ))
          ) : (
            <Empty>
              <h2>No {tripTab.toLowerCase()} trips</h2>
              <button className="primary" onClick={() => go('home')}>
                Find accommodation
              </button>
            </Empty>
          )}
        </div>
      )
      break
    }
    case 'notifications':
      content = (
        <div className="wrap inner">
          <PageTitle title="Notifications" />
          {notice && <div className="panel">{notice}</div>}
          {requestNotices.map(item => (
            <button
              className="panel notification"
              key={item.ref}
              onClick={() => go((item.status === 'Confirmed' ? 'trip/' : 'request/') + item.ref)}
            >
              <Bell size={18} />
              <span>
                <b>{item.status}</b>
                <small>
                  {item.destination} · {item.ref}
                </small>
              </span>
              <ArrowRight size={17} />
            </button>
          ))}
          {!notice && !requestNotices.length && <Empty>No notifications yet.</Empty>}
        </div>
      )
      break
    case 'profile':
      content = (
        <div className="wrap inner">
          <PageTitle
            title="Profile"
            description={account ? 'Signed in as ' + account.email + '.' : 'Manage your contact details.'}
          />
          <div className="split">
            <form
              key={account?.id ?? 'local'}
              className="panel form-stack"
              onSubmit={e => {
                e.preventDefault()
                const values = new FormData(e.currentTarget)
                setProfile({ phone: String(values.get('phone')).trim() })
                setProfileSaved(true)
              }}
            >
              <h2>Contact details</h2>
              <p>Shared with the property once your booking is confirmed.</p>
              <label>
                Phone
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  defaultValue={profile.phone || account?.phone || ''}
                />
              </label>
              <button className="primary">Save profile</button>
              {profileSaved && <p role="status">Profile saved on this device.</p>}
            </form>
            <div className="form-stack">
              {account ? (
                <aside className="panel form-stack account-card">
                  <h2>Account</h2>
                  <dl>
                    <dt>Name</dt>
                    <dd>{account.name}</dd>
                    <dt>Email</dt>
                    <dd>{account.email}</dd>
                    <dt>Account type</dt>
                    <dd>
                      {account.role === 'provider'
                        ? 'Property provider'
                        : account.role === 'admin'
                          ? 'Administrator'
                          : 'Guest'}
                    </dd>
                  </dl>
                  <button className="outline" onClick={onLogOut}>
                    Log out
                  </button>
                </aside>
              ) : (
                <aside className="panel form-stack">
                  <h2>Your Ntlo account</h2>
                  <p>Log in to keep your requests and trips with your account.</p>
                  <div className="actions">
                    <a className="primary" href="#login">
                      Log in
                    </a>
                    <a className="outline" href="#signup">
                      Create account
                    </a>
                  </div>
                </aside>
              )}
              <aside className="panel">
                <h2>Appearance</h2>
                <Theme dark={dark} toggle={toggle} />
              </aside>
            </div>
          </div>
        </div>
      )
      break
    case 'help':
      content = (
        <div className="wrap inner">
          <PageTitle title="How can we help?" />
          <section className="panel form-stack">
            {[
              [
                'How do I find a stay?',
                'Choose a destination and dates, add your requirements, and we’ll send your request to a matching verified property.',
              ],
              [
                'Can I swap my match?',
                'If an alternate is available at the same price, you can request a swap once. Your original match is kept if the alternate declines.',
              ],
              ['Where can I find my booking?', 'Open My Trips to see booking details and the reference.'],
            ].map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </section>
        </div>
      )
      break
    default:
      content = (
        <div className="wrap inner center">
          <div className="panel feature">
            <h1>Welcome to Ntlo</h1>
            <p>Find verified accommodation across South Africa.</p>
            <button className="primary" onClick={() => go('home')}>
              Explore Ntlo <ArrowRight size={17} />
            </button>
          </div>
        </div>
      )
  }
  /** What this search would match right now, so guests know before they sign up. */
  function matchPreview() {
    if (!place) return <p className="match-preview">Choose a destination to see matching properties.</p>
    if (catalogueError) return null
    if (!catalogue) return <p className="match-preview">Checking properties…</p>
    const details = {
      destination: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
      start,
      end,
      guests,
      rooms,
      category,
      options,
      distance: Number(distance),
    }
    const suitable = suitableStays(details, catalogue)
    const matches = suitable.filter(stay => stay.distance <= details.distance)
    if (matches.length) {
      const from = Math.min(...matches.map(stay => stay.rate))
      return (
        <div className="match-preview found" role="status">
          <b>
            {matches.length} verified {matches.length === 1 ? 'property matches' : 'properties match'} your
            search
          </b>
          <ul>
            {matches.slice(0, 3).map(stay => (
              <li key={stay.name}>
                {stay.name}
                <small>{km(stay.distance)} away</small>
              </li>
            ))}
          </ul>
          <p>
            From {money(from)} per room per night. Availability is confirmed when a property accepts your
            request.
          </p>
        </div>
      )
    }
    const nearest = suitable[0]
    const wider = nearest && distanceOptions.find(km => km >= nearest.distance)
    return (
      <div className="match-preview" role="status">
        <b>
          No verified properties within {details.distance} km of {place.name} match yet.
        </b>
        {nearest && (
          <p>
            Nearest match: {nearest.name}, {km(nearest.distance)} away.
          </p>
        )}
        {wider ? (
          <button type="button" className="outline" onClick={() => setDistance(String(wider))}>
            Search within {wider} km
          </button>
        ) : (
          <p>Try another destination, or change your room category or requirements.</p>
        )}
      </div>
    )
  }
  function stayCards(list?: Stay[]) {
    if (catalogueError) return <Empty>We couldn’t load properties. Refresh the page to try again.</Empty>
    if (!list) return <Empty>Loading properties…</Empty>
    if (!list.length) return <Empty>No verified properties yet.</Empty>
    return (
      <div className="grid three">
        {list.map(stay => (
          <button
            className="stay-card"
            key={stay.name}
            onClick={() => {
              setDestination(nearestPlace(stay).name)
              setFeedback('')
              go('requirements')
            }}
          >
            <div className="card-image">
              <img src={stay.image} alt={stay.name} loading="lazy" />
              <Badge>
                <ShieldCheck size={13} /> Verified
              </Badge>
            </div>
            <div className="card-copy">
              <small>
                <MapPin size={14} /> {stay.city} · {stay.type}
              </small>
              <div className="card-heading">
                <h3>{stay.name}</h3>
                <span>
                  <Star size={15} fill="currentColor" /> {stay.score}
                </span>
              </div>
              <p>
                <b>{money(stay.rate)}</b> / night
              </p>
            </div>
          </button>
        ))}
      </div>
    )
  }
  return (
    <>
      <header className="guest-header">
        <div className="wrap nav-row">
          <Logo go={() => go('home')} />
          <nav aria-label="Guest navigation" className="guest-nav">
            {[
              ['home', 'Home'],
              account ? ['trips', 'My Trips'] : ['explore', 'Explore stays'],
              ['help', 'Help'],
            ].map(([id, label]) => (
              <button key={id} className={page === id ? 'active' : ''} onClick={() => go(id)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="actions">
            <Theme dark={dark} toggle={toggle} />
            {account ? (
              <>
                <button
                  className="icon-button bell-button"
                  aria-label="Notifications"
                  onClick={notifications}
                >
                  <Bell size={19} />
                  {latestUpdate && latestUpdate !== lastRead && <i />}
                </button>
                <button
                  className="avatar"
                  aria-label={'Profile for ' + account.name}
                  title={account.name}
                  onClick={() => go('profile')}
                >
                  {account.name.trim().charAt(0).toUpperCase() || <UserRound size={18} />}
                </button>
              </>
            ) : (
              <div className="header-auth">
                <a className="outline" href="#login">
                  Log in
                </a>
                <a className="primary" href="#signup">
                  Sign up
                </a>
              </div>
            )}
          </div>
        </div>
      </header>
      <main>
        {['request', 'review', 'confirmation', 'trip', 'trips', 'notifications'].includes(page) ? (
          <>
            {bookingsError && (
              <p className="wrap error" role="status">
                {bookingsError}
              </p>
            )}
            {bookingError && ['request', 'review'].includes(page) && (
              <p className="wrap error" role="alert">
                {bookingError}
              </p>
            )}
            {bookingsLoaded ? (
              content
            ) : (
              <p className="wrap inner" role="status">
                Loading bookings…
              </p>
            )}
          </>
        ) : (
          content
        )}
      </main>
      <footer className="wrap footer">
        <Logo go={() => go('home')} />
        <p>© {new Date().getFullYear()} Ntlo · Verified accommodation across South Africa</p>
        <button className="plain" onClick={() => go('help')}>
          <CircleHelp size={16} /> Help
        </button>
      </footer>
      <nav className="mobile-nav" aria-label="Mobile guest navigation">
        {(account
          ? [
              [House, 'home', 'Home'],
              [BriefcaseBusiness, 'trips', 'My Trips'],
              [Bell, 'notifications', 'Notifications'],
              [UserRound, 'profile', 'Profile'],
            ]
          : [
              [House, 'home', 'Home'],
              [Search, 'explore', 'Explore'],
              [CircleHelp, 'help', 'Help'],
              [UserRound, 'login', 'Log in'],
            ]
        ).map(([Icon, id, label]) => {
          const Symbol = Icon as typeof House
          return (
            <button
              className={page === id ? 'active' : ''}
              key={String(id)}
              onClick={() =>
                id === 'notifications'
                  ? notifications()
                  : id === 'login'
                    ? (location.hash = 'login')
                    : go(String(id))
              }
            >
              <Symbol size={19} />
              {String(label)}
            </button>
          )
        })}
      </nav>
    </>
  )
}
