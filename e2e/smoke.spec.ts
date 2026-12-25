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
  await expect(page.getByText('株式会社マネーフォワードとは関係のない、個人が作った非公式ツールです。')).toBeVisible();
  await expectNoErrorBoundary(page);

  expect(errors, errors.join('\n')).toEqual([]);
});

/**
 * 最初の画面で、スクロールしなくても「サンプルをそのまま取り込む」が見えること（0.18.5）。
 * iPhone の Safari で開いた形（「ホーム画面に追加」の案内あり・タッチ端末）にし、
 * 見える高さは iPhone SE の Safari のツールバーを除いた約 548px にする
 */
test.describe('最初の画面（iPhone SE の Safari）', () => {
  test.use({
    viewport: { width: 375, height: 548 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });

  test('スクロールせずにサンプルのボタンが見える', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByLabel('ホーム画面に追加')).toBeVisible();
    const sample = page.getByRole('button', { name: 'サンプルをそのまま取り込む' });
    await expect(sample).toBeVisible();
    const box = await sample.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(548);
    await expect(page.getByText('株式会社マネーフォワードとは関係のない、個人が作った非公式ツールです。')).toBeAttached();
  });
});

/** キーボードだけで、シート・確認のダイアログ・表の行を使えること（#92・#108） */
test('キーボードでシートと表を操作できる', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'サンプルをそのまま取り込む' }).click();

  // 開いたら見出しにフォーカスが移り、Tab キーではシートの外に出ない
  const result = page.getByRole('dialog', { name: '取り込み結果' });
  await expect(result.getByRole('heading', { name: '取り込み結果' })).toBeFocused({ timeout: 30_000 });
  for (const key of ['Shift+Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    await expect(result.locator(':focus'), key).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(result).toHaveCount(0);

  // 閉じたら、開く前に押したボタンに戻る
  await openTab(page, '設定');
  const license = page.getByRole('button', { name: /ライセンス/ });
  await license.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'ライセンス' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(license).toBeFocused();

  // 推移の月・カテゴリの項目を Enter で開ける
  await openTab(page, '集計');
  await openView(page, 'カテゴリ');
  const item = page.locator('tbody tr td:first-child button').first();
  await item.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /の中項目×月$/ })).toBeVisible();
  await item.focus();
  await page.keyboard.press('Enter');
  await expect(item).toHaveAttribute('aria-pressed', 'true');

  await openView(page, '推移');
  await page.getByRole('button', { name: /の集計を表示$/ }).first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('header').getByRole('button', { name: '月', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
