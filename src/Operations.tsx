import { useEffect, useState, type FormEvent } from 'react'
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
} from 'lucide-react'
import { amenities, categories, dateLabel, deadlineLabel, localDate, money, numbersLabel } from './data'
import {
  photoLimits,
  propertyTypes,
  type ManagedProperty,
  type PropertyRoom,
  type WorkspaceNotification,
  phoneLabel,
} from './shared'
import { useNotifications } from './features/notifications/notifications'
import { useProperties, type Decision } from './features/properties/properties'
import { CancelBooking } from './CancelBooking'
import { PhotoManager } from './Photos'
import { PlaceField } from './PlaceField'
import { AssignedRooms, isFree, RoomCalendar, RoomNumbersField, RoomsTonight } from './Rooms'
import type { RoomActions } from './Rooms'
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
/** An empty form for a new room type. */
const newRoom = {
  name: '',
  category: 'Comfort',
  capacity: 2,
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
/** What the charts can cover, in months from this one. Stays can be booked a year ahead. */
const periods = {
  'Next 6 months': [0, 5],
  'Next 12 months': [0, 12],
  'Last 6 months': [-5, 0],
}
/** A period's months, oldest first, as YYYY-MM keys with short labels. */
function monthsIn(period: keyof typeof periods) {
  const now = new Date()
  const [from, to] = periods[period]
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() + from + i, 1)
    return {
      key: date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0'),
      label: date.toLocaleDateString('en-ZA', {
        month: 'short',
        year: date.getFullYear() === now.getFullYear() ? undefined : '2-digit',
      }),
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
  const {
    properties,
    audit,
    loaded,
    error,
    saveProperty,
    saveRoom,
    setBlock,
    moveStay,
    addPhoto,
    orderPhotos,
    removePhoto,
    refresh,
    decide,
  } = useProperties(account?.id, admin)
  const [settings, setSettings] = useStored('ntlo-' + role + '-settings', { notifications: true })
  const {
    notifications,
    unread,
    loaded: noticesLoaded,
    failed,
    arrived,
    dismiss,
    markRead,
  } = useNotifications(account?.id)
  // The count also shows in the browser tab, for when Ntlo is open behind something else.
  useEffect(() => {
    if (!unread) return
    const plain = document.title
    document.title = '(' + unread + ') ' + plain
    return () => {
      document.title = plain
    }
  }, [unread])
  function openNotice(notice: WorkspaceNotification) {
    dismiss()
    if (!notice.read) void markRead(notice.id)
    refresh()
    navigate(notice.page)
  }
  const displayName = account?.name ?? (admin ? 'Administration' : 'Property workspace')
  const [drawer, setDrawer] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [selected, setSelected] = useState<RecordItem>()
  const [edit, setEdit] = useState<Partial<PropertyRoom> & typeof newRoom>()
  const [reason, setReason] = useState('')
  const [responding, setResponding] = useState(false)
  const [responseError, setResponseError] = useState('')
  async function respond(type: 'accept' | 'decline' | 'cancel', request: StayRequest, reason?: string) {
    if (responding || !request.provider) return
    setResponding(true)
    setResponseError('')
    try {
      const about = { ref: request.ref, provider: request.provider.name }
      await dispatch(type === 'cancel' ? { type, ...about, reason } : { type, ...about })
      refresh()
    } catch (error) {
      setResponseError(error instanceof Error ? error.message : 'Could not respond to the request.')
    } finally {
      setResponding(false)
    }
  }
  const [feedback, setFeedback] = useState('')
  const [picked, setPicked] = useState('')
  // Fall back to the first property this account can see, e.g. after registering one.
  const property = properties.find(item => item.id === picked) ?? properties[0]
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
  const roomActions: RoomActions = {
    saving,
    move: (item, ref, from, to) =>
      run(
        () => moveStay(item.id, ref, from.id, to.id),
        'Guest moved from room ' + from.number + ' to room ' + to.number + '.',
      ),
    setClosed: (item, room, units, from, to, closed) =>
      run(
        () => setBlock(item.id, room.id, { unitIds: units.map(unit => unit.id), from, to, blocked: closed }),
        numbersLabel(units.map(unit => unit.number)) +
          (closed ? ' closed' : ' open again') +
          (from === to ? ' on ' + dateLabel(from) : ' from ' + dateLabel(from) + ' to ' + dateLabel(to)) +
          '.',
      ),
  }
  const [period, setPeriod] = useState<keyof typeof periods>('Next 6 months')
  const title =
    page === 'request'
      ? 'Stay request'
      : page === 'photos'
        ? 'Photos'
        : page === 'notifications'
          ? 'Notifications'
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
      (item.roomNumbers ? numbersLabel(item.roomNumbers) + ', ' : '') +
      item.category +
      ', ' +
      item.guests +
      ' guest(s), ' +
      dateLabel(item.start) +
      ' to ' +
      dateLabel(item.end) +
      (item.deadline && item.status === 'Awaiting provider' ? ', due ' + deadlineLabel(item.deadline) : ''),
    status: item.status,
    amount: item.provider ? priceFor(item) : undefined,
  }))
  const activeRows = dispatchRows.filter(
    item => item.status === 'Awaiting provider' || item.status === 'Accepted' || item.status === 'Confirmed',
  )
  const bookedRows = dispatchRows.filter(item => item.status === 'Confirmed')
  const cancelledBookings = new Set(requestsInFlight.filter(item => item.cancellation).map(item => item.ref))
  const everBookedRows = dispatchRows.filter(
    item => item.status === 'Confirmed' || cancelledBookings.has(item.id),
  )

  const propertyRows: RecordItem[] = properties.map(item => ({
    id: 'PR-' + item.id.slice(0, 6).toUpperCase(),
    propertyId: item.id,
    name: item.name,
    detail:
      item.city +
      ', ' +
      item.type +
      ', ' +
      roomsLabel(item.rooms.reduce((sum, room) => sum + room.units.length, 0)),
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
  const months = monthsIn(period)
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
        ['Total rooms', rooms.reduce((sum, room) => sum + room.units.length, 0)],
        [
          'Rooms free tonight',
          rooms.reduce((sum, room) => sum + room.units.filter(unit => isFree(unit, today)).length, 0),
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
            <select value={period} onChange={e => setPeriod(e.target.value as keyof typeof periods)}>
              {Object.keys(periods).map(name => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="chart-bars">
          {values.map((value, i) => (
            <div key={i}>
              <b>{value}</b>
              <span style={{ height: Math.max(3, (value / Math.max(...values, 1)) * 120) }} />
              <small>{months[i].label}</small>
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
    const ids = values.getAll('unitId').map(String)
    const numbers = values.getAll('number').map(value => String(value).trim())
    const input = {
      name: String(values.get('name')).trim(),
      category: String(values.get('category')),
      capacity: number('capacity'),
      units: numbers.map((number, i) => ({ id: ids[i] || undefined, number })),
      rate: number('rate'),
      minimum: number('minimum'),
      maximum: number('maximum'),
    }
    if (await run(() => saveRoom(property.id, input, edit.id), 'Room type saved.')) setEdit(undefined)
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
    let saved = ''
    await run(async () => {
      saved = (await saveProperty(input, editing?.id)).id
    }, '')
    if (!saved) return
    navigate(editing ? 'properties' : 'photos/' + saved)
    setFeedback(
      editing
        ? 'Property sent back for review.'
        : 'Property submitted. Add photos here so Ntlo can review it, then add its rooms.',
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
          setFeedback('')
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
          {!admin && <RoomsTonight properties={properties} />}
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
            {admin
              ? current.roomNumbers && <p>{numbersLabel(current.roomNumbers)}</p>
              : (current.status === 'Accepted' || current.status === 'Confirmed') && (
                  <AssignedRooms properties={properties} reference={current.ref} actions={roomActions} />
                )}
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
            {current.guestPhone && (
              <p>
                Phone: <a href={'tel:' + current.guestPhone}>{phoneLabel(current.guestPhone)}</a>
              </p>
            )}
            {current.provider && <p>Guest total: {money(priceFor(current))}</p>}
            {current.deadline && (
              <p>
                {current.status === 'Awaiting provider' ? 'Response deadline' : 'Guest must confirm by'}:{' '}
                {new Date(current.deadline).toLocaleString('en-ZA')}
              </p>
            )}
            {!admin && current.status === 'Awaiting provider' && current.provider && (
              <>
                <p>
                  This request is waiting for your response. When you accept, Ntlo picks a free room. You can
                  change it afterwards.
                </p>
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
            {!admin && current.status === 'Confirmed' && (
              <CancelBooking
                key={current.ref}
                request={current}
                by="property"
                busy={responding}
                onCancel={reason => void respond('cancel', current, reason)}
              />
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
        <Empty>
          <p>
            {admin
              ? 'Stay request unavailable.'
              : 'This request is no longer with your property. It may have moved on to another one.'}
          </p>
          <button className="outline" onClick={() => navigate(admin ? 'matching' : 'requests')}>
            Back to {admin ? 'Matching Monitor' : 'Booking Requests'}
          </button>
        </Empty>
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
                <Photo src={properties[i].photos[0]?.url ?? ''} alt="" />
                <div>
                  <StatusText status={row.status} />
                  <h3>{row.name}</h3>
                  <p>{row.detail}</p>
                  {properties[i].note && <p>Ntlo asked: {properties[i].note}</p>}
                  {!properties[i].photos.length && <p>Add at least one photo so Ntlo can approve it.</p>}
                  <div className="actions">
                    <button className="outline" onClick={() => navigate('photos/' + properties[i].id)}>
                      {properties[i].photos.length ? 'Edit photos' : 'Add photos'}
                    </button>
                    <button className="outline" onClick={() => setSelected(row)}>
                      Manage property
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {!properties.length && <Empty>Add your first property to start taking bookings.</Empty>}
        </>
      )
      break
    case 'photos': {
      const place = properties.find(item => item.id === reference)
      content = place ? (
        <>
          <div className="actions">
            <button className="plain" onClick={() => navigate('properties')}>
              Back to My Properties
            </button>
          </div>
          {[undefined, ...place.rooms].map(room => (
            <PhotoManager
              key={room?.id ?? 'property'}
              title={room?.name ?? place.name}
              help={
                room
                  ? 'Show guests this kind of room.'
                  : 'The building, shared areas and garden. Guests see the main photo first in search.'
              }
              photos={(room ?? place).photos}
              max={room ? photoLimits.perRoom : photoLimits.perProperty}
              upload={file => addPhoto(place.id, room?.id ?? null, file)}
              reorder={ids => orderPhotos(place.id, room?.id ?? null, ids)}
              remove={id => removePhoto(place.id, id)}
            />
          ))}
          {!place.rooms.length && (
            <p>Once you’ve added room types on the Rooms page, you can add photos of them here.</p>
          )}
        </>
      ) : (
        <Empty>Property not found.</Empty>
      )
      break
    }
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
            detail:
              room.name + ', ' + numbersLabel(room.units.map(unit => unit.number)) + ', ' + room.category,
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
                Add room type
              </button>
            )}
          </div>
          {page === 'pricing' && (
            <p>Guests pay the nightly rate. Keep it between your minimum and maximum.</p>
          )}
          {edit && (
            <form className="panel form-stack" onSubmit={roomForm} key={edit.id ?? 'new'}>
              <h2>{edit.id ? 'Edit ' + edit.name : 'Add room type'}</h2>
              <div className="grid two">
                <label>
                  Room type
                  <input name="name" required placeholder="Garden Suite" defaultValue={edit.name} />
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
              {property && (
                <RoomNumbersField
                  property={property}
                  room={property.rooms.find(room => room.id === edit.id)}
                />
              )}
              <div className="actions">
                <button className="primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save'}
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
                  {room.category}, {room.capacity} guests each
                </p>
                <p>{numbersLabel(room.units.map(unit => unit.number))}</p>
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
                  {page === 'pricing' ? 'Edit pricing' : 'Edit rooms'}
                </button>
                {page === 'rooms' && (
                  <button className="plain" onClick={() => navigate('photos/' + property.id)}>
                    {room.photos.length ? 'Edit photos' : 'Add photos'}
                  </button>
                )}
              </article>
            ))}
          </div>
          {!property?.rooms.length && <Empty>No rooms for this property yet.</Empty>}
        </>
      )
      break
    case 'calendar':
      content = (
        <section className="panel room-calendar">
          {property?.rooms.length ? (
            <RoomCalendar
              key={property.id}
              property={property}
              picker={roomSelector}
              actions={roomActions}
              feedback={feedback}
              clearFeedback={() => setFeedback('')}
              openRequest={ref => navigate('request/' + ref)}
            />
          ) : (
            <>
              <div className="toolbar">{roomSelector}</div>
              <Empty>Add a room type first, on the Rooms page.</Empty>
            </>
          )}
        </section>
      )
      break
    case 'earnings':
      content = (
        <>
          {stats([
            ['Confirmed booking value', money(bookingValue)],
            ['Confirmed bookings', bookedRows.length],
          ])}
          <p>Payouts start once payments are live. These figures come from your confirmed bookings.</p>
          {chart('Booking value by check-in month (ZAR)', monthlyValue)}
          {recordTable(bookedRows, 'Confirmed bookings', false)}
        </>
      )
      break
    case 'analytics':
    case 'reports':
      content = (
        <>
          {stats(totals)}
          {chart('Bookings by check-in month', monthlyBookings)}
          {chart('Booking value by check-in month (ZAR)', monthlyValue)}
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
    case 'notifications':
      content = notifications.length ? (
        <section>
          {unread > 0 && (
            <div className="actions">
              <button className="outline" onClick={() => void markRead()}>
                Mark all as read
              </button>
            </div>
          )}
          {notifications.map(item => (
            <button
              key={item.id}
              className={'panel notification' + (item.read ? ' read' : '')}
              onClick={() => openNotice(item)}
            >
              <Bell size={18} />
              <span>
                <b>{item.message}</b>
                <small>
                  {new Date(item.at).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}
                </small>
              </span>
              {!item.read && <em>New</em>}
            </button>
          ))}
        </section>
      ) : (
        <Empty>
          {noticesLoaded
            ? admin
              ? 'No notifications yet. New properties and bookings show up here.'
              : 'No notifications yet. New stay requests and booking updates show up here.'
            : failed
              ? 'Could not load notifications. Retrying automatically…'
              : 'Loading notifications…'}
        </Empty>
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
            <input name="notifications" type="checkbox" defaultChecked={settings.notifications} /> Show an
            alert when something new arrives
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
          recordTable(page === 'audit' ? auditRows : page === 'bookings' ? everBookedRows : [], title)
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
  const aboutProperties = ![
    'requests',
    'request',
    'matching',
    'bookings',
    'earnings',
    'settings',
    'notifications',
  ].includes(page)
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
            <button
              key={id}
              className={page === id || (page === 'photos' && id === 'properties') ? 'active' : ''}
              onClick={() => navigate(id)}
            >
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
              className="icon-button bell-button"
              aria-label={'Notifications' + (unread ? ', ' + unread + ' new' : '')}
              aria-current={page === 'notifications' ? 'page' : undefined}
              onClick={() => {
                dismiss()
                navigate('notifications')
              }}
            >
              <Bell size={19} />
              {unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}
            </button>
            {account && (
              <button className="outline" onClick={onLogOut}>
                Log out
              </button>
            )}
          </div>
        </header>
        <div role="status">
          {arrived && settings.notifications && page !== 'notifications' && (
            <div className="arrival">
              <p>{arrived.message}</p>
              <div className="actions">
                <button className="outline" onClick={() => openNotice(arrived)}>
                  View
                </button>
                <button className="plain" onClick={dismiss}>
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>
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
          {feedback && !selected && page !== 'calendar' && (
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
                  {admin && (
                    <ReviewPhotos
                      property={selectedProperty}
                      saving={saving}
                      remove={id => void run(() => removePhoto(selectedProperty.id, id), 'Photo removed.')}
                    />
                  )}
                  {selectedProperty.description && <p>{selectedProperty.description}</p>}
                  <p>
                    {selectedProperty.features.length
                      ? 'Facilities: ' + selectedProperty.features.join(', ')
                      : 'No facilities listed.'}
                  </p>
                  {selectedProperty.rooms.map(room => (
                    <p key={room.id}>
                      {room.name}: {numbersLabel(room.units.map(unit => unit.number))}, {room.category},{' '}
                      {money(room.rate)} a night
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
                  <p>
                    {selectedProperty?.photos.length
                      ? 'Review the photos and property information, then record your decision.'
                      : 'It can’t be approved until the provider adds a photo.'}
                  </p>
                  <label>
                    Reason for rejection or request
                    <textarea value={reason} onChange={e => setReason(e.target.value)} />
                  </label>
                  <div className="actions">
                    <button
                      className="primary"
                      disabled={saving || !selectedProperty?.photos.length}
                      onClick={() => void review('Verified')}
                    >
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

/** Every photo of a property, for an admin to look over. Each can be removed. */
function ReviewPhotos({
  property,
  saving,
  remove,
}: {
  property: ManagedProperty
  saving: boolean
  remove: (photoId: string) => void
}) {
  const [removing, setRemoving] = useState('')
  const all = [
    ...property.photos.map(photo => ({ ...photo, of: property.name })),
    ...property.rooms.flatMap(room => room.photos.map(photo => ({ ...photo, of: room.name }))),
  ]
  if (!all.length) return <p>No photos yet.</p>
  return (
    <ul className="photo-tiles review-photos">
      {all.map(photo => (
        <li key={photo.id}>
          <Photo src={photo.url} alt={photo.of} sizes="240px" />
          <small>{photo.of}</small>
          <button
            className="plain"
            disabled={saving}
            onClick={() => (removing === photo.id ? remove(photo.id) : setRemoving(photo.id))}
          >
            {removing === photo.id ? 'Yes, remove it' : 'Remove'}
          </button>
        </li>
      ))}
    </ul>
  )
}
