import { useMemo, useState } from 'react';
import { Amount } from '../../components/Amount';
import { Segmented } from '../../components/Chips';
import { ChevronRight } from '../../components/Icons';
import { Card } from '../../components/Page';
import { formatYmShort } from '../../lib/date';
import { formatYen } from '../../lib/format';
import { findSpecialCandidates, formatYears, monthlyReserve, specialByYear, specialCalendar, specialTransactions } from '../../lib/special';
import type { Transaction } from '../../lib/types';
import { useAppStore } from '../../store/useAppStore';
import { TransactionDetail } from '../transactions/TransactionDetail';
import { SpecialCandidatesSheet } from './SpecialCandidatesSheet';
import { SpecialSettingsSheet } from './SpecialSettingsSheet';

/**
 * 特別費（0.12.0）：月あたり積立目安・候補・年ごとの一覧・1〜12月のカレンダー。
 * 特別費は明細ごとの印。支出の合計には含めたまま、ここで別枠に集計する（除外した明細は数えない）
 */
export function SpecialView() {
  const transactions = useAppStore((s) => s.transactions);
  const excluded = useAppStore((s) => s.excluded);
  const special = useAppStore((s) => s.special);
  const notSpecial = useAppStore((s) => s.notSpecial);
  const settings = useAppStore((s) => s.specialSettings);
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [candidatesOpen, setCandidatesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selected, setSelected] = useState<Transaction | null>(null);

  const items = useMemo(() => specialTransactions(transactions, special, excluded), [transactions, special, excluded]);
  const candidates = useMemo(
    () => findSpecialCandidates(transactions, excluded, special, notSpecial, settings.threshold),
    [transactions, excluded, special, notSpecial, settings.threshold],
  );
  const latestYm = transactions[0]?.ym ?? '';
  const oldestYm = transactions[transactions.length - 1]?.ym ?? '';
  const reserve = useMemo(() => monthlyReserve(items, settings.years, oldestYm, latestYm), [items, settings.years, oldestYm, latestYm]);

  return (
    <>
      <Card>
        <p className="text-sm font-bold text-muted">月あたり積立目安</p>
        {items.length === 0 ? (
          // 特別費が1件もないうちは ¥0 を出さない（0.13.0。何かおかしいように見えるため）
          <p className="mt-1 text-sm">特別費にした明細がまだないので、計算できません。</p>
        ) : (
          <p className="mt-1 flex items-baseline gap-1">
            <span className="tabular text-2xl font-bold">{formatYen(Math.round(reserve?.monthly ?? 0))}</span>
            <span className="text-sm text-muted">/ 月</span>
          </p>
        )}
        {reserve && items.length > 0 && (
          <p className="tabular mt-1 text-xs leading-relaxed text-muted">
            直近{settings.years}年（{formatYmShort(reserve.fromYm)}〜{formatYmShort(reserve.toYm)}）の特別費の年平均 {formatYen(Math.round(reserve.yearlyAverage))} ÷ 12
            {reserve.months < settings.years * 12 && `。データのある${reserve.months}か月で計算しています`}
          </p>
        )}
        <button type="button" onClick={() => setSettingsOpen(true)} className="mt-1 flex min-h-11 items-center gap-0.5 text-sm font-bold text-accent">
          年数・候補にする金額を変える
          <ChevronRight className="size-4 shrink-0" />
        </button>
      </Card>

      <button
        type="button"
        onClick={() => setCandidatesOpen(true)}
        className={`mx-4 mt-3 flex min-h-12 w-[calc(100%-2rem)] items-center justify-between gap-2 rounded-xl px-3 text-left text-sm ${
          candidates.length > 0 ? 'bg-warn-soft font-bold text-warn-ink' : 'bg-surface text-muted shadow-sm'
        }`}
      >
        <span>
          {candidates.length > 0 && <span aria-hidden="true">☆ </span>}
          特別費の候補 <span className="tabular">{candidates.length}</span>件
        </span>
        <ChevronRight className="size-5 shrink-0" />
      </button>

      <div className="mx-4 mt-3">
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: '一覧' },
            { value: 'calendar', label: 'カレンダー' },
          ]}
        />
      </div>

      {items.length === 0 ? (
        <Card>
          <p className="text-sm">まだ特別費にした明細はありません。</p>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            上の「特別費の候補」から選ぶか、明細をタップして「特別費にする」をオンにしてください。年払い・車検・税金・家電の買い替えなど、毎月は出ない支出を特別費にすると、積立の目安と、特別費を除いた普段の支出の推移がわかります。
          </p>
        </Card>
      ) : view === 'list' ? (
        <YearList items={items} onSelect={setSelected} />
      ) : (
        <Calendar items={items} />
      )}

      {settingsOpen && <SpecialSettingsSheet onClose={() => setSettingsOpen(false)} />}
      {candidatesOpen && <SpecialCandidatesSheet candidates={candidates} onClose={() => setCandidatesOpen(false)} />}
      <TransactionDetail t={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function YearList({ items, onSelect }: { items: Transaction[]; onSelect: (t: Transaction) => void }) {
  const years = useMemo(() => specialByYear(items), [items]);
  const [year, setYear] = useState(years[0]?.year ?? '');
  const current = years.find((y) => y.year === year) ?? years[0];
  if (!current) return null;
  return (
    <>
      <div className="mt-3 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="年">
        {years.map((y) => (
          <button
            key={y.year}
            type="button"
            aria-pressed={y.year === current.year}
            onClick={() => setYear(y.year)}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm ${y.year === current.year ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface'}`}
          >
            {y.year}年
          </button>
        ))}
      </div>
      <Card className="mt-2!">
        <div className="flex items-baseline justify-between gap-2 border-b border-line pb-2">
          <p className="font-bold">{current.year}年の特別費</p>
          <p className="tabular font-bold">
            {formatYen(current.total)}
            <span className="ml-1 text-xs font-normal text-muted">{current.items.length}件</span>
          </p>
        </div>
        <ul className="-mx-2 divide-y divide-line">
          {current.items.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onSelect(t)} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-2 py-2 text-left active:bg-bg">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{t.content || '（内容なし）'}</span>
                  <span className="tabular block truncate text-xs text-muted">
                    {Number(t.date.slice(5, 7))}/{t.date.slice(8)}・{t.large}
                  </span>
                </span>
                <Amount value={t.amount} className="font-bold" />
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">タップすると明細の詳細が開き、特別費から外せます。</p>
      </Card>
    </>
  );
}

function Calendar({ items }: { items: Transaction[] }) {
  const months = useMemo(() => specialCalendar(items), [items]);
  const years = [...new Set(items.map((t) => t.date.slice(0, 4)))].sort();
  return (
    <Card>
      <p className="-mt-1 mb-1 text-xs text-muted">
        過去の年に、その月に出た特別費（{years[0]}〜{years[years.length - 1]}年）。同じ内容は1行にまとめ、金額は直近の年です。
      </p>
      <ul className="divide-y divide-line">
        {months.map((entries, i) => (
          <li key={i} className="flex min-h-11 gap-3 py-2">
            <span className="w-9 shrink-0 pt-0.5 text-sm font-bold text-muted">{i + 1}月</span>
            {entries.length === 0 ? (
              <span className="pt-0.5 text-sm text-muted">—</span>
            ) : (
              <ul className="min-w-0 flex-1 space-y-1.5">
                {entries.map((e) => (
                  <li key={e.key} className="flex items-end justify-between gap-2 text-sm">
                    <span className="min-w-0">
                      <span className="tabular block text-[11px] text-muted">{formatYears(e.years)}</span>
                      <span className="line-clamp-2 break-all">{e.label || '（内容なし）'}</span>
                    </span>
                    <span className="tabular shrink-0">{formatYen(e.latestAmount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
