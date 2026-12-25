import { useRef, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { backupIsOlder, BackupError, parseBackup, transactionPeriod, type BackupData } from '../../lib/backup';
import { formatTimestamp, formatYmShort } from '../../lib/date';
import { formatCount } from '../../lib/format';
import type { Transaction } from '../../lib/types';
import { useAppStore } from '../../store/useAppStore';

/** 「12,345件（2023/1〜2026/12）」 */
function describe(transactions: readonly Transaction[]): string {
  const p = transactionPeriod(transactions);
  if (!p) return formatCount(0);
  return `${formatCount(transactions.length)}（${p.from === p.to ? formatYmShort(p.from) : `${formatYmShort(p.from)}〜${formatYmShort(p.to)}`}）`;
}

/**
 * 「バックアップから復元」のボタンと確認（設定タブと、データがないときの最初の画面で使う。#73）
 * 選んだファイルは確認の前に読み、日付・件数を今のデータと並べて出す（古いファイルや別のファイルで気づかずに上書きしないため。#106）
 * askMode が false なら「置き換え」だけで復元する（明細がないときは選ぶ意味がないため）
 */
export function RestoreButton({ askMode = true, className = '' }: { askMode?: boolean; className?: string }) {
  const restoreBackup = useAppStore((s) => s.restoreBackup);
  const transactions = useAppStore((s) => s.transactions);
  const imports = useAppStore((s) => s.imports);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ fileName: string; data: BackupData } | null>(null);
  const [reading, setReading] = useState(false);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const choose = async (file: File) => {
    setMessage(null);
    setMode('replace');
    setReading(true);
    try {
      setPending({ fileName: file.name, data: parseBackup(await file.text()) });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof BackupError ? e.message : `ファイルを読み込めませんでした（${e instanceof Error ? e.message : String(e)}）。` });
    } finally {
      setReading(false);
    }
  };

  const replacing = !askMode || mode === 'replace';
  const empty = pending?.data.transactions.length === 0;
  let warning = '';
  if (pending && empty) {
    warning = `このバックアップには明細がありません。${askMode && replacing ? '「置き換え」にすると、今の明細はすべて消えます。' : '除外ルールなどの設定だけを復元します。'}`;
  } else if (pending && askMode && replacing && backupIsOlder(pending.data, { transactions, imports })) {
    warning = '今のデータより古いバックアップです。「置き換え」にすると、新しい明細が消えることがあります。';
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void choose(f);
        }}
      />
      <button type="button" disabled={reading} onClick={() => inputRef.current?.click()} className={`h-12 w-full rounded-xl border border-line font-medium disabled:opacity-40 ${className}`}>
        {reading ? '読み込み中…' : 'バックアップから復元'}
      </button>
      {message && <p className={`mt-3 text-sm ${message.ok ? 'text-income' : 'text-danger'}`}>{message.text}</p>}

      <ConfirmDialog
        open={!!pending}
        title="バックアップから復元"
        message={
          <div>
            {pending && (
              <dl className="space-y-2">
                <div>
                  <dt className="text-xs">読み込むファイル</dt>
                  <dd className="text-ink">{pending.data.exportedAt ? `${formatTimestamp(pending.data.exportedAt)} に書き出し` : '書き出した日時は不明'}</dd>
                  <dd className="font-bold text-ink">{describe(pending.data.transactions)}</dd>
                  <dd className="text-xs break-all">{pending.fileName}</dd>
                </div>
                {askMode && (
                  <div>
                    <dt className="text-xs">今のデータ</dt>
                    <dd className="font-bold text-ink">{describe(transactions)}</dd>
                  </div>
                )}
              </dl>
            )}
            {askMode && (
              <div className="mt-3 space-y-2 text-ink">
                <label className="flex min-h-11 items-start gap-2">
                  <input type="radio" name="restore-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="mt-1 size-5 shrink-0" />
                  <span>
                    <b>置き換え</b>（おすすめ）
                    <span className="block text-xs text-muted">今のデータをすべて消して、バックアップの内容にします。</span>
                  </span>
                </label>
                <label className="flex min-h-11 items-start gap-2">
                  <input type="radio" name="restore-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} className="mt-1 size-5 shrink-0" />
                  <span>
                    <b>今のデータに追加</b>
                    <span className="block text-xs text-muted">今のデータを残したまま追加します。同じ明細・ルールは、バックアップの内容にします。</span>
                  </span>
                </label>
              </div>
            )}
            {/* 選び方で出たり消えたりするので、選択肢の位置が動かないように下に置く */}
            {warning && <p className="mt-3 rounded-lg bg-warn-soft p-3 text-warn-ink">{warning}</p>}
          </div>
        }
        confirmLabel="復元する"
        danger={askMode && replacing}
        onCancel={() => setPending(null)}
        onConfirm={async () => {
          if (!pending) return;
          try {
            const r = await restoreBackup(pending.data, replacing ? 'replace' : 'merge');
            setMessage({ ok: true, text: r.count > 0 ? `${formatCount(r.count)}の明細を復元しました。` : '復元しました（バックアップに明細はありませんでした）。' });
          } catch (e) {
            setMessage({ ok: false, text: e instanceof BackupError ? e.message : `復元に失敗しました（${e instanceof Error ? e.message : String(e)}）。` });
          }
          setPending(null);
        }}
      />
    </>
  );
}
