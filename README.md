# Ntlo web app

The React and TypeScript frontend for the Ntlo accommodation marketplace. The backend lives in the separate **ntlo-api** repo. Guests sign up or log in to request stays, providers manage requests in the Property workspace, and admins use the Admin workspace. The branded splash appears on the first visit in each browser tab and can be dismissed with **Continue to Ntlo**.

## Run locally

Requires Node.js 22.12 or later. Sign-up, log-in and stay search need the API, so start **ntlo-api** first (see its README), then:

```sh
npm ci
npm run dev
```

The dev server forwards `/auth`, `/bookings`, `/properties`, `/media`, `/notifications`, `/graphql` and `/socket.io` to the API at http://localhost:4000. If the API runs elsewhere, start with `NTLO_API_URL` set to its address.

Open http://localhost:5173. Run `npm run build` to type-check and build the static site, and `npm run preview` to serve that build.

## Try the main flows

Sample accounts use the development password `ntlo-demo-2026` (see the ntlo-api README).

1. As a **guest**, type a town such as Pretoria or Sandton, pick it from the suggestions, and choose future dates. The requirements page previews which verified properties match before you sign up. Keep Comfort and the default 10 km range, then select **Request a stay**.
2. Log in as `olive@example.test` and open the incoming request in the Property workspace. Decline to see the request move to the next provider, or accept to give the guest a room. The **Availability Calendar** shows who is in each room, and lets you move a guest or close a room. An unanswered offer expires after five minutes.
3. Back as the guest, review the accepted property and total, then confirm the booking within a day, before the rooms are released. The room number appears once you confirm. If the first offer was accepted, you can also request a same-price alternate before confirming.
4. Log in as `admin@example.test` and open **Matching Monitor** to see the full request history. Confirmed requests appear in **Bookings**.

5. To list a new property, sign up as a provider, submit it, and add its room types and room numbers. It takes requests once the admin approves it in the **Verification Queue**.

The app needs the `/bookings` and `/properties` routes in ntlo-api. The web app refreshes booking state every three seconds. Use separate browser profiles or devices for the guest and provider so their sessions stay independent. Properties, rooms, prices and blocked dates are saved in the API. Providers add photos under **My Properties**, and a property needs at least one before an admin can approve it. No payment is taken.

## Code layout

- `src/style.css` is organised into numbered sections, built on the tokens in section 1 (colour, type, spacing, radius and control heights). Use the tokens instead of new raw values.
- `src/Auth.tsx` and `src/account.ts` are the sign-up and log-in screens and the account client.
- `src/shared` holds the password rules, dispatch (matching) rules, searchable places and shared types. ntlo-api has an identical copy, so **make any change in both repos**.
- Format code with `npm run format`.

## Configuration

Copy `.env.example` to `.env.local` to change these:

- `VITE_API_URL` sets the base URL for authentication, bookings and properties. Leave it blank when those routes are available on the web origin.
- `VITE_GRAPHQL_URL` points the app at another API. It defaults to `/graphql`, which Vite proxies to the local API.
- `VITE_SOCKET_URL` connects the guest client to the API's Socket.IO server. It accepts a string payload on the `notification` event.
- `VITE_ENABLE_PREVIEWS=true` shows the "Preview as" role switcher for demos. It opens the Property and Admin workspaces without logging in, so never enable it in production.

Illustrative accommodation photography from Unsplash is bundled in `public/photos`.
