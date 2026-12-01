# Ntlo web frontend

A React and TypeScript prototype for the Ntlo accommodation marketplace. Use the **Preview as** selector to open the Guest, Property or Admin workspace. The preview opens in dark mode and remembers the theme you choose. The branded splash appears on the first visit in each browser tab and can be dismissed immediately with **Continue to Ntlo**.

## Run locally

Requires Node.js 22.12 or later on a supported release line.

```sh
npm ci   # run from the repo root
npm run dev:web
```

Open the localhost URL printed by Vite. Run `npm run build` to type-check TypeScript and build the static site. Run `npm run preview` to serve that build locally.

## Try the main flows

1. As **Guest**, select Pretoria and future dates. Keep Comfort and the default 10 km range, then select **Request a stay**. Copy the request reference if you want to use it in search.
2. Switch to **Property** and open the incoming request. Respond as the assigned provider. Decline to see the same request move to the next provider, or accept to hold space. An unanswered offer expires after five minutes.
3. Switch back to **Guest**, review the accepted property and total, then confirm the demo booking. If you accept the first offer, you can also request the same-price alternate before checkout.
4. Switch to **Admin** and open **Matching Monitor**. Search for the reference to see the complete request history. Confirmed requests appear in **Bookings**.

The three workspaces share one browser-local record and the same request reference. Matching considers verification, date overlap with accepted and confirmed requests, calendar blocks and room requirements. It uses sample property capacity and rates. Other dashboard records and financial examples are fixtures. Use fictional names. All actions are simulated.

## Integration points

Local fixtures work with an empty environment configuration. The shared dispatch state is in `src/features/dispatch/model.ts`. A production implementation would move provider offers, deadlines, inventory holds and confirmation to a backend. To connect a compatible service later, copy `.env.example` to `.env.local` and configure the endpoints.

- `VITE_GRAPHQL_URL` enables the guest stay query in `src/services.ts`. Its provisional response includes the stay's city, category, distance, rate and room capacity.
- `VITE_SOCKET_URL` connects the guest client to a Socket.IO server using WebSocket transport. The preview accepts a string payload on the `notification` event. Socket.IO requires a compatible Socket.IO server.
- `VITE_ENABLE_PREVIEWS=false` hides the development role switcher and its Property and Admin routes. A production implementation requires server-side authentication and authorisation.

Illustrative accommodation photography from Unsplash is bundled in `public/photos`.
