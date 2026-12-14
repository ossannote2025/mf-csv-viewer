/** 1明細（マネーフォワードMEの「収入・支出詳細」CSVの1行） */
export interface Transaction {
  /** CSVのID（明細ごとに一意） */
  id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  /** 'YYYY-MM'（日付から自動算出） */
  ym: string;
  /** 内容 */
  content: string;
  /** 金額（円）。支出はマイナス、収入はプラス */
  amount: number;
  /** 保有金融機関 */
  institution: string;
  /** 大項目 */
  large: string;
  /** 中項目 */
  middle: string;
  memo: string;
  /** 計算対象=1 */
  isTarget: boolean;
  /** 振替=1 */
  isTransfer: boolean;
  /** 取り込み元のファイル名 */
  sourceFile: string;
  /** ファイル内の行番号（同じ日付内の並び順に使う） */
  row: number;
  importedAt: number;
}

export type BuiltinRuleKind = 'transfer' | 'nonTarget';

export interface RuleConditions {
  content?: { op: 'contains' | 'equals' | 'startsWith'; value: string };
  institutions?: string[];
  large?: string[];
  middle?: string[];
  /** 金額の絶対値の下限（以上） */
  amountMin?: number;
  /** 金額の絶対値の上限（以下） */
  amountMax?: number;
  flow?: 'income' | 'expense';
  /** 'YYYY-MM-DD'（この日以降） */
  dateFrom?: string;
  /** 'YYYY-MM-DD'（この日以前） */
  dateTo?: string;
}

export interface ExclusionRule {
  id: string;
  name: string;
  enabled: boolean;
  /** 組み込みルール（削除不可、ON/OFFのみ） */
  builtin?: BuiltinRuleKind;
  order: number;
  cond: RuleConditions;
  createdAt: number;
  updatedAt: number;
}

export interface ImportRecord {
  seq?: number;
  fileName: string;
  importedAt: number;
  rowCount: number;
  added: number;
  updated: number;
}

/** 明細ID → その明細に当てはまった除外ルールIDの一覧 */
export type ExclusionMap = Map<string, string[]>;

/** 「二重ではない」と判断された二重計上の候補（次から候補に出さない） */
/** 固定費の候補を、固定費に入れるか（0.10.0。DB version 3・バックアップ形式 3） */
export interface RecurringChoice {
  /** 候補のキー（`groupKey`：名前、光熱費は中項目） */
  key: string;
  choice: 'fixed' | 'notFixed';
  /** 一覧に出なくなった候補の確認用の表示名 */
  label: string;
  decidedAt: number;
}

export interface DismissedCandidate {
  /** 引き落とし：'w|口座|内容'、重複購入：'d|明細ID|明細ID' */
  key: string;
  kind: 'withdrawal' | 'duplicate';
  /** 一覧で「もとに戻す」ときの表示名 */
  label: string;
  dismissedAt: number;
}

/**
 * 特別費の印（0.12.0。DB version 4・バックアップ形式 4）。明細の ID ごとに1件。
 * special が true なら特別費、false なら「特別費にしない」（候補に出さない）
 */
export interface SpecialFlag {
  /** 明細の ID */
  id: string;
  special: boolean;
  decidedAt: number;
}

/**
 * 保存した絞り込みの条件（0.18.0。提案⑦）。明細タブの絞り込みシートの上から呼び出す。
 * 期間・固定費の帯・「除外も表示」は保存しない（期間は毎回変わることが多く、古い日付が残るため。ユーザーが選択）
 */
export interface SavedFilter {
  id: string;
  name: string;
  keyword: string;
  large: string[];
  middle: string[];
  institutions: string[];
  flow: 'all' | 'income' | 'expense';
  amountMin?: number;
  amountMax?: number;
  createdAt: number;
}
