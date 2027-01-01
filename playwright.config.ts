import process from 'node:process'
import { defineConfig, devices } from '@playwright/test'

// Tests run against the production build in dist/ (run `npm run build` first), served both at the
// root (custom domain) and in a subfolder (github.io/explore/).
const targets = [
  { name: 'root', port: 4173, base: '/' },
  { name: 'subfolder', port: 4174, base: '/explore/' },
]

// Some tests need the small packs in e2e/packs/, which must not get into the real build.
const testPacks = ['focus.spec.ts', 'map.spec.ts', 'now.spec.ts', 'pages.spec.ts']
const testBuild = { port: 4175, base: '/explore/', dir: 'node_modules/.tmp/test-packs-build' }

// --bypass-lock: Vite otherwise refuses a second preview server for the same project.
const preview = (port: number, base: string) =>
  `npx vite preview --port ${port} --strictPort --base ${base} --bypass-lock`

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
        // WebGL without a graphics card, for the map.
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  projects: [
    ...targets.map(({ name, port, base }) => ({
      name,
      testIgnore: testPacks,
      use: { baseURL: `http://localhost:${port}${base}` },
    })),
    {
      name: 'test-packs',
      testMatch: testPacks,
      use: { baseURL: `http://localhost:${testBuild.port}${testBuild.base}` },
    },
  ],
  webServer: [
    ...targets.map(({ port, base }) => ({
      command: preview(port, base),
      url: `http://localhost:${port}${base}`,
      reuseExistingServer: false,
    })),
    {
      command: `npx vite build --outDir ${testBuild.dir} && ${preview(testBuild.port, testBuild.base)} --outDir ${testBuild.dir}`,
      env: { EXPLORE_PACKS: './e2e/packs' },
      url: `http://localhost:${testBuild.port}${testBuild.base}`,
      reuseExistingServer: false,
    },
  ],
})
