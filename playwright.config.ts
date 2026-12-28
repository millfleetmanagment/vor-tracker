import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 20_000,
  use: {
    baseURL: 'http://localhost:4173/', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    locale: 'en-GB', timezoneId: 'America/New_York', // Deliberately not London: the app must not rely on the phone's zone.
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:4173/', reuseExistingServer: false },
});
