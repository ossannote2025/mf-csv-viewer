import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/schema';
import { SaveError } from '../lib/saveError';
import { useAppStore } from './useAppStore';

const csv = (id: string) =>
  new File([`計算対象,日付,内容,金額（円）,保有金融機関,大項目,中項目,メモ,振替,ID\n1,2025/08/01,架空書店,-1200,テスト銀行,教養・教育,書籍,,0,${id}\n`], `${id}.csv`);
const lost = () => Promise.reject(new Error('Connection lost')) as never;

describe('保存に失敗したとき（#103）', () => {
  beforeEach(async () => {
    await useAppStore.getState().deleteAll();
    useAppStore.setState({ importSummary: null, importProgress: null, saveError: null });
    await useAppStore.getState().importFiles([csv('a')]);
  });
  afterEach(() => vi.restoreAllMocks());

  it('取り込み：保存だけ失敗したら、進捗を閉じて結果に出す', async () => {
    vi.spyOn(db.transactions, 'bulkPut').mockImplementation(lost);
    await useAppStore.getState().importFiles([csv('b')]);
    const s = useAppStore.getState();
    expect(s.importProgress).toBeNull();
    expect(s.importSummary?.failed[0].error).toContain('Connection lost');
    expect(s.transactions.map((t) => t.id)).toEqual(['a']);
  });

  it('取り込み：保存のあとの読み直しも失敗しても、進捗を閉じて結果に出す', async () => {
    vi.spyOn(db.transactions, 'bulkPut').mockImplementation(lost);
    vi.spyOn(db.transactions, 'toArray').mockImplementation(lost);
    await useAppStore.getState().importFiles([csv('b')]);
    const s = useAppStore.getState();
    expect(s.importProgress).toBeNull();
    expect(s.importSummary?.failed).toHaveLength(1);
    expect(s.transactions.map((t) => t.id)).toEqual(['a']);
  });

  it('ほかの操作：SaveError を投げ、画面のデータは変えない', async () => {
    vi.spyOn(db.specialFlags, 'bulkPut').mockImplementation(lost);
    vi.spyOn(db.transactions, 'bulkDelete').mockImplementation(lost);
    await expect(useAppStore.getState().setSpecial(['a'], true)).rejects.toBeInstanceOf(SaveError);
    await expect(useAppStore.getState().deleteTransactions(['a'])).rejects.toBeInstanceOf(SaveError);
    expect(useAppStore.getState().special.size).toBe(0);
    expect(useAppStore.getState().transactions).toHaveLength(1);
  });
});
