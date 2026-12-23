import { useEffect, useId, useRef, useState } from 'react'
import { MapPin } from 'lucide-react'
import { findPlace, suggestPlaces, type Place } from './shared'

const notAPlace = 'Choose a town, city or suburb from the suggestions.'

/** Destination search: type any South African town, city or suburb and pick it from the suggestions. */
export function PlaceField({
  value,
  onChange,
  label = 'Destination',
}: {
  value: string
  onChange: (value: string) => void
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const exact = findPlace(value)
  const matches = suggestPlaces(value)
  // Nothing to suggest once the text is exactly the only match.
  const showList = open && matches.length > 0 && !(exact && matches.length === 1)
  // Let the browser block the form, with a message, until a real place is chosen.
  useEffect(() => {
    input.current?.setCustomValidity(value && !exact ? notAPlace : '')
  }, [value, exact])

  function choose(place: Place) {
    onChange(place.name)
    setOpen(false)
  }
  return (
    <div className="search-field place-field">
      <MapPin />
      <label>
        <span>
          {label}
          <input
            ref={input}
            role="combobox"
            aria-expanded={showList}
            aria-controls={id}
            aria-autocomplete="list"
            aria-activedescendant={showList ? id + '-' + active : undefined}
            placeholder="Town, city or suburb"
            autoComplete="off"
            required
            value={value}
            onChange={e => {
              onChange(e.target.value)
              setOpen(true)
              setActive(0)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              setOpen(false)
              // Accept a typed name that matches a place in different case, e.g. "durban".
              if (exact && exact.name !== value) onChange(exact.name)
            }}
            onKeyDown={e => {
              if (!showList) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const step = e.key === 'ArrowDown' ? 1 : -1
                setActive((active + step + matches.length) % matches.length)
              } else if (e.key === 'Enter') {
                e.preventDefault()
                choose(matches[active])
              } else if (e.key === 'Escape') {
                setOpen(false)
              }
            }}
          />
        </span>
      </label>
      {showList && (
        <ul role="listbox" id={id} className="place-suggestions" aria-label="Suggested places">
          {matches.map((place, i) => (
            <li
              key={place.name}
              id={id + '-' + i}
              role="option"
              aria-selected={i === active}
              // mousedown, not click, so the choice lands before the input loses focus.
              onMouseDown={e => {
                e.preventDefault()
                choose(place)
              }}
              onMouseEnter={() => setActive(i)}
            >
              {place.name}
              <small>{place.province}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
