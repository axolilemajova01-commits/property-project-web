import { type StayRequest } from './model'

export function RequestHistory({ request }: { request: StayRequest }) {
  return (
    <section aria-label="Request history">
      <h3>Request history</h3>
      <ol className="request-history">
        {request.history.map((event, index) => (
          <li key={index}>
            <b>{event.message}</b>
            <small>{new Date(event.at).toLocaleString('en-ZA')}</small>
          </li>
        ))}
      </ol>
    </section>
  )
}
