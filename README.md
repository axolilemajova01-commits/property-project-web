# Ntlo web app

The React and TypeScript frontend for the Ntlo accommodation marketplace. Guests sign up or log in to request stays, providers manage requests in the Property workspace, and admins use the Admin workspace. The app remembers the theme you choose. The branded splash appears on the first visit in each browser tab and can be dismissed with **Continue to Ntlo**.

## Run locally

Requires Node.js 22.12 or later. Run the web app together with the API from the repo root, because sign-up and log-in need the API:

```sh
npm ci
npm run dev
```

Open http://localhost:5173. Run `npm run build` to type-check and build the static site, and `npm run preview` to serve that build.

## Try the main flows

Sample accounts use the development password `ntlo-demo-2026` (see the root README).

1. As a **guest**, type a town such as Pretoria or Sandton, pick it from the suggestions, and choose future dates. The requirements page previews which verified properties match before you sign up. Keep Comfort and the default 10 km range, then select **Request a stay**.
2. Log in as `olive@example.test` and open the incoming request in the Property workspace. Decline to see the request move to the next provider, or accept to hold space. An unanswered offer expires after five minutes.
3. Back as the guest, review the accepted property and total, then confirm the booking. If the first offer was accepted, you can also request a same-price alternate before confirming.
4. Log in as `admin@example.test` and open **Matching Monitor** to see the full request history. Confirmed requests appear in **Bookings**.

**Still running in the browser:** stay requests, matching, rooms and calendar blocks are kept in the browser's local storage until the dispatch phase moves them to the API. Each request belongs to the guest who made it, and a provider sees only requests, rooms and figures for the properties they own (from the API, plus any they register). Payments, payouts, disputes and user management aren't live yet, and those admin pages say so. No payment is taken.

## Code layout

- `src/style.css` is organised into numbered sections, built on the tokens in section 1 (colour, type, spacing, radius and control heights). Use the tokens instead of new raw values.
- `src/Auth.tsx` and `src/account.ts` are the sign-up and log-in screens and the account client.
- The dispatch rules come from `@ntlo/shared`, so the web app and the API run the same logic.
- Format code with `npm run format` from the repo root.

## Configuration

Copy `.env.example` to `.env.local` to change these:

- `VITE_GRAPHQL_URL` points the app at another API. It defaults to `/graphql`, which Vite proxies to the local API.
- `VITE_SOCKET_URL` connects the guest client to the API's Socket.IO server. It accepts a string payload on the `notification` event.
- `VITE_ENABLE_PREVIEWS=true` shows the "Preview as" role switcher for demos. It opens the Property and Admin workspaces without logging in, so never enable it in production.

Illustrative accommodation photography from Unsplash is bundled in `public/photos`.
