import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Bell,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  House,
  MapPin,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  ReceiptText,
  Star,
  BriefcaseBusiness,
  UserRound,
  Users,
} from 'lucide-react'
import {
  addDays,
  amenities,
  categories,
  dateLabel,
  deadlineLabel,
  localDate,
  money,
  numbersLabel,
  type Stay,
} from './data'
import { connectRealtime, loadStays } from './services'
import {
  distanceKm,
  findPlace,
  nightsFor,
  places,
  priceFor,
  suitableStays,
  type StayRequest,
} from './features/dispatch/model'
import { CancelBooking } from './CancelBooking'
import { Gallery } from './Photos'
import { PlaceField, usePlaces } from './PlaceField'
import type { BookingAction } from './features/dispatch/bookings'
import { RequestHistory } from './features/dispatch/RequestHistory'
import type { Account, AuthError } from './account'
import { phoneLabel } from './shared'
import { StatusText, Empty, Logo, PageTitle, Photo, useDraft, useStored } from './ui'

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
/**
 * A search the guest chose to send, with the key that makes sending it twice harmless. The matching
 * page sends only this, so going back to it, or reloading it, can't create another request. It is
 * kept for the tab so it survives signing up, and signing out clears it with the rest of the search.
 */
const intentKey = 'ntlo-search-intent'
type Intent = { criteria: string; key: string }
function readIntent(): Intent | null {
  try {
    return JSON.parse(sessionStorage.getItem(intentKey) ?? 'null') as Intent | null
  } catch {
    return null
  }
}
function writeIntent(intent: Intent | null) {
  if (intent) sessionStorage.setItem(intentKey, JSON.stringify(intent))
  else sessionStorage.removeItem(intentKey)
}
/** Opens a guest page in place of the current one, so Back skips the page being left. */
const replacePage = (page: string) => location.replace('#guest/' + page)

/** A confirmed booking, or one that was cancelled after it was confirmed. */
const isBooked = (request: StayRequest) => request.status === 'Confirmed' || Boolean(request.cancellation)

/** The photos for a booking: the kind of room the guest is getting first, then the property. */
const bookedPhotos = (stay: Stay, room?: string) => [
  ...(stay.roomTypes.find(item => item.name === room)?.photos ?? []),
  ...stay.photos,
]

export function Guest({
  account,
  onSavePhone,
  onLogOut,
  page,
  reference,
  go,
  requests,
  dispatch,
  bookingsLoaded,
  bookingsError,
}: {
  account: Account | null
  onSavePhone: (phone: string) => Promise<Account>
  onLogOut: () => void
  page: string
  reference?: string
  go: (page: string) => void
  requests: StayRequest[]
  dispatch: (action: BookingAction) => Promise<StayRequest>
  bookingsLoaded: boolean
  bookingsError?: string
}) {
  usePlaces()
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
  const [notice, setNotice] = useState('')
  const [profileSaved, setProfileSaved] = useState('')
  const [profileError, setProfileError] = useState('')
  const [profileBusy, setProfileBusy] = useState(false)
  useEffect(() => {
    if (start && start < localDate()) {
      setStart('')
      setEnd('')
    }
  }, [start, setStart, setEnd])
  const [exploreQuery, setExploreQuery] = useState('')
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
      isBooked(item) && item.provider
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
  const criteria =
    place &&
    JSON.stringify({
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
    })
  const [bookingPending, setBookingPending] = useState(false)
  const [bookingError, setBookingError] = useState('')
  useEffect(() => {
    if (page !== 'matching') return
    const intent = readIntent()
    if (searchProblem || !intent || intent.criteria !== criteria) {
      setFeedback(searchProblem)
      replacePage('requirements')
      return
    }
    let active = true
    void dispatch({ type: 'submit', key: intent.key, details: JSON.parse(intent.criteria) }).then(
      request => {
        writeIntent(null)
        if (active) replacePage('request/' + request.ref)
      },
      error => {
        if (!active) return
        setFeedback(error instanceof Error ? error.message : 'Could not send your request. Please try again.')
        replacePage('requirements')
      },
    )
    return () => {
      active = false
    }
  }, [page, searchProblem, criteria, dispatch])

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
      <p>{start && end ? dateLabel(start) + ' to ' + dateLabel(end) : 'Choose your dates'}</p>
      <p>
        {guests} {guests === 1 ? 'guest' : 'guests'}, {rooms} {rooms === 1 ? 'room' : 'rooms'}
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
          <section className="wrap hero" aria-labelledby="home-title">
            <div className="hero-head">
              <h1 id="home-title">
                Find your kind <em>of stay.</em>
              </h1>
              <p>
                Tell us where you’re going. We’ll match you with a verified property that fits your plans.
              </p>
              <form className="search-bar" aria-label="Find a stay" onSubmit={search}>
                {fields()}
                <button className="primary">
                  <Search size={20} aria-hidden="true" /> Find a stay
                </button>
              </form>
            </div>
            <div className="hero-scene">
              <img className="hero-photo" src="/photos/hero.jpg" alt="" width={1800} height={1200} />
            </div>
          </section>
          <section className="wrap explore" id="explore">
            <div className="section-head">
              <div>
                <h2>Explore stays</h2>
                <p>Discover verified properties across South Africa.</p>
              </div>
              <button className="outline" onClick={() => go('explore')}>
                View all stays
              </button>
            </div>
            {stayCards(catalogue?.slice(0, 3), true)}
          </section>
          <section className="home-benefits" aria-labelledby="benefits-title">
            <div className="wrap">
              <h2 id="benefits-title">Why choose NTLO?</h2>
              <div className="home-benefits-grid">
                <article>
                  <ShieldCheck aria-hidden="true" size={30} />
                  <h3>Verified properties</h3>
                  <p>Each property is reviewed before it can receive stay requests.</p>
                </article>
                <article>
                  <SlidersHorizontal aria-hidden="true" size={30} />
                  <h3>Matched to your needs</h3>
                  <p>Tell us your dates, location and requirements so we can find a suitable stay.</p>
                </article>
                <article>
                  <ReceiptText aria-hidden="true" size={30} />
                  <h3>A clear total</h3>
                  <p>Review the accepted property and full price before confirming your booking.</p>
                </article>
              </div>
            </div>
          </section>
          <section className="wrap how">
            <h2>How NTLO works</h2>
            <ol className="steps">
              {[
                ['Tell us where', 'Choose your destination, dates and requirements.'],
                [
                  'Find a match',
                  'NTLO checks your requirements and sends the request to an eligible property.',
                ],
                [
                  'Confirm your stay',
                  'Once a property accepts, review the full price and confirm your stay.',
                ],
              ].map(([title, body]) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </li>
              ))}
            </ol>
          </section>
          {!account && (
            <section className="wrap home-provider" aria-labelledby="provider-title">
              <div>
                <h2 id="provider-title">Make room for more guests.</h2>
                <p>
                  Run a guesthouse, lodge or hotel? Join NTLO to receive stay requests, manage availability
                  and welcome guests who fit your property.
                </p>
              </div>
              <a href="#signup/provider" className="primary">
                List your property <ArrowRight size={18} aria-hidden="true" />
              </a>
            </section>
          )}
        </>
      )
      break
    case 'explore': {
      const query = exploreQuery.trim().toLowerCase()
      const results = catalogue?.filter(stay =>
        [stay.name, stay.city, stay.type].some(value => value.toLowerCase().includes(query)),
      )
      content = (
        <div className="wrap inner explore-page">
          <section aria-labelledby="explore-title">
            <div className="page-title">
              <div>
                <h1 id="explore-title">Explore stays</h1>
                <p>
                  Browse verified properties across South Africa, then start a stay request in the area you
                  like.
                </p>
              </div>
              <label className="explore-filter">
                <span>Filter properties</span>
                <input
                  type="search"
                  placeholder="City, property or type"
                  value={exploreQuery}
                  onChange={event => setExploreQuery(event.target.value)}
                />
              </label>
            </div>
            {query && catalogue?.length && !results?.length ? (
              <Empty>No properties match your filter.</Empty>
            ) : (
              stayCards(results)
            )}
          </section>
        </div>
      )
      break
    }
    case 'stay': {
      const stay = catalogue?.find(item => item.id === reference)
      content = (
        <div className="wrap inner">
          {stay ? (
            <>
              <PageTitle title={stay.name} description={stay.type + ' in ' + stay.city} />
              <div className="split">
                <div className="stay-page">
                  <Gallery photos={stay.photos} name={stay.name} />
                  {stay.text && <p>{stay.text}</p>}
                  {stay.features.length > 0 && (
                    <section>
                      <h2>Facilities</h2>
                      <p>{stay.features.join(', ')}</p>
                    </section>
                  )}
                  <section>
                    <h2>Rooms</h2>
                    <ul className="room-list">
                      {stay.roomTypes.map(room => (
                        <li key={room.name}>
                          {room.photos.length > 0 && (
                            <Gallery photos={room.photos} name={room.name + ' at ' + stay.name} />
                          )}
                          <div>
                            <h3>{room.name}</h3>
                            <p>
                              {room.category}, up to {room.capacity}{' '}
                              {room.capacity === 1 ? 'guest' : 'guests'}
                            </p>
                            <p>
                              <b>{money(room.rate)}</b> / night
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>
                <aside className="panel sticky form-stack booking-summary">
                  <h2>From {money(stay.rate)} a night</h2>
                  <p>
                    Send a stay request for this area. Ntlo asks the nearest property that fits your dates and
                    needs.
                  </p>
                  <button
                    className="primary"
                    onClick={() => {
                      setDestination(nearestPlace(stay).name)
                      setFeedback('')
                      go('requirements')
                    }}
                  >
                    Find a stay nearby
                  </button>
                </aside>
              </div>
            </>
          ) : catalogueError ? (
            <Empty>We couldn’t load this property. Refresh the page to try again.</Empty>
          ) : catalogue ? (
            <Empty>
              <h2>Property unavailable</h2>
              <button className="primary" onClick={() => go('explore')}>
                View all stays
              </button>
            </Empty>
          ) : (
            <Empty>Loading property…</Empty>
          )}
        </div>
      )
      break
    }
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
                if (searchProblem || !criteria) return
                // After a failed attempt the same search keeps its key, so a request that did arrive isn't doubled.
                if (readIntent()?.criteria !== criteria) writeIntent({ criteria, key: crypto.randomUUID() })
                go('matching')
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
                <div className="choices">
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
                <div className="checks">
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
                {account ? 'Request a stay' : 'Sign up to send your request'}
              </button>
              {!account && (
                <small>Already have an account? You can log in instead. We’ll keep your search.</small>
              )}
            </form>
            <aside className="panel sticky form-stack booking-summary">
              <h2>{place?.name ?? 'Your stay'}</h2>
              {staySummary}
              <p>
                Within {distance} km, {category}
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
          <div className="panel feature booking-progress">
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
      if (isBooked(active)) {
        content = (
          <div className="wrap inner">
            <PageTitle
              title={active.cancellation ? 'Booking cancelled' : 'Stay confirmed'}
              description={active.ref}
            />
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
            : active.status === 'Expired'
              ? 'Time to confirm has passed'
              : 'No property accepted your request'
      function update(type: 'cancel' | 'swap') {
        if (!bookingPending && active && match)
          void runBookingAction({ type, ref: active.ref, provider: match.name })
      }
      content = (
        <div className="wrap inner request-panel">
          <PageTitle title={title} description={active.ref + ', ' + active.destination} />
          <div className="split">
            <div>
              {accepted ? (
                <article className="panel details">
                  <Gallery photos={bookedPhotos(accepted, active.room)} name={accepted.name} />
                  <div>
                    <h2>{accepted.name}</h2>
                    <p>
                      Verified provider in {accepted.city}, rated {accepted.score}
                    </p>
                    <p>{accepted.text}</p>
                    <h3>Why this fits</h3>
                    <p>
                      {active.room ? active.room + ', ' : ''}
                      {active.category}
                      {accepted.distance !== undefined &&
                        ', ' + km(accepted.distance) + ' from ' + active.destination}
                    </p>
                    {accepted.features.length > 0 && <p>{accepted.features.join(', ')}</p>}
                  </div>
                </article>
              ) : (
                <div className="panel form-stack">
                  <StatusText status={active.status} />
                  <p>
                    {active.status === 'Awaiting provider'
                      ? active.fallback
                        ? 'We’re checking an alternate property at the same price. Your original accepted match is available if the swap fails.'
                        : 'We’ve sent your request to an eligible provider. If they decline or miss the deadline, we’ll try the next eligible provider.'
                      : active.status === 'Cancelled'
                        ? 'This request is closed.'
                        : active.status === 'Expired'
                          ? 'You didn’t confirm in time, so the property’s rooms were released. Send a new request to stay there.'
                          : 'Try different dates or requirements to find more eligible properties.'}
                  </p>
                  {active.deadline && <p>Response due {deadlineLabel(active.deadline)}</p>}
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
            <aside className="panel sticky form-stack booking-summary">
              <h2>{accepted ? money(priceFor(active)) + ' total' : 'Stay details'}</h2>
              <p>
                {dateLabel(active.start)} to {dateLabel(active.end)}
              </p>
              <p>
                {active.guests} {active.guests === 1 ? 'guest' : 'guests'}, {active.rooms}{' '}
                {active.rooms === 1 ? 'room' : 'rooms'}
              </p>
              {accepted && (
                <>
                  <p>
                    {money(accepted.rate)} × {nightsFor(active)} night(s) × {active.rooms} room(s)
                  </p>
                  <p>Additional fees: {money(0)}</p>
                  {active.deadline && (
                    <p>Confirm by {deadlineLabel(active.deadline)}. After that the rooms are released.</p>
                  )}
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
                        Review booking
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
                title={
                  page === 'confirmation' && !trip.cancellation ? 'Your stay is confirmed' : trip.stay.name
                }
                description={trip.ref}
              />
              <div className="split">
                <article className="panel details">
                  <Gallery photos={bookedPhotos(trip.stay, trip.room)} name={trip.stay.name} />
                  <div>
                    <h2>{trip.stay.name}</h2>
                    {trip.roomNumbers && <h3>{numbersLabel(trip.roomNumbers)}</h3>}
                    <p>{trip.stay.city}, South Africa</p>
                    <p>
                      {dateLabel(trip.start)} to {dateLabel(trip.end)}
                    </p>
                    <p>
                      {trip.name}, {trip.guests} {trip.guests === 1 ? 'guest' : 'guests'}, {trip.rooms}{' '}
                      {trip.category} {trip.rooms === 1 ? 'room' : 'rooms'}
                    </p>
                  </div>
                </article>
                <aside className="panel form-stack booking-summary">
                  <StatusText status={trip.status} />
                  {trip.cancellation ? (
                    <>
                      <h2>
                        {trip.cancellation.by === 'guest'
                          ? 'You cancelled this booking'
                          : trip.stay.name + ' cancelled this booking'}
                      </h2>
                      {trip.cancellation.reason && <p>Their reason: {trip.cancellation.reason}</p>}
                      <p>No payment was taken, so there’s nothing to refund.</p>
                      {trip.start > today && (
                        <button
                          className="primary"
                          onClick={() => {
                            // The same search again, ready to send.
                            setDestination(trip.destination)
                            setStart(trip.start)
                            setEnd(trip.end)
                            setGuests(trip.guests)
                            setRooms(trip.rooms)
                            setCategory(trip.category)
                            setOptions(trip.options)
                            setDistance(String(trip.distance))
                            setFeedback('')
                            go('requirements')
                          }}
                        >
                          Find another stay
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <h2>{money(trip.total)}</h2>
                      <p>No payment taken yet</p>
                      {account && !account.phone && trip.end > today && (
                        <p>
                          <a href="#guest/profile">Add your phone number</a> so {trip.stay.name} can reach you
                          if you’re running late.
                        </p>
                      )}
                    </>
                  )}
                  {bookingError && (
                    <p role="alert" className="error">
                      {bookingError}
                    </p>
                  )}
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
                  {page === 'trip' && trip.status === 'Confirmed' && (
                    <CancelBooking
                      key={trip.ref}
                      request={trip}
                      by="guest"
                      busy={bookingPending}
                      onCancel={() =>
                        void runBookingAction({ type: 'cancel', ref: trip.ref, provider: trip.stay.name })
                      }
                    />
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
        item =>
          tripTab ===
          (item.cancellation
            ? 'Cancelled'
            : item.start > today
              ? 'Upcoming'
              : item.end > today
                ? 'Current'
                : 'Completed'),
      )
      // The next stay first; for stays that are over, the latest first.
      const soonest = tripTab === 'Upcoming' || tripTab === 'Current'
      list.sort((a, b) => a.start.localeCompare(b.start) * (soonest ? 1 : -1))
      const unbooked = requests.filter(item => !isBooked(item))
      const isOpen = (item: StayRequest) => item.status === 'Awaiting provider' || item.status === 'Accepted'
      const openRequests = unbooked.filter(isOpen)
      const requestList = (heading: string, items: StayRequest[]) =>
        items.length > 0 && (
          <section className="request-panel">
            <h2>{heading}</h2>
            {items.map(item => (
              <article className="panel trip-row" key={item.ref}>
                <StatusText status={item.status} />
                <div>
                  <h3>{item.destination}</h3>
                  <p>
                    {dateLabel(item.start)} to {dateLabel(item.end)}
                  </p>
                  <small>{item.ref}</small>
                </div>
                <button className="outline" onClick={() => go('request/' + item.ref)}>
                  {isOpen(item) ? 'Track request' : 'View request'}
                </button>
              </article>
            ))}
          </section>
        )
      content = (
        <div className="wrap inner">
          <PageTitle title="My Trips" description="Your stay requests and bookings." />
          {requestList('Stay requests', openRequests)}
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
                <Photo src={item.stay.image} alt="" />
                <div>
                  <StatusText status={item.status} />
                  <h3>{item.stay.name}</h3>
                  <p>
                    {item.stay.city}, {dateLabel(item.start)} to {dateLabel(item.end)}
                  </p>
                  {item.roomNumbers && <p>{numbersLabel(item.roomNumbers)}</p>}
                  <small>{item.ref}</small>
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
          {requestList(
            'Past requests',
            unbooked.filter(item => !isOpen(item)),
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
              onClick={() => go((isBooked(item) ? 'trip/' : 'request/') + item.ref)}
            >
              <Bell size={18} />
              <span>
                <b>{item.status}</b>
                <small>
                  {item.destination}, {item.ref}. {item.history.at(-1)?.message}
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
              key={account?.phone ?? 'none'}
              className="panel form-stack"
              onSubmit={e => {
                e.preventDefault()
                const values = new FormData(e.currentTarget)
                setProfileSaved('')
                setProfileError('')
                setProfileBusy(true)
                onSavePhone(String(values.get('phone')))
                  .then(
                    user => setProfileSaved(user.phone ? 'Phone number saved.' : 'Phone number removed.'),
                    error => setProfileError((error as AuthError).message),
                  )
                  .finally(() => setProfileBusy(false))
              }}
            >
              <h2>Contact details</h2>
              <p>
                Only a property you have a confirmed booking with can see it, until you check out. Leave it
                empty to remove it.
              </p>
              <label>
                Phone
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="082 123 4567"
                  defaultValue={account?.phone ? phoneLabel(account.phone) : ''}
                  aria-invalid={Boolean(profileError)}
                />
              </label>
              {profileError && (
                <p role="alert" className="error">
                  {profileError}
                </p>
              )}
              <button className="primary" disabled={profileBusy}>
                {profileBusy ? 'Saving…' : 'Save phone number'}
              </button>
              {profileSaved && <p role="status">{profileSaved}</p>}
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
                  <h2>Your NTLO account</h2>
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
            </div>
          </div>
        </div>
      )
      break
    case 'help':
      content = (
        <div className="wrap inner">
          <PageTitle title="How can we help?" />
          <section className="panel questions">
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
          <p>
            Place names from <a href="https://www.geonames.org">GeoNames</a>, used under{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> and changed for Ntlo.
          </p>
        </div>
      )
      break
    default:
      content = (
        <div className="wrap inner center">
          <div className="panel feature">
            <h1>Welcome to NTLO</h1>
            <p>Find verified accommodation across South Africa.</p>
            <button className="primary" onClick={() => go('home')}>
              Explore NTLO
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
  function stayCards(list?: Stay[], featured = false) {
    if (catalogueError) return <Empty>We couldn’t load properties. Refresh the page to try again.</Empty>
    if (!list) return <Empty>Loading properties…</Empty>
    if (!list.length) return <Empty>No verified properties yet.</Empty>
    return (
      <div className={featured ? 'stay-list featured-stays' : 'stay-list'}>
        {list.map(stay => (
          <button className="stay-row" key={stay.name} onClick={() => go('stay/' + stay.id)}>
            <Photo src={stay.image} alt={stay.name} />
            <div className="stay-copy">
              <h3>{stay.name}</h3>
              <p className="stay-rate">
                <b>{money(stay.rate)}</b> / night
              </p>
              <div>
                <p>
                  Verified {stay.type.toLowerCase()} in {stay.city}
                </p>
                {stay.score && (
                  <p className="stay-score">
                    <Star size={15} fill="currentColor" aria-hidden="true" /> Rated {stay.score}
                  </p>
                )}
              </div>
              <span className="stay-action">View property</span>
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
              <button
                key={id}
                className={page === id ? 'active' : ''}
                aria-current={page === id ? 'page' : undefined}
                onClick={() => go(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="actions">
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
                <a className="plain" href="#login">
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
      <main
        className={
          ['requirements', 'matching', 'request', 'review', 'confirmation', 'trip', 'trips'].includes(page)
            ? 'booking-page'
            : undefined
        }
      >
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
      <footer className="footer">
        <div className="wrap footer-content">
          <div className="footer-brand">
            <Logo go={() => go('home')} />
            <p>Connecting guests with verified accommodation across South Africa.</p>
          </div>
          <nav aria-label="Explore" className="footer-links">
            <h2>Explore</h2>
            <a href="#guest/home">Home</a>
            <a href="#guest/explore">Explore stays</a>
            <a href="#guest/trips">My trips</a>
          </nav>
          <nav aria-label="Support" className="footer-links">
            <h2>Support</h2>
            <a href="#guest/help">Help centre</a>
            {account ? <a href="#guest/profile">My account</a> : <a href="#login">Log in</a>}
          </nav>
          {!account && (
            <nav aria-label="For property providers" className="footer-links footer-provider">
              <h2>For providers</h2>
              <a href="#signup/provider">List your property</a>
              <a href="#login">Provider log in</a>
            </nav>
          )}
        </div>
        <div className="wrap footer-bottom">
          <p>© {new Date().getFullYear()} NTLO. All rights reserved.</p>
          <p>
            Designed &amp; developed by Axolile Majova{' '}
            <a href="https://github.com/axolilemajova01-commits" target="_blank" rel="noopener noreferrer">
              GitHub
            </a>{' '}
            <a
              href="https://www.linkedin.com/in/axolile-majova-82b284251"
              target="_blank"
              rel="noopener noreferrer"
            >
              LinkedIn
            </a>
          </p>
          <span>South Africa</span>
        </div>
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
              aria-current={page === id ? 'page' : undefined}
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
