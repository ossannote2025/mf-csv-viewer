import { describe, expect, it } from 'vitest';
import { totals } from './aggregate';
import { BUILTIN_RULES, computeExclusions } from './rules';
import { monthlySeries, ymRange } from './series';
import {
  activeSpecialIds,
  DEFAULT_SPECIAL_THRESHOLD,
  excludeSpecial,
  findSpecialCandidates,
  formatYears,
  MIN_SPECIAL_AMOUNT,
  monthlyReserve,
  readSpecialSettings,
  sameContentIds,
  specialByMonth,
  specialByYear,
  specialSum,
  specialCalendar,
  specialTransactions,
  splitFlags,
} from './special';
import type { ExclusionMap, ExclusionRule, Transaction } from './types';

// 架空の明細だけを使う
let n = 0;
function tx(p: Partial<Transaction>): Transaction {
  const date = p.date ?? '2025-10-05';
  return {
    id: `t${n++}`, date, ym: date.slice(0, 7), content: '架空ストア', amount: -1000, institution: 'みどり架空カード', large: '食費', middle: '食料品',
    memo: '', isTarget: true, isTransfer: false, sourceFile: 'f', row: n, importedAt: 0, ...p,
  };
}

const none: ExclusionMap = new Map();
const candidateIds = (list: Transaction[], excluded = none, special = new Set<string>(), notSpecial = new Set<string>(), threshold = DEFAULT_SPECIAL_THRESHOLD) =>
  findSpecialCandidates(list, excluded, special, notSpecial, threshold).map((c) => c.t.id);

describe('特別費の印', () => {
  it('特別費と「しない」を分け、除外された明細は特別費として数えない（除外が優先）', () => {
    const { special, notSpecial } = splitFlags([
      { id: 'a', special: true, decidedAt: 0 },
      { id: 'b', special: false, decidedAt: 0 },
      { id: 'c', special: true, decidedAt: 0 },
    ]);
    expect([...special]).toEqual(['a', 'c']);
    expect([...notSpecial]).toEqual(['b']);
    expect([...activeSpecialIds(special, new Map([['c', ['r']]]))]).toEqual(['a']);
  });

  it('設定の値がおかしいときは初期値（30,000円・3年）', () => {
    expect(readSpecialSettings({})).toEqual({ threshold: 30000, years: 3 });
    expect(readSpecialSettings({ specialThreshold: 50000, specialYears: 5 })).toEqual({ threshold: 50000, years: 5 });
    expect(readSpecialSettings({ specialThreshold: -1, specialYears: 0 })).toEqual({ threshold: 30000, years: 3 });
    expect(readSpecialSettings({ specialThreshold: NaN, specialYears: 2.5 })).toEqual({ threshold: 30000, years: 3 });
  });
});

describe('既存の集計が変わらないこと', () => {
  const list = [
    tx({ id: 'salary', amount: 300000, large: '収入' }),
    tx({ id: 'car', amount: -128400, content: '架空自動車 車検', large: '自動車', middle: '車検・整備' }),
    tx({ id: 'food', amount: -3000 }),
    tx({ id: 'move', amount: -50000, isTransfer: true }),
    tx({ id: 'rent', date: '2025-11-25', amount: -98000, content: '架空不動産 家賃', large: '住宅', middle: '家賃' }),
  ];
  const rules: ExclusionRule[] = [...BUILTIN_RULES, { id: 'r', name: 'r', enabled: true, order: 10, cond: { content: { op: 'contains', value: '架空不動産' } }, createdAt: 0, updatedAt: 0 }];
  const excluded = computeExclusions(list, rules);
  const months = ymRange('2025-10', '2025-11');

  it('特別費の印がなければ、「特別費を除く」も今と同じ結果（同じ Map をそのまま使う）', () => {
    expect(excludeSpecial(excluded, new Set())).toBe(excluded);
    expect(monthlySeries(list, excludeSpecial(excluded, new Set()), months)).toEqual(monthlySeries(list, excluded, months));
  });

  it('印を付けても、支出の合計（特別費を含む）は変わらない。「除く」では特別費の分だけ減り、除外した明細は二重に引かない', () => {
    const before = totals(list, excluded);
    const special = new Set(['car', 'rent']);
    expect(totals(list, excluded)).toEqual(before);
    const without = monthlySeries(list, excludeSpecial(excluded, special), months);
    expect(without[0].expense).toBe(3000);
    expect(without[0].income).toBe(300000);
    // rent は除外ルールで外れているので、特別費を除いても 11 月は 0 のまま
    expect(without[1].expense).toBe(0);
    // 除外の印はそのまま（ルール ID）
    expect(excludeSpecial(excluded, special).get('rent')).toEqual(['r']);
  });
});

describe('特別費の候補', () => {
  it('金額が基準以上（ちょうど基準額を含む）。基準は変えられる', () => {
    const list = [tx({ id: 'just', amount: -30000 }), tx({ id: 'under', amount: -29999 })];
    expect(candidateIds(list)).toEqual(['just']);
    expect(candidateIds(list, none, new Set(), new Set(), 20000).sort()).toEqual(['just', 'under']);
  });

  it('大項目「特別な支出」、中項目に保険・税・車検を含むもの', () => {
    const list = [
      tx({ id: 'trip', large: '特別な支出', middle: '旅行', amount: -5000 }),
      tx({ id: 'ins', large: '保険', middle: '自動車保険', amount: -5000 }),
      tx({ id: 'tax', large: '税・社会保障', middle: '固定資産税', amount: -5000 }),
      tx({ id: 'shaken', large: '自動車', middle: '車検・整備', amount: -5000 }),
      tx({ id: 'gas', large: '自動車', middle: 'ガソリン', amount: -5000 }),
    ];
    expect(candidateIds(list).sort()).toEqual(['ins', 'shaken', 'tax', 'trip']);
    expect(findSpecialCandidates(list, none, new Set(), new Set(), 30000).find((c) => c.t.id === 'tax')?.reasons).toEqual(['category']);
  });

  it('同じ内容がデータ全体で年1回程度（どの年も1回・10か月以上あく）。数字の違い（年度）は無視する', () => {
    const list = [
      tx({ id: 'y1', date: '2024-05-20', content: '架空市 自動車税 2024年度', amount: -5000 }),
      tx({ id: 'y2', date: '2025-05-22', content: '架空市 自動車税 2025年度', amount: -5000 }),
      // 1回だけのもの・同じ年に2回のものは年1回ではない
      tx({ id: 'once', date: '2025-03-01', content: '架空の店', amount: -5000 }),
      tx({ id: 'w1', date: '2025-01-10', content: '架空クリーニング', amount: -5000 }),
      tx({ id: 'w2', date: '2025-12-10', content: '架空クリーニング', amount: -5000 }),
      tx({ id: 'w3', date: '2026-01-05', content: '架空クリーニング', amount: -5000 }),
    ];
    expect(candidateIds(list).sort()).toEqual(['y1', 'y2']);
    expect(findSpecialCandidates(list, none, new Set(), new Set(), 30000)[0].reasons).toEqual(['yearly']);
  });

  it('項目・年1回の条件は、金額が5,000円以上のときだけ（利息にかかる税・毎年の旅行先の電車賃などを出さない）', () => {
    expect(MIN_SPECIAL_AMOUNT).toBe(5000);
    const list = [
      tx({ id: 'tax11', content: '国税', large: '税・社会保障', middle: 'その他税・社会保障', amount: -11 }),
      tx({ id: 'tax5k', content: '架空市 住民税', large: '税・社会保障', middle: '住民税', amount: -5000 }),
      tx({ id: 'ins', content: '架空生命', large: '保険', middle: '生命保険', amount: -4999 }),
      tx({ id: 'r1', date: '2024-12-30', content: '架空駅一架空町', large: '交通費', middle: '電車', amount: -387 }),
      tx({ id: 'r2', date: '2025-12-30', content: '架空駅一架空町', large: '交通費', middle: '電車', amount: -387 }),
      tx({ id: 'f1', date: '2024-12-10', content: '架空カード 年会費', large: '通信費', middle: 'その他', amount: -4999 }),
      tx({ id: 'f2', date: '2025-12-10', content: '架空カード 年会費', large: '通信費', middle: 'その他', amount: -5000 }),
    ];
    expect(candidateIds(list).sort()).toEqual(['f2', 'tax5k']);
    // 基準額を下げれば、金額の条件では出る
    expect(candidateIds(list, none, new Set(), new Set(), 300).sort()).toEqual(['f1', 'f2', 'ins', 'r1', 'r2', 'tax5k']);
  });

  it('毎月の支払い（1年に5か月以上）は、金額や項目が当てはまっても出さない', () => {
    const rent = ['01', '02', '03', '04', '05'].map((m) => tx({ id: `rent${m}`, date: `2025-${m}-25`, content: '架空不動産 家賃', amount: -98000 }));
    const life = ['01', '02', '03', '04'].map((m) => tx({ id: `life${m}`, date: `2025-${m}-27`, content: '架空生命', large: '保険', middle: '生命保険', amount: -5000 }));
    expect(candidateIds([...rent, ...life]).sort()).toEqual(['life01', 'life02', 'life03', 'life04']);
  });

  it('毎月の支払いでも、いつもの金額（中央値）の2倍以上の明細は出す（入学金が入った月の学費など）', () => {
    const fee = ['05', '06', '07', '08', '09'].map((m) => tx({ id: `fee${m}`, date: `2026-${m}-27`, content: '架空学園 学費', amount: -54000 }));
    const first = tx({ id: 'first', date: '2026-04-27', content: '架空学園 学費', amount: -469350 });
    const twice = tx({ id: 'twice', date: '2026-10-27', content: '架空学園 学費', amount: -108000 });
    const under = tx({ id: 'under', date: '2026-11-27', content: '架空学園 学費', amount: -107999 });
    expect(candidateIds([...fee, first, twice, under])).toEqual(['twice', 'first']);
    expect(findSpecialCandidates([...fee, first], none, new Set(), new Set(), 30000)[0].reasons).toEqual(['amount']);
  });

  it('振替・計算対象外・除外・収入、特別費にした・「しない」にした明細は出さない。新しい順', () => {
    const list = [
      tx({ id: 'old', date: '2024-01-01', amount: -40000 }),
      tx({ id: 'new', date: '2025-01-01', amount: -40000, content: '別の店' }),
      tx({ id: 'move', amount: -40000, isTransfer: true }),
      tx({ id: 'nt', amount: -40000, isTarget: false }),
      tx({ id: 'ex', amount: -40000 }),
      tx({ id: 'income', amount: 40000 }),
      tx({ id: 'done', amount: -40000 }),
      tx({ id: 'no', amount: -40000 }),
    ];
    const excluded = new Map([['ex', ['r']]]);
    expect(candidateIds(list, excluded, new Set(['done']), new Set(['no']))).toEqual(['new', 'old']);
  });
});

describe('同じ内容の明細', () => {
  it('数字・空白の違いは無視し、収入・振替は含めない', () => {
    const t = tx({ id: 'a', content: '架空損保 年払い 2025' });
    const list = [
      t,
      tx({ id: 'b', content: '架空損保　年払い 2024' }),
      tx({ id: 'c', content: '架空損保 年払い', isTransfer: true }),
      tx({ id: 'd', content: '架空損保 年払い', amount: 100 }),
      tx({ id: 'e', content: '別の損保 年払い' }),
    ];
    expect(sameContentIds(list, t).sort()).toEqual(['a', 'b']);
  });

  it('数字だけの内容は、まったく同じ内容だけをまとめる', () => {
    const t = tx({ id: 'a', content: '1234' });
    expect(sameContentIds([t, tx({ id: 'b', content: '1234' }), tx({ id: 'c', content: '5678' })], t).sort()).toEqual(['a', 'b']);
  });
});

describe('特別費の一覧・カレンダー・積立目安', () => {
  const list = [
    tx({ id: 'tax24', date: '2024-05-20', content: '架空市 自動車税', amount: -34500 }),
    tx({ id: 'tax25', date: '2025-05-21', content: '架空市 自動車税', amount: -34500 }),
    tx({ id: 'tax26', date: '2026-05-20', content: '架空市 自動車税', amount: -36000 }),
    tx({ id: 'car23', date: '2023-09-10', content: '架空自動車 車検', amount: -120000 }),
    tx({ id: 'car25', date: '2025-09-14', content: '架空自動車 車検', amount: -128400 }),
    tx({ id: 'fridge', date: '2026-07-02', content: '架空電機 冷蔵庫', amount: -168000 }),
    tx({ id: 'ex', date: '2026-07-03', content: '架空電機 冷蔵庫', amount: -168000 }),
    tx({ id: 'other', date: '2026-07-04', amount: -1000 }),
  ];
  const special = new Set(['tax24', 'tax25', 'tax26', 'car23', 'car25', 'fridge', 'ex']);
  const excluded = new Map([['ex', ['r']]]);
  const items = specialTransactions(list, special, excluded);

  it('除外した明細は一覧に入らない。年ごとに合計する（新しい年が先）', () => {
    expect(items.map((t) => t.id).sort()).toEqual(['car23', 'car25', 'fridge', 'tax24', 'tax25', 'tax26']);
    const years = specialByYear(items);
    expect(years.map((y) => [y.year, y.total, y.items.length])).toEqual([
      ['2026', 204000, 2],
      ['2025', 162900, 2],
      ['2024', 34500, 1],
      ['2023', 120000, 1],
    ]);
    expect(years[0].items.map((t) => t.id)).toEqual(['fridge', 'tax26']);
  });

  it('カレンダー：同じ内容は1行にまとめ、金額は直近の年', () => {
    const cal = specialCalendar(items);
    expect(cal).toHaveLength(12);
    expect(cal[0]).toEqual([]);
    expect(cal[4]).toEqual([{ key: expect.any(String), label: '架空市 自動車税', years: ['2024', '2025', '2026'], latestAmount: 36000, ids: ['tax24', 'tax25', 'tax26'] }]);
    expect(cal[8][0]).toMatchObject({ years: ['2023', '2025'], latestAmount: 128400 });
    expect(cal[6].map((e) => e.label)).toEqual(['架空電機 冷蔵庫']);
  });

  it('出た年の表示', () => {
    expect(formatYears(['2025'])).toBe('2025年');
    expect(formatYears(['2024', '2025', '2026'])).toBe('2024〜2026年 毎年');
    expect(formatYears(['2023', '2025', '2026'])).toBe('2023・2025・2026年');
  });

  it('積立目安：データの最新の月までの N 年（N×12か月）の合計 ÷ N ÷ 12', () => {
    const r = monthlyReserve(items, 3, '2023-01', '2026-10');
    expect(r).toMatchObject({ fromYm: '2023-11', toYm: '2026-10', months: 36 });
    // 2023-09 の車検は期間外
    expect(r?.total).toBe(34500 + 34500 + 36000 + 128400 + 168000);
    expect(r?.yearlyAverage).toBeCloseTo((r?.total ?? 0) / 3);
    expect(r?.monthly).toBeCloseTo((r?.total ?? 0) / 36);
  });

  it('積立目安：データが N 年より短いときは、データのある月数で割る。データがなければ null', () => {
    const r = monthlyReserve(items, 5, '2025-01', '2026-10');
    expect(r).toMatchObject({ fromYm: '2025-01', months: 22 });
    expect(monthlyReserve([], 3, '', '')).toBeNull();
    expect(monthlyReserve([], 3, '2026-01', '2026-10')?.monthly).toBe(0);
  });
});

describe('うち特別費（0.12.2）', () => {
  const list = [
    tx({ id: 'a', date: '2026-04-27', amount: -469350 }),
    tx({ id: 'b', date: '2026-05-27', amount: -54000 }),
    tx({ id: 'c', date: '2026-05-28', amount: -1000 }),
    tx({ id: 'inc', date: '2026-05-01', amount: 1000 }),
  ];
  it('特別費の合計と月ごとの特別費。除外された明細（active に入らない）・収入は数えない', () => {
    const active = activeSpecialIds(new Set(['a', 'b', 'inc']), new Map([['b', ['r']]]));
    expect(specialSum(list, active)).toBe(469350);
    expect(specialByMonth(list, active, ['2026-03', '2026-04', '2026-05'])).toEqual([0, 469350, 0]);
    expect(specialSum(list, new Set())).toBe(0);
  });
  it('支出の合計 − うち特別費 は、「特別費を除いた」集計と一致する', () => {
    const active = new Set(['a']);
    const months = ['2026-04', '2026-05'];
    const all = monthlySeries(list, none, months);
    const without = monthlySeries(list, excludeSpecial(none, active), months);
    const sp = specialByMonth(list, active, months);
    expect(all.map((p, i) => p.expense - sp[i])).toEqual(without.map((p) => p.expense));
  });
});
