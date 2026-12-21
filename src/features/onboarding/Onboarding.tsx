import { useState, type ReactNode } from 'react';
import { shouldShowInstallHint } from '../../lib/platform';
import { ChevronDown, LockIcon } from '../../components/Icons';
import { ImportPanel } from '../settings/ImportPanel';
import { RestoreButton } from '../settings/RestoreButton';
import { SamplePanel } from './SamplePanel';
import { UNOFFICIAL_NOTE } from '../../lib/appInfo';

/**
 * データ未取り込み時の案内（0.11.2 で並べ替え）
 * ホーム画面に追加の案内 → CSVの入手方法 → CSVファイルを選ぶ → サンプルで試す → バックアップから復元（#73）→ プライバシー
 * データがないあいだは下のタブを出さないので、復元の入口もここに置く
 * CSVの入手方法は閉じて始める（0.16.3。#72。開いているとサンプルのボタンがスクロールしないと見えないため）
 * 0.18.5：iPhone SE の Safari（見える高さ約 548px）でも、スクロールせずにサンプルのボタンが見えるようにする。
 * ホーム画面に追加の案内は折りたたみ、「CSVファイルを選ぶ」の補足（複数選択できる）は入手方法の手順3にあるので省き、
 * サンプルの説明はボタンの下に置く
 */
export function Onboarding() {
  const [showInstallHint] = useState(() => shouldShowInstallHint());
  return (
    <div className="px-4 pt-4 pb-6">
      <h2 className="text-xl font-bold">はじめに CSV を取り込みましょう</h2>
      <p className="mt-2 text-sm text-muted">マネーフォワードMEの「収入・支出詳細」CSVを読み込むと、明細の検索や集計ができます。</p>

      {showInstallHint && <InstallHint />}

      <details className="group mt-4 rounded-xl border border-line bg-surface px-4">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 font-bold [&::-webkit-details-marker]:hidden">
          CSVの入手方法
          <ChevronDown className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" />
        </summary>
        <ol className="space-y-4 pb-4 text-sm leading-relaxed">
          <Step n={1} title="CSVをダウンロード">
            <b className="text-ink">iPhoneアプリ</b>：「マイページ」→「入出金データをダウンロード」→ 年を選ぶ。1ファイル＝1年分です。
            <br />
            <b className="text-ink">PC（Web版）</b>：ログイン →「家計簿」→「収入・支出詳細」→ 月を選んで「ダウンロード」→「CSVファイル」。1ファイル＝1か月分です。
          </Step>
          <Step n={2} title="「ファイル」アプリに保存">
            iPhoneアプリでは、共有シートの「"ファイル"に保存」で保存します。PCで保存したCSVは iCloud Drive などに入れると、iPhoneの「ファイル」アプリから選べます。
          </Step>
          <Step n={3} title="取り込む">
            下の「CSVファイルを選ぶ」→「ファイル」アプリでCSVを選択（複数選択できます）。同じ明細を何度取り込んでも二重にはなりません。
          </Step>
        </ol>
      </details>

      <div className="mt-4">
        <ImportPanel compact />
      </div>

      <section className="mt-4 rounded-xl border border-line bg-surface p-4">
        <h3 className="font-bold">まずはサンプルで試す</h3>
        <div className="mt-3">
          <SamplePanel />
        </div>
      </section>

      <section className="mt-5 rounded-xl border border-line bg-surface p-4">
        <h3 className="font-bold">バックアップから戻す</h3>
        <p className="mt-1 text-sm text-muted">以前に書き出したバックアップ（JSONファイル）があれば、そこから元に戻せます。</p>
        <div className="mt-3">
          <RestoreButton askMode={false} />
        </div>
      </section>

      <div className="mt-6 flex gap-3 rounded-xl bg-accent-soft p-4 text-sm leading-relaxed">
        <LockIcon className="size-6 shrink-0 text-accent" />
        <p>データはこの端末のブラウザ内だけに保存され、外部のサーバーには一切送信されません。</p>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-muted">{UNOFFICIAL_NOTE}</p>
    </div>
  );
}

/**
 * iPhone・iPad のブラウザで開いているときの「ホーム画面に追加」の案内（0.11.1）
 * 0.18.5：見出しと一言だけを出し、理由と手順は「追加のしかた」に折りたたむ（開いたままだと高さが 350px ほどあり、
 * iPhone の Safari でサンプルのボタンがスクロールしないと見えなかったため）
 */
function InstallHint() {
  return (
    <details className="group mt-4 rounded-xl bg-accent-soft px-4 text-sm leading-relaxed" aria-label="ホーム画面に追加">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 py-2.5 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block font-bold">ホーム画面に追加して使うのがおすすめ</span>
          <span className="block text-accent underline-offset-2 group-open:hidden">追加のしかた</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-accent transition-transform group-open:rotate-180" />
      </summary>
      <p>
        ホーム画面に追加したアプリと Safari では、<b>データの保存場所が別</b>です。先に追加して、ホーム画面のアイコンから開いてから取り込んでください。
        Safariのままだと、しばらく使わないとデータが消えることがあります。
      </p>
      <ol className="mt-3 space-y-2 pb-4">
        <HintStep n={1}>
          画面下の「<b>…</b>」→「<b>共有</b>」をタップ（共有ボタン（□に↑）が見えていれば、それをタップ）
        </HintStep>
        <HintStep n={2}>
          「<b>ホーム画面に追加</b>」→「<b>追加</b>」（「Webアプリとして開く」が出たら、オンのまま）
        </HintStep>
        <HintStep n={3}>ホーム画面のアイコンから開いて、CSVを取り込む</HintStep>
      </ol>
    </details>
  );
}

/** 案内の番号は、CSVの入手手順（塗りつぶしの丸）と見分けられるよう、小さめの白抜きにする（0.11.2） */
function HintStep({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-accent bg-surface text-xs font-bold text-accent">{n}</span>
      <span>{children}</span>
    </li>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-on-accent">{n}</span>
      <div>
        <p className="font-bold">{title}</p>
        <p className="mt-0.5 text-muted">{children}</p>
      </div>
    </li>
  );
}
