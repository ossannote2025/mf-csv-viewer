import { checkConditions } from './rules';
import { isSampleId, isSampleImport } from './sample';
import type { DismissedCandidate, ExclusionRule, ImportRecord, RecurringChoice, SavedFilter, SpecialFlag, Transaction } from './types';

export const BACKUP_APP = 'mf-csv-viewer';
/**
 * バックアップJSONの形式バージョン。形式を変えたら上げ、古い形式の変換を parseBackup に追加する
 * - 1：明細・除外ルール・取り込み履歴・メタ情報
 * - 2：「二重ではない」とした二重計上の候補（dismissed）を追加。形式1は dismissed なしとして読む
 * - 3：固定費の候補の選択（recurringChoices）を追加（0.10.0）。形式1・2は選択なしとして読む
 * - 4：特別費の印（specialFlags）と、特別費の設定（meta の specialThreshold・specialYears）を追加（0.12.0）。形式1〜3は印なし・設定は初期値として読む
 * - 5：保存した絞り込みの条件（savedFilters）を追加（0.18.0）。形式1〜4は保存した条件なしとして読む
 */
export const BACKUP_FORMAT = 5;

export interface BackupMeta {
  lastImportAt?: number;
  specialThreshold?: number;
  specialYears?: number;
}

export interface BackupData {
  app: typeof BACKUP_APP;
  format: number;
  exportedAt: number;
  transactions: Transaction[];
  rules: ExclusionRule[];
  imports: ImportRecord[];
  meta: BackupMeta;
  dismissed: DismissedCandidate[];
  recurringChoices: RecurringChoice[];
  specialFlags: SpecialFlag[];
  savedFilters: SavedFilter[];
}

export function createBackup(
  transactions: Transaction[],
  rules: ExclusionRule[],
  imports: ImportRecord[],
  meta: BackupMeta,
  dismissed: DismissedCandidate[],
  recurringChoices: RecurringChoice[],
  specialFlags: SpecialFlag[],
  savedFilters: SavedFilter[],
  now = Date.now(),
): BackupData {
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: now,
    transactions,
    rules,
    imports: imports.map(({ seq: _seq, ...rest }) => (void _seq, rest)),
    meta: { lastImportAt: meta.lastImportAt, specialThreshold: meta.specialThreshold, specialYears: meta.specialYears },
    dismissed,
    recurringChoices,
    specialFlags,
    savedFilters,
  };
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `mf-csv-viewer-backup-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

export class BackupError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

function checkTransaction(t: unknown, i: number): Transaction {
  const bad = (field: string) => new BackupError(`明細の${i + 1}件目の「${field}」が正しくありません。`);
  if (!isObj(t)) throw bad('データ');
  if (!isStr(t.id) || t.id === '') throw bad('ID');
  if (!isStr(t.date) || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) throw bad('日付');
  if (!isNum(t.amount)) throw bad('金額');
  for (const f of ['content', 'institution', 'large', 'middle', 'memo'] as const) if (!isStr(t[f])) throw bad(f);
  if (!isBool(t.isTarget) || !isBool(t.isTransfer)) throw bad('計算対象／振替');
  return {
    id: t.id,
    date: t.date,
    ym: t.date.slice(0, 7),
    content: t.content as string,
    amount: t.amount,
    institution: t.institution as string,
    large: t.large as string,
    middle: t.middle as string,
    memo: t.memo as string,
    isTarget: t.isTarget,
    isTransfer: t.isTransfer,
    sourceFile: isStr(t.sourceFile) ? t.sourceFile : '',
    row: isNum(t.row) ? t.row : 0,
    importedAt: isNum(t.importedAt) ? t.importedAt : 0,
  };
}

/**
 * 保存されていた明細の形を整える。欠けている文字列は空文字に、振替・計算対象の印は既定値にする。
 * ID・日付・金額が正しくない明細は直せないので null（呼び出し側で捨てる）。
 * 形の崩れた明細が1件あるだけで、検索や集計が例外になってアプリが開けなくなるのを防ぐ
 */
export function repairTransaction(raw: unknown): Transaction | null {
  if (!isObj(raw)) return null;
  const t = raw;
  if (!isStr(t.id) || t.id === '' || !isStr(t.date) || !/^\d{4}-\d{2}-\d{2}$/.test(t.date) || !isNum(t.amount)) return null;
  const text = (v: unknown) => (isStr(v) ? v : '');
  const ok =
    t.ym === t.date.slice(0, 7) &&
    isStr(t.content) && isStr(t.institution) && isStr(t.large) && isStr(t.middle) && isStr(t.memo) &&
    isBool(t.isTarget) && isBool(t.isTransfer) && isStr(t.sourceFile) && isNum(t.row) && isNum(t.importedAt);
  // 正しい形ならそのまま返す（ほとんどの明細はこちら）
  if (ok) return raw as unknown as Transaction;
  return {
    id: t.id,
    date: t.date,
    ym: t.date.slice(0, 7),
    content: text(t.content),
    amount: t.amount,
    institution: text(t.institution),
    large: text(t.large) || '未分類',
    middle: text(t.middle) || '未分類',
    memo: text(t.memo),
    isTarget: isBool(t.isTarget) ? t.isTarget : true,
    isTransfer: isBool(t.isTransfer) ? t.isTransfer : false,
    sourceFile: text(t.sourceFile),
    row: isNum(t.row) ? t.row : 0,
    importedAt: isNum(t.importedAt) ? t.importedAt : 0,
  };
}

/** 明細の一覧を整える。dropped は直せずに捨てた件数 */
export function repairTransactions(list: unknown[]): { transactions: Transaction[]; dropped: number } {
  const transactions: Transaction[] = [];
  for (const raw of list) {
    const t = repairTransaction(raw);
    if (t) transactions.push(t);
  }
  return { transactions, dropped: list.length - transactions.length };
}

function checkRule(r: unknown, i: number): ExclusionRule {
  if (!isObj(r) || !isStr(r.id) || !isStr(r.name) || !isBool(r.enabled) || !isObj(r.cond)) {
    throw new BackupError(`除外ルールの${i + 1}件目が正しくありません。`);
  }
  const builtin = r.builtin === 'transfer' || r.builtin === 'nonTarget' ? r.builtin : undefined;
  // 条件の中身も確かめる（壊れた条件を保存すると、次の起動で集計ができずアプリが開けなくなるため）
  const cond = builtin ? {} : checkConditions(r.cond);
  if (!cond) throw new BackupError(`除外ルールの${i + 1}件目「${r.name}」の条件が正しくありません。`);
  return {
    id: r.id,
    name: r.name,
    enabled: r.enabled,
    builtin,
    order: isNum(r.order) ? r.order : 100 + i,
    cond,
    createdAt: isNum(r.createdAt) ? r.createdAt : 0,
    updatedAt: isNum(r.updatedAt) ? r.updatedAt : 0,
  };
}

function checkDismissed(list: unknown): DismissedCandidate[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((d): d is Record<string, unknown> => isObj(d) && isStr(d.key) && d.key !== '')
    .map((d): DismissedCandidate => ({
      key: d.key as string,
      kind: d.kind === 'duplicate' ? 'duplicate' : 'withdrawal',
      label: isStr(d.label) ? d.label : '',
      dismissedAt: isNum(d.dismissedAt) ? d.dismissedAt : 0,
    }));
}

function checkRecurringChoices(list: unknown): RecurringChoice[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((c): c is Record<string, unknown> => isObj(c) && isStr(c.key) && c.key !== '' && (c.choice === 'fixed' || c.choice === 'notFixed'))
    .map((c): RecurringChoice => ({
      key: c.key as string,
      choice: c.choice as RecurringChoice['choice'],
      label: isStr(c.label) ? c.label : '',
      decidedAt: isNum(c.decidedAt) ? c.decidedAt : 0,
    }));
}

function checkSpecialFlags(list: unknown): SpecialFlag[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((f): f is Record<string, unknown> => isObj(f) && isStr(f.id) && f.id !== '' && isBool(f.special))
    .map((f): SpecialFlag => ({ id: f.id as string, special: f.special as boolean, decidedAt: isNum(f.decidedAt) ? f.decidedAt : 0 }));
}

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : []);
const amount = (v: unknown): number | undefined => (isNum(v) && v >= 0 ? v : undefined);

/** 保存した絞り込みの条件を整える（ID・名前のないものは捨て、欠けている条件は空にする）。DB から読むときにも使う */
export function checkSavedFilters(list: unknown): SavedFilter[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((s): s is Record<string, unknown> => isObj(s) && isStr(s.id) && s.id !== '' && isStr(s.name) && s.name !== '')
    .map((s): SavedFilter => ({
      id: s.id as string,
      name: s.name as string,
      keyword: isStr(s.keyword) ? s.keyword : '',
      large: strList(s.large),
      middle: strList(s.middle),
      institutions: strList(s.institutions),
      flow: s.flow === 'income' || s.flow === 'expense' ? s.flow : 'all',
      amountMin: amount(s.amountMin),
      amountMax: amount(s.amountMax),
      createdAt: isNum(s.createdAt) ? s.createdAt : 0,
    }));
}

/** バックアップJSONの文字列を検証して読み込む。問題があれば日本語のメッセージで BackupError を投げる */
export function parseBackup(text: string): BackupData {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new BackupError('JSONとして読み込めませんでした。ファイルが壊れていないか確認してください。');
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP) {
    throw new BackupError('このアプリのバックアップファイルではありません。');
  }
  if (!isNum(raw.format) || raw.format > BACKUP_FORMAT) {
    throw new BackupError('新しいバージョンのアプリで作られたバックアップです。アプリを最新にしてから読み込んでください。');
  }
  if (!Array.isArray(raw.transactions) || !Array.isArray(raw.rules)) {
    throw new BackupError('バックアップに明細または除外ルールのデータがありません。');
  }
  const meta = isObj(raw.meta) ? raw.meta : {};
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: isNum(raw.exportedAt) ? raw.exportedAt : 0,
    transactions: raw.transactions.map(checkTransaction),
    rules: raw.rules.map(checkRule),
    imports: Array.isArray(raw.imports)
      ? raw.imports.filter(isObj).map((r) => ({
          fileName: isStr(r.fileName) ? r.fileName : '',
          importedAt: isNum(r.importedAt) ? r.importedAt : 0,
          rowCount: isNum(r.rowCount) ? r.rowCount : 0,
          added: isNum(r.added) ? r.added : 0,
          updated: isNum(r.updated) ? r.updated : 0,
        }))
      : [],
    meta: {
      lastImportAt: isNum(meta.lastImportAt) ? meta.lastImportAt : undefined,
      // 形式1〜3には無いので undefined（初期値を使う）
      specialThreshold: isNum(meta.specialThreshold) && meta.specialThreshold >= 0 ? meta.specialThreshold : undefined,
      specialYears: isNum(meta.specialYears) && Number.isInteger(meta.specialYears) && meta.specialYears >= 1 && meta.specialYears <= 10 ? meta.specialYears : undefined,
    },
    // 形式1には無いので空になる
    dismissed: checkDismissed(raw.dismissed),
    // 形式1・2には無いので空になる
    recurringChoices: checkRecurringChoices(raw.recurringChoices),
    // 形式1〜3には無いので空になる
    specialFlags: checkSpecialFlags(raw.specialFlags),
    // 形式1〜4には無いので空になる
    savedFilters: checkSavedFilters(raw.savedFilters),
  };
}

/** 明細の最初と最後の年月（'YYYY-MM'）。0件なら null */
export function transactionPeriod(transactions: readonly Pick<Transaction, 'ym'>[]): { from: string; to: string } | null {
  if (transactions.length === 0) return null;
  let from = transactions[0].ym;
  let to = from;
  for (const { ym } of transactions) {
    if (ym < from) from = ym;
    if (ym > to) to = ym;
  }
  return { from, to };
}

/**
 * バックアップが今のデータより古そうか（復元の確認で注意を出す。#106）。
 * 最後の明細の日付が今のデータより前か、最後に取り込んだ日時より前に書き出したものなら true。
 * 今のデータのうちサンプルの明細・取り込みは比べない（消えても困らないため）
 */
export function backupIsOlder(
  data: Pick<BackupData, 'exportedAt' | 'transactions'>,
  current: { transactions: readonly Pick<Transaction, 'id' | 'date'>[]; imports: readonly Pick<ImportRecord, 'fileName' | 'importedAt'>[] },
): boolean {
  let currentLast = '';
  for (const t of current.transactions) if (t.date > currentLast && !isSampleId(t.id)) currentLast = t.date;
  if (!currentLast) return false;
  let backupLast = '';
  for (const t of data.transactions) if (t.date > backupLast) backupLast = t.date;
  if (backupLast < currentLast) return true;
  // 書き出した日時の分からないファイル（0）は、明細の日付だけで決める
  return data.exportedAt > 0 && current.imports.some((r) => !isSampleImport(r) && r.importedAt > data.exportedAt);
}

/** 最終バックアップから30日以上（または未実施）なら true */
export function backupIsStale(lastBackupAt: number | undefined, hasData: boolean, now = Date.now()): boolean {
  if (!hasData) return false;
  if (!lastBackupAt) return true;
  return now - lastBackupAt >= 30 * 24 * 60 * 60 * 1000;
}
