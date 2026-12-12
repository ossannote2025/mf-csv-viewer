import { useRef, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { BackupError } from '../../lib/backup';
import { formatCount } from '../../lib/format';
import { useAppStore } from '../../store/useAppStore';

/**
 * 「バックアップから復元」のボタンと確認（設定タブと、データがないときの最初の画面で使う。#73）
 * askMode が false なら「置き換え」だけで復元する（明細がないときは選ぶ意味がないため）
 */
export function RestoreButton({ askMode = true, className = '' }: { askMode?: boolean; className?: string }) {
  const restoreBackup = useAppStore((s) => s.restoreBackup);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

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
          if (f) {
            setMessage(null);
            setMode('replace');
            setPending(f);
          }
        }}
      />
      <button type="button" onClick={() => inputRef.current?.click()} className={`h-12 w-full rounded-xl border border-line font-medium ${className}`}>
        バックアップから復元
      </button>
      {message && <p className={`mt-3 text-sm ${message.ok ? 'text-income' : 'text-danger'}`}>{message.text}</p>}

      <ConfirmDialog
        open={!!pending}
        title="バックアップから復元"
        message={
          <div>
            <p className="break-all">{pending?.name}</p>
            {askMode && (
              <div className="mt-3 space-y-2 text-ink">
                <label className="flex min-h-11 items-start gap-2">
                  <input type="radio" name="restore-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="mt-1 size-5" />
                  <span>
                    <b>置き換え</b>（おすすめ）
                    <span className="block text-xs text-muted">今のデータをすべて消して、バックアップの内容にします。</span>
                  </span>
                </label>
                <label className="flex min-h-11 items-start gap-2">
                  <input type="radio" name="restore-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} className="mt-1 size-5" />
                  <span>
                    <b>今のデータに追加</b>
                    <span className="block text-xs text-muted">今のデータを残したまま追加します。同じ明細・ルールは、バックアップの内容にします。</span>
                  </span>
                </label>
              </div>
            )}
          </div>
        }
        confirmLabel="復元する"
        danger={askMode && mode === 'replace'}
        onCancel={() => setPending(null)}
        onConfirm={async () => {
          if (!pending) return;
          try {
            const r = await restoreBackup(pending, askMode ? mode : 'replace');
            setMessage({ ok: true, text: `${formatCount(r.count)}の明細を復元しました。` });
          } catch (e) {
            setMessage({ ok: false, text: e instanceof BackupError ? e.message : `復元に失敗しました（${e instanceof Error ? e.message : String(e)}）。` });
          }
          setPending(null);
        }}
      />
    </>
  );
}
