interface Props {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}

/** 複数選択できるチップ */
export function Chips({ options, selected, onChange }: Props) {
  if (options.length === 0) return <p className="text-sm text-muted">選択肢がありません</p>;
  const set = new Set(selected);
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = set.has(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((s) => s !== o) : [...selected, o])}
            className={`min-h-11 min-w-11 rounded-full border px-3 text-sm ${on ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface'}`}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

interface SegProps<T extends string> {
  value: T;
  options: { value: T; label: string; /** 名前の右に小さな印を付ける（読み上げ用の説明） */ dot?: string }[];
  onChange: (v: T) => void;
  /** onHeader: 濃紺のヘッダーの中に置くときの配色 */
  tone?: 'default' | 'onHeader';
}

export function Segmented<T extends string>({ value, options, onChange, tone = 'default' }: SegProps<T>) {
  const onHeader = tone === 'onHeader';
  return (
    <div className={`flex rounded-xl p-1 ${onHeader ? 'bg-white/10' : 'bg-bg'}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 flex-1 rounded-lg px-1 text-sm leading-tight break-keep ${
            o.value === value
              ? onHeader
                ? 'bg-on-header font-bold text-header-ink shadow-sm'
                : 'bg-raised font-bold shadow-sm'
              : onHeader
                ? 'text-on-header/75'
                : 'text-muted'
          }`}
        >
          {o.label}
          {o.dot && <span className="ml-1 inline-block size-2 rounded-full bg-amber-500 align-[0.2em]" role="img" aria-label={o.dot} />}
        </button>
      ))}
    </div>
  );
}
