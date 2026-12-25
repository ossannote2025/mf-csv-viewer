import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UPDATE_INTERVAL_MS, UPDATE_MIN_GAP_MS, watchForUpdates } from './updateCheck';

/** 画面の表示・非表示を切り替えられる、document の代わり */
function fakeDocument() {
  let listener = () => {};
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (_type: string, fn: () => void) => {
      listener = fn;
    },
  };
  const change = (state: DocumentVisibilityState) => {
    doc.visibilityState = state;
    listener();
  };
  return { doc: doc as unknown as Document, hide: () => change('hidden'), show: () => change('visible') };
}

describe('watchForUpdates', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('前回の確認から10分以上たって戻ってきたら確認する', () => {
    const check = vi.fn(async () => {});
    const { doc, hide, show } = fakeDocument();
    watchForUpdates(check, doc);

    vi.setSystemTime(Date.now() + UPDATE_MIN_GAP_MS);
    hide();
    expect(check).not.toHaveBeenCalled();
    show();
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('10分たっていなければ確認しない（起動の直後・続けて戻ってきたとき）', () => {
    const check = vi.fn(async () => {});
    const { doc, show } = fakeDocument();
    watchForUpdates(check, doc);

    vi.setSystemTime(Date.now() + UPDATE_MIN_GAP_MS - 1);
    show();
    expect(check).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 1);
    show();
    show();
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('確認に失敗したら、次に戻ってきたときに確認し直す', async () => {
    const check = vi.fn(async () => {});
    check.mockRejectedValueOnce(new Error('offline'));
    const { doc, show } = fakeDocument();
    watchForUpdates(check, doc);

    vi.setSystemTime(Date.now() + UPDATE_MIN_GAP_MS);
    show();
    await vi.advanceTimersByTimeAsync(0);
    show();
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('開いたままなら1時間ごとに確認する', async () => {
    const check = vi.fn(async () => {});
    watchForUpdates(check, fakeDocument().doc);
    await vi.advanceTimersByTimeAsync(UPDATE_INTERVAL_MS * 2);
    expect(check).toHaveBeenCalledTimes(2);
  });
});
