/** 開いている間に、新しいバージョンを確認する間隔 */
export const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
/** アプリに戻ってきたときの確認は、前回の確認からこの時間がたっているときだけ */
export const UPDATE_MIN_GAP_MS = 10 * 60 * 1000;

/**
 * 新しいバージョンの確認を、1時間ごとと、アプリが前面に戻ったときに行う（#107）。
 * iPhone は裏に置いたアプリのタイマーを止めるので、1時間ごとの確認だけでは気づくのが遅れるため。
 * 始めた時点（起動時）はブラウザが確認した直後とみなす。
 * 確認に失敗したとき（圏外など）は、確認しなかったことにして、次に戻ってきたときに確認し直す
 */
export function watchForUpdates(check: () => Promise<unknown>, doc: Pick<Document, 'visibilityState' | 'addEventListener'> = document) {
  let lastChecked = Date.now();

  const run = async () => {
    const previous = lastChecked;
    lastChecked = Date.now();
    try {
      await check();
    } catch {
      lastChecked = previous;
    }
  };

  setInterval(() => void run(), UPDATE_INTERVAL_MS);
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'visible' && Date.now() - lastChecked >= UPDATE_MIN_GAP_MS) void run();
  });
}
