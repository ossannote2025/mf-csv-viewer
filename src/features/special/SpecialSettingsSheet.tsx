import { useState } from 'react';
import { Sheet } from '../../components/Sheet';
import { formatYen } from '../../lib/format';
import { DEFAULT_SPECIAL_SETTINGS, RESERVE_YEAR_OPTIONS } from '../../lib/special';
import { useAppStore } from '../../store/useAppStore';

/** 特別費の設定（候補にする金額・積立目安の年数）。0.13.0 で設定タブから特別費の画面に移した */
export function SpecialSettingsSheet({ onClose }: { onClose: () => void }) {
  const settings = useAppStore((s) => s.specialSettings);
  const save = useAppStore((s) => s.setSpecialSettings);
  // 入力中の文字（確定したら null に戻し、保存された値を表示する）
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(settings.threshold);

  const commit = () => {
    const n = Number(text.normalize('NFKC').replace(/[,，円¥\s]/g, ''));
    if (text.trim() !== '' && Number.isFinite(n) && n >= 0 && Math.floor(n) !== settings.threshold) void save({ threshold: Math.floor(n) });
    setDraft(null);
  };

  return (
    <Sheet open title="特別費の設定" onClose={onClose}>
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
        <span>候補にする金額</span>
        <span className="flex items-center gap-1">
          <input
            type="text"
            inputMode="numeric"
            value={text}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="tabular h-11 w-28 rounded-lg border border-line bg-surface px-2 text-right"
            aria-label="候補にする金額（円）"
          />
          <span>円以上</span>
        </span>
      </label>
      <label className="mt-2 flex min-h-11 items-center justify-between gap-3 text-sm">
        <span>積立目安に使う年数</span>
        <select
          value={settings.years}
          onChange={(e) => void save({ years: Number(e.target.value) })}
          className="h-11 rounded-lg border border-line bg-surface px-2"
          aria-label="積立目安に使う年数"
        >
          {RESERVE_YEAR_OPTIONS.map((y) => (
            <option key={y} value={y}>
              直近{y}年
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 pb-2 text-xs leading-relaxed text-muted">
        初期値は {formatYen(DEFAULT_SPECIAL_SETTINGS.threshold)} 以上・直近{DEFAULT_SPECIAL_SETTINGS.years}年。
      </p>
    </Sheet>
  );
}
