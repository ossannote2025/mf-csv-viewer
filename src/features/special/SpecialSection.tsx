import { useMemo, useState } from 'react';
import { Toggle } from '../../components/Toggle';
import { sameContentIds } from '../../lib/special';
import type { Transaction } from '../../lib/types';
import { useAppStore } from '../../store/useAppStore';

/** 明細の詳細の「特別費にする」（支出の明細だけに出す） */
export function SpecialSection({ t }: { t: Transaction }) {
  const transactions = useAppStore((s) => s.transactions);
  const isSpecial = useAppStore((s) => s.special.has(t.id));
  const isExcluded = useAppStore((s) => s.excluded.has(t.id));
  const setSpecial = useAppStore((s) => s.setSpecial);
  const [bulk, setBulk] = useState(false);
  const same = useMemo(() => sameContentIds(transactions, t), [transactions, t]);
  const others = useMemo(() => {
    const ids = new Set(same);
    ids.delete(t.id);
    const years = [...new Set(transactions.filter((x) => ids.has(x.id)).map((x) => x.date.slice(0, 4)))].sort();
    return { count: ids.size, years };
  }, [same, t.id, transactions]);

  if (!(t.amount < 0) || t.isTransfer) return null;

  const change = (on: boolean) => void setSpecial(bulk ? same : [t.id], on ? true : null);

  return (
    <div className="mt-3 rounded-xl bg-accent-soft p-3">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <div>
          <p className="font-bold">特別費にする</p>
          <p className="text-xs text-muted">支出の合計には含めたまま、別枠でも集計します</p>
        </div>
        <Toggle checked={isSpecial} label={isSpecial ? '特別費から外す' : '特別費にする'} onChange={change} />
      </div>
      {others.count > 0 && (
        <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3 border-t border-line pt-2">
          <input type="checkbox" checked={bulk} onChange={(e) => setBulk(e.target.checked)} className="size-5 shrink-0 accent-accent" />
          <span className="text-sm">
            同じ内容の明細もまとめて{isSpecial ? '外す' : '特別費にする'}
            <span className="block text-xs text-muted">
              ほか{others.count}件（{others.years.map((y) => `${y}年`).join('・')}）
            </span>
          </span>
        </label>
      )}
      {isSpecial && isExcluded && <p className="mt-2 text-xs text-muted">この明細は除外されているため、特別費としても集計しません（除外が優先）。</p>}
    </div>
  );
}
