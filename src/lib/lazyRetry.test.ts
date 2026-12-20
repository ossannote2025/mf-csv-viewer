import { describe, expect, it } from 'vitest';
import { retryImport } from './lazyRetry';

const noWait = () => Promise.resolve();

describe('retryImport', () => {
  it('成功すればそのまま返す', async () => {
    let calls = 0;
    await expect(retryImport(async () => ++calls, 1, 0, noWait)).resolves.toBe(1);
    expect(calls).toBe(1);
  });

  it('1回目に失敗しても、読み直して成功すれば返す', async () => {
    let calls = 0;
    const loader = async () => {
      calls++;
      if (calls === 1) throw new Error('Failed to fetch dynamically imported module');
      return 'ok';
    };
    await expect(retryImport(loader, 1, 0, noWait)).resolves.toBe('ok');
    expect(calls).toBe(2);
  });

  it('読み直しは1回だけで、それでも失敗したらエラーを投げる', async () => {
    let calls = 0;
    const waits: number[] = [];
    const loader = async () => {
      calls++;
      throw new Error(`失敗${calls}`);
    };
    await expect(retryImport(loader, 1, 800, async (ms) => void waits.push(ms))).rejects.toThrow('失敗2');
    expect(calls).toBe(2);
    expect(waits).toEqual([800]);
  });
});
