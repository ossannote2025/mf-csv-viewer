import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, filterChips, periodLabel, type TransactionFilter } from './filter';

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
