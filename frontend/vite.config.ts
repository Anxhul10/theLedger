import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The backend has no CORS configuration, so in development the browser talks only to this dev server and it
// forwards API and token requests. Override the targets with THELEDGER_API / THELEDGER_OAUTH / THELEDGER_STORAGE if needed.
const api = process.env.THELEDGER_API ?? 'http://127.0.0.1:8940'
const oauth = process.env.THELEDGER_OAUTH ?? 'http://127.0.0.1:8941'
const storage = process.env.THELEDGER_STORAGE ?? 'http://127.0.0.1:8943'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/v1': { target: api },
      '/actuator': { target: api },
      // The API only accepts tokens whose issuer is http://oauth:8080/theLedger, and the mock server derives
      // the issuer from the Host header, so it must see that host name.
      '/oauth': {
        target: oauth,
        rewrite: (p) => p.replace(/^\/oauth/, ''),
        headers: { host: 'oauth:8080' },
      },
      // Presigned upload links point at the object store, which sends no CORS headers. The app sends uploads to
      // /s3/<same path and query>; forwarding with the store's own host keeps the signature valid.
      '/s3': {
        target: storage,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/s3/, ''),
      },
    },
  },
})
