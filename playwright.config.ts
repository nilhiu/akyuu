import { defineConfig, devices } from '@playwright/test'

const dirHash = [...import.meta.dirname].reduce(
  (acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 800,
  0,
)
const port = Number(process.env.PLAYWRIGHT_PORT) || 4100 + dirHash
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `npm run build && npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
  },
})
