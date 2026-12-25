import { describe, expect, it } from 'vitest';
import { compareWithPrevYear, formatMonthNums, monthsWithData, transactionsOfYear, transactionsOfYearMonths, yearlyTotals } from './yearly';
import type { ExclusionMap, Transaction } from './types';

let n = 0;
function tx(date: string, amount: number, id = `t${n++}`): Transaction {
  return {
    id, date, ym: date.slice(0, 7), content: '', amount, institution: 'A', large: '食費', middle: '外食', memo: '',
    isTarget: true, isTransfer: false, sourceFile: 'f', row: 2, importedAt: 0,
  };
}

describe('yearlyTotals', () => {
  it('年ごとに集計し、データのある月数を数える（除外分は金額に含めない）', () => {
    const ts = [tx('2024-12-01', -100), tx('2025-01-01', 1000), tx('2025-01-20', -300), tx('2025-03-01', -200), tx('2025-03-02', -999, 'ex')];
    const ex: ExclusionMap = new Map([['ex', ['r']]]);
    expect(yearlyTotals(ts, ex)).toEqual([
      { year: '2025', income: 1000, expense: 500, balance: 500, months: 2 },
      { year: '2024', income: 0, expense: 100, balance: -100, months: 1 },
    ]);
    expect(transactionsOfYear(ts, '2024')).toHaveLength(1);
  });
});

describe('前年同期の抽出', () => {
  it('データのある月だけで前年と比べる', () => {
    const ts = [tx('2025-01-05', -100), tx('2025-02-05', -100), tx('2024-01-05', -50), tx('2024-02-05', -50), tx('2024-12-05', -999)];
    const months = monthsWithData(ts, '2025');
    expect([...months].sort()).toEqual(['01', '02']);
    expect(transactionsOfYearMonths(ts, '2024', months).map((t) => t.amount)).toEqual([-50, -50]);
  });
});

describe('前年との比較（#102）', () => {
  const month = (y: number, m: number) => {
    const p = `${y}-${String(m).padStart(2, '0')}`;
    return [tx(`${p}-25`, 200), tx(`${p}-27`, -100)];
  };
  const range = (y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => month(y, from + i)).flat();

  it('前年が途中からのときは、今年の側も同じ月だけにして比べる', () => {
    const c = compareWithPrevYear([...range(2025, 1, 12), ...range(2024, 10, 12)], new Map(), '2025')!;
    expect(c.months).toEqual(['10', '11', '12']);
    expect(c.cur).toMatchObject({ income: 600, expense: 300, balance: 300 });
    expect(c.prev).toMatchObject({ income: 600, expense: 300, balance: 300 });
    expect(c.curCats.get('食費')).toBe(300);
    expect(c.prevCats.get('食費')).toBe(300);
  });
  it('今年が途中までのときは、前年の同じ月だけと比べる', () => {
    const c = compareWithPrevYear([...range(2025, 1, 2), ...range(2024, 1, 12)], new Map(), '2025')!;
    expect(c.months).toEqual(['01', '02']);
    expect(c.prev.expense).toBe(200);
  });
  it('共通する月がない・前年のデータがないときは比べない', () => {
    expect(compareWithPrevYear([...range(2025, 1, 3), ...range(2024, 10, 12)], new Map(), '2025')).toBeNull();
    expect(compareWithPrevYear(range(2025, 1, 12), new Map(), '2025')).toBeNull();
  });
  it('比べた月の表示', () => {
    expect(formatMonthNums(['10', '11', '12'])).toBe('10〜12月');
    expect(formatMonthNums(['01', '02', '05'])).toBe('1〜2・5月');
    expect(formatMonthNums(['12'])).toBe('12月');
  });
});
