import { formatYen } from '../../lib/format';

/**
 * 支出の合計に添える「うち特別費 ¥X・普段の支出 ¥Y」（0.12.2）。
 * 特別費は支出の合計に含めたまま、どの画面でも同じ形で内訳として見せる。特別費がなければ何も出さない
 */
export function SpecialNote({ special, total, label = '普段の支出', className = '' }: { special: number; total: number; label?: string; className?: string }) {
  if (special <= 0) return null;
  return (
    <p className={`tabular text-xs text-muted ${className}`}>
      うち特別費 <span className="font-bold text-ink">{formatYen(special)}</span>・{label} <span className="font-bold text-ink">{formatYen(total - special)}</span>
    </p>
  );
}
