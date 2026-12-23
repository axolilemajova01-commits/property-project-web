import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { addDays, dateLabel, localDate } from './data'
import type { ManagedProperty, PropertyRoom, RoomStay, RoomUnit } from './shared'

const stayOn = (unit: RoomUnit, night: string) => unit.stays.find(stay => stay.nights.includes(night))
/** A room nobody has and the property hasn't closed that night. */
export const isFree = (unit: RoomUnit, night: string) => !stayOn(unit, night) && !unit.blocked.includes(night)
const guestLabel = (stay: RoomStay) => stay.guestName ?? 'Unconfirmed'
/** The night after the last one in a row from `night`, which is when the guest leaves the room. */
function leaves(stay: RoomStay, night: string) {
  let day = night
  while (stay.nights.includes(day)) day = addDays(day, 1)
  return day
}

/** The next number after the last one, e.g. 102 after 101 and B3 after B2, skipping numbers in use. */
function nextNumber(last: string, used: Set<string>) {
  const parts = /^(.*?)(\d+)$/.exec(last)
  if (!parts) return ''
  let value = Number(parts[2])
  let number
  do number = parts[1] + String(++value).padStart(parts[2].length, '0')
  while (used.has(number.toLowerCase()))
  return number
}

/** The list of room numbers in the room form. Each row sends `unitId` and `number`, in the same order. */
export function RoomNumbersField({ property, room }: { property: ManagedProperty; room?: PropertyRoom }) {
  const elsewhere = property.rooms
    .filter(item => item.id !== room?.id)
    .flatMap(item => item.units.map(unit => unit.number))
  const [rows, setRows] = useState(() => {
    if (room) return room.units.map(unit => ({ key: unit.id, id: unit.id, number: unit.number }))
    const first = nextNumber(elsewhere.at(-1) ?? '100', new Set(elsewhere.map(n => n.toLowerCase())))
    return [{ key: 'first', id: '', number: first }]
  })
  const [extra, setExtra] = useState('1')
  const today = localDate()
  const hasGuest = (id: string) =>
    room?.units.some(unit => unit.id === id && unit.stays.some(stay => stay.nights.some(n => n >= today)))
  function add() {
    const count = Math.min(Math.max(1, Math.floor(Number(extra)) || 1), 100 - rows.length)
    const next = [...rows]
    for (let i = 0; i < count; i++) {
      const used = new Set([...elsewhere, ...next.map(row => row.number)].map(n => n.trim().toLowerCase()))
      const number = nextNumber(next.at(-1)?.number.trim() ?? '', used)
      next.push({ key: crypto.randomUUID(), id: '', number })
    }
    setRows(next)
    setExtra('1')
  }
  return (
    <fieldset className="room-numbers">
      <legend>Room numbers</legend>
      <p>Use the numbers or names on the doors. Guests see theirs when they confirm.</p>
      <ul>
        {rows.map((row, index) => (
          <li key={row.key}>
            <input type="hidden" name="unitId" value={row.id} />
            <input
              name="number"
              required
              maxLength={12}
              aria-label={'Number of room ' + (index + 1)}
              value={row.number}
              onChange={e =>
                setRows(rows.map(item => (item.key === row.key ? { ...item, number: e.target.value } : item)))
              }
            />
            {hasGuest(row.id) ? (
              <small>Guest booked</small>
            ) : (
              rows.length > 1 && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={'Remove room ' + (row.number || index + 1)}
                  onClick={() => setRows(rows.filter(item => item.key !== row.key))}
                >
                  <X size={17} />
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      {rows.length < 100 && (
        <div className="add-rooms">
          <label>
            Rooms to add
            <input
              type="number"
              min={1}
              max={100 - rows.length}
              value={extra}
              onChange={e => setExtra(e.target.value)}
              onKeyDown={e => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                add()
              }}
            />
          </label>
          <button type="button" className="outline" onClick={add}>
            Add
          </button>
        </div>
      )}
    </fieldset>
  )
}

export type RoomActions = {
  saving: boolean
  move: (property: ManagedProperty, ref: string, from: RoomUnit, to: RoomUnit) => Promise<boolean>
  setClosed: (
    property: ManagedProperty,
    room: PropertyRoom,
    units: RoomUnit[],
    from: string,
    to: string,
    closed: boolean,
  ) => Promise<boolean>
}

/** Lets a provider move a guest to another free room of the same type, for the nights still to come. */
function MoveGuest({
  property,
  room,
  unit,
  stay,
  actions,
  onMoved,
}: {
  property: ManagedProperty
  room: PropertyRoom
  unit: RoomUnit
  stay: RoomStay
  actions: RoomActions
  onMoved?: () => void
}) {
  const [picked, setPicked] = useState('')
  const nights = stay.nights.filter(night => night >= localDate())
  if (!nights.length) return null
  const free = room.units.filter(item => item.id !== unit.id && nights.every(night => isFree(item, night)))
  if (!free.length) return <p>No other {room.name} is free for this stay, so the guest can’t be moved.</p>
  const target = free.find(item => item.id === picked) ?? free[0]
  return (
    <div className="move-guest">
      <label>
        Move to
        <select value={target.id} onChange={e => setPicked(e.target.value)}>
          {free.map(item => (
            <option key={item.id} value={item.id}>
              Room {item.number}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="outline"
        disabled={actions.saving}
        onClick={async () => {
          if (await actions.move(property, stay.ref, unit, target)) onMoved?.()
        }}
      >
        Move guest
      </button>
    </div>
  )
}

/** The rooms a request has now, each with the option to move the guest. */
export function AssignedRooms({
  properties,
  reference,
  actions,
}: {
  properties: ManagedProperty[]
  reference: string
  actions: RoomActions
}) {
  const assigned = properties.flatMap(property =>
    property.rooms.flatMap(room =>
      room.units.flatMap(unit => {
        const stay = unit.stays.find(item => item.ref === reference)
        return stay ? [{ property, room, unit, stay }] : []
      }),
    ),
  )
  // A guest moved mid-stay also has nights in the old room; only the room they end in is theirs now.
  const last = assigned
    .flatMap(item => item.stay.nights)
    .sort()
    .at(-1)
  const current = assigned.filter(item => last && item.stay.nights.includes(last))
  return current.map(item => (
    <div className="assigned-room" key={item.unit.id}>
      <h3>Room {item.unit.number}</h3>
      <MoveGuest {...item} actions={actions} />
    </div>
  ))
}

/** Who is in each room tonight. */
export function RoomsTonight({ properties }: { properties: ManagedProperty[] }) {
  const tonight = localDate()
  const rows = properties.flatMap(property =>
    property.rooms.flatMap(room => room.units.map(unit => ({ property, room, unit }))),
  )
  if (!rows.length) return null
  return (
    <section className="panel records">
      <h2>Rooms tonight</h2>
      <table>
        <thead>
          <tr>
            <th>Room</th>
            <th>Type</th>
            {properties.length > 1 && <th>Property</th>}
            <th>Tonight</th>
            <th>Leaves</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ property, room, unit }) => {
            const stay = stayOn(unit, tonight)
            return (
              <tr key={unit.id}>
                <td data-label="Room">
                  <b>{unit.number}</b>
                </td>
                <td data-label="Type">{room.name}</td>
                {properties.length > 1 && <td data-label="Property">{property.name}</td>}
                <td data-label="Tonight">
                  {stay ? (
                    guestLabel(stay)
                  ) : isFree(unit, tonight) ? (
                    <span className="status good">Free</span>
                  ) : (
                    <span className="status">Closed</span>
                  )}
                </td>
                <td data-label="Leaves">{stay ? dateLabel(leaves(stay, tonight)) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

/** How many nights the calendar shows at once. */
const shownNights = 21

/** One row per room and one column per night. Guests show as bars across their nights. */
export function RoomCalendar({
  property,
  picker,
  actions,
  feedback,
  clearFeedback,
  openRequest,
}: {
  property: ManagedProperty
  /** Chooses the property. Shown next to the dates. */
  picker: ReactNode
  actions: RoomActions
  /** What the last change did. Shown in the open panel, next to the button that was pressed. */
  feedback: string
  clearFeedback: () => void
  openRequest: (ref: string) => void
}) {
  const today = localDate()
  const [first, setFirst] = useState(today)
  const [picked, setPicked] = useState<{ unitId: string; date: string }>()
  const details = useRef<HTMLElement>(null)
  // The details open under the calendar: scroll just far enough to show them.
  useEffect(() => {
    if (picked) details.current?.scrollIntoView({ block: 'nearest' })
  }, [picked])
  const days = Array.from({ length: shownNights }, (_, i) => addDays(first, i))
  const show = (date: string) => {
    setPicked(undefined)
    setFirst(date)
  }
  const pick = (unitId: string, date: string) => {
    clearFeedback()
    setPicked({ unitId, date })
  }
  const room = property.rooms.find(item => item.units.some(unit => unit.id === picked?.unitId))
  const unit = room?.units.find(item => item.id === picked?.unitId)
  const stay = unit && picked ? stayOn(unit, picked.date) : undefined

  function nightsOf(item: RoomUnit) {
    const cells = []
    for (let i = 0; i < days.length; i++) {
      const date = days[i]
      const guest = stayOn(item, date)
      let span = 1
      if (guest) while (i + span < days.length && guest.nights.includes(days[i + span])) span++
      const closed = item.blocked.includes(date)
      const selected = picked?.unitId === item.id && days.slice(i, i + span).includes(picked.date)
      cells.push(
        <td key={date} colSpan={span}>
          <button
            className={guest ? (guest.confirmed ? 'stay' : 'stay held') : closed ? 'blocked' : ''}
            aria-pressed={selected}
            disabled={!guest && date < today}
            title={guest && guestLabel(guest)}
            aria-label={
              'Room ' +
              item.number +
              ', ' +
              dateLabel(date) +
              (guest
                ? ' to ' + dateLabel(leaves(guest, date)) + ', ' + guestLabel(guest)
                : closed
                  ? ', closed'
                  : ', free')
            }
            onClick={() => pick(item.id, date)}
          >
            {guest ? guestLabel(guest) : closed ? '×' : ''}
          </button>
        </td>,
      )
      i += span - 1
    }
    return cells
  }

  return (
    <>
      <div className="toolbar">
        {picker}
        <div className="month-nav">
          <button
            className="icon-button"
            aria-label="A week earlier"
            onClick={() => show(addDays(first, -7))}
          >
            <ChevronLeft size={18} />
          </button>
          <strong aria-live="polite">
            {dateLabel(first)} to {dateLabel(days[days.length - 1])}
          </strong>
          <button className="icon-button" aria-label="A week later" onClick={() => show(addDays(first, 7))}>
            <ChevronRight size={18} />
          </button>
          {first !== today && (
            <button className="outline" onClick={() => show(today)}>
              Today
            </button>
          )}
        </div>
      </div>
      <p>Select a guest to move them, or a free night to close the room.</p>
      <ul className="legend" aria-label="What the colours mean">
        <li>
          <i /> Free
        </li>
        <li>
          <i className="stay" /> Booked
        </li>
        <li>
          <i className="stay held" /> Unconfirmed
        </li>
        <li>
          <i className="blocked" /> Closed
        </li>
      </ul>
      <div className="calendar-scroll">
        <table>
          <thead>
            <tr>
              <th>Room</th>
              {days.map(date => (
                <th key={date} className={date === today ? 'today' : ''}>
                  <span>
                    {new Date(date + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'short' })}
                  </span>
                  {Number(date.slice(8))}
                </th>
              ))}
            </tr>
          </thead>
          {property.rooms.map(item => (
            <tbody key={item.id}>
              <tr>
                <th className="room-type" colSpan={days.length + 1} scope="rowgroup">
                  <span>{item.name}</span>
                </th>
              </tr>
              {item.units.map(row => (
                <tr key={row.id}>
                  <th scope="row">{row.number}</th>
                  {nightsOf(row)}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {picked && room && unit && (
        <section ref={details} className="room-details" aria-label={'Room ' + unit.number}>
          <div className="section-head">
            <div>
              <h2>{stay ? guestLabel(stay) : 'Room ' + unit.number}</h2>
              <p>
                {stay
                  ? 'Room ' +
                    unit.number +
                    ', ' +
                    dateLabel(stay.nights[0]) +
                    ' to ' +
                    dateLabel(addDays(stay.nights.at(-1)!, 1))
                  : room.name}
              </p>
            </div>
            <button className="outline" onClick={() => setPicked(undefined)}>
              Close details
            </button>
          </div>
          {stay ? (
            <>
              <MoveGuest
                key={unit.id + stay.ref}
                {...{ property, room, unit, stay, actions }}
                onMoved={() => setPicked(undefined)}
              />
              <button className="outline" onClick={() => openRequest(stay.ref)}>
                View booking
              </button>
            </>
          ) : (
            <CloseRoom
              key={unit.id + picked.date}
              {...{ property, room, unit, actions }}
              date={picked.date}
              onSaved={() => setPicked(undefined)}
            />
          )}
          {feedback && <p role="status">{feedback}</p>}
        </section>
      )}
      {!picked && feedback && (
        <p role="status" className="feedback">
          {feedback}
        </p>
      )}
    </>
  )
}

/** Closes or reopens a room, or every room of its type, for one or more nights. */
function CloseRoom({
  property,
  room,
  unit,
  date,
  actions,
  onSaved,
}: {
  property: ManagedProperty
  room: PropertyRoom
  unit: RoomUnit
  date: string
  actions: RoomActions
  onSaved: () => void
}) {
  const closed = unit.blocked.includes(date)
  const [from, setFrom] = useState(date)
  const [to, setTo] = useState(date)
  const [all, setAll] = useState(false)
  return (
    <form
      className="room-fields"
      onSubmit={async event => {
        event.preventDefault()
        if (await actions.setClosed(property, room, all ? room.units : [unit], from, to, !closed)) onSaved()
      }}
    >
      <label>
        First night
        <input
          type="date"
          required
          min={localDate()}
          value={from}
          onChange={e => {
            setFrom(e.target.value)
            if (e.target.value > to) setTo(e.target.value)
          }}
        />
      </label>
      <label>
        Last night
        <input
          type="date"
          required
          min={from}
          max={from && addDays(from, 365)}
          value={to}
          onChange={e => setTo(e.target.value)}
        />
      </label>
      {room.units.length > 1 && (
        <label>
          Rooms
          <select value={all ? 'all' : 'one'} onChange={e => setAll(e.target.value === 'all')}>
            <option value="one">Only room {unit.number}</option>
            <option value="all">
              All {room.units.length} {room.name} rooms
            </option>
          </select>
        </label>
      )}
      <button className="primary" disabled={actions.saving}>
        {closed ? 'Open again' : 'Close for these nights'}
      </button>
      {!closed && <p>Nobody new can book closed nights. Guests already booked keep their rooms.</p>}
    </form>
  )
}
