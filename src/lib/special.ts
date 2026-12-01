import { shiftYm } from './date';
import { recurringKey } from './recurring';
import type { ExclusionMap, SpecialFlag, Transaction } from './types';

/**
 * 特別費（0.12.0。ユーザーと相談して決定）。
 * 年払い・車検・税金・家電の買い替えなど、毎月は出ない支出に明細ごとに印を付ける。
 * - 印は明細の ID にひも付けて `specialFlags` テーブル（DB version 4）とバックアップ（形式 4）に保存する
 * - 除外とは違い、支出の合計には含めたまま別枠でも集計する。除外と両方付いた明細は除外を優先する（特別費としても数えない）
 * - 候補は出すが、自動では特別費にしない。「しない」を選んだ明細は候補に出さない
 */

/** 候補にする金額の基準（初期値。設定で変えられる） */
export const DEFAULT_SPECIAL_THRESHOLD = 30_000;
/** 月あたり積立目安に使う年数（初期値。設定で変えられる） */
export const DEFAULT_RESERVE_YEARS = 3;
export const RESERVE_YEAR_OPTIONS = [1, 2, 3, 4, 5] as const;

/** 候補にする大項目 */
export const SPECIAL_LARGE = '特別な支出';
/** 候補にする中項目（部分一致） */
export const SPECIAL_MIDDLE_WORDS = ['保険', '税', '車検'];
/**
 * 1年（暦年）のうちこの月数以上に出ている内容は、毎月の支払いとして候補にしない
 * （家賃・ローン・毎月の保険料などが、金額や中項目の条件で大量に候補に出ないように）
 */
export const MONTHLY_MONTHS = 5;
/**
 * 毎月の支払いでも、その内容のいつもの金額（中央値）のこの倍数以上の明細は候補に出す（0.12.1。ユーザーが選択）。
 * 毎月の学費に入学金が入った月などを見つけるため
 */
export const UNUSUAL_RATIO = 2;
/**
 * 項目（特別な支出・保険・税・車検）と年1回の条件で候補にする最低の金額（0.12.4。ユーザーが選択）。
 * 利息にかかる税（数円）や、毎年の旅行先の電車賃・店（数百円〜数千円）が大量に出るのを防ぐ
 */
export const MIN_SPECIAL_AMOUNT = 5_000;

export interface SpecialSettings {
  threshold: number;
  years: number;
}

export const DEFAULT_SPECIAL_SETTINGS: SpecialSettings = { threshold: DEFAULT_SPECIAL_THRESHOLD, years: DEFAULT_RESERVE_YEARS };

/** 保存されていた設定の値を確かめる（おかしな値なら初期値） */
export function readSpecialSettings(meta: { specialThreshold?: number; specialYears?: number }): SpecialSettings {
  const t = meta.specialThreshold;
  const y = meta.specialYears;
  return {
    threshold: typeof t === 'number' && Number.isFinite(t) && t >= 0 ? Math.floor(t) : DEFAULT_SPECIAL_THRESHOLD,
    years: typeof y === 'number' && Number.isInteger(y) && y >= 1 && y <= 10 ? y : DEFAULT_RESERVE_YEARS,
  };
}

/** 印の一覧から、特別費にした明細の ID と「しない」にした明細の ID を作る */
export function splitFlags(flags: SpecialFlag[]): { special: Set<string>; notSpecial: Set<string> } {
  const special = new Set<string>();
  const notSpecial = new Set<string>();
  for (const f of flags) (f.special ? special : notSpecial).add(f.id);
  return { special, notSpecial };
}

/** 集計で特別費として数える明細の ID（除外された明細は除外を優先して数えない） */
export function activeSpecialIds(special: Set<string>, excluded: ExclusionMap): Set<string> {
  const out = new Set<string>();
  for (const id of special) if (!excluded.has(id)) out.add(id);
  return out;
}

/** 推移などで「特別費を除く」ときに使う、除外と特別費を合わせた Map（特別費の値は ['special']） */
export function excludeSpecial(excluded: ExclusionMap, special: Set<string>): ExclusionMap {
  if (special.size === 0) return excluded;
  const out: ExclusionMap = new Map(excluded);
  for (const id of special) if (!out.has(id)) out.set(id, ['special']);
  return out;
}

/** 支出として数える明細か（振替・計算対象外・除外を外す） */
function isCountedExpense(t: Transaction, excluded: ExclusionMap): boolean {
  return t.amount < 0 && !t.isTransfer && t.isTarget && !excluded.has(t.id);
}

/** 「同じ内容」のキー（全角半角・空白・記号・数字の違いを無視。固定費と同じ）。数字や記号だけの内容は、内容そのもの */
export function sameContentKey(content: string): string {
  return recurringKey(content) || `=${content.trim()}`;
}

/** 同じ内容の支出の明細（その明細を含む。振替は含めない） */
export function sameContentIds(transactions: Transaction[], t: Transaction): string[] {
  const key = sameContentKey(t.content);
  const out: string[] = [];
  for (const x of transactions) if (x.id === t.id || (x.amount < 0 && !x.isTransfer && sameContentKey(x.content) === key)) out.push(x.id);
  return out;
}

export type SpecialReason = 'amount' | 'category' | 'yearly';

export interface SpecialCandidate {
  t: Transaction;
  reasons: SpecialReason[];
}

/** 候補になる項目か：大項目が「特別な支出」、または中項目が保険・税金・車検など */
export function isSpecialCategory(t: Transaction): boolean {
  return t.large === SPECIAL_LARGE || SPECIAL_MIDDLE_WORDS.some((w) => t.middle.includes(w));
}

/**
 * 特別費の候補（新しい順）。
 * 次のどれかに当てはまる支出：金額が基準以上／項目（特別な支出・保険・税・車検）／同じ内容がデータ全体で年1回程度。
 * 項目と年1回は、金額が MIN_SPECIAL_AMOUNT 以上のときだけ。
 * 振替・計算対象外・除外した明細、すでに特別費にした・「しない」にした明細は出さない。
 * 同じ内容が1年のうち5か月以上に出ているもの（毎月の支払い）も出さない。ただし、いつもの金額の2倍以上の明細は出す
 */
export function findSpecialCandidates(
  transactions: Transaction[],
  excluded: ExclusionMap,
  special: Set<string>,
  notSpecial: Set<string>,
  threshold: number,
): SpecialCandidate[] {
  // 内容ごとに、出た年月を集める
  const byKey = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (!isCountedExpense(t, excluded)) continue;
    const key = sameContentKey(t.content);
    const list = byKey.get(key);
    if (list) list.push(t);
    else byKey.set(key, [t]);
  }
  const monthsInYear = new Map<string, number>(); // 'キー|年' → その年に出た月の数
  const yearlyKeys = new Set<string>();
  const medians = new Map<string, number>(); // キー → いつもの金額（支出の絶対値の中央値）
  for (const [key, list] of byKey) {
    medians.set(key, median(list.map((t) => -t.amount)));
    const yms = [...new Set(list.map((t) => t.ym))].sort();
    for (const ym of yms) {
      const k = `${key}|${ym.slice(0, 4)}`;
      monthsInYear.set(k, (monthsInYear.get(k) ?? 0) + 1);
    }
    if (isYearly(list)) yearlyKeys.add(key);
  }

  const out: SpecialCandidate[] = [];
  for (const t of transactions) {
    if (!isCountedExpense(t, excluded) || special.has(t.id) || notSpecial.has(t.id)) continue;
    const key = sameContentKey(t.content);
    const monthly = (monthsInYear.get(`${key}|${t.date.slice(0, 4)}`) ?? 0) >= MONTHLY_MONTHS;
    if (monthly && -t.amount < (medians.get(key) ?? 0) * UNUSUAL_RATIO) continue;
    const reasons: SpecialReason[] = [];
    if (-t.amount >= threshold) reasons.push('amount');
    const large = -t.amount >= MIN_SPECIAL_AMOUNT;
    if (large && isSpecialCategory(t)) reasons.push('category');
    if (large && yearlyKeys.has(key)) reasons.push('yearly');
    if (reasons.length) out.push({ t, reasons });
  }
  return out.sort((a, b) => (a.t.date === b.t.date ? b.t.row - a.t.row : a.t.date < b.t.date ? 1 : -1));
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** 年1回程度：2回以上出ていて、どの年も1回だけ、前の回から10か月以上あいている */
function isYearly(list: Transaction[]): boolean {
  if (list.length < 2) return false;
  const yms = list.map((t) => t.ym).sort();
  const years = new Set(yms.map((ym) => ym.slice(0, 4)));
  if (years.size !== yms.length) return false;
  for (let i = 1; i < yms.length; i++) if (monthsBetween(yms[i - 1], yms[i]) < 10) return false;
  return true;
}

function monthsBetween(a: string, b: string): number {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
}

/** 特別費として数える明細（新しい順。除外したものは除く） */
export function specialTransactions(transactions: Transaction[], special: Set<string>, excluded: ExclusionMap): Transaction[] {
  if (special.size === 0) return [];
  return transactions.filter((t) => special.has(t.id) && !excluded.has(t.id) && t.amount < 0);
}

export interface SpecialYear {
  year: string;
  total: number;
  items: Transaction[];
}

/** 年ごとの特別費（新しい年が先。明細は新しい順） */
export function specialByYear(list: Transaction[]): SpecialYear[] {
  const map = new Map<string, SpecialYear>();
  for (const t of list) {
    const year = t.date.slice(0, 4);
    const y = map.get(year) ?? { year, total: 0, items: [] };
    y.total += -t.amount;
    y.items.push(t);
    map.set(year, y);
  }
  for (const y of map.values()) y.items.sort((a, b) => (a.date === b.date ? b.row - a.row : a.date < b.date ? 1 : -1));
  return [...map.values()].sort((a, b) => (a.year < b.year ? 1 : -1));
}

export interface CalendarEntry {
  key: string;
  /** 直近の年の内容 */
  label: string;
  /** 出た年（古い順） */
  years: string[];
  /** 直近の年の、その月の金額（正の数） */
  latestAmount: number;
  ids: string[];
}

/** 1〜12月の各月に、過去の年に出た特別費を並べる。同じ内容は1つにまとめる（月の中は金額の大きい順） */
export function specialCalendar(list: Transaction[]): CalendarEntry[][] {
  const months: Map<string, { entry: CalendarEntry; byYear: Map<string, number>; latestDate: string }>[] = Array.from({ length: 12 }, () => new Map());
  for (const t of list) {
    const m = Number(t.date.slice(5, 7)) - 1;
    const key = sameContentKey(t.content);
    const year = t.date.slice(0, 4);
    let g = months[m].get(key);
    if (!g) {
      g = { entry: { key, label: t.content, years: [], latestAmount: 0, ids: [] }, byYear: new Map(), latestDate: '' };
      months[m].set(key, g);
    }
    g.byYear.set(year, (g.byYear.get(year) ?? 0) + -t.amount);
    g.entry.ids.push(t.id);
    if (t.date > g.latestDate) {
      g.latestDate = t.date;
      g.entry.label = t.content;
    }
  }
  return months.map((m) =>
    [...m.values()]
      .map(({ entry, byYear }) => {
        const years = [...byYear.keys()].sort();
        return { ...entry, years, latestAmount: byYear.get(years[years.length - 1]) ?? 0 };
      })
      .sort((a, b) => b.latestAmount - a.latestAmount || a.label.localeCompare(b.label, 'ja')),
  );
}

/** 出た年の表示：「2025年」「2023〜2026年 毎年」「2023・2025・2026年」 */
export function formatYears(years: string[]): string {
  if (years.length === 0) return '';
  if (years.length === 1) return `${years[0]}年`;
  const consecutive = years.every((y, i) => i === 0 || Number(y) === Number(years[i - 1]) + 1);
  return consecutive ? `${years[0]}〜${years[years.length - 1]}年 毎年` : `${years.join('・')}年`;
}

export interface Reserve {
  /** 対象の期間（両端を含む） */
  fromYm: string;
  toYm: string;
  months: number;
  /** 期間の特別費の合計 */
  total: number;
  /** 年平均（合計 ÷ 月数 × 12） */
  yearlyAverage: number;
  /** 月あたり積立目安（年平均 ÷ 12） */
  monthly: number;
}

/**
 * 月あたり積立目安：直近 years 年（データの最新の月までの years×12 か月）の特別費の年平均 ÷ 12。
 * データがそれより短いときは、データのある月数で割る
 */
export function monthlyReserve(list: Transaction[], years: number, oldestYm: string, latestYm: string): Reserve | null {
  if (!latestYm) return null;
  let fromYm = shiftYm(latestYm, -(years * 12 - 1));
  if (oldestYm && fromYm < oldestYm) fromYm = oldestYm;
  const months = monthsBetween(fromYm, latestYm) + 1;
  let total = 0;
  for (const t of list) if (t.ym >= fromYm && t.ym <= latestYm) total += -t.amount;
  const monthly = months > 0 ? total / months : 0;
  return { fromYm, toYm: latestYm, months, total, yearlyAverage: monthly * 12, monthly };
}

/**
 * 特別費の合計（0.12.2）。active は `activeSpecialIds` の結果（除外された明細は入っていない）。
 * 支出の合計に含まれている特別費の分を「うち特別費」として見せるために使う
 */
export function specialSum(list: Iterable<Transaction>, active: Set<string>): number {
  if (active.size === 0) return 0;
  let s = 0;
  for (const t of list) if (t.amount < 0 && active.has(t.id)) s += -t.amount;
  return s;
}

/** 月ごとの特別費（months と同じ並び） */
export function specialByMonth(transactions: Iterable<Transaction>, active: Set<string>, months: string[]): number[] {
  const out = months.map(() => 0);
  if (active.size === 0) return out;
  const idx = new Map(months.map((m, i) => [m, i]));
  for (const t of transactions) {
    const i = idx.get(t.ym);
    if (i !== undefined && t.amount < 0 && active.has(t.id)) out[i] += -t.amount;
  }
  return out;
}
