import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  BedDouble,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { categories, dateLabel, localDate, money, stays } from './data'
import { nightsFor, priceFor, type StayRequest } from './features/dispatch/model'
import type { BookingAction } from './features/dispatch/bookings'
import { RequestHistory } from './features/dispatch/RequestHistory'
import { type Dispatch, type SetStateAction } from 'react'
import { Badge, Empty, Logo, PageTitle, Theme, useStored } from './ui'
import type { Account } from './account'

export type RecordItem = {
  id: string
  name: string
  detail: string
  status: string
  amount?: number
  /** Account id of the provider who registered it here. Seeded properties are owned in the database. */
  owner?: string
}
export type Room = {
  id: string
  name: string
  property: string
  category: string
  capacity: number
  minimum: number
  maximum: number
}
const propertyPages = [
  ['overview', 'Dashboard', LayoutDashboard],
  ['requests', 'Booking Requests', ClipboardList],
  ['properties', 'My Properties', Building2],
  ['rooms', 'Rooms', BedDouble],
  ['calendar', 'Availability Calendar', CalendarDays],
  ['pricing', 'Pricing', Wallet],
  ['earnings', 'Earnings', Wallet],
  ['analytics', 'Analytics', ChartNoAxesCombined],
  ['settings', 'Settings', Settings],
] as const
const adminPages = [
  ['overview', 'Overview', LayoutDashboard],
  ['users', 'Users', Users],
  ['properties', 'Properties', Building2],
  ['verification', 'Verification Queue', ShieldCheck],
  ['bookings', 'Bookings', ClipboardList],
  ['matching', 'Matching Monitor', Search],
  ['pricing', 'Pricing', Wallet],
  ['payments', 'Payments', Wallet],
  ['payouts', 'Payouts', Wallet],
  ['disputes', 'Refunds and Disputes', ClipboardList],
  ['reports', 'Reports', ChartNoAxesCombined],
  ['audit', 'Audit Logs', ClipboardList],
  ['settings', 'Settings', Settings],
] as const
export const properties: RecordItem[] = [
  ...stays.map((stay, i) => ({
    id: 'PR-10' + i,
    name: stay.name,
    detail: stay.city + ' · ' + stay.rooms + ' rooms',
    status: 'Verified',
  })),
  { id: 'PR-104', name: 'Riverside BNB', detail: 'Midrand · 4 rooms', status: 'Pending' },
]
export const baseRooms: Room[] = [
  {
    id: 'RM-101',
    name: 'Garden Suite',
    property: stays[0].name,
    category: 'Comfort',
    capacity: 2,
    minimum: 950,
    maximum: 1300,
  },
  {
    id: 'RM-102',
    name: 'Olive Studio',
    property: stays[0].name,
    category: 'Basic',
    capacity: 2,
    minimum: 750,
    maximum: 1000,
  },
]
/** Admin pages whose data the API doesn't provide yet. */
const notLive: Record<string, string> = {
  users: 'User management arrives with the admin API.',
  payments: 'Payments aren’t live yet. No payment is taken at booking.',
  payouts: 'Payouts start once payments are live.',
  disputes: 'Refunds and disputes start once payments are live.',
}
/** The last six months, oldest first, as YYYY-MM keys with short labels. */
function lastMonths() {
  const now = new Date()
  return Array.from({ length: 6 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
    return {
      key: date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0'),
      label: date.toLocaleDateString('en-ZA', { month: 'short' }),
    }
  })
}
export function Operations({
  account,
  onLogOut,
  role,
  page,
  reference,
  go,
  switchRole,
  dark,
  toggle,
  requestsInFlight,
  dispatch,
  bookingsLoaded,
  bookingsError,
  propertyList,
  propertyNames,
  setProperties,
  rooms,
  setRooms,
  blocks,
  setBlocks,
}: {
  account: Account | null
  onLogOut: () => void
  role: 'property' | 'admin'
  page: string
  reference?: string
  go: (page: string) => void
  /** Opens the guest side. Only given in preview mode. */
  switchRole?: () => void
  dark: boolean
  toggle: () => void
  requestsInFlight: StayRequest[]
  dispatch: (action: BookingAction) => Promise<StayRequest>
  bookingsLoaded: boolean
  bookingsError?: string
  propertyList: RecordItem[]
  /** Every property name on the platform, so a new registration can't reuse one. */
  propertyNames: string[]
  setProperties: Dispatch<SetStateAction<RecordItem[]>>
  rooms: Room[]
  setRooms: Dispatch<SetStateAction<Room[]>>
  blocks: Record<string, boolean>
  setBlocks: Dispatch<SetStateAction<Record<string, boolean>>>
}) {
  const admin = role === 'admin'
  const pages = admin ? adminPages : propertyPages
  const [audit, setAudit] = useStored<RecordItem[]>('ntlo-audit', [])
  const [settings, setSettings] = useStored('ntlo-' + role + '-settings', { notifications: true })
  const displayName = account?.name ?? (admin ? 'Administration' : 'Property workspace')
  const [drawer, setDrawer] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [selected, setSelected] = useState<RecordItem>()
  const [edit, setEdit] = useState<Room>()
  const [reason, setReason] = useState('')
  const [responding, setResponding] = useState(false)
  const [responseError, setResponseError] = useState('')
  async function respond(type: 'accept' | 'decline', request: StayRequest) {
    if (responding || !request.provider) return
    setResponding(true)
    setResponseError('')
    try {
      await dispatch({ type, ref: request.ref, provider: request.provider.name })
    } catch (error) {
      setResponseError(error instanceof Error ? error.message : 'Could not respond to the request.')
    } finally {
      setResponding(false)
    }
  }
  const [feedback, setFeedback] = useState('')
  const [month, setMonth] = useState(() => localDate().slice(0, 7))
  const [picked, setProperty] = useState('')
  // Fall back to the first property this account can see, e.g. after registering one.
  const property = propertyList.some(item => item.name === picked) ? picked : (propertyList[0]?.name ?? '')
  const [cell, setCell] = useState<{ key: string; name: string; date: string }>()
  const [registration, setRegistration] = useState({
    name: '',
    city: '',
    rooms: '',
    facilities: '',
    photos: '',
    documents: '',
  })
  const [step, setStep] = useState(0)
  const [period, setPeriod] = useState('6')
  const title =
    page === 'request'
      ? 'Stay request'
      : page === 'overview'
        ? admin
          ? 'Platform Overview'
          : 'Property Dashboard'
        : (pages.find(([id]) => id === page)?.[1] ?? 'Property registration')
  const scopedRooms = rooms.filter(room => room.property === property)
  const offers = requestsInFlight.filter(item => item.status === 'Awaiting provider')
  const pending = offers.length
  const current = requestsInFlight.find(item => item.ref === reference)
  const dispatchRows = requestsInFlight.map(item => ({
    id: item.ref,
    name: item.provider?.name ?? item.destination,
    detail:
      item.category +
      ' · ' +
      item.guests +
      ' guest(s) · ' +
      dateLabel(item.start) +
      ' → ' +
      dateLabel(item.end) +
      (item.deadline
        ? ' · Due ' +
          new Date(item.deadline).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })
        : ''),
    status: item.status,
    amount: item.provider ? priceFor(item) : undefined,
  }))
  const activeRows = dispatchRows.filter(
    item => item.status === 'Awaiting provider' || item.status === 'Accepted' || item.status === 'Confirmed',
  )
  const bookedRows = dispatchRows.filter(item => item.status === 'Confirmed')

  const verification = propertyList.filter(
    item => item.status === 'Pending' || item.status === 'More information requested',
  )
  const upcomingRows = activeRows.filter(item => item.status === 'Accepted' || item.status === 'Confirmed')
  const bookingValue = bookedRows.reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const months = lastMonths()
  const booked = requestsInFlight.filter(item => item.status === 'Confirmed')
  const monthlyBookings = months.map(({ key }) => booked.filter(item => item.start.startsWith(key)).length)
  const monthlyValue = months.map(({ key }) =>
    booked.filter(item => item.start.startsWith(key)).reduce((sum, item) => sum + priceFor(item), 0),
  )
  const totals = admin
    ? [
        ['Stay requests', dispatchRows.length],
        ['Registered properties', propertyList.length],
        ['Verified properties', propertyList.filter(item => item.status === 'Verified').length],
        ['Active bookings', upcomingRows.length],
        ['Pending verifications', verification.length],
        ['Confirmed booking value', money(bookingValue)],
      ]
    : [
        ['Total rooms', rooms.length],
        ['Available rooms today', rooms.filter(room => !blocks[room.id + ':' + localDate()]).length],
        ['Active bookings', upcomingRows.length],
        ['Pending requests', pending],
      ]
  function navigate(target: string) {
    setDrawer(false)
    setSelected(undefined)
    setEdit(undefined)
    setQuery('')
    setFilter('All')
    setFeedback('')
    setReason('')
    go(target)
  }
  function recordTable(records: RecordItem[], heading: string, searchable = true) {
    const filtered = records.filter(
      record =>
        (filter === 'All' || record.status === filter) &&
        [record.name, record.detail, record.id].join(' ').toLowerCase().includes(query.toLowerCase()),
    )
    return (
      <section className="panel records">
        <h2>{heading}</h2>
        {searchable && (
          <div className="toolbar">
            <label>
              <span>Search records</span>
              <input
                placeholder="Search by name or reference"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </label>
            <label>
              Status
              <select value={filter} onChange={e => setFilter(e.target.value)}>
                {['All', ...new Set(records.map(item => item.status))].map(status => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        {filtered.length ? (
          <table>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Record</th>
                <th>Details</th>
                <th>Status</th>
                <th>Amount</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.id}>
                  <td data-label="Reference">{item.id}</td>
                  <td data-label="Record">
                    <b>{item.name}</b>
                  </td>
                  <td data-label="Details">{item.detail}</td>
                  <td data-label="Status">
                    <Badge>{item.status}</Badge>
                  </td>
                  <td data-label="Amount">{item.amount === undefined ? '—' : money(item.amount)}</td>
                  <td>
                    <button
                      className="plain"
                      onClick={() => {
                        if (requestsInFlight.some(request => request.ref === item.id)) {
                          navigate('request/' + item.id)
                          return
                        }
                        setSelected(item)
                        setReason('')
                        setFeedback('')
                      }}
                    >
                      View <ArrowRight size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No records match this view.</Empty>
        )}
      </section>
    )
  }
  function chart(heading: string, values: number[]) {
    return (
      <section className="panel chart">
        <div className="section-head">
          <h2>{heading}</h2>
          <label>
            Period
            <select value={period} onChange={e => setPeriod(e.target.value)}>
              <option value="6">Last 6 months</option>
              <option value="3">Last 3 months</option>
            </select>
          </label>
        </div>
        <div className="chart-bars">
          {values.slice(-Number(period)).map((value, i) => (
            <div key={i}>
              <b>{value}</b>
              <span style={{ height: Math.max(3, (value / Math.max(...values, 1)) * 120) }} />
              <small>{months.slice(-Number(period))[i].label}</small>
            </div>
          ))}
        </div>
      </section>
    )
  }
  function decide(status: string) {
    if (!selected) return
    if (admin && status !== 'Verified' && !reason.trim()) {
      setFeedback('Enter a reason for this decision.')
      return
    }
    const updated = { ...selected, status }
    if (admin) {
      setProperties(items => items.map(item => (item.id === selected.id ? updated : item)))
      setAudit(items => [
        {
          id: 'AU-' + crypto.randomUUID().slice(0, 6),
          name: status,
          detail:
            displayName +
            ' · ' +
            selected.id +
            ' · ' +
            new Date().toLocaleString('en-ZA') +
            (reason ? ' · ' + reason : ''),
          status: 'Recorded',
        },
        ...items,
      ])
    }
    setSelected(updated)
    setFeedback('Decision saved.')
  }
  function roomForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const minimum = Number(values.get('minimum')),
      maximum = Number(values.get('maximum'))
    if (maximum < minimum) {
      setFeedback('Maximum price must be at least the minimum.')
      return
    }
    const entry = {
      id: edit?.id || 'RM-' + crypto.randomUUID().slice(0, 6),
      name: String(values.get('name')).trim(),
      property: edit?.property ?? property,
      category: String(values.get('category')),
      capacity: Number(values.get('capacity')),
      minimum,
      maximum,
    }
    if (!entry.name) return
    setRooms(items =>
      items.some(item => item.id === entry.id)
        ? items.map(item => (item.id === entry.id ? entry : item))
        : [...items, entry],
    )
    setEdit(undefined)
    setFeedback('Room saved.')
  }
  const roomSelector = (
    <label className="property-picker">
      Property
      <select
        value={property}
        onChange={e => {
          setProperty(e.target.value)
          setEdit(undefined)
          setCell(undefined)
        }}
      >
        {propertyList.map(item => (
          <option key={item.id}>{item.name}</option>
        ))}
      </select>
    </label>
  )
  const stats = (items: (string | number)[][]) => (
    <div className="stats">
      {items.map(([label, value]) => (
        <article className="panel stat" key={label}>
          <small>{label}</small>
          <strong>{value}</strong>
        </article>
      ))}
    </div>
  )
  let content
  switch (page) {
    case 'overview':
      content = (
        <>
          {stats(totals)}
          {admin
            ? recordTable(dispatchRows, 'Live matching activity', false)
            : recordTable(
                activeRows.filter(item => item.status === 'Awaiting provider'),
                'Incoming stay requests',
                false,
              )}
          {admin
            ? recordTable(verification, 'Verification queue', false)
            : recordTable(upcomingRows, 'Upcoming stays', false)}
          {admin
            ? recordTable(bookedRows, 'Recent bookings', false)
            : recordTable(dispatchRows, 'Recent booking activity', false)}
        </>
      )
      break
    case 'requests':
      content = (
        <>
          {stats([['Awaiting provider', offers.length]])}
          {recordTable(dispatchRows, 'Booking requests')}
        </>
      )
      break
    case 'request':
      content = current ? (
        <div className="split request-panel">
          <section className="panel form-stack">
            {responseError && (
              <p role="alert" className="error">
                {responseError}
              </p>
            )}
            <Badge>{current.status}</Badge>
            <h2>{current.provider?.name ?? current.destination}</h2>
            <p>
              {current.ref} · {current.destination}
            </p>
            <p>
              {dateLabel(current.start)} → {dateLabel(current.end)} · {nightsFor(current)} night(s)
            </p>
            <p>
              {current.category} · {current.guests} guest(s) · {current.rooms} room(s) · within{' '}
              {current.distance} km
            </p>
            {current.options.length > 0 && <p>{current.options.join(' · ')}</p>}
            {current.guestName && <p>Guest · {current.guestName}</p>}
            {current.provider && <p>Guest total · {money(priceFor(current))}</p>}
            {current.deadline && (
              <p>Response deadline · {new Date(current.deadline).toLocaleString('en-ZA')}</p>
            )}
            {!admin && current.status === 'Awaiting provider' && current.provider && (
              <>
                <p>This request is waiting for your response.</p>
                <div className="actions">
                  <button
                    className="primary"
                    disabled={responding}
                    onClick={() => void respond('accept', current)}
                  >
                    Accept request
                  </button>
                  <button
                    className="outline"
                    disabled={responding}
                    onClick={() => void respond('decline', current)}
                  >
                    Decline request
                  </button>
                </div>
              </>
            )}
            <button className="plain" onClick={() => navigate(admin ? 'matching' : 'requests')}>
              Back to {admin ? 'Matching Monitor' : 'Booking Requests'}
            </button>
          </section>
          <aside className="panel">
            <RequestHistory request={current} />
          </aside>
        </div>
      ) : (
        <Empty>Stay request unavailable.</Empty>
      )
      break
    case 'properties':
      content = admin ? (
        recordTable(propertyList, 'Registered properties')
      ) : (
        <>
          <div className="toolbar">
            <button
              className="primary"
              onClick={() => {
                setStep(0)
                navigate('register')
              }}
            >
              Add property
            </button>
          </div>
          <div className="grid three">
            {propertyList.map(item => (
              <article className="panel details" key={item.id}>
                {stays.find(stay => stay.name === item.name) && (
                  <img src={stays.find(stay => stay.name === item.name)!.image} alt="" />
                )}
                <div>
                  <Badge>{item.status}</Badge>
                  <h3>{item.name}</h3>
                  <p>{item.detail}</p>
                  <button className="outline" onClick={() => setSelected(item)}>
                    Manage property
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )
      break
    case 'register': {
      const steps = [
        ['name', 'Property information', 'Property name'],
        ['city', 'Location', 'Town or city'],
        ['rooms', 'Rooms', 'Number of rooms'],
        ['facilities', 'Facilities', 'Facilities and amenities'],
        ['photos', 'Photographs', 'Photograph filenames'],
        ['documents', 'Documents', 'Document filenames'],
      ] as const
      const stage = steps[step]
      content = (
        <form
          className="panel form-stack feature"
          onSubmit={e => {
            e.preventDefault()
            if (stage) {
              if (registration[stage[0]].trim()) setStep(step + 1)
              return
            }
            const name = registration.name.trim()
            if (propertyNames.some(other => other.toLowerCase() === name.toLowerCase())) {
              setStep(0)
              setFeedback('A property called ' + name + ' is already registered. Use a different name.')
              return
            }
            const item = {
              id: 'PR-' + crypto.randomUUID().slice(0, 6),
              owner: account?.id,
              name,
              detail: registration.city.trim() + ' · ' + registration.rooms + ' rooms',
              status: 'Pending',
            }
            setProperties(items => [...items, item])
            setRegistration({ name: '', city: '', rooms: '', facilities: '', photos: '', documents: '' })
            navigate('properties')
            setFeedback('Property submitted for review.')
          }}
        >
          <Badge>
            Step {step + 1} of {steps.length + 1}
          </Badge>
          <h2>{stage?.[1] ?? 'Review'}</h2>
          {stage ? (
            <label key={stage[0]}>
              {stage[2]}
              <input
                required
                type={stage[0] === 'rooms' ? 'number' : 'text'}
                min={1}
                value={registration[stage[0]]}
                onChange={e => setRegistration({ ...registration, [stage[0]]: e.target.value })}
              />
            </label>
          ) : (
            <dl>
              {steps.map(([key, , label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{registration[key]}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="actions">
            <button
              type="button"
              className="outline"
              onClick={() => (step ? setStep(step - 1) : navigate('properties'))}
            >
              Back
            </button>
            <button className="primary">{stage ? 'Continue' : 'Submit property'}</button>
          </div>
        </form>
      )
      break
    }
    case 'rooms':
    case 'pricing':
      content = admin ? (
        recordTable(
          rooms.map(room => ({
            id: room.id,
            name: room.property,
            detail: room.name + ' · ' + money(room.minimum) + ' to ' + money(room.maximum),
            status: 'Configured',
          })),
          'Property room pricing',
        )
      ) : (
        <>
          <div className="toolbar">
            {roomSelector}
            {page === 'rooms' && (
              <button
                className="primary"
                onClick={() => {
                  setFeedback('')
                  setEdit({
                    id: '',
                    name: '',
                    property,
                    category: 'Comfort',
                    capacity: 2,
                    minimum: 900,
                    maximum: 1200,
                  })
                }}
              >
                Add room
              </button>
            )}
          </div>
          {page === 'pricing' && (
            <p>Ntlo uses the approved minimum and maximum when pricing eligible rooms.</p>
          )}
          {edit && (
            <form className="panel form-stack" onSubmit={roomForm} key={edit.id}>
              <h2>{edit.id ? 'Edit ' + edit.name : 'Add room'}</h2>
              <div className="grid two">
                <label>
                  Room name
                  <input name="name" required defaultValue={edit.name} />
                </label>
                <label>
                  Category
                  <select name="category" defaultValue={edit.category}>
                    {categories.map(value => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Guest capacity
                  <input type="number" min={1} name="capacity" required defaultValue={edit.capacity} />
                </label>
                <label>
                  Minimum price (ZAR)
                  <input type="number" min={1} name="minimum" required defaultValue={edit.minimum} />
                </label>
                <label>
                  Maximum price (ZAR)
                  <input type="number" min={1} name="maximum" required defaultValue={edit.maximum} />
                </label>
              </div>
              <div className="actions">
                <button className="primary">Save room</button>
                <button
                  className="outline"
                  type="button"
                  onClick={() => {
                    setEdit(undefined)
                    setFeedback('')
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          <div className="grid three">
            {scopedRooms.map(room => (
              <article className="panel" key={room.id}>
                <Badge>{room.category}</Badge>
                <h3>{room.name}</h3>
                <p>
                  {room.capacity} guests · {money(room.minimum)}–{money(room.maximum)}
                </p>
                <button
                  className="outline"
                  onClick={() => {
                    setFeedback('')
                    setEdit(room)
                  }}
                >
                  {page === 'pricing' ? 'Edit pricing' : 'Edit room'}
                </button>
              </article>
            ))}
          </div>
          {!scopedRooms.length && <Empty>No rooms for this property yet.</Empty>}
        </>
      )
      break
    case 'calendar': {
      const [year, monthNumber] = month.split('-').map(Number)
      const days = new Date(year, monthNumber, 0).getDate()
      const move = (delta: number) =>
        setMonth(localDate(new Date(year, monthNumber - 1 + delta, 1)).slice(0, 7))
      content = (
        <section className="panel">
          <div className="toolbar">
            {roomSelector}
            <div className="month-nav">
              <button className="icon-button" aria-label="Previous month" onClick={() => move(-1)}>
                <ChevronLeft size={18} />
              </button>
              <strong aria-live="polite">
                {new Date(year, monthNumber - 1, 1).toLocaleDateString('en-ZA', {
                  month: 'long',
                  year: 'numeric',
                })}
              </strong>
              <button className="icon-button" aria-label="Next month" onClick={() => move(1)}>
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
          <p className="legend">
            <span>○ Available</span>
            <span>× Blocked</span>
          </p>
          {scopedRooms.length ? (
            <div className="calendar-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Room</th>
                    {Array.from({ length: days }, (_, i) => (
                      <th key={i}>{i + 1}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {scopedRooms.map(room => (
                    <tr key={room.id}>
                      <th>{room.name}</th>
                      {Array.from({ length: days }, (_, i) => {
                        const date = month + '-' + String(i + 1).padStart(2, '0'),
                          key = room.id + ':' + date
                        return (
                          <td key={key}>
                            <button
                              className={blocks[key] ? 'blocked' : ''}
                              aria-label={
                                room.name +
                                ' ' +
                                dateLabel(date) +
                                ' ' +
                                (blocks[key] ? 'blocked' : 'available')
                              }
                              onClick={() => setCell({ key, name: room.name, date })}
                            >
                              {blocks[key] ? '×' : '○'}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No rooms to show on the calendar.</Empty>
          )}
          {cell && (
            <div className="toolbar calendar-action">
              <b>
                {cell.name} · {dateLabel(cell.date)}
              </b>
              <button
                className="primary"
                onClick={() => setBlocks({ ...blocks, [cell.key]: !blocks[cell.key] })}
              >
                {blocks[cell.key] ? 'Make available' : 'Block date'}
              </button>
              <button className="outline" onClick={() => setCell(undefined)}>
                Close
              </button>
            </div>
          )}
        </section>
      )
      break
    }
    case 'earnings':
      content = (
        <>
          {stats([
            ['Confirmed booking value', money(bookingValue)],
            ['Confirmed bookings', bookedRows.length],
          ])}
          <p>Payouts start once payments are live. These figures come from your confirmed bookings.</p>
          {chart('Monthly booking value (ZAR)', monthlyValue)}
          {recordTable(bookedRows, 'Confirmed bookings', false)}
        </>
      )
      break
    case 'analytics':
    case 'reports':
      content = (
        <>
          {stats(totals)}
          {chart('Monthly bookings', monthlyBookings)}
          {chart('Monthly booking value (ZAR)', monthlyValue)}
        </>
      )
      break
    case 'verification':
      content = recordTable(verification, 'Properties awaiting review')
      break
    case 'matching':
      content = (
        <>
          {stats([
            ['Awaiting provider', offers.length],
            ['Accepted', dispatchRows.filter(item => item.status === 'Accepted').length],
            ['Confirmed', bookedRows.length],
            ['No match', dispatchRows.filter(item => item.status === 'No match').length],
          ])}
          {recordTable(dispatchRows, 'Matching requests')}
        </>
      )
      break
    case 'settings':
      content = (
        <form
          className="panel form-stack feature"
          onSubmit={e => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            setSettings({ notifications: data.has('notifications') })
            setFeedback('Settings saved on this device.')
          }}
        >
          <h2>Account</h2>
          {account ? (
            <dl>
              <dt>Name</dt>
              <dd>{account.name}</dd>
              <dt>Email</dt>
              <dd>{account.email}</dd>
            </dl>
          ) : (
            <p>Previewing without an account.</p>
          )}
          <label className="choice">
            <input name="notifications" type="checkbox" defaultChecked={settings.notifications} /> Receive
            notifications
          </label>
          <div className="actions">
            <button className="primary">Save settings</button>
            <Theme dark={dark} toggle={toggle} />
          </div>
        </form>
      )
      break
    default:
      content =
        page in notLive ? (
          <Empty>{notLive[page]}</Empty>
        ) : (
          recordTable(page === 'audit' ? audit : page === 'bookings' ? bookedRows : [], title)
        )
  }
  // Rooms, pricing and the calendar all belong to a property, so a new provider registers one first.
  if (!admin && !property && (page === 'rooms' || page === 'pricing' || page === 'calendar'))
    content = (
      <Empty>
        <p>Register a property to add rooms, prices and availability.</p>
        <button
          className="primary"
          onClick={() => {
            setStep(0)
            navigate('register')
          }}
        >
          Add property
        </button>
      </Empty>
    )
  const canVerify =
    admin &&
    (page === 'verification' || page === 'overview') &&
    selected &&
    propertyList.some(item => item.id === selected.id) &&
    selected.status !== 'Verified' &&
    selected.status !== 'Rejected'
  return (
    <div className="workspace">
      <aside className={'sidebar ' + (drawer ? 'open' : '')}>
        <Logo go={() => navigate('overview')} />
        <div className="workspace-name">
          <b>{admin ? 'Administration' : 'Property workspace'}</b>
          <small>{displayName}</small>
        </div>
        <nav aria-label={role + ' navigation'}>
          {pages.map(([id, label, Icon]) => (
            <button key={id} className={page === id ? 'active' : ''} onClick={() => navigate(id)}>
              <Icon size={18} />
              {label}
            </button>
          ))}
        </nav>
        {switchRole && (
          <button className="plain" onClick={switchRole}>
            Guest home <ArrowRight size={16} />
          </button>
        )}
      </aside>
      <main className="workspace-main">
        <header className="workspace-header">
          <button
            className="icon-button drawer-toggle"
            aria-label="Toggle navigation"
            aria-expanded={drawer}
            onClick={() => setDrawer(!drawer)}
          >
            <Menu size={22} />
          </button>
          <span>{account ? 'Signed in as ' + account.name : 'Preview mode'}</span>
          <div className="actions">
            <Theme dark={dark} toggle={toggle} />
            <button
              className="icon-button"
              aria-label="Notifications"
              onClick={() => {
                setSelected(undefined)
                setFeedback(
                  admin
                    ? verification.length + ' properties awaiting review.'
                    : pending + ' requests awaiting a response.',
                )
              }}
            >
              <Bell size={19} />
            </button>
            {account && (
              <button className="outline" onClick={onLogOut}>
                Log out
              </button>
            )}
          </div>
        </header>
        <div className="workspace-content">
          <PageTitle
            title={title}
            description={
              page === 'overview'
                ? admin
                  ? 'Monitor activity across the Ntlo marketplace.'
                  : 'Here’s what’s happening with your property.'
                : undefined
            }
          />
          {feedback && !selected && (
            <p role="status" className="feedback">
              {feedback}
            </p>
          )}
          {['overview', 'requests', 'request', 'matching', 'bookings', 'earnings', 'analytics'].includes(
            page,
          ) ? (
            <>
              {bookingsError && (
                <p className="error" role="status">
                  {bookingsError}
                </p>
              )}
              {bookingsLoaded ? content : <p role="status">Loading bookings…</p>}
            </>
          ) : (
            content
          )}
          {selected && (
            <section className="panel form-stack detail-panel" aria-label="Record details">
              <div className="section-head">
                <div>
                  <Badge>{selected.status}</Badge>
                  <h2>{selected.name}</h2>
                </div>
                <button
                  className="outline"
                  onClick={() => {
                    setSelected(undefined)
                    setFeedback('')
                  }}
                >
                  Close details
                </button>
              </div>
              <p>
                {selected.id} · {selected.detail}
              </p>
              {selected.amount !== undefined && <p>{money(selected.amount)}</p>}
              {canVerify && (
                <>
                  <p>Review the property information and record your decision.</p>
                  <label>
                    Reason for rejection or request
                    <textarea value={reason} onChange={e => setReason(e.target.value)} />
                  </label>
                  <div className="actions">
                    <button className="primary" onClick={() => decide('Verified')}>
                      Approve
                    </button>
                    <button className="outline" onClick={() => decide('Rejected')}>
                      Reject
                    </button>
                    <button className="outline" onClick={() => decide('More information requested')}>
                      Request information
                    </button>
                  </div>
                </>
              )}
              {feedback && <p role="status">{feedback}</p>}
            </section>
          )}
        </div>
      </main>
    </div>
  )
}
