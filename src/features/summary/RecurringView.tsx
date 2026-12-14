import { useMemo, useState } from 'react';
import { ChevronRight } from '../../components/Icons';
import { Card } from '../../components/Page';
import { Sheet } from '../../components/Sheet';
import { Toggle } from '../../components/Toggle';
import { formatYm, formatYmShort } from '../../lib/date';
import { formatYen } from '../../lib/format';
import { everyMonthCandidates, findRecurring, groupByChoice, MIN_MONTHS, STOPPED_AFTER_MONTHS, type RecurringItem } from '../../lib/recurring';
import { useAppStore } from '../../store/useAppStore';

/**
 * 固定費（0.10.0 で作り直し）。同じ名前で定期的に出ている支出を候補に出し、固定費に入れるかどうかはユーザーが選ぶ。
 * 固定費に入れたものは大項目ごとにまとめて、月あたりの合計を出す
 */
export function RecurringView() {
  const transactions = useAppStore((s) => s.transactions);
  const excluded = useAppStore((s) => s.excluded);
  const choices = useAppStore((s) => s.recurringChoices);
  const special = useAppStore((s) => s.special);
  // 特別費にした明細は、固定費の月あたりの金額に入れない（0.12.1）
  const { latestYm, items } = useMemo(() => findRecurring(transactions, excluded, special), [transactions, excluded, special]);
  const g = useMemo(() => groupByChoice(items, choices), [items, choices]);
  const fixedCount = g.fixed.reduce((a, c) => a + c.items.length, 0);
  const fixedKeys = useMemo(() => new Set(choices.filter((c) => c.choice === 'fixed').map((c) => c.key)), [choices]);
  const [candidatesOpen, setCandidatesOpen] = useState(false);
  // まとめて入れた直後だけ「元に戻す」を出す（#70）
  const [lastBulk, setLastBulk] = useState<{ key: string; label: string }[] | null>(null);
  const everyMonth = everyMonthCandidates(g.undecided);
  // 止まったもののうち、まだ選んでいないものは候補のシートの最後に出し、画面には固定費に入れたものだけを出す（0.17.1。#74。ユーザーが選択）
  const stoppedUndecided = g.stopped.filter((i) => !fixedKeys.has(i.key));
  const stoppedFixed = g.stopped.filter((i) => fixedKeys.has(i.key));
  const candidateCount = g.undecided.length + stoppedUndecided.length;
  // 1件も「入れる」にしていないうちは ¥0 を出さない（0.13.0。何かおかしいように見えるため）
  // 止まったものだけを入れたときも、合計は ¥0 なので同じ扱いにする（0.17.1。#74）
  const noneChosen = g.fixed.length === 0;

  if (items.length === 0) {
    return (
      <Card>
        <p className="text-sm">固定費の候補は見つかりませんでした。</p>
        <p className="mt-2 text-xs text-muted">{rulesText}</p>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <p className="text-sm text-muted">毎月の固定費（月あたり）</p>
        {noneChosen ? (
          <p className="mt-1 text-sm">
            {g.stopped.some((i) => fixedKeys.has(i.key)) ? '続いている固定費はまだ選んでいません。' : 'まだ固定費を選んでいません。'}
            下の「固定費の候補」から選ぶと、月あたりの合計が出ます。
          </p>
        ) : (
          <>
            <p className="mt-1 flex items-baseline gap-1">
              <span className="tabular text-2xl font-bold text-expense">{formatYen(g.monthlyTotal)}</span>
              <span className="text-sm text-muted">/ 月</span>
            </p>
            <p className="tabular mt-1 text-sm">年間にすると {formatYen(g.monthlyTotal * 12)}</p>
            <p className="mt-3 text-xs text-muted">
              固定費に入れた{fixedCount}件の合計です（{formatYm(latestYm)}までのデータ）。
              {special.size > 0 && '特別費にした明細は、固定費の金額に入れていません。'}
            </p>
          </>
        )}
      </Card>

      {candidateCount > 0 && (
        <button
          type="button"
          onClick={() => {
            setLastBulk(null);
            setCandidatesOpen(true);
          }}
          className="mx-4 mt-3 flex min-h-12 w-[calc(100%-2rem)] items-center justify-between gap-2 rounded-xl bg-warn-soft px-3 text-left text-sm font-bold text-warn-ink"
        >
          <span>
            <span aria-hidden="true">☆ </span>固定費の候補 <span className="tabular">{candidateCount}</span>件
          </span>
          <ChevronRight className="size-5 shrink-0" />
        </button>
      )}
      {candidatesOpen && (
        <Sheet open title={`固定費の候補（${candidateCount}件）`} onClose={() => setCandidatesOpen(false)}>
          <p className="text-xs leading-relaxed text-muted">
            固定費に入れるかどうかを選んでください。あとから変えられます。{formatYm(latestYm)}までのデータから、{rulesText}
          </p>
          <BulkFixed items={everyMonth} lastBulk={lastBulk} onDone={setLastBulk} />
          {candidateCount === 0 ? (
            <p className="mt-4 text-sm">すべての候補を選び終えました。</p>
          ) : (
            g.undecided.length > 0 && (
              <ul className="-mx-2 mt-2 divide-y divide-line">
                {g.undecided.map((item) => (
                  <li key={item.key}>
                    <Row item={item} control={<DecideButtons item={item} />} />
                  </li>
                ))}
              </ul>
            )
          )}
          {stoppedUndecided.length > 0 && (
            <section className="mt-5">
              <h3 className="border-b border-line pb-1 text-sm font-bold">最近止まったもの（{stoppedUndecided.length}件）</h3>
              <p className="mt-1 text-xs text-muted">
                最後の支払いから{STOPPED_AFTER_MONTHS}か月以上たったものです。入れても合計には入りません（止まったものとして画面の下に出ます）。
              </p>
              <ul className="-mx-2 mt-1 divide-y divide-line">
                {stoppedUndecided.map((item) => (
                  <li key={item.key}>
                    <Row item={item} control={<DecideButtons item={item} />} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </Sheet>
      )}

      {g.fixed.length > 0 && (
        <Card title={`固定費（${fixedCount}件）`}>
          {g.fixed.map((c) => (
            <section key={c.large} className="mt-3 first:mt-0">
              <h3 className="flex items-baseline justify-between gap-2 border-b border-line pb-1 text-sm font-bold">
                <span className="truncate">{c.large}</span>
                <span className="tabular shrink-0">{formatYen(Math.round(c.monthlyTotal))} / 月</span>
              </h3>
              <ul className="-mx-2 divide-y divide-line">
                {c.items.map((item) => (
                  <li key={item.key}>
                    <Row item={item} control={<ChoiceToggle item={item} checked />} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </Card>
      )}

      {stoppedFixed.length > 0 && (
        <Card title={`最近止まったもの（${stoppedFixed.length}件）`}>
          <p className="-mt-1 mb-2 text-xs text-muted">
            固定費に入れたもののうち、最後の支払いから{STOPPED_AFTER_MONTHS}か月以上たったものです。上の合計には入れていません。
          </p>
          <ul className="-mx-2 divide-y divide-line">
            {stoppedFixed.map((item) => (
              <li key={item.key}>
                <Row item={item} control={<ChoiceToggle item={item} checked />} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {g.notFixed.length > 0 && <NotFixed items={g.notFixed} />}
    </>
  );
}

const rulesText = `同じ名前の支出が直近12か月のうち${MIN_MONTHS}か月以上あるもの、2年続けて同じ月ごろにあるもの（年1回。同じ名前・同じ金額のものも）を候補にしています（食費・日用品・交通費・ガソリンなどは除く）。月あたりの金額は12か月の合計÷12（年1回は1回分÷12）です。`;

function NotFixed({ items }: { items: RecurringItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between text-left text-sm font-bold text-muted">
        <span>固定費ではないもの（{items.length}件）</span>
        <span className="text-accent">{open ? '閉じる' : '表示'}</span>
      </button>
      {open && (
        <ul className="-mx-2 mt-1 divide-y divide-line">
          {items.map((item) => (
            <li key={item.key}>
              <Row item={item} control={<ChoiceToggle item={item} checked={false} />} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * 12か月すべてにある候補をまとめて固定費に入れる（0.17.0。#70。ユーザーが選択）。
 * 入れた直後は「元に戻す」で未確認に戻せる（固定費の一覧のトグルで1件ずつ外すこともできる）
 */
function BulkFixed({
  items,
  lastBulk,
  onDone,
}: {
  items: RecurringItem[];
  lastBulk: { key: string; label: string }[] | null;
  onDone: (v: { key: string; label: string }[] | null) => void;
}) {
  const setChoices = useAppStore((s) => s.setRecurringChoices);
  if (lastBulk) {
    return (
      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-bg px-3 py-1.5" role="status">
        <span className="text-sm">{lastBulk.length}件を固定費に入れました。</span>
        <button
          type="button"
          onClick={() => {
            void setChoices(lastBulk, null);
            onDone(null);
          }}
          className="min-h-11 shrink-0 px-2 text-sm font-bold text-accent"
        >
          元に戻す
        </button>
      </div>
    );
  }
  if (items.length === 0) return null;
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => {
          const list = items.map((i) => ({ key: i.key, label: i.label }));
          void setChoices(list, 'fixed');
          onDone(list);
        }}
        className="min-h-12 w-full rounded-xl bg-accent px-3 text-sm font-bold text-on-accent"
      >
        毎月あるもの <span className="tabular">{items.length}</span>件をまとめて入れる
      </button>
      <p className="mt-1 text-xs text-muted">直近12か月のすべてにある支払い（下の「12か月のうち12か月」）です。</p>
    </div>
  );
}

function DecideButtons({ item }: { item: RecurringItem }) {
  const setChoice = useAppStore((s) => s.setRecurringChoice);
  return (
    <span className="flex shrink-0 flex-col gap-1.5">
      <button
        type="button"
        onClick={() => void setChoice(item.key, item.label, 'fixed')}
        aria-label={`${item.label}を固定費に入れる`}
        className="min-h-11 rounded-lg bg-accent px-3 text-sm font-bold text-on-accent"
      >
        入れる
      </button>
      <button
        type="button"
        onClick={() => void setChoice(item.key, item.label, 'notFixed')}
        aria-label={`${item.label}を固定費に入れない`}
        className="min-h-11 rounded-lg border border-line px-3 text-sm text-ink"
      >
        入れない
      </button>
    </span>
  );
}

function ChoiceToggle({ item, checked }: { item: RecurringItem; checked: boolean }) {
  const setChoice = useAppStore((s) => s.setRecurringChoice);
  return <Toggle checked={checked} label={`${item.label}を固定費に入れる`} onChange={(v) => void setChoice(item.key, item.label, v ? 'fixed' : 'notFixed')} />;
}

function amountText(item: RecurringItem): string {
  if (item.kind === 'yearly') return `${formatYen(item.yearlyAmount)} / 年`;
  return `${formatYen(Math.round(item.monthlyCost))} / 月`;
}

function detail(item: RecurringItem): string {
  if (item.stopped) return `${formatYm(item.lastYm)}まで`;
  if (item.kind === 'yearly') return `毎年${Number(item.lastYm.slice(5))}月ごろ・${item.count}年`;
  return `12か月のうち${item.count}か月`;
}

function Row({ item, control }: { item: RecurringItem; control: React.ReactNode }) {
  const showTransactions = useAppStore((s) => s.showTransactions);
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => showTransactions({ pinned: { label: `固定費：${item.label}`, ids: item.ids } })}
        className="min-h-12 min-w-0 flex-1 rounded-lg px-2 py-2.5 text-left active:bg-bg"
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-medium">{item.label}</span>
          <span className={`tabular shrink-0 text-sm font-bold ${item.stopped ? 'text-muted' : ''}`}>{amountText(item)}</span>
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {detail(item)}・{item.large}・{item.institution}
        </span>
        <Spark points={item.history} />
      </button>
      {control}
    </div>
  );
}

/**
 * 月ごとの金額の小さな棒グラフ（金額の文字は行にあるので、飾りとして読み上げない）。
 * 両端に年月を添える（0.17.1。#74。何の棒か分かるように。ユーザーが選択）。
 * 棒1本は最大 16px（max-w-4）なので、枠を 12本＋すき間の幅（13.375rem）にして、年月を端の棒の下にそろえる
 */
function Spark({ points }: { points: { ym: string; amount: number }[] }) {
  const max = Math.max(...points.map((p) => p.amount), 1);
  return (
    <span aria-hidden="true" className="mt-1.5 block max-w-[13.375rem]">
      <span className="flex h-6 items-end gap-0.5">
        {points.map((p) => (
          <span
            key={p.ym}
            className={`flex-1 rounded-sm ${p.amount > 0 ? 'bg-accent' : 'bg-line'}`}
            style={{ height: p.amount > 0 ? `${Math.max(12, (p.amount / max) * 100)}%` : '2px' }}
          />
        ))}
      </span>
      {points.length > 0 && (
        <span className="tabular mt-0.5 flex justify-between text-xs text-muted">
          <span>{formatYmShort(points[0].ym)}</span>
          <span>{formatYmShort(points[points.length - 1].ym)}</span>
        </span>
      )}
    </span>
  );
}
