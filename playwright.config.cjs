const { defineConfig } = require('@playwright/test');
const { existsSync } = require('node:fs');
const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
module.exports = defineConfig({
  testDir: './tests/ui',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  outputDir: '.test-output/ui',
  reporter: 'list',
  use: {
    baseURL: process.env.TUTOR_TEST_URL || 'http://127.0.0.1:8080',
    headless: true,
    launchOptions: { executablePath: candidates.find(existsSync) },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 8080',
    url: 'http://127.0.0.1:8080',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
