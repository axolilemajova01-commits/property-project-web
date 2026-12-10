import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    // Lets the web app call the API at /auth, /graphql and /socket.io without CORS during development.
    proxy: {
      '/graphql': 'http://localhost:4000',
      '/auth': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
})
