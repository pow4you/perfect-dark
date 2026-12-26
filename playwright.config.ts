import { defineConfig } from '@playwright/test';

const viewport = { width: 1280, height: 800 };
const launchOptions = { args: ['--force-color-profile=srgb'] };

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  reporter: 'list',
  projects: [
    // The default headless shell has no graphics card. Speed there says nothing.
    { name: 'chromium', testIgnore: '**/speed/**', use: { browserName: 'chromium', viewport, launchOptions } },
    // The full build, which composites on the graphics card.
    { name: 'chromium-gpu', use: { browserName: 'chromium', channel: 'chromium', viewport, launchOptions } },
    { name: 'webkit', use: { browserName: 'webkit', viewport } },
    { name: 'firefox', use: { browserName: 'firefox', viewport } },
  ],
});
