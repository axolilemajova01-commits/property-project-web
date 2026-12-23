import { defineConfig } from 'vite'

// Where the ntlo-api repo is running in development.
const api = process.env.NTLO_API_URL ?? 'http://localhost:4000'

export default defineConfig({
  server: {
    // Lets the web app call the API at the paths below without CORS during development.
    proxy: {
      '/graphql': api,
      '/auth': api,
      '/bookings': api,
      '/properties': api,
      '/media': api,
      '/notifications': api,
      '/socket.io': { target: api, ws: true },
    },
  },
})
