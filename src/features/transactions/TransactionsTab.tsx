import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { Amount } from '../../components/Amount';
import { DownloadIcon, EyeIcon, EyeOffIcon, FilterIcon, SearchIcon, CloseIcon, MemoIcon } from '../../components/Icons';
import { exportFileName, toCsv } from '../../lib/exportCsv';
import { saveFile } from '../../lib/saveFile';
import { Page } from '../../components/Page';
import { totals } from '../../lib/aggregate';
import { activeFilterCount, applyFilter, filterChips, type TransactionFilter } from '../../lib/filter';
import { formatCount, formatYen } from '../../lib/format';
import type { ExclusionRule, RuleConditions, Transaction } from '../../lib/types';
import { Sheet } from '../../components/Sheet';
import { formatDateFull, formatDay } from '../../lib/date';
import { useLongPress } from '../../hooks/useLongPress';
import { CreateRuleButtons } from './CreateRuleButtons';
import { draftRule } from '../../lib/ruleText';
import { RuleEditor } from '../settings/RuleEditor';
import { useAppStore } from '../../store/useAppStore';
import { FilterSheet } from './FilterSheet';
import { TransactionDetail } from './TransactionDetail';

/** チップの「すべて解除」：キーワード・固定費の帯・除外も表示はそのまま */
const CLEAR_CONDITIONS: Partial<TransactionFilter> = {
  dateFrom: '',
  dateTo: '',
  large: [],
  middle: [],
  institutions: [],
  flow: 'all',
  amountMin: undefined,
  amountMax: undefined,
};

type Item = { kind: 'day'; date: string; sum: number } | { kind: 'tx'; t: Transaction };

export function TransactionsTab() {
  const transactions = useAppStore((s) => s.transactions);
  const excluded = useAppStore((s) => s.excluded);
  const special = useAppStore((s) => s.special);
  const rules = useAppStore((s) => s.rules);
  const filter = useAppStore((s) => s.filter);
  const resetFilter = useAppStore((s) => s.resetFilter);
  const setFilter = useAppStore((s) => s.setFilter);
  const returnTo = useAppStore((s) => s.returnTo);
  const goBack = useAppStore((s) => s.goBack);
  const [filterOpen, setFilterOpen] = useState(false);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [newRule, setNewRule] = useState<ExclusionRule | null>(null);
  const [pressed, setPressed] = useState<Transaction | null>(null);
  const createRule = (cond: RuleConditions, name: string) => {
    setSelected(null);
    setPressed(null);
    setNewRule(draftRule(rules, cond, name));
  };

  const filtered = useMemo(() => applyFilter(transactions, filter, excluded), [transactions, filter, excluded]);
  const sum = useMemo(() => totals(filtered, excluded), [filtered, excluded]);
  const ruleNames = useMemo(() => new Map(rules.map((r) => [r.id, r.name])), [rules]);

  // 日付の見出し行を挟んだ表示用の配列
  const items = useMemo(() => {
    const out: Item[] = [];
    let current = '';
    let header: Extract<Item, { kind: 'day' }> | null = null;
    for (const t of filtered) {
      if (t.date !== current) {
        current = t.date;
        header = { kind: 'day', date: t.date, sum: 0 };
        out.push(header);
      }
      if (header && !excluded.has(t.id)) header.sum += t.amount;
      out.push({ kind: 'tx', t });
    }
    return out;
  }, [filtered, excluded]);

  const listRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const chips = useMemo(() => filterChips(filter), [filter]);
  // 上の帯（固定費から開いたとき）・条件のチップの有無で一覧の位置が変わるので、測り直す
  const hasPinned = !!filter.pinned;
  const hasChips = chips.length > 0;
  useLayoutEffect(() => {
    setScrollMargin(listRef.current?.offsetTop ?? 0);
  }, [hasPinned, hasChips]);

  const virtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: (i) => (items[i].kind === 'day' ? 36 : 64),
    overscan: 10,
    scrollMargin,
    getItemKey: (i) => {
      const it = items[i];
      return it.kind === 'day' ? `d-${it.date}` : it.t.id;
    },
  });

  // 条件を変えたら一覧の先頭に戻す（スクロールした位置のままだと、結果の途中が表示されるため。#104）。
  // 「除外も表示」は、見ている明細の前後を確かめるための切り替えなので戻さない
  const conditionKey = useMemo(() => JSON.stringify({ ...filter, showExcluded: undefined }), [filter]);
  const prevConditionKey = useRef(conditionKey);
  useEffect(() => {
    if (prevConditionKey.current === conditionKey) return;
    prevConditionKey.current = conditionKey;
    window.scrollTo(0, 0);
  }, [conditionKey]);

  const nFilters = activeFilterCount(filter);
  const excludedInView = sum.excludedCount;

  return (
    <Page
      title="明細"
      back={returnTo ? { label: returnTo.tab === 'review' ? '見直し' : '集計', onClick: goBack } : undefined}
      actions={
        <>
        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={() => {
            // 共有シートはタップ直後に開く必要があるため、同期的にCSVを作る
            const csv = toCsv(filtered, excluded, rules);
            void saveFile(new File([csv], exportFileName('mf-csv-viewer-export'), { type: 'text/csv' }));
          }}
          className="flex h-11 items-center gap-1 px-2 text-sm disabled:opacity-40"
          aria-label={`表示中の${filtered.length}件をCSVで書き出す`}
        >
          <DownloadIcon className="size-5" />
          書き出し
        </button>
        <button
          type="button"
          onClick={() => setFilter({ showExcluded: !filter.showExcluded })}
          className={`flex h-11 items-center gap-1 rounded-full px-3 text-sm ${filter.showExcluded ? 'bg-on-header/15' : ''}`}
          aria-pressed={filter.showExcluded}
        >
          {filter.showExcluded ? <EyeIcon className="size-5" /> : <EyeOffIcon className="size-5" />}
          除外も表示
        </button>
        </>
      }
    >
      <div className="sticky top-[calc(3rem+env(safe-area-inset-top))] z-20 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur">
        <div className="flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">キーワード検索</span>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              value={filter.keyword}
              onChange={(e) => setFilter({ keyword: e.target.value })}
              placeholder="内容・メモ・金融機関を検索"
              className="h-11 w-full rounded-xl bg-bg pr-10 pl-10"
            />
            {filter.keyword && (
              <button
                type="button"
                onClick={() => setFilter({ keyword: '' })}
                className="absolute top-0 right-0 flex size-11 items-center justify-center text-muted"
                aria-label="キーワードを消す"
              >
                <CloseIcon className="size-4" />
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            className={`relative flex h-11 items-center gap-1 rounded-xl px-3 text-sm font-medium ${nFilters ? 'bg-accent text-on-accent' : 'bg-bg'}`}
          >
            <FilterIcon className="size-5" />
            絞り込み
            {nFilters > 0 && <span className="ml-0.5 rounded-full bg-surface px-1.5 text-xs text-accent">{nFilters}</span>}
          </button>
        </div>
        {hasChips && (
          <ul className="-mx-4 mt-1 flex overflow-x-auto px-3 [scrollbar-width:none]" aria-label="絞り込みの条件">
            {chips.map((c) => (
              <li key={c.key} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setFilter(c.clear)}
                  className="flex h-11 items-center px-1"
                  aria-label={`条件「${c.label}」を外す`}
                >
                  <span className="flex h-8 items-center gap-1 rounded-full bg-accent-soft pr-2 pl-3 text-sm font-medium text-accent">
                    <span className="max-w-[12rem] truncate">{c.label}</span>
                    <CloseIcon className="size-3.5" />
                  </span>
                </button>
              </li>
            ))}
            {chips.length >= 2 && (
              <li className="shrink-0">
                <button type="button" onClick={() => setFilter(CLEAR_CONDITIONS)} className="flex h-11 items-center px-2 text-sm text-muted underline">
                  すべて解除
                </button>
              </li>
            )}
          </ul>
        )}
        {filter.pinned && (
          <div className="mt-2 flex items-center gap-2 rounded-xl bg-accent-soft pl-3 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{filter.pinned.label} の明細</span>
            <button type="button" onClick={resetFilter} className="flex size-11 shrink-0 items-center justify-center" aria-label="固定費の明細の表示をやめて、すべての明細を表示する">
              <CloseIcon className="size-4" />
            </button>
          </div>
        )}
        <div className="tabular mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-muted">
          <span>{formatCount(filtered.length)}</span>
          <span>
            収入 <span className="text-income">{formatYen(sum.income)}</span>
          </span>
          <span>
            支出 <span className="text-expense">{formatYen(sum.expense)}</span>
          </span>
          <span>
            収支 <Amount value={sum.balance} />
          </span>
          {excludedInView > 0 && <span>（除外 {excludedInView}件は集計外）</span>}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="px-4 py-12 text-center text-sm text-muted">条件に合う明細がありません。</p>
      ) : (
        <div ref={listRef} className="relative" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((v) => {
            const it = items[v.index];
            return (
              <div
                key={v.key}
                data-index={v.index}
                ref={virtualizer.measureElement}
                className="absolute inset-x-0 top-0"
                style={{ transform: `translateY(${v.start - virtualizer.options.scrollMargin}px)` }}
              >
                {it.kind === 'day' ? (
                  <div className="flex h-9 items-end justify-between bg-bg px-4 pb-1 text-xs font-bold text-muted">
                    <span>{formatDay(it.date)}</span>
                    <Amount value={it.sum} onBg className="font-normal" />
                  </div>
                ) : (
                  <TransactionRow
                    t={it.t}
                    hits={excluded.get(it.t.id)}
                    special={special.has(it.t.id)}
                    ruleNames={ruleNames}
                    onClick={() => setSelected(it.t)}
                    onLongPress={() => setPressed(it.t)}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} />
      <TransactionDetail
        t={selected}
        onClose={() => setSelected(null)}
        onCreateRule={createRule}
      />
      {pressed && (
        <Sheet open title="除外ルールを作る" onClose={() => setPressed(null)}>
          <p className="mb-3 text-sm text-muted">
            {formatDateFull(pressed.date)}・<Amount value={pressed.amount} />
          </p>
          <CreateRuleButtons t={pressed} onCreateRule={createRule} />
          <button
            type="button"
            onClick={() => {
              setSelected(pressed);
              setPressed(null);
            }}
            className="mt-3 h-11 w-full rounded-lg border border-line text-sm"
          >
            明細の詳細を見る
          </button>
        </Sheet>
      )}
      {newRule && <RuleEditor rule={newRule} isNew onClose={() => setNewRule(null)} />}
    </Page>
  );
}

function TransactionRow({
  t,
  hits,
  special,
  ruleNames,
  onClick,
  onLongPress,
}: {
  t: Transaction;
  hits?: string[];
  special: boolean;
  ruleNames: Map<string, string>;
  onClick: () => void;
  onLongPress: () => void;
}) {
  const isExcluded = !!hits;
  const press = useLongPress(onLongPress, onClick);
  return (
    <button
      type="button"
      {...press}
      className={`touch-manipulation select-none [-webkit-touch-callout:none] flex min-h-16 w-full items-center gap-3 border-b border-line px-4 py-2 text-left active:bg-bg ${isExcluded ? 'bg-excluded text-muted' : 'bg-surface'}`}
    >
      <div className="min-w-0 flex-1">
        <p className={`truncate ${isExcluded ? 'line-through decoration-muted' : 'font-medium'}`}>{t.content || '（内容なし）'}</p>
        <p className="mt-0.5 truncate text-xs text-muted">
          {t.large}／{t.middle}・{t.institution}
        </p>
        {t.memo && (
          <p className="mt-0.5 truncate text-xs text-muted">
            <MemoIcon className="mr-1" />
            {t.memo}
          </p>
        )}
        {special && !hits && (
          <p className="mt-0.5">
            <span className="rounded bg-accent-soft px-1.5 text-xs font-bold text-accent">特別費</span>
          </p>
        )}
        {hits && (
          <p className="mt-0.5 flex flex-wrap gap-1">
            {hits.map((id) => (
              <span key={id} className="rounded bg-badge px-1.5 text-xs text-badge-ink">
                除外: {ruleNames.get(id) ?? '不明なルール'}
              </span>
            ))}
          </p>
        )}
      </div>
      <Amount value={t.amount} muted={isExcluded} className="font-bold" />
    </button>
  );
}
