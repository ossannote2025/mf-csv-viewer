import type { ReactNode } from 'react';
import { ChevronLeft } from './Icons';

/**
 * 各タブ共通の枠（上部の濃紺のヘッダー＋本文、下部タブ分の余白）。
 * sub はヘッダーの帯の中（タイトルの下）に表示する（グラフ・集計の切り替えタブなど）。
 * back を渡すと、タイトルの左に「‹ 集計」のような戻るボタンを出す（0.16.0）。
 */
export function Page({
  title,
  actions,
  sub,
  back,
  children,
}: {
  title: string;
  actions?: ReactNode;
  sub?: ReactNode;
  back?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col pb-[calc(4rem+env(safe-area-inset-bottom))]">
      <header className="pt-safe sticky top-0 z-30 bg-header text-on-header">
        <div className={`flex h-12 items-center justify-between ${back ? 'pr-4' : 'px-4'}`}>
          <div className="flex min-w-0 items-center">
            {back && (
              <button type="button" onClick={back.onClick} className="flex h-11 shrink-0 items-center pr-2 pl-1 text-on-header" aria-label={`${back.label}に戻る`}>
                <ChevronLeft className="size-6" />
                <span className="text-sm">{back.label}</span>
              </button>
            )}
            <h1 className="text-lg font-bold">{title}</h1>
          </div>
          <div className="flex items-center text-on-header/80">{actions}</div>
        </div>
        {sub && <div className="px-4 pb-3">{sub}</div>}
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}

export function Card({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mx-4 mt-4 rounded-2xl bg-surface p-4 shadow-sm ${className}`}>
      {title && <h2 className="mb-3 text-sm font-bold text-muted">{title}</h2>}
      {children}
    </section>
  );
}
