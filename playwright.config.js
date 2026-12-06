const {defineConfig} = require('@playwright/test');

module.exports = defineConfig({
  testDir:'./tests/e2e',
  timeout:30_000,
  fullyParallel:true,
  forbidOnly:!!process.env.CI,
  retries:process.env.CI ? 1 : 0,
  workers:process.env.CI ? 2 : undefined,
  reporter:process.env.CI ? [['line'],['html',{open:'never'}]] : 'line',
  use:{
    baseURL:'http://127.0.0.1:4174',
    browserName:'chromium',
    channel:process.env.KR_BROWSER || process.env.CI ? undefined : 'msedge',
    launchOptions:process.env.KR_BROWSER ? {executablePath:process.env.KR_BROWSER} : {},
    serviceWorkers:process.env.KR_MOCK_HTTP ? 'block' : 'allow',
    locale:'th-TH',
    timezoneId:'Asia/Bangkok',
    screenshot:'only-on-failure',
    trace:'retain-on-failure'
  },
  webServer:process.env.KR_MOCK_HTTP ? undefined : {
    command:'node server.cjs',
    url:'http://127.0.0.1:4174',
    reuseExistingServer:!process.env.CI
  }
});
