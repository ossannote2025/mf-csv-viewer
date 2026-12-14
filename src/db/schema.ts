import Dexie, { type EntityTable } from 'dexie';
import type { DismissedCandidate, ExclusionRule, ImportRecord, RecurringChoice, SavedFilter, SpecialFlag, Transaction } from '../lib/types';

export interface MetaEntry {
  /** specialThreshold・specialYears：特別費の設定（0.12.0。テーブルの形は変わらないので version は上げない） */
  key: 'lastImportAt' | 'lastBackupAt' | 'specialThreshold' | 'specialYears';
  value: number;
}

export class MfDatabase extends Dexie {
  transactions!: EntityTable<Transaction, 'id'>;
  rules!: EntityTable<ExclusionRule, 'id'>;
  imports!: EntityTable<ImportRecord, 'seq'>;
  meta!: EntityTable<MetaEntry, 'key'>;
  /** 「二重ではない」とした二重計上の候補（version 2 で追加） */
  dismissed!: EntityTable<DismissedCandidate, 'key'>;
  /** 固定費の候補を固定費に入れるかの選択（version 3 で追加） */
  recurringChoices!: EntityTable<RecurringChoice, 'key'>;
  /** 特別費の印（version 4 で追加。キーは明細の ID） */
  specialFlags!: EntityTable<SpecialFlag, 'id'>;
  /** 保存した絞り込みの条件（version 5 で追加） */
  savedFilters!: EntityTable<SavedFilter, 'id'>;

  constructor(name = 'mf-csv-viewer') {
    super(name);
    // スキーマを変更するときは version(2) 以降を追加し、.upgrade() で既存データを変換すること。
    // version(1) の定義は削除・変更しない（既存ユーザーのデータを壊さないため）。
    this.version(1).stores({
      transactions: 'id, ym, date',
      rules: 'id, order',
      imports: '++seq, importedAt',
      meta: 'key',
    });
    // version 2：二重計上の候補の「二重ではない」の記録を追加（既存のテーブルはそのまま）
    this.version(2).stores({
      dismissed: 'key',
    });
    // version 3：固定費の候補の選択を追加（0.10.0。既存のテーブルはそのまま）
    this.version(3).stores({
      recurringChoices: 'key',
    });
    // version 4：特別費の印を追加（0.12.0。既存のテーブルはそのまま）
    this.version(4).stores({
      specialFlags: 'id',
    });
    // version 5：保存した絞り込みの条件を追加（0.18.0。既存のテーブルはそのまま）
    this.version(5).stores({
      savedFilters: 'id',
    });
  }
}

export const db = new MfDatabase();
