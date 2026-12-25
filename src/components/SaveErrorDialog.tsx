import { useEffect } from 'react';
import { SaveError } from '../lib/saveError';
import { useAppStore } from '../store/useAppStore';
import { useDialogFocus } from './useDialogFocus';

/** 端末に保存できなかったときの案内（0.18.6。#103）。どの画面の操作でも、保存の失敗はここでまとめて受け止める */
export function SaveErrorDialog() {
  const message = useAppStore((s) => s.saveError);
  const setSaveError = useAppStore((s) => s.setSaveError);

  useEffect(() => {
    const onRejection = (e: PromiseRejectionEvent) => {
      if (!(e.reason instanceof SaveError)) return;
      e.preventDefault();
      setSaveError(e.reason.message);
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, [setSaveError]);

  const { rootRef, titleRef } = useDialogFocus(message !== null, () => setSaveError(null));

  if (message === null) return null;
  return (
    <div ref={rootRef} className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-label="保存できませんでした">
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative w-full max-w-sm rounded-2xl bg-surface p-5 shadow-xl">
        <h2 ref={titleRef} tabIndex={-1} className="text-lg font-bold outline-none">保存できませんでした</h2>
        <p className="mt-2 text-sm leading-relaxed">
          いまの操作は保存されていません。アプリを読み込み直してから、もう一度お試しください。直らないときは、端末の空き容量を確認してください。
        </p>
        {message && <p className="mt-2 line-clamp-3 text-xs break-words text-muted">{message}</p>}
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={() => setSaveError(null)} className="h-11 flex-1 rounded-lg border border-line font-medium">
            閉じる
          </button>
          <button type="button" onClick={() => window.location.reload()} className="h-11 flex-[2] rounded-lg bg-accent font-bold text-on-accent">
            アプリを読み込み直す
          </button>
        </div>
      </div>
    </div>
  );
}
