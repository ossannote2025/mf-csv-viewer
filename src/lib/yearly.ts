import { expenseByCategory, totals, type Totals } from './aggregate';
import type { ExclusionMap, Transaction } from './types';

export interface YearTotal {
  year: string;
  income: number;
  expense: number;
  balance: number;
  /** データのある月数（年の途中から／途中までのデータを見分けるため） */
  months: number;
}

/** 年ごとの収入・支出・収支（新しい年が先）。除外分は含めない */
export function yearlyTotals(transactions: Iterable<Transaction>, excluded: ExclusionMap): YearTotal[] {
  const map = new Map<string, YearTotal & { ymSet: Set<string> }>();
  for (const t of transactions) {
    const year = t.date.slice(0, 4);
    let y = map.get(year);
    if (!y) {
      y = { year, income: 0, expense: 0, balance: 0, months: 0, ymSet: new Set() };
      map.set(year, y);
    }
    y.ymSet.add(t.ym);
    if (excluded.has(t.id)) continue;
    if (t.amount > 0) y.income += t.amount;
    else y.expense += -t.amount;
  }
  return [...map.values()]
    .map(({ ymSet, ...y }) => ({ ...y, balance: y.income - y.expense, months: ymSet.size }))
    .sort((a, b) => (a.year < b.year ? 1 : -1));
}

/** 指定した年の明細 */
export function transactionsOfYear(transactions: Transaction[], year: string): Transaction[] {
  return transactions.filter((t) => t.date.startsWith(year));
}

/** 指定した年の、指定した月（'01'〜'12'）だけの明細。前年同期比の計算に使う */
export function transactionsOfYearMonths(transactions: Transaction[], year: string, monthNums: Set<string>): Transaction[] {
  return transactions.filter((t) => t.date.startsWith(year) && monthNums.has(t.ym.slice(5)));
}

/** その年にデータのある月（'01'〜'12'） */
export function monthsWithData(transactions: Transaction[], year: string): Set<string> {
  const s = new Set<string>();
  for (const t of transactions) if (t.date.startsWith(year)) s.add(t.ym.slice(5));
  return s;
}

export interface YearComparison {
  /** 比べた月（'01'〜'12'。両方の年にデータがある月。古い順） */
  months: string[];
  /** その月だけの、今年・前年の合計 */
  cur: Totals;
  prev: Totals;
  /** その月だけの、大項目ごとの支出 */
  curCats: Map<string, number>;
  prevCats: Map<string, number>;
}

/**
 * 前年との比較（0.18.6。#102）。どちらの年にもデータがある月だけで比べる。
 * 今年の途中までのデータだけでなく、前年が途中から始まるデータでも、違う月数どうしを比べないため。
 * 共通する月がなければ null（0円と比べない）
 */
export function compareWithPrevYear(transactions: Transaction[], excluded: ExclusionMap, year: string): YearComparison | null {
  const prevYear = String(Number(year) - 1);
  const prevMonths = monthsWithData(transactions, prevYear);
  const common = new Set([...monthsWithData(transactions, year)].filter((m) => prevMonths.has(m)));
  if (common.size === 0) return null;
  const curList = transactionsOfYearMonths(transactions, year, common);
  const prevList = transactionsOfYearMonths(transactions, prevYear, common);
  const cats = (list: Transaction[]) => new Map(expenseByCategory(list, excluded).map((c) => [c.name, c.amount]));
  return { months: [...common].sort(), cur: totals(curList, excluded), prev: totals(prevList, excluded), curCats: cats(curList), prevCats: cats(prevList) };
}

/** 月の並びの表示：['10','11','12'] → '10〜12月'、['01','02','05'] → '1〜2・5月' */
export function formatMonthNums(months: string[]): string {
  const runs: [number, number][] = [];
  for (const m of months.map(Number)) {
    const last = runs[runs.length - 1];
    if (last && m === last[1] + 1) last[1] = m;
    else runs.push([m, m]);
  }
  return `${runs.map(([a, b]) => (a === b ? `${a}` : `${a}〜${b}`)).join('・')}月`;
}
