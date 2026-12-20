import { expect, test, type Page } from '@playwright/test';

/**
 * 画面がまるごと壊れていないかの確認（#90）。
 * サンプルを取り込み、全タブ・全画面を開いて、コンソールのエラーとページのエラーが 0 件かを見る。
 */

/** 下のタブ（メインメニュー）を開き、ヘッダーの見出しが変わるのを待つ */
async function openTab(page: Page, label: string) {
  await page.getByRole('navigation', { name: 'メインメニュー' }).getByRole('button', { name: label }).click();
  await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
}

/** ヘッダーの切り替え（月・年… / 固定費・特別費…）を押す。「二重計上」は候補の印の説明が名前に続くことがあるので、先頭で比べる */
async function openView(page: Page, label: string) {
  const button = page.locator('header').getByRole('button', { name: new RegExp(`^${label}( |$)`) });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

/** エラーの受け止め（ErrorBoundary）の表示が出ていないこと */
async function expectNoErrorBoundary(page: Page) {
  await expect(page.getByText('表示できませんでした')).toHaveCount(0);
}

test('サンプルを取り込み、全タブを開いてもエラーが出ない', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.goto('./');

  // 最初の画面（データがないので下のタブは出ない）
  await expect(page.getByRole('heading', { level: 1, name: 'CSV取り込み' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'メインメニュー' })).toHaveCount(0);

  // サンプルを取り込む
  const sample = page.getByRole('button', { name: 'サンプルをそのまま取り込む' });
  await expect(sample).toBeEnabled({ timeout: 15_000 });
  await sample.click();
  await expect(page.getByRole('navigation', { name: 'メインメニュー' })).toBeVisible({ timeout: 30_000 });

  // 取り込み結果のシートを閉じる
  const result = page.getByRole('dialog', { name: '取り込み結果' });
  await expect(result).toBeVisible();
  await result.getByRole('button', { name: '閉じる' }).click();
  await expect(result).toHaveCount(0);

  // 明細
  await openTab(page, '明細');
  await expectNoErrorBoundary(page);

  // 集計（月・年・推移・カテゴリ）。月・推移・カテゴリはグラフ（遅延読み込み）まで待つ
  await openTab(page, '集計');
  for (const view of ['月', '年', '推移', 'カテゴリ']) {
    await openView(page, view);
    if (view !== '年') await expect(page.locator('.recharts-surface').first()).toBeVisible({ timeout: 15_000 });
    await expectNoErrorBoundary(page);
  }

  // 見直し（固定費・特別費・二重計上）
  await openTab(page, '見直し');
  for (const view of ['固定費', '特別費', '二重計上']) {
    await openView(page, view);
    await expectNoErrorBoundary(page);
  }

  // 設定
  await openTab(page, '設定');
  await expect(page.getByText(/バージョン \d+\.\d+\.\d+/)).toBeVisible();
  await expectNoErrorBoundary(page);

  expect(errors, errors.join('\n')).toEqual([]);
});
