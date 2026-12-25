import { create } from 'zustand';
import { sortByDateDesc } from '../lib/aggregate';
import { EMPTY_FILTER, savedConditions, savedFilterPatch, type TransactionFilter } from '../lib/filter';
import { importCsvBytes, isCsvLike, NOT_CSV_ERROR, summarize, type FileImportResult, type ImportSummary } from '../lib/importer';
import { computeExclusions } from '../lib/rules';
import type { DismissedCandidate, ExclusionMap, ExclusionRule, ImportRecord, RecurringChoice, SavedFilter, SpecialFlag, Transaction } from '../lib/types';
import { DEFAULT_SPECIAL_SETTINGS, readSpecialSettings, splitFlags, type SpecialSettings } from '../lib/special';
import { candidateKeys, countNewCandidates, EMPTY_DOUBLE_COUNT, findDoubleCounts, type DoubleCountResult } from '../lib/doubleCount';
import * as db from '../db/repo';
import { saving } from '../lib/saveError';
import type { RangePreset } from '../lib/series';
import { backupFileName, createBackup, type BackupData } from '../lib/backup';
import { saveFile } from '../lib/saveFile';
import { isSampleId, isSampleImport } from '../lib/sample';
import { countInSpans, findMissing, looksLikeDeletedInSource, type DateSpan } from '../lib/missing';

/** 画面の操作から呼ぶ書き込みは、失敗したら SaveError を投げる（案内は SaveErrorDialog がまとめて出す。#103） */
const repo = {
  ...db,
  saveRule: saving(db.saveRule),
  deleteRule: saving(db.deleteRule),
  saveRules: saving(db.saveRules),
  addDismissed: saving(db.addDismissed),
  removeDismissed: saving(db.removeDismissed),
  putRecurringChoices: saving(db.putRecurringChoices),
  removeRecurringChoices: saving(db.removeRecurringChoices),
  putSpecialFlags: saving(db.putSpecialFlags),
  removeSpecialFlags: saving(db.removeSpecialFlags),
  putSavedFilter: saving(db.putSavedFilter),
  deleteSavedFilter: saving(db.deleteSavedFilter),
  setMeta: saving(db.setMeta),
  deleteMonth: saving(db.deleteMonth),
  deleteTransactions: saving(db.deleteTransactions),
  deleteSampleData: saving(db.deleteSampleData),
  deleteAllData: saving(db.deleteAllData),
};

/** 0.14.0：グラフタブを集計に入れ、固定費・特別費・二重計上を「見直し」タブに集めた */
export type Tab = 'transactions' | 'summary' | 'review' | 'settings';
/** 集計タブの切り替え（期間を振り返る） */
export type SummaryMode = 'month' | 'year' | 'trend' | 'category';
/** 見直しタブの切り替え（候補を見て選ぶ作業） */
export type ReviewMode = 'recurring' | 'special' | 'doubleCount';

export interface ImportProgress {
  /** read: ファイルの読み込み・解析中、save: 保存中 */
  phase: 'read' | 'save';
  current: number;
  total: number;
  fileName: string;
}

/** 今回の CSV にない明細（マネーフォワード側で削除・統合された可能性がある）。取り込み直後にだけ持つ */
export interface MissingReview {
  transactions: Transaction[];
  /** 最初からチェックを付けておくか（件数が多いときは付けない） */
  preselect: boolean;
}

interface AppState {
  status: 'loading' | 'ready' | 'error';
  loadError?: string;
  /** 起動に失敗したときの救済：全データを削除して読み込み直す */
  rescueReset: () => Promise<void>;
  /** 日付の降順に並んだ全明細 */
  transactions: Transaction[];
  rules: ExclusionRule[];
  excluded: ExclusionMap;
  /** 「二重ではない」とした二重計上の候補 */
  dismissed: DismissedCandidate[];
  /** 固定費の候補の選択（0.10.0） */
  recurringChoices: RecurringChoice[];
  /** 特別費の印（0.12.0） */
  specialFlags: SpecialFlag[];
  /** 特別費にした明細の ID（除外されたものも含む。集計では除外を優先する） */
  special: Set<string>;
  /** 「特別費にしない」とした明細の ID（候補に出さない） */
  notSpecial: Set<string>;
  specialSettings: SpecialSettings;
  /** 保存した絞り込みの条件（0.18.0。古い順） */
  savedFilters: SavedFilter[];
  /** 二重計上の候補（明細・ルール・dismissed が変わるたびに計算し直す） */
  doubleCount: DoubleCountResult;
  /** 二重計上の候補の一覧を開いているか（ym を指定するとその月の候補だけ） */
  doubleCountSheet: { ym?: string } | null;
  meta: { lastImportAt?: number; lastBackupAt?: number; specialThreshold?: number; specialYears?: number };
  /** 取り込み履歴（バックアップに含める） */
  imports: ImportRecord[];
  persisted: boolean | null;

  tab: Tab;
  filter: TransactionFilter;
  /** 集計・見直しから明細に移ったときの戻り先（タブとスクロール位置）。明細タブのヘッダーに「‹ 集計」を出す。タブを切り替えたら消す（0.16.0） */
  returnTo: { tab: Tab; scrollY: number } | null;
  /** タブを切り替えたあとに戻すスクロール位置（戻るボタンで使う。App が読んで消す） */
  restoreScroll: number | null;
  /** 集計タブで選択中の月 */
  summaryYm?: string;
  summaryMode: SummaryMode;
  /** 集計タブの「月」の内訳で開いている大項目（null は大項目の一覧）。明細から「‹ 集計」で戻ったときも残すためストアに置く。タブ・画面を切り替えたら戻す */
  breakdownLarge: string | null;
  reviewMode: ReviewMode;
  /** 年間レポートで選択中の年 */
  reportYear?: string;
  /** グラフの期間（既定は直近12か月） */
  chartRange: RangePreset;
  /** 印刷・PDF用の月次レポートを開いている月（閉じているときは null） */
  reportYm: string | null;

  importProgress: ImportProgress | null;
  /** newDoubleCount：この取り込みで新しく見つかった二重計上の候補の件数。missing：今回の CSV にない明細 */
  importSummary: (ImportSummary & { newDoubleCount: number; missing: MissingReview | null }) | null;
  /** 端末に保存できなかったときのエラーの内容（案内を出す。null なら出さない。#103） */
  saveError: string | null;
  setSaveError: (message: string | null) => void;
  /** 「CSV にない明細」の一覧を開いているか */
  missingReview: MissingReview | null;

  init: () => Promise<void>;
  setTab: (tab: Tab) => void;
  setFilter: (patch: Partial<TransactionFilter>) => void;
  resetFilter: () => void;
  /** 今の条件（期間を除く）を名前を付けて保存する。同じ名前があれば上書きする */
  saveCurrentFilter: (name: string) => Promise<void>;
  deleteSavedFilter: (id: string) => Promise<void>;
  /** 保存した条件を当てはめる（期間は今のまま） */
  applySavedFilter: (id: string) => void;
  /** 条件を指定して明細タブを開く */
  showTransactions: (filter: Partial<TransactionFilter>) => void;
  /** 明細タブから、移ってくる前の画面に戻る */
  goBack: () => void;
  clearRestoreScroll: () => void;
  setSummaryYm: (ym: string) => void;
  setSummaryMode: (m: SummaryMode) => void;
  setBreakdownLarge: (large: string | null) => void;
  setReviewMode: (m: ReviewMode) => void;
  /** 明細に特別費の印を付ける（true：特別費、false：特別費にしない、null：印を外す） */
  setSpecial: (ids: string[], value: boolean | null) => Promise<void>;
  setSpecialSettings: (patch: Partial<SpecialSettings>) => Promise<void>;
  setReportYear: (y: string) => void;
  setChartRange: (r: RangePreset) => void;
  openReport: (ym: string) => void;
  closeReport: () => void;
  importFiles: (files: File[]) => Promise<void>;
  closeImportSummary: () => void;
  openMissingReview: (review: MissingReview) => void;
  closeMissingReview: () => void;
  /** ID を指定して明細を削除する */
  deleteTransactions: (ids: string[]) => Promise<void>;
  deleteMonth: (ym: string) => Promise<void>;
  saveRule: (rule: ExclusionRule) => Promise<void>;
  deleteRule: (id: string) => Promise<void>;
  /** 複数のルールをまとめて保存する（追加のみ） */
  addRules: (rules: ExclusionRule[]) => Promise<void>;
  openDoubleCount: (ym?: string) => void;
  closeDoubleCount: () => void;
  /** 「二重ではない」：候補を次から出さない */
  dismissCandidates: (items: DismissedCandidate[]) => Promise<void>;
  /** 「二重ではない」を取り消す */
  undismissCandidates: (keys: string[]) => Promise<void>;
  /** 固定費の候補を固定費に入れる／入れない。choice が null なら未確認に戻す */
  setRecurringChoice: (key: string, label: string, choice: RecurringChoice['choice'] | null) => Promise<void>;
  /** 複数の候補をまとめて選ぶ（null は未確認に戻す。#70） */
  setRecurringChoices: (items: { key: string; label: string }[], choice: RecurringChoice['choice'] | null) => Promise<void>;
  deleteAll: () => Promise<void>;
  /** サンプルの明細と、サンプルの取り込み履歴だけを削除する */
  deleteSample: () => Promise<void>;
  /** バックアップを書き出す。iPhoneでは共有シート（「ファイル」に保存）を使う */
  exportBackup: () => Promise<'shared' | 'downloaded' | 'cancelled'>;
  /** バックアップから復元する（エラー時は BackupError などを投げる） */
  /** 読み込んだバックアップ（parseBackup の結果）で復元する */
  restoreBackup: (data: BackupData, mode: 'replace' | 'merge') => Promise<{ count: number }>;
}

function withExclusions(transactions: Transaction[], rules: ExclusionRule[], dismissed: DismissedCandidate[]) {
  const excluded = computeExclusions(transactions, rules);
  return { transactions, rules, excluded, dismissed, doubleCount: findDoubleCounts(transactions, excluded, dismissed) };
}

function withSpecial(specialFlags: SpecialFlag[]) {
  return { specialFlags, ...splitFlags(specialFlags) };
}

/** 保存した条件は保存した順に並べる */
function sortSaved(list: SavedFilter[]): SavedFilter[] {
  return [...list].sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name, 'ja'));
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export const useAppStore = create<AppState>((set, get) => ({
  status: 'loading',
  transactions: [],
  rules: [],
  excluded: new Map(),
  dismissed: [],
  recurringChoices: [],
  specialFlags: [],
  special: new Set(),
  notSpecial: new Set(),
  specialSettings: DEFAULT_SPECIAL_SETTINGS,
  savedFilters: [],
  doubleCount: EMPTY_DOUBLE_COUNT,
  doubleCountSheet: null,
  meta: {},
  imports: [],
  persisted: null,
  tab: 'transactions',
  filter: EMPTY_FILTER,
  returnTo: null,
  restoreScroll: null,
  summaryMode: 'month',
  breakdownLarge: null,
  reviewMode: 'recurring',
  chartRange: '12m',
  reportYm: null,
  importProgress: null,
  importSummary: null,
  saveError: null,
  setSaveError: (saveError) => set({ saveError }),
  missingReview: null,

  init: async () => {
    try {
      const data = await repo.loadAll();
      set({ status: 'ready', loadError: undefined, meta: data.meta, savedFilters: sortSaved(data.savedFilters), imports: data.imports, recurringChoices: data.recurringChoices, ...withSpecial(data.specialFlags), specialSettings: readSpecialSettings(data.meta), ...withExclusions(sortByDateDesc(data.transactions), data.rules, data.dismissed) });
      if (data.transactions.length > 0) set({ tab: 'transactions' });
      repo.requestPersistence().then((persisted) => set({ persisted }));
    } catch (e) {
      set({
        status: 'error',
        loadError: `データを読み込めませんでした（${errorMessage(e)}）。プライベートブラウズでは保存機能が使えない場合があります。`,
      });
    }
  },

  rescueReset: async () => {
    await repo.resetDatabase();
    set({ status: 'loading', loadError: undefined });
    await get().init();
  },

  setTab: (tab) => set({ tab, returnTo: null, breakdownLarge: null }),
  setFilter: (patch) => set((s) => ({ filter: { ...s.filter, ...patch } })),
  resetFilter: () => set((s) => ({ filter: { ...EMPTY_FILTER, showExcluded: s.filter.showExcluded } })),
  saveCurrentFilter: async (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const { filter, savedFilters } = get();
    const same = savedFilters.find((f) => f.name === trimmed);
    const item: SavedFilter = {
      ...savedConditions(filter),
      id: same?.id ?? `sf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: trimmed,
      createdAt: same?.createdAt ?? Date.now(),
    };
    await repo.putSavedFilter(item);
    set((s) => ({ savedFilters: sortSaved([...s.savedFilters.filter((f) => f.id !== item.id), item]) }));
  },
  deleteSavedFilter: async (id) => {
    await repo.deleteSavedFilter(id);
    set((s) => ({ savedFilters: s.savedFilters.filter((f) => f.id !== id) }));
  },
  applySavedFilter: (id) =>
    set((s) => {
      const saved = s.savedFilters.find((f) => f.id === id);
      return saved ? { filter: { ...s.filter, ...savedFilterPatch(saved) } } : {};
    }),
  showTransactions: (patch) =>
    set((s) => ({
      tab: 'transactions',
      filter: { ...EMPTY_FILTER, showExcluded: s.filter.showExcluded, ...patch },
      returnTo: s.tab === 'transactions' ? s.returnTo : { tab: s.tab, scrollY: window.scrollY },
    })),
  goBack: () =>
    set((s) => (s.returnTo ? { tab: s.returnTo.tab, restoreScroll: s.returnTo.scrollY, returnTo: null } : {})),
  clearRestoreScroll: () => set({ restoreScroll: null }),
  setSummaryYm: (ym) => set({ summaryYm: ym }),
  setSummaryMode: (summaryMode) => set({ summaryMode, breakdownLarge: null }),
  setBreakdownLarge: (breakdownLarge) => set({ breakdownLarge }),
  setReviewMode: (reviewMode) => set({ reviewMode }),

  setSpecial: async (ids, value) => {
    if (ids.length === 0) return;
    const now = Date.now();
    const items = ids.map((id): SpecialFlag => ({ id, special: value === true, decidedAt: now }));
    if (value === null) await repo.removeSpecialFlags(ids);
    else await repo.putSpecialFlags(items);
    set((s) => {
      const k = new Set(ids);
      const rest = s.specialFlags.filter((f) => !k.has(f.id));
      return withSpecial(value === null ? rest : [...rest, ...items]);
    });
  },

  setSpecialSettings: async (patch) => {
    const next = { ...get().specialSettings, ...patch };
    await Promise.all([repo.setMeta('specialThreshold', next.threshold), repo.setMeta('specialYears', next.years)]);
    set((s) => ({ specialSettings: next, meta: { ...s.meta, specialThreshold: next.threshold, specialYears: next.years } }));
  },
  setReportYear: (reportYear) => set({ reportYear }),
  setChartRange: (chartRange) => set({ chartRange }),
  openReport: (reportYm) => set({ reportYm }),
  closeReport: () => set({ reportYm: null }),

  importFiles: async (files) => {
    if (files.length === 0 || get().importProgress) return;
    try {
      // 取り込みの前からあった二重計上の候補（取り込み後に「新しく見つかった件数」を出すため）
      const candidatesBefore = candidateKeys(get().doubleCount);
      const byId = new Map(get().transactions.map((t) => [t.id, t]));
      /** 今回の取り込みで追加・上書きされる明細（同じIDは後のファイルが優先） */
      const changed = new Map<string, Transaction>();
      const results: FileImportResult[] = [];
      const newImports: ImportRecord[] = [];
      // 名前順に取り込む（同じIDが複数ファイルにある場合の上書き順を安定させる）
      const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, 'ja'));

      // 1. すべてのファイルを読み込んで解析する（まだ保存しない）
      for (let i = 0; i < sorted.length; i++) {
        const file = sorted[i];
        set({ importProgress: { phase: 'read', current: i + 1, total: sorted.length, fileName: file.name } });
        const importedAt = Date.now();
        if (!isCsvLike(file)) {
          // 動画などの大きなファイルかもしれないので、中身は読まない
          results.push(failedResult(file.name, NOT_CSV_ERROR));
          continue;
        }
        try {
          const bytes = await file.arrayBuffer();
          const { result, transactions } = importCsvBytes(bytes, file.name, byId, importedAt);
          if (result.ok) {
            for (const t of transactions) changed.set(t.id, t);
            newImports.push({ fileName: file.name, importedAt, rowCount: result.rowCount, added: result.added, updated: result.updated });
          }
          results.push(result);
        } catch (e) {
          results.push(failedResult(file.name, `ファイルを読み込めませんでした（${errorMessage(e)}）。`));
        }
        // 画面の更新（進捗表示）のために、ときどき制御を戻す
        if (i % 5 === 4 || i === sorted.length - 1) await new Promise((r) => setTimeout(r, 0));
      }

      // 2. まとめて保存する
      let saveFailed = false;
      if (changed.size > 0) {
        const total = changed.size;
        set({ importProgress: { phase: 'save', current: 0, total, fileName: '' } });
        try {
          await repo.saveImportBatch([...changed.values()], newImports, (done) =>
            set({ importProgress: { phase: 'save', current: done, total, fileName: '' } }),
          );
        } catch (e) {
          saveFailed = true;
          const msg = `保存中にエラーが発生しました（${errorMessage(e)}）。アプリを読み込み直してから、もう一度取り込んでください。直らないときは、端末の空き容量を確認してください。`;
          for (let i = 0; i < results.length; i++) if (results[i].ok) results[i] = failedResult(results[i].fileName, msg);
        }
      }

      // 3. 画面のデータを更新する（保存に失敗したときはDBの内容に合わせ直す）
      if (saveFailed) {
        try {
          const loaded = await repo.loadAll();
          set({ meta: loaded.meta, imports: loaded.imports, ...withExclusions(sortByDateDesc(loaded.transactions), get().rules, get().dismissed) });
        } catch {
          // 読み直しもできないときは、画面のデータを取り込み前のままにする（結果には保存の失敗を出す。#103）
        }
      } else if (changed.size > 0) {
        set((s) => ({
          meta: { ...s.meta, lastImportAt: Date.now() },
          imports: [...s.imports, ...newImports],
          ...withExclusions(sortByDateDesc([...byId.values()]), s.rules, s.dismissed),
        }));
      }
      // 今回の CSV にない明細（保存に失敗したときは調べない）
      let missing: MissingReview | null = null;
      if (!saveFailed && changed.size > 0) {
        const spans = results.filter((r) => r.ok && r.complete && r.span).map((r) => r.span as DateSpan);
        const stored = get().transactions;
        const found = findMissing(stored, spans, new Set(changed.keys()));
        if (found.length > 0) missing = { transactions: found, preselect: looksLikeDeletedInSource(found.length, countInSpans(stored, spans)) };
      }
      set({
        importProgress: null,
        importSummary: {
          ...summarize(results),
          newDoubleCount: countNewCandidates(get().doubleCount, candidatesBefore),
          missing,
        },
      });
    } catch (e) {
      // 途中で何が失敗しても、進捗の画面を必ず閉じて結果に出す（閉じないと操作できなくなるため。#103）
      const msg = `取り込みの途中でエラーが発生しました（${errorMessage(e)}）。アプリを読み込み直してから、もう一度取り込んでください。`;
      set({ importProgress: null, importSummary: { ...summarize(files.map((f) => failedResult(f.name, msg))), newDoubleCount: 0, missing: null } });
    }
  },

  closeImportSummary: () => set({ importSummary: null }),
  openMissingReview: (missingReview) => set({ missingReview }),
  closeMissingReview: () => set({ missingReview: null }),

  deleteTransactions: async (ids) => {
    if (ids.length === 0) return;
    await repo.deleteTransactions(ids);
    const gone = new Set(ids);
    set((s) => withExclusions(s.transactions.filter((t) => !gone.has(t.id)), s.rules, s.dismissed));
  },

  deleteMonth: async (ym) => {
    await repo.deleteMonth(ym);
    set((s) => withExclusions(s.transactions.filter((t) => t.ym !== ym), s.rules, s.dismissed));
  },

  saveRule: async (rule) => {
    await repo.saveRule(rule);
    set((s) => {
      const rules = s.rules.some((r) => r.id === rule.id) ? s.rules.map((r) => (r.id === rule.id ? rule : r)) : [...s.rules, rule];
      return withExclusions(s.transactions, rules.sort((a, b) => a.order - b.order), s.dismissed);
    });
  },

  deleteRule: async (id) => {
    await repo.deleteRule(id);
    set((s) => withExclusions(s.transactions, s.rules.filter((r) => r.id !== id), s.dismissed));
  },

  addRules: async (rules) => {
    if (rules.length === 0) return;
    await repo.saveRules(rules);
    set((s) => withExclusions(s.transactions, [...s.rules, ...rules].sort((a, b) => a.order - b.order), s.dismissed));
  },

  openDoubleCount: (ym) => set({ doubleCountSheet: { ym } }),
  closeDoubleCount: () => set({ doubleCountSheet: null }),

  dismissCandidates: async (items) => {
    if (items.length === 0) return;
    await repo.addDismissed(items);
    set((s) => {
      const keys = new Set(items.map((d) => d.key));
      const dismissed = [...s.dismissed.filter((d) => !keys.has(d.key)), ...items];
      return { dismissed, doubleCount: findDoubleCounts(s.transactions, s.excluded, dismissed) };
    });
  },

  undismissCandidates: async (keys) => {
    if (keys.length === 0) return;
    await repo.removeDismissed(keys);
    set((s) => {
      const k = new Set(keys);
      const dismissed = s.dismissed.filter((d) => !k.has(d.key));
      return { dismissed, doubleCount: findDoubleCounts(s.transactions, s.excluded, dismissed) };
    });
  },

  setRecurringChoice: async (key, label, choice) => {
    if (choice === null) await repo.removeRecurringChoices([key]);
    else await repo.putRecurringChoices([{ key, label, choice, decidedAt: Date.now() }]);
    set((s) => {
      const rest = s.recurringChoices.filter((c) => c.key !== key);
      return { recurringChoices: choice === null ? rest : [...rest, { key, label, choice, decidedAt: Date.now() }] };
    });
  },

  setRecurringChoices: async (items, choice) => {
    if (items.length === 0) return;
    const keys = new Set(items.map((i) => i.key));
    const decidedAt = Date.now();
    const added = choice === null ? [] : items.map((i) => ({ key: i.key, label: i.label, choice, decidedAt }));
    if (choice === null) await repo.removeRecurringChoices([...keys]);
    else await repo.putRecurringChoices(added);
    set((s) => ({ recurringChoices: [...s.recurringChoices.filter((c) => !keys.has(c.key)), ...added] }));
  },

  deleteAll: async () => {
    await repo.deleteAllData();
    const data = await saving(repo.loadAll)();
    set({ tab: 'transactions', meta: {}, imports: [], recurringChoices: [], savedFilters: [], ...withSpecial([]), specialSettings: DEFAULT_SPECIAL_SETTINGS, filter: EMPTY_FILTER, returnTo: null, summaryYm: undefined, doubleCountSheet: null, missingReview: null, reportYm: null, ...withExclusions([], data.rules, []) });
  },

  deleteSample: async () => {
    await repo.deleteSampleData();
    set((s) => ({
      // 明細がなくなると最初の画面に戻るので、次に取り込んだら明細タブから始める（#73）
      tab: s.transactions.some((t) => !isSampleId(t.id)) ? s.tab : 'transactions',
      imports: s.imports.filter((r) => !isSampleImport(r)),
      ...withSpecial(s.specialFlags.filter((f) => !isSampleId(f.id))),
      // サンプルの月・明細を指したままにならないように、表示の状態を戻す
      returnTo: null,
      filter: { ...EMPTY_FILTER, showExcluded: s.filter.showExcluded },
      summaryYm: undefined,
      doubleCountSheet: null,
      missingReview: null,
      reportYm: null,
      ...withExclusions(s.transactions.filter((t) => !isSampleId(t.id)), s.rules, s.dismissed),
    }));
  },

  exportBackup: async () => {
    // 共有シートはタップ直後に呼ぶ必要があるため、ここまで await を挟まない
    const { transactions, rules, meta, imports, dismissed, recurringChoices, specialFlags, savedFilters } = get();
    const now = Date.now();
    const json = JSON.stringify(createBackup(transactions, rules, imports, meta, dismissed, recurringChoices, specialFlags, savedFilters, now));
    const name = backupFileName(new Date(now));
    const file = new File([json], name, { type: 'application/json' });

    const result = await saveFile(file);
    if (result === 'cancelled') return result;
    try {
      await repo.setMeta('lastBackupAt', now);
    } catch (e) {
      // ファイルの書き出しはできているので、書き出しの失敗にはせず、日付を保存できなかったことだけを知らせる
      set({ saveError: errorMessage(e) });
      return result;
    }
    set((s) => ({ meta: { ...s.meta, lastBackupAt: now } }));
    return result;
  },

  restoreBackup: async (data, mode) => {
    await repo.restoreBackup(data, mode);
    const loaded = await repo.loadAll();
    set({
      meta: loaded.meta,
      imports: loaded.imports,
      recurringChoices: loaded.recurringChoices,
      savedFilters: sortSaved(loaded.savedFilters),
      ...withSpecial(loaded.specialFlags),
      specialSettings: readSpecialSettings(loaded.meta),
      filter: EMPTY_FILTER,
      summaryYm: undefined,
      doubleCountSheet: null,
      missingReview: null,
      ...withExclusions(sortByDateDesc(loaded.transactions), loaded.rules, loaded.dismissed),
    });
    return { count: data.transactions.length };
  },
}));


function failedResult(fileName: string, error: string): FileImportResult {
  return { fileName, ok: false, error, rowCount: 0, added: 0, updated: 0, rowErrors: [], months: [] };
}
