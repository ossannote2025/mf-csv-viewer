import { formatYen, normalizeForSearch } from './format';
import type { ExclusionMap, SavedFilter, Transaction } from './types';

export interface TransactionFilter {
  keyword: string;
  dateFrom: string;
  dateTo: string;
  large: string[];
  middle: string[];
  institutions: string[];
  flow: 'all' | 'income' | 'expense';
  amountMin?: number;
  amountMax?: number;
  showExcluded: boolean;
  /**
   * 決まった明細だけを出す（固定費の行から開いたとき。0.9.3）。名前の変わった明細・金額で分けた片方だけも正しく出すため。
   * 明細タブの上に label を帯で出し、✕で解除する
   */
  pinned?: { label: string; ids: string[] };
}

export const EMPTY_FILTER: TransactionFilter = {
  keyword: '',
  dateFrom: '',
  dateTo: '',
  large: [],
  middle: [],
  institutions: [],
  flow: 'all',
  amountMin: undefined,
  amountMax: undefined,
  showExcluded: true,
};

/** キーワード以外で有効な条件の数（ボタンのバッジ表示用） */
export function activeFilterCount(f: TransactionFilter): number {
  let n = 0;
  if (f.dateFrom || f.dateTo) n++;
  if (f.large.length) n++;
  if (f.middle.length) n++;
  if (f.institutions.length) n++;
  if (f.flow !== 'all') n++;
  if (f.amountMin !== undefined || f.amountMax !== undefined) n++;
  return n;
}

const searchKeyCache = new WeakMap<Transaction, string>();
function searchKey(t: Transaction): string {
  let k = searchKeyCache.get(t);
  if (k === undefined) {
    // 金融機関名も検索の対象にする（0.18.0。提案⑦）
    k = normalizeForSearch(`${t.content}\n${t.memo}\n${t.institution}`);
    searchKeyCache.set(t, k);
  }
  return k;
}

/** 絞り込み。キーワードは空白区切りでAND、内容・メモ・金融機関名が対象。金額範囲は絶対値で比較 */
export function applyFilter(transactions: Transaction[], f: TransactionFilter, excluded: ExclusionMap): Transaction[] {
  const words = normalizeForSearch(f.keyword).split(/\s+/).filter(Boolean);
  const large = f.large.length ? new Set(f.large) : null;
  const middle = f.middle.length ? new Set(f.middle) : null;
  const inst = f.institutions.length ? new Set(f.institutions) : null;
  const pinned = f.pinned ? new Set(f.pinned.ids) : null;
  return transactions.filter((t) => {
    if (pinned && !pinned.has(t.id)) return false;
    if (!f.showExcluded && excluded.has(t.id)) return false;
    if (f.dateFrom && t.date < f.dateFrom) return false;
    if (f.dateTo && t.date > f.dateTo) return false;
    if (large && !large.has(t.large)) return false;
    if (middle && !middle.has(t.middle)) return false;
    if (inst && !inst.has(t.institution)) return false;
    if (f.flow === 'income' && !(t.amount > 0)) return false;
    if (f.flow === 'expense' && !(t.amount < 0)) return false;
    const abs = Math.abs(t.amount);
    if (f.amountMin !== undefined && abs < f.amountMin) return false;
    if (f.amountMax !== undefined && abs > f.amountMax) return false;
    if (words.length) {
      const key = searchKey(t);
      for (const w of words) if (!key.includes(w)) return false;
    }
    return true;
  });
}

/** 'YYYY-MM' の月初・月末 */
export function monthRange(ym: string): { dateFrom: string; dateTo: string } {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { dateFrom: `${ym}-01`, dateTo: `${ym}-${String(last).padStart(2, '0')}` };
}

/** 絞り込みの条件を1つずつ表すチップ（明細タブの検索欄の下。0.16.0）。clear はその条件だけを外す変更 */
export interface FilterChip {
  key: string;
  label: string;
  clear: Partial<TransactionFilter>;
}

const slash = (d: string) => d.replaceAll('-', '/');

/** 期間の表示：月全体なら「2026年10月」、年全体なら「2026年」、それ以外は「2026/10/01〜2026/12/31」 */
export function periodLabel(from: string, to: string): string {
  if (from && to) {
    const ym = from.slice(0, 7);
    const r = monthRange(ym);
    if (from === r.dateFrom && to === r.dateTo) return `${ym.slice(0, 4)}年${Number(ym.slice(5, 7))}月`;
    const y = from.slice(0, 4);
    if (from === `${y}-01-01` && to === `${y}-12-31`) return `${y}年`;
  }
  return `${from ? slash(from) : ''}〜${to ? slash(to) : ''}`;
}

/** キーワード（検索欄に見えている）と固定費の帯（pinned）以外の条件をチップにする */
export function filterChips(f: TransactionFilter): FilterChip[] {
  const chips: FilterChip[] = [];
  if (f.dateFrom || f.dateTo) chips.push({ key: 'date', label: periodLabel(f.dateFrom, f.dateTo), clear: { dateFrom: '', dateTo: '' } });
  for (const v of f.large) chips.push({ key: `large:${v}`, label: v, clear: { large: f.large.filter((x) => x !== v) } });
  for (const v of f.middle) chips.push({ key: `middle:${v}`, label: v, clear: { middle: f.middle.filter((x) => x !== v) } });
  for (const v of f.institutions) chips.push({ key: `inst:${v}`, label: v, clear: { institutions: f.institutions.filter((x) => x !== v) } });
  if (f.flow !== 'all') chips.push({ key: 'flow', label: f.flow === 'expense' ? '支出' : '収入', clear: { flow: 'all' } });
  if (f.amountMin !== undefined || f.amountMax !== undefined) {
    const min = f.amountMin !== undefined ? formatYen(f.amountMin) : '';
    const max = f.amountMax !== undefined ? formatYen(f.amountMax) : '';
    chips.push({ key: 'amount', label: `${min}〜${max}`, clear: { amountMin: undefined, amountMax: undefined } });
  }
  return chips;
}

/** 保存する条件（期間・固定費の帯・除外も表示は含めない） */
export type SavedConditions = Omit<SavedFilter, 'id' | 'name' | 'createdAt'>;

export function savedConditions(f: TransactionFilter): SavedConditions {
  return {
    keyword: f.keyword.trim(),
    large: [...f.large],
    middle: [...f.middle],
    institutions: [...f.institutions],
    flow: f.flow,
    amountMin: f.amountMin,
    amountMax: f.amountMax,
  };
}

/** 保存できる条件があるか（期間だけ・何もなしでは保存しない） */
export function hasSavableConditions(f: TransactionFilter): boolean {
  const c = savedConditions(f);
  return !!c.keyword || c.large.length > 0 || c.middle.length > 0 || c.institutions.length > 0 || c.flow !== 'all' || c.amountMin !== undefined || c.amountMax !== undefined;
}

/** 保存した条件を当てはめる変更。期間と「除外も表示」は今のまま、固定費の帯は外す */
export function savedFilterPatch(s: SavedFilter): Partial<TransactionFilter> {
  return {
    keyword: s.keyword,
    large: [...s.large],
    middle: [...s.middle],
    institutions: [...s.institutions],
    flow: s.flow,
    amountMin: s.amountMin,
    amountMax: s.amountMax,
    pinned: undefined,
  };
}

const sameList = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

/** 今の条件が保存した条件と同じか（期間は見ない。シートで選択中の印を付けるため） */
export function matchesSaved(f: TransactionFilter, s: SavedFilter): boolean {
  const c = savedConditions(f);
  return (
    !f.pinned &&
    c.keyword === s.keyword &&
    sameList(c.large, s.large) &&
    sameList(c.middle, s.middle) &&
    sameList(c.institutions, s.institutions) &&
    c.flow === s.flow &&
    c.amountMin === s.amountMin &&
    c.amountMax === s.amountMax
  );
}

/** 保存するときの名前の初期値（「「Amazon」・食費・支出」のように条件を並べる） */
export function defaultSavedName(f: TransactionFilter, max = 30): string {
  const c = savedConditions(f);
  const parts: string[] = [];
  if (c.keyword) parts.push(`「${c.keyword}」`);
  // 期間を除いたチップの名前をそのまま使う
  for (const chip of filterChips({ ...f, dateFrom: '', dateTo: '' })) parts.push(chip.label);
  const name = parts.join('・');
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}
