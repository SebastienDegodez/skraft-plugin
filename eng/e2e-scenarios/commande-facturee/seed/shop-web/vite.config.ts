import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/orders': 'http://127.0.0.1:4101', '/invoices': 'http://127.0.0.1:4102' } },
})
