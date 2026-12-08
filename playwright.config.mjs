import {defineConfig, devices} from '@playwright/test';

const origin = 'http://127.0.0.1:4173';
export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  forbidOnly: !!process.env.CI,
  workers: 1,
  reporter: [['list'], ['html', {open:'never'}]],
  use: {
    baseURL: origin,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: process.env.CHROMIUM_EXECUTABLE_PATH
      ? {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH} : {},
  },
  projects: [
    {name:'desktop', use:{...devices['Desktop Chrome'], viewport:{width:1440,height:900}}},
    {name:'mobile', use:{...devices['iPhone 13'], defaultBrowserType:'chromium', viewport:{width:390,height:844}}},
  ],
  webServer: {command:'npm start', url:origin + '/fishing-paradise/', reuseExistingServer:false},
});
