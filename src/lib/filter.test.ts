import { describe, expect, it } from 'vitest';
import { applyFilter, defaultSavedName, EMPTY_FILTER, filterChips, hasSavableConditions, matchesSaved, periodLabel, savedConditions, savedFilterPatch, type TransactionFilter } from './filter';
import type { SavedFilter, Transaction } from './types';

const f = (p: Partial<TransactionFilter>): TransactionFilter => ({ ...EMPTY_FILTER, ...p });

describe('periodLabel', () => {
  it('月全体・年全体・それ以外', () => {
    expect(periodLabel('2026-10-01', '2026-10-31')).toBe('2026年10月');
    expect(periodLabel('2024-02-01', '2024-02-29')).toBe('2024年2月');
    expect(periodLabel('2025-01-01', '2025-12-31')).toBe('2025年');
    expect(periodLabel('2026-10-01', '2026-12-31')).toBe('2026/10/01〜2026/12/31');
    expect(periodLabel('2026-10-01', '2026-10-30')).toBe('2026/10/01〜2026/10/30');
    expect(periodLabel('2026-10-01', '')).toBe('2026/10/01〜');
    expect(periodLabel('', '2026-10-31')).toBe('〜2026/10/31');
  });
});

describe('filterChips', () => {
  it('条件がなければ空（キーワード・pinned はチップにしない）', () => {
    expect(filterChips(f({ keyword: 'スーパー', pinned: { label: 'x', ids: ['1'] } }))).toEqual([]);
  });

  it('集計の内訳から開いたときの4つ', () => {
    const chips = filterChips(f({ dateFrom: '2026-10-01', dateTo: '2026-10-31', large: ['食費'], middle: ['食料品'], flow: 'expense' }));
    expect(chips.map((c) => c.label)).toEqual(['2026年10月', '食費', '食料品', '支出']);
    expect(chips[0].clear).toEqual({ dateFrom: '', dateTo: '' });
    expect(chips[1].clear).toEqual({ large: [] });
    expect(chips[3].clear).toEqual({ flow: 'all' });
  });

  it('複数の値は1つずつ外せる', () => {
    const chips = filterChips(f({ large: ['食費', '住宅'], institutions: ['架空銀行', '架空カード'] }));
    expect(chips.map((c) => c.label)).toEqual(['食費', '住宅', '架空銀行', '架空カード']);
    expect(chips[0].clear).toEqual({ large: ['住宅'] });
    expect(chips[3].clear).toEqual({ institutions: ['架空銀行'] });
  });

  it('収入・金額の範囲', () => {
    expect(filterChips(f({ flow: 'income' }))[0].label).toBe('収入');
    expect(filterChips(f({ amountMin: 1000, amountMax: 5000 }))[0].label).toBe('¥1,000〜¥5,000');
    expect(filterChips(f({ amountMin: 0 }))[0].label).toBe('¥0〜');
    const c = filterChips(f({ amountMax: 30000 }))[0];
    expect(c.label).toBe('〜¥30,000');
    expect(c.clear).toEqual({ amountMin: undefined, amountMax: undefined });
  });
});

function tx(id: string, content: string, institution: string, memo = ''): Transaction {
  return {
    id, date: '2026-10-01', ym: '2026-10', content, amount: -1000, institution, large: '食費', middle: '食料品', memo,
    isTarget: true, isTransfer: false, sourceFile: 'f', row: 2, importedAt: 1,
  };
}

describe('キーワード検索：金融機関名も対象（0.18.0）', () => {
  const list = [tx('1', '架空スーパー', '架空カード'), tx('2', 'カフェ', '架空銀行', '打ち合わせ'), tx('3', 'ドラッグ', 'ﾃｽﾄﾍﾟｲ')];
  const ids = (keyword: string) => applyFilter(list, f({ keyword }), new Map()).map((t) => t.id);
  it('金融機関名だけに含まれる言葉でも見つかる', () => {
    expect(ids('架空カード')).toEqual(['1']);
    expect(ids('架空')).toEqual(['1', '2']);
  });
  it('全角半角をそろえて探し、空白区切りは AND（内容と金融機関の組み合わせ）', () => {
    expect(ids('テストペイ')).toEqual(['3']);
    expect(ids('カフェ 架空銀行')).toEqual(['2']);
    expect(ids('カフェ 架空カード')).toEqual([]);
  });
  it('内容・メモはこれまでどおり', () => {
    expect(ids('打ち合わせ')).toEqual(['2']);
  });
});

describe('保存した絞り込み（0.18.0）', () => {
  const cur = f({ keyword: ' 架空ストア ', dateFrom: '2026-10-01', dateTo: '2026-10-31', large: ['食費'], institutions: ['架空カード'], flow: 'expense', amountMin: 1000, showExcluded: false });
  const saved: SavedFilter = { ...savedConditions(cur), id: 's', name: 'n', createdAt: 1 };

  it('期間・除外も表示・固定費の帯は保存しない。キーワードは前後の空白を除く', () => {
    expect(savedConditions(cur)).toEqual({ keyword: '架空ストア', large: ['食費'], middle: [], institutions: ['架空カード'], flow: 'expense', amountMin: 1000, amountMax: undefined });
  });

  it('当てはめると期間と「除外も表示」は今のまま、固定費の帯は外れる', () => {
    const now = f({ dateFrom: '2025-01-01', dateTo: '2025-12-31', large: ['住宅'], middle: ['家賃'], pinned: { label: 'x', ids: ['1'] }, showExcluded: false });
    const next = { ...now, ...savedFilterPatch(saved) };
    expect(next).toMatchObject({ dateFrom: '2025-01-01', dateTo: '2025-12-31', showExcluded: false, keyword: '架空ストア', large: ['食費'], middle: [], flow: 'expense', amountMin: 1000 });
    expect(next.pinned).toBeUndefined();
    expect(matchesSaved(next, saved)).toBe(true);
  });

  it('同じ条件かどうか：並び順と期間は問わない。1つでも違えば別', () => {
    expect(matchesSaved(f({ ...cur, dateFrom: '', dateTo: '' }), saved)).toBe(true);
    expect(matchesSaved(f({ ...cur, large: ['食費', '日用品'] }), saved)).toBe(false);
    expect(matchesSaved(f({ ...cur, amountMin: undefined }), saved)).toBe(false);
    expect(matchesSaved(f({ ...cur, pinned: { label: 'x', ids: [] } }), saved)).toBe(false);
    const two = { ...saved, large: ['日用品', '食費'] };
    expect(matchesSaved(f({ ...cur, large: ['食費', '日用品'] }), two)).toBe(true);
  });

  it('保存できるのはキーワードか期間以外の条件があるとき', () => {
    expect(hasSavableConditions(EMPTY_FILTER)).toBe(false);
    expect(hasSavableConditions(f({ dateFrom: '2026-10-01', keyword: '  ' }))).toBe(false);
    expect(hasSavableConditions(f({ keyword: 'a' }))).toBe(true);
    expect(hasSavableConditions(f({ flow: 'income' }))).toBe(true);
    expect(hasSavableConditions(f({ amountMax: 0 }))).toBe(true);
  });

  it('名前の初期値は条件を「・」でつなぐ（期間は入れない）。長ければ省略する', () => {
    expect(defaultSavedName(cur)).toBe('「架空ストア」・食費・架空カード・支出・¥1,000〜');
    expect(defaultSavedName(f({ large: ['あ'.repeat(40)] }))).toBe(`${'あ'.repeat(29)}…`);
  });
});
