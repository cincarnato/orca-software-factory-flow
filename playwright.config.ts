import { defineConfig } from '@playwright/test';

const port = Number(process.env.SF_E2E_PORT ?? 4417);
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  use: { baseURL, colorScheme: 'dark', viewport: { width: 1440, height: 960 }, trace: 'retain-on-failure' },
  webServer: { command: `SF_PORT=${port} node src/runtime/main.ts --demo`, url: `${baseURL}/health`, reuseExistingServer: false },
});
