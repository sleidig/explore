import process from 'node:process'
import { defineConfig, devices } from '@playwright/test'

// Tests run against the production build in dist/ (run `npm run build` first), served both at the
// root (custom domain) and in a subfolder (github.io/explore/).
const targets = [
  { name: 'root', port: 4173, base: '/' },
  { name: 'subfolder', port: 4174, base: '/explore/' },
]

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Pixel 7'],
    trace: 'retain-on-failure',
    launchOptions: {
      args: [
        // Tests must not depend on the internet, or send anything there.
        '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost',
        // Finding each other by local host names needs multicast, which servers often lack.
        '--disable-features=WebRtcHideLocalIpsWithMdns',
        '--allow-loopback-in-peer-connection',
      ],
    },
  },
  projects: targets.map(({ name, port, base }) => ({
    name,
    use: { baseURL: `http://localhost:${port}${base}` },
  })),
  // --bypass-lock: Vite otherwise refuses a second preview server for the same project.
  webServer: targets.map(({ port, base }) => ({
    command: `npx vite preview --port ${port} --strictPort --base ${base} --bypass-lock`,
    url: `http://localhost:${port}${base}`,
    reuseExistingServer: false,
  })),
})
