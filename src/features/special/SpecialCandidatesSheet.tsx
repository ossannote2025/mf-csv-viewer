import { useMemo, useState } from 'react';
import { Sheet } from '../../components/Sheet';
import { formatYen } from '../../lib/format';
import { MIN_SPECIAL_AMOUNT, SPECIAL_LARGE, type SpecialCandidate, type SpecialReason } from '../../lib/special';
import type { Transaction } from '../../lib/types';
import { useAppStore } from '../../store/useAppStore';

/** 一度に出す候補の数（多いときは「もっと見る」） */
const PAGE = 50;

/** 特別費の候補の一覧。ユーザーが選んで特別費にする（自動では特別費にしない） */
export function SpecialCandidatesSheet({ candidates, onClose }: { candidates: SpecialCandidate[]; onClose: () => void }) {
  const threshold = useAppStore((s) => s.specialSettings.threshold);
  const setSpecial = useAppStore((s) => s.setSpecial);
  const [shown, setShown] = useState(PAGE);

  const reasonLabel = (r: SpecialReason, t: Transaction) =>
    r === 'amount' ? `${formatYen(threshold)}以上` : r === 'yearly' ? '年1回' : t.large === SPECIAL_LARGE ? SPECIAL_LARGE : t.middle;

  return (
    <Sheet open title={`特別費の候補（${candidates.length}件）`} onClose={onClose}>
      <p className="text-xs leading-relaxed text-muted">
        特別費にするものを選んでください。自動では特別費にしません。「しない」にした明細は、次から候補に出しません。
      </p>
      {candidates.length === 0 ? (
        <p className="mt-4 text-sm">いまは候補がありません。</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {candidates.slice(0, shown).map(({ t, reasons }) => (
            <li key={t.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 break-all">{t.content || '（内容なし）'}</p>
                <p className="mt-0.5 flex flex-wrap gap-1">
                  {reasons.map((r) => (
                    <span key={r} className="rounded bg-badge px-1.5 text-[11px] text-badge-ink">
                      {reasonLabel(r, t)}
                    </span>
                  ))}
                </p>
                <p className="tabular mt-0.5 text-xs text-muted">
                  {t.date.replaceAll('-', '/')}・{formatYen(-t.amount)}
                </p>
              </div>
              <span className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => void setSpecial([t.id], true)}
                  aria-label={`${t.content}を特別費にする`}
                  className="min-h-11 rounded-lg bg-accent px-3 text-sm font-bold text-on-accent"
                >
                  特別費に
                </button>
                <button
                  type="button"
                  onClick={() => void setSpecial([t.id], false)}
                  aria-label={`${t.content}を特別費にしない`}
                  className="min-h-11 rounded-lg border border-line px-3 text-sm text-ink"
                >
                  しない
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {candidates.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mt-2 h-11 w-full rounded-xl bg-bg text-sm font-medium text-accent">
          もっと見る（残り{candidates.length - shown}件）
        </button>
      )}
      <NotSpecialList />
      <p className="mt-3 text-xs leading-relaxed text-muted">
        候補の条件：{formatYen(threshold)}以上（特別費の画面の「年数・候補にする金額を変える」で変更）／大項目「特別な支出」、中項目が保険・税・車検など／同じ内容がデータ全体で年1回程度（この2つは{formatYen(MIN_SPECIAL_AMOUNT)}以上）。振替・除外した明細と、1年に5か月以上出ている毎月の支払いは出しません。
      </p>
    </Sheet>
  );
}

/** 「しない」にした明細（もとに戻せる） */
function NotSpecialList() {
  const transactions = useAppStore((s) => s.transactions);
  const notSpecial = useAppStore((s) => s.notSpecial);
  const setSpecial = useAppStore((s) => s.setSpecial);
  const list = useMemo(() => transactions.filter((t) => notSpecial.has(t.id)), [transactions, notSpecial]);
  if (list.length === 0) return null;
  return (
    <details className="mt-4 rounded-xl bg-bg px-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold">「しない」にした明細（{list.length}件）</summary>
      <ul className="divide-y divide-line pb-2">
        {list.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-1.5">
            <span className="min-w-0 flex-1 text-sm">
              <span className="block truncate">{t.content || '（内容なし）'}</span>
              <span className="tabular block text-xs text-muted">
                {t.date.replaceAll('-', '/')}・{formatYen(-t.amount)}
              </span>
            </span>
            <button type="button" onClick={() => void setSpecial([t.id], null)} className="min-h-11 shrink-0 rounded-lg border border-line bg-surface px-3 text-sm">
              候補に戻す
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
