import { Suspense, useMemo } from 'react';
import { Amount } from '../../components/Amount';
import { Segmented } from '../../components/Chips';
import { YearReport } from './YearReport';
import { ChangeLegend, ChangeText } from '../../components/ChangeText';
import { MonthPicker } from '../../components/MonthPicker';
import { PeriodSwipeArea } from '../../components/PeriodSwipeArea';
import { Card, Page } from '../../components/Page';
import { expenseByCategory, totals } from '../../lib/aggregate';
import { shiftYm } from '../../lib/date';
import { monthRange } from '../../lib/filter';
import { formatYen } from '../../lib/format';
import { change } from '../../lib/series';
import { useMonthData } from '../../hooks/useMonthData';
import { useAppStore } from '../../store/useAppStore';
import { ChevronRight } from '../../components/Icons';
import { countCandidates } from '../../lib/doubleCount';
import { specialSum } from '../../lib/special';
import { useActiveSpecial } from '../../hooks/useActiveSpecial';
import { SpecialNote } from '../special/SpecialNote';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { lazyRetry } from '../../lib/lazyRetry';

// グラフ（Recharts）は大きいので、使う画面を開いたときに読み込む（失敗したら1回だけ読み直す。#88）
const BreakdownCard = lazyRetry(() => import('../charts/BreakdownView').then((m) => m.BreakdownCard));
const TrendView = lazyRetry(() => import('../charts/TrendView').then((m) => m.TrendView));
const CategoryView = lazyRetry(() => import('../charts/CategoryView').then((m) => m.CategoryView));

const loading = <p className="py-24 text-center text-muted">読み込み中…</p>;

/** 集計タブ（0.14.0 でグラフタブをまとめた）：月・年・推移・カテゴリ */
export function SummaryTab() {
  const mode = useAppStore((s) => s.summaryMode);
  const setMode = useAppStore((s) => s.setSummaryMode);
  return (
    <Page
      title="集計"
      sub={
        <Segmented
          value={mode}
          onChange={setMode}
          tone="onHeader"
          options={[
            { value: 'month', label: '月' },
            { value: 'year', label: '年' },
            { value: 'trend', label: '推移' },
            { value: 'category', label: 'カテゴリ' },
          ]}
        />
      }
    >
      {mode === 'month' ? (
        <MonthlyReport />
      ) : mode === 'year' ? (
        <YearReport />
      ) : (
        <ErrorBoundary resetKey={mode}>
          <Suspense fallback={loading}>{mode === 'trend' ? <TrendView /> : <CategoryView />}</Suspense>
        </ErrorBoundary>
      )}
    </Page>
  );
}

/** 表示中の月に二重計上の候補があるときだけ出す1行（タップでその月の候補の一覧を開く） */
function MonthDoubleCount({ ym }: { ym: string }) {
  const count = useAppStore((s) => countCandidates(s.doubleCount, ym).total);
  const open = useAppStore((s) => s.openDoubleCount);
  if (count === 0) return null;
  return (
    <button
      type="button"
      onClick={() => open(ym)}
      className="mx-4 mt-3 flex min-h-12 w-[calc(100%-2rem)] items-center justify-between gap-2 rounded-xl bg-warn-soft px-3 text-left text-sm font-bold text-warn-ink"
    >
      <span>
        <span aria-hidden="true">⚠ </span>この月に二重計上の候補が<span className="tabular">{count}</span>件
      </span>
      <ChevronRight className="size-5 shrink-0" />
    </button>
  );
}

function MonthlyReport() {
  const { transactions, months, monthValues, byMonth, ym } = useMonthData();
  const excluded = useAppStore((s) => s.excluded);
  const setSummaryYm = useAppStore((s) => s.setSummaryYm);
  const showTransactions = useAppStore((s) => s.showTransactions);
  const openReport = useAppStore((s) => s.openReport);
  const active = useActiveSpecial();
  const oldestYm = transactions[transactions.length - 1]?.ym ?? '';

  const calc = useMemo(() => {
    if (!ym) return null;
    const of = (m: string) => {
      // 明細が1件もない月（データの期間より前・取り込んでいない月）は比較しない（0円と比べない）
      const list = m < oldestYm ? undefined : byMonth.get(m);
      if (!list?.length) return null;
      const sum = totals(list, excluded);
      const cats = new Map(expenseByCategory(list, excluded).map((c) => [c.name, c.amount]));
      return { sum, cats };
    };
    return { cur: of(ym)!, prev: of(shiftYm(ym, -1)), lastYear: of(shiftYm(ym, -12)) };
  }, [ym, byMonth, excluded, oldestYm]);

  if (!ym || !calc) return null;
  const { cur, prev, lastYear } = calc;
  const sum = cur.sum;
  const monthSpecial = specialSum(byMonth.get(ym) ?? [], active);

  const compareRows: { label: string; key: 'income' | 'expense' | 'balance' }[] = [
    { label: '収入', key: 'income' },
    { label: '支出', key: 'expense' },
    { label: '収支', key: 'balance' },
  ];

  return (
    <PeriodSwipeArea values={monthValues} value={ym} onChange={setSummaryYm}>
      <div className="mx-4 mt-4">
        <MonthPicker months={months} value={ym} onChange={setSummaryYm} />
      </div>

      <MonthDoubleCount ym={ym} />

      <Card>
        <dl className="space-y-3">
          <div className="flex items-baseline justify-between">
            <dt className="text-sm text-muted">収入</dt>
            <dd className="tabular text-xl font-bold text-income">{formatYen(sum.income)}</dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="text-sm text-muted">支出</dt>
            <dd className="tabular text-xl font-bold text-expense">{formatYen(sum.expense)}</dd>
          </div>
          <SpecialNote special={monthSpecial} total={sum.expense} className="-mt-2 text-right" />
          <div className="flex items-baseline justify-between border-t border-line pt-3">
            <dt className="text-sm font-bold">収支</dt>
            <dd className="text-2xl font-bold">
              <Amount value={sum.balance} />
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-muted">
          集計 {sum.count}件{sum.excludedCount > 0 && ` ／ 除外 ${sum.excludedCount}件（振替・計算対象外・除外ルール）`}
        </p>
        <button type="button" onClick={() => showTransactions(monthRange(ym))} className="mt-3 h-11 w-full rounded-xl bg-bg text-sm font-medium text-accent">
          この月の明細を見る
        </button>
        <button type="button" onClick={() => openReport(ym)} className="mt-2 h-11 w-full rounded-xl bg-bg text-sm font-medium text-accent">
          支出レポートを印刷・PDF保存
        </button>
      </Card>

      <ErrorBoundary resetKey={ym}>
        <Suspense fallback={<div className="mx-4 mt-4 h-96 rounded-2xl bg-surface shadow-sm" />}>
          <BreakdownCard ym={ym} prevCats={prev?.cats ?? null} />
        </Suspense>
      </ErrorBoundary>

      <Card title="前月・前年同月との比較">
        <table className="tabular w-full text-sm">
          <thead>
            <tr className="text-xs text-muted">
              <th className="py-1 text-left font-normal" />
              <th className="py-1 text-right font-normal">前月比</th>
              <th className="py-1 text-right font-normal">前年同月比</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {compareRows.map((r) => (
              <tr key={r.key}>
                <th className="py-2 text-left font-normal whitespace-nowrap">{r.label}</th>
                <td className="py-2 text-right text-xs">
                  <ChangeText c={change(sum[r.key], prev?.sum[r.key])} kind={r.key} stacked />
                </td>
                <td className="py-2 text-right text-xs">
                  <ChangeText c={change(sum[r.key], lastYear?.sum[r.key])} kind={r.key} stacked />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ChangeLegend />
      </Card>

    </PeriodSwipeArea>
  );
}
