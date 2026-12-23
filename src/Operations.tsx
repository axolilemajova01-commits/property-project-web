import { useState, type FormEvent } from 'react'
import {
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
import { amenities, categories, dateLabel, localDate, money } from './data'
import { propertyTypes, type ManagedProperty, type PropertyRoom } from './shared'
import { useProperties, type Decision } from './features/properties/properties'
import { PlaceField } from './PlaceField'
import { nightsFor, priceFor, type StayRequest } from './features/dispatch/model'
import type { BookingAction } from './features/dispatch/bookings'
import { RequestHistory } from './features/dispatch/RequestHistory'
import { StatusText, Empty, Logo, PageTitle, Photo, useStored } from './ui'
import type { Account } from './account'

export type RecordItem = {
  id: string
  name: string
  detail: string
  status: string
  amount?: number
  /** Set when the row is a property. */
  propertyId?: string
}
/** An empty form for a new room. */
const newRoom = {
  name: '',
  category: 'Comfort',
  capacity: 2,
  count: 1,
  rate: 950,
  minimum: 900,
  maximum: 1200,
}
const roomsLabel = (count: number) => count + (count === 1 ? ' room' : ' rooms')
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
  requestsInFlight,
  dispatch,
  bookingsLoaded,
  bookingsError,
}: {
  account: Account | null
  onLogOut: () => void
  role: 'property' | 'admin'
  page: string
  reference?: string
  go: (page: string) => void
  /** Opens the guest side. Only given in preview mode. */
  switchRole?: () => void
  requestsInFlight: StayRequest[]
  dispatch: (action: BookingAction) => Promise<StayRequest>
  bookingsLoaded: boolean
  bookingsError?: string
}) {
  const admin = role === 'admin'
  const pages = admin ? adminPages : propertyPages
  const { properties, audit, loaded, error, saveProperty, saveRoom, setBlock, decide } = useProperties(
    account?.id,
    admin,
  )
  const [settings, setSettings] = useStored('ntlo-' + role + '-settings', { notifications: true })
  const displayName = account?.name ?? (admin ? 'Administration' : 'Property workspace')
  const [drawer, setDrawer] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [selected, setSelected] = useState<RecordItem>()
  const [edit, setEdit] = useState<Partial<PropertyRoom> & typeof newRoom>()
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
  const [picked, setPicked] = useState('')
  // Fall back to the first property this account can see, e.g. after registering one.
  const property = properties.find(item => item.id === picked) ?? properties[0]
  const [cell, setCell] = useState<{ roomId: string; date: string }>()
  // The property being changed on the registration form; none when registering a new one.
  const [editing, setEditing] = useState<ManagedProperty>()
  const [town, setTown] = useState('')
  const [saving, setSaving] = useState(false)
  /** Saves a change to the API, showing what went wrong if it is refused. Returns whether it worked. */
  async function run(change: () => Promise<unknown>, done: string) {
    if (saving) return false
    setSaving(true)
    setFeedback('')
    try {
      await change()
      setFeedback(done)
      return true
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not save your change. Try again.')
      return false
    } finally {
      setSaving(false)
    }
  }
  const [period, setPeriod] = useState('6')
  const title =
    page === 'request'
      ? 'Stay request'
      : page === 'overview'
        ? admin
          ? 'Platform Overview'
          : 'Property Dashboard'
        : (pages.find(([id]) => id === page)?.[1] ?? 'Property registration')
  const rooms = properties.flatMap(item => item.rooms.map(room => ({ ...room, property: item.name })))
  const today = localDate()
  const offers = requestsInFlight.filter(item => item.status === 'Awaiting provider')
  const pending = offers.length
  const current = requestsInFlight.find(item => item.ref === reference)
  const dispatchRows = requestsInFlight.map(item => ({
    id: item.ref,
    name: item.provider?.name ?? item.destination,
    detail:
      item.category +
      ', ' +
      item.guests +
      ' guest(s), ' +
      dateLabel(item.start) +
      ' to ' +
      dateLabel(item.end) +
      (item.deadline && item.status === 'Awaiting provider'
        ? ', due ' +
          new Date(item.deadline).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })
        : ''),
    status: item.status,
    amount: item.provider ? priceFor(item) : undefined,
  }))
  const activeRows = dispatchRows.filter(
    item => item.status === 'Awaiting provider' || item.status === 'Accepted' || item.status === 'Confirmed',
  )
  const bookedRows = dispatchRows.filter(item => item.status === 'Confirmed')

  const propertyRows: RecordItem[] = properties.map(item => ({
    id: 'PR-' + item.id.slice(0, 6).toUpperCase(),
    propertyId: item.id,
    name: item.name,
    detail:
      item.city + ', ' + item.type + ', ' + roomsLabel(item.rooms.reduce((sum, room) => sum + room.count, 0)),
    status: item.status,
  }))
  const selectedProperty = properties.find(item => item.id === selected?.propertyId)
  const verification = propertyRows.filter(
    item => item.status === 'Pending' || item.status === 'More information requested',
  )
  const auditRows: RecordItem[] = audit.map(entry => ({
    id: 'AU-' + entry.id,
    name: entry.property,
    detail:
      entry.actor +
      ', ' +
      new Date(entry.at).toLocaleString('en-ZA') +
      (entry.reason ? ': ' + entry.reason : ''),
    status: entry.status,
  }))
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
        ['Registered properties', properties.length],
        ['Verified properties', properties.filter(item => item.status === 'Verified').length],
        ['Active bookings', upcomingRows.length],
        ['Pending verifications', verification.length],
        ['Confirmed booking value', money(bookingValue)],
      ]
    : [
        ['Total rooms', rooms.reduce((sum, room) => sum + room.count, 0)],
        [
          'Available rooms today',
          rooms.reduce(
            (sum, room) =>
              sum + (room.blocked.includes(today) ? 0 : Math.max(0, room.count - (room.taken[today] ?? 0))),
            0,
          ),
        ],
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
                    <StatusText status={item.status} />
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
                      View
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
  async function review(status: Decision) {
    if (!selected?.propertyId) return
    const id = selected.propertyId
    if (status !== 'Verified' && !reason.trim()) {
      setFeedback('Enter a reason for this decision.')
      return
    }
    if (await run(() => decide(id, status, reason.trim()), 'Decision saved.')) setReason('')
  }
  async function roomForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!edit || !property) return
    const values = new FormData(event.currentTarget)
    const number = (name: string) => Number(values.get(name))
    const input = {
      name: String(values.get('name')).trim(),
      category: String(values.get('category')),
      capacity: number('capacity'),
      count: number('count'),
      rate: number('rate'),
      minimum: number('minimum'),
      maximum: number('maximum'),
    }
    if (await run(() => saveRoom(property.id, input, edit.id), 'Room saved.')) setEdit(undefined)
  }
  async function propertyForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const input = {
      name: String(values.get('name')).trim(),
      city: town,
      type: String(values.get('type')),
      description: String(values.get('description')).trim(),
      features: values.getAll('features').map(String),
    }
    const saved = await run(() => saveProperty(input, editing?.id), '')
    if (!saved) return
    navigate('properties')
    setFeedback(
      editing
        ? 'Property sent back for review.'
        : 'Property submitted for review. Add its rooms so it can take bookings once verified.',
    )
  }
  function openPropertyForm(item?: ManagedProperty) {
    navigate('register')
    setEditing(item)
    setTown(item?.city ?? '')
  }
  const roomSelector = (
    <label className="property-picker">
      Property
      <select
        value={property?.id}
        onChange={e => {
          setPicked(e.target.value)
          setEdit(undefined)
          setCell(undefined)
        }}
      >
        {properties.map(item => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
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
            <StatusText status={current.status} />
            <h2>{current.provider?.name ?? current.destination}</h2>
            {current.room && <p>{current.room}</p>}
            <p>
              {current.ref}, {current.destination}
            </p>
            <p>
              {dateLabel(current.start)} to {dateLabel(current.end)}, {nightsFor(current)} night(s)
            </p>
            <p>
              {current.category}, {current.guests} guest(s), {current.rooms} room(s), within{' '}
              {current.distance} km
            </p>
            {current.options.length > 0 && <p>{current.options.join(', ')}</p>}
            {current.guestName && <p>Guest: {current.guestName}</p>}
            {current.provider && <p>Guest total: {money(priceFor(current))}</p>}
            {current.deadline && (
              <p>
                {current.status === 'Awaiting provider' ? 'Response deadline' : 'Guest must confirm by'}:{' '}
                {new Date(current.deadline).toLocaleString('en-ZA')}
              </p>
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
        recordTable(propertyRows, 'Registered properties')
      ) : (
        <>
          <div className="toolbar">
            <button className="primary" onClick={() => openPropertyForm()}>
              Add property
            </button>
          </div>
          <div className="grid three">
            {propertyRows.map((row, i) => (
              <article className="panel details" key={row.id}>
                <Photo src={properties[i].image} alt="" />
                <div>
                  <StatusText status={row.status} />
                  <h3>{row.name}</h3>
                  <p>{row.detail}</p>
                  {properties[i].note && <p>Ntlo asked: {properties[i].note}</p>}
                  <button className="outline" onClick={() => setSelected(row)}>
                    Manage property
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!properties.length && <Empty>Add your first property to start taking bookings.</Empty>}
        </>
      )
      break
    case 'register':
      content = (
        <form
          className="panel form-stack feature requirements-fields"
          onSubmit={propertyForm}
          key={editing?.id ?? 'new'}
        >
          <label>
            Property name
            <input name="name" required minLength={2} maxLength={100} defaultValue={editing?.name} />
          </label>
          <PlaceField value={town} onChange={setTown} label="Location" />
          <label>
            Property type
            <select name="type" defaultValue={editing?.type}>
              {propertyTypes.map(type => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <label>
            Description
            <textarea name="description" maxLength={1000} defaultValue={editing?.description} />
          </label>
          <fieldset>
            <legend>Facilities</legend>
            <div className="checks">
              {amenities.map(option => (
                <label key={option}>
                  <input
                    type="checkbox"
                    name="features"
                    value={option}
                    defaultChecked={editing?.features.includes(option)}
                  />{' '}
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
          <p>Ntlo reviews every property before guests can request it.</p>
          <div className="actions">
            <button type="button" className="outline" onClick={() => navigate('properties')}>
              Back
            </button>
            <button className="primary" disabled={saving}>
              {saving ? 'Submitting…' : editing ? 'Send for review' : 'Submit property'}
            </button>
          </div>
        </form>
      )
      break
    case 'rooms':
    case 'pricing':
      content = admin ? (
        recordTable(
          rooms.map(room => ({
            id: room.id,
            name: room.property,
            detail: room.name + ', ' + roomsLabel(room.count) + ', ' + room.category,
            amount: room.rate,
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
                  setEdit(newRoom)
                }}
              >
                Add room
              </button>
            )}
          </div>
          {page === 'pricing' && (
            <p>Guests pay the nightly rate. Keep it between your minimum and maximum.</p>
          )}
          {edit && (
            <form className="panel form-stack" onSubmit={roomForm} key={edit.id ?? 'new'}>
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
                  Guests per room
                  <input
                    type="number"
                    min={1}
                    max={20}
                    name="capacity"
                    required
                    defaultValue={edit.capacity}
                  />
                </label>
                <label>
                  Number of these rooms
                  <input type="number" min={1} max={500} name="count" required defaultValue={edit.count} />
                </label>
                <label>
                  Nightly rate (ZAR)
                  <input type="number" min={1} name="rate" required defaultValue={edit.rate} />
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
                <button className="primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save room'}
                </button>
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
            {property?.rooms.map(room => (
              <article className="panel" key={room.id}>
                <h3>{room.name}</h3>
                <p>
                  {room.category}, {roomsLabel(room.count)}, {room.capacity} guests each
                </p>
                <p>
                  <b>{money(room.rate)}</b> a night, allowed {money(room.minimum)} to {money(room.maximum)}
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
          {!property?.rooms.length && <Empty>No rooms for this property yet.</Empty>}
        </>
      )
      break
    case 'calendar': {
      const [year, monthNumber] = month.split('-').map(Number)
      const days = new Date(year, monthNumber, 0).getDate()
      const cellRoom = property?.rooms.find(room => room.id === cell?.roomId)
      const cellBlocked = Boolean(cell && cellRoom?.blocked.includes(cell.date))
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
            <span>1/2 Rooms booked</span>
            <span>× Blocked</span>
          </p>
          {property?.rooms.length ? (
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
                  {property.rooms.map(room => (
                    <tr key={room.id}>
                      <th>{room.name}</th>
                      {Array.from({ length: days }, (_, i) => {
                        const date = month + '-' + String(i + 1).padStart(2, '0')
                        const blocked = room.blocked.includes(date)
                        const taken = room.taken[date] ?? 0
                        const state = blocked
                          ? 'blocked'
                          : taken
                            ? taken + ' of ' + room.count + ' booked'
                            : 'available'
                        return (
                          <td key={date}>
                            <button
                              className={blocked ? 'blocked' : taken ? 'taken' : ''}
                              disabled={date < today}
                              aria-label={room.name + ' ' + dateLabel(date) + ' ' + state}
                              onClick={() => setCell({ roomId: room.id, date })}
                            >
                              {blocked ? '×' : taken ? taken + '/' + room.count : '○'}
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
          {cellRoom && cell && (
            <div className="toolbar calendar-action">
              <b>
                {cellRoom.name}, {dateLabel(cell.date)}
              </b>
              <button
                className="primary"
                disabled={saving}
                onClick={() =>
                  void run(
                    () => setBlock(property.id, cellRoom.id, cell.date, !cellBlocked),
                    cellRoom.name +
                      ' is ' +
                      (cellBlocked ? 'open' : 'closed') +
                      ' on ' +
                      dateLabel(cell.date) +
                      '.',
                  )
                }
              >
                {cellBlocked ? 'Make available' : 'Block date'}
              </button>
              <button className="outline" onClick={() => setCell(undefined)}>
                Close
              </button>
              {!cellBlocked && (
                <small>
                  Blocking closes all {roomsLabel(cellRoom.count)} to new requests. Accepted stays are kept.
                </small>
              )}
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
          </div>
        </form>
      )
      break
    default:
      content =
        page in notLive ? (
          <Empty>{notLive[page]}</Empty>
        ) : (
          recordTable(page === 'audit' ? auditRows : page === 'bookings' ? bookedRows : [], title)
        )
  }
  // Rooms, pricing and the calendar all belong to a property, so a new provider registers one first.
  if (!admin && !property && (page === 'rooms' || page === 'pricing' || page === 'calendar'))
    content = (
      <Empty>
        <p>Register a property to add rooms, prices and availability.</p>
        <button className="primary" onClick={() => openPropertyForm()}>
          Add property
        </button>
      </Empty>
    )
  // Everything above comes from the API: hold back pages about properties until they have loaded.
  const aboutProperties = !['requests', 'request', 'matching', 'bookings', 'earnings', 'settings'].includes(
    page,
  )
  if (!loaded && aboutProperties) content = <p role="status">Loading properties…</p>
  const canVerify =
    admin &&
    (selectedProperty?.status === 'Pending' || selectedProperty?.status === 'More information requested')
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
            Guest home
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
          {error && aboutProperties && (
            <p className="error" role="status">
              {error}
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
                  <StatusText status={selectedProperty?.status ?? selected.status} />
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
                {selected.id}, {selected.detail}
              </p>
              {selectedProperty && (
                <>
                  {selectedProperty.description && <p>{selectedProperty.description}</p>}
                  <p>
                    {selectedProperty.features.length
                      ? 'Facilities: ' + selectedProperty.features.join(', ')
                      : 'No facilities listed.'}
                  </p>
                  {selectedProperty.rooms.map(room => (
                    <p key={room.id}>
                      {room.name}: {roomsLabel(room.count)}, {room.category}, {money(room.rate)} a night
                    </p>
                  ))}
                  {!selectedProperty.rooms.length && (
                    <p>No rooms yet. Guests can’t be matched until it has at least one.</p>
                  )}
                  {selectedProperty.note && <p>Review note: {selectedProperty.note}</p>}
                  {!admin &&
                    ['Pending', 'Rejected', 'More information requested'].includes(
                      selectedProperty.status,
                    ) && (
                      <button className="outline" onClick={() => openPropertyForm(selectedProperty)}>
                        Edit details
                      </button>
                    )}
                </>
              )}
              {selected.amount !== undefined && <p>{money(selected.amount)}</p>}
              {canVerify && (
                <>
                  <p>Review the property information and record your decision.</p>
                  <label>
                    Reason for rejection or request
                    <textarea value={reason} onChange={e => setReason(e.target.value)} />
                  </label>
                  <div className="actions">
                    <button className="primary" disabled={saving} onClick={() => void review('Verified')}>
                      Approve
                    </button>
                    <button className="outline" disabled={saving} onClick={() => void review('Rejected')}>
                      Reject
                    </button>
                    <button
                      className="outline"
                      disabled={saving}
                      onClick={() => void review('More information requested')}
                    >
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
