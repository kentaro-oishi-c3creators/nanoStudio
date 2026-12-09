import { defineConfig, devices } from '@playwright/test';

const deployed = process.env.NANOSTUDIO_TEST_URL;
const site = deployed || 'http://127.0.0.1:4173/nanoStudio/';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  use: {
    baseURL: site,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
      },
    },
    {
      name: 'webkit',
      use: {
        ...devices['Desktop Safari'],
      },
    },
    {
      name: 'software-webgl',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
        launchOptions: { args: ['--enable-webgl', '--enable-unsafe-swiftshader'] },
      },
    },
  ],
  webServer: deployed ? undefined : {
    command: 'npm run preview',
    env: { NEXT_PUBLIC_BASE_PATH: '/nanoStudio', NANOSTUDIO_PREVIEW_PORT: '4173' },
    url: site,
    reuseExistingServer: !process.env.CI,
  },
});
