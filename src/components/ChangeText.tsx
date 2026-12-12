import { formatYen } from '../lib/format';
import { changeTone, type Change } from '../lib/series';

const TONE_CLASS = { good: 'text-income', bad: 'text-danger', neutral: 'text-muted' } as const;

/**
 * 増減の表示（▲増加・▼減少）。null は比較対象なし
 * 色は家計にとっての良し悪し（緑＝良い変化、赤＝注意）。赤は灰色の背景でも AA を満たす danger を使う。kind が expense なら増加が赤、income / balance なら増加が緑
 */
export function ChangeText({
  c,
  kind,
  showRatio = true,
  stacked = false,
}: {
  c: Change | null;
  kind: 'income' | 'expense' | 'balance';
  showRatio?: boolean;
  /** 割合を金額の下の行に出す（幅の狭い表で、文字を小さくせずに収めるため。#71） */
  stacked?: boolean;
}) {
  if (!c) return <span className="text-muted">—</span>;
  if (c.diff === 0) return <span className="text-muted">±0</span>;
  const up = c.diff > 0;
  return (
    <span className="tabular whitespace-nowrap">
      <span className={TONE_CLASS[changeTone(c, kind)]}>
        <span aria-hidden="true">{up ? '▲' : '▼'}</span>
        <span className="sr-only">{up ? '増加' : '減少'}</span>
        {formatYen(Math.abs(c.diff))}
      </span>
      {showRatio && c.ratio !== null && <span className={stacked ? 'block text-muted' : 'text-muted'}>（{up ? '+' : '-'}{Math.round(Math.abs(c.ratio) * 1000) / 10}%）</span>}
    </span>
  );
}

/** 増減の記号と色の説明（短く1行で。比較の表の下に添える） */
export function ChangeLegend() {
  return <p className="mt-2 text-xs text-muted">▲増加・▼減少（緑は良い変化、赤は注意）。比較する月がなければ「—」</p>;
}
