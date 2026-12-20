import { defineConfig, devices } from '@playwright/test';

/**
 * 画面の自動テスト（npm run test:e2e。#90）。
 * - ビルド済みの版（npm run build の dist）を vite preview で開く。先にビルドしておくこと
 * - iPhone SE 相当の幅 375px・Chromium で動かす
 * - データはアプリに入っている架空のサンプルだけを使う
 * - CI では npx playwright install --with-deps chromium で Chromium を入れる。
 *   別の Chromium を使うときは、環境変数 PLAYWRIGHT_CHROMIUM_EXECUTABLE にそのパスを書く
 */
const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/mf-csv-viewer/`,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'iphone-se-width',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 375, height: 667 },
        launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
          ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
          : {},
      },
    },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/mf-csv-viewer/`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
