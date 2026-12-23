import { useState } from 'react'
import { dateLabel, localDate } from './data'
import { addDays, canCancelBooking } from './shared'
import type { StayRequest } from './features/dispatch/model'

/** Cancels a confirmed booking after asking once more. A property also has to say why. */
export function CancelBooking({
  request,
  by,
  busy,
  onCancel,
}: {
  request: StayRequest
  by: 'guest' | 'property'
  busy: boolean
  onCancel: (reason?: string) => void
}) {
  const [asking, setAsking] = useState(false)
  if (!canCancelBooking(request.start, localDate()))
    return request.end > localDate() ? (
      <p>This booking can’t be cancelled any more. That closed the day before check-in.</p>
    ) : null
  if (!asking)
    return (
      <div className="cancel-booking">
        <button type="button" className="outline" onClick={() => setAsking(true)}>
          Cancel booking
        </button>
        <small>You can cancel until {dateLabel(addDays(request.start, -1))}.</small>
      </div>
    )
  return (
    <form
      className="cancel-booking"
      aria-label="Cancel booking"
      onSubmit={event => {
        event.preventDefault()
        const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
        if (by === 'guest' || reason) onCancel(reason || undefined)
      }}
    >
      <h3>Cancel this booking?</h3>
      <p>
        {by === 'guest'
          ? 'Your room is given back straight away and this can’t be undone. No payment was taken, so there’s nothing to refund.'
          : 'The guest loses their room and will be told straight away. This can’t be undone.'}
      </p>
      {by === 'property' && (
        <label>
          Reason, which the guest will see
          <textarea name="reason" required maxLength={300} rows={3} autoFocus />
        </label>
      )}
      <div className="actions">
        <button className="outline" disabled={busy}>
          {busy ? 'Cancelling…' : 'Yes, cancel booking'}
        </button>
        <button type="button" className="plain" disabled={busy} onClick={() => setAsking(false)}>
          Keep booking
        </button>
      </div>
    </form>
  )
}
