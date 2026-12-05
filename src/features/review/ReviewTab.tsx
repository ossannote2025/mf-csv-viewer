import { Segmented } from '../../components/Chips';
import { Card, Page } from '../../components/Page';
import { countCandidates } from '../../lib/doubleCount';
import { useAppStore, type ReviewMode } from '../../store/useAppStore';
import { DoubleCountPanel } from '../doubleCount/DoubleCountSheet';
import { SpecialView } from '../special/SpecialView';
import { RecurringView } from '../summary/RecurringView';

/**
 * 見直しタブ（0.14.0）：候補を見て、印を付けたり選んだりする作業を1か所に集めた。
 * 固定費・特別費は集計タブから、二重計上は設定タブ（除外ルールの中のシート）から移した
 */
export function ReviewTab() {
  const mode = useAppStore((s) => s.reviewMode);
  const setMode = useAppStore((s) => s.setReviewMode);
  const hasDoubleCount = useAppStore((s) => countCandidates(s.doubleCount).total > 0);
  const options: { value: ReviewMode; label: string; dot?: string }[] = [
    { value: 'recurring', label: '固定費' },
    { value: 'special', label: '特別費' },
    // 候補があるときは印を付ける（0.14.1）。下のメニューの印と同じく、合計が間違っているかもしれない二重計上だけ。
    // 固定費・特別費は選ばなくても合計は正しいので付けない（3つとも付くとにぎやかになるだけ。ユーザーが選択）。
    // 件数は出さない（引き落としは明細ごとに数えるので、169 のような大きな数になるため）
    { value: 'doubleCount', label: '二重計上', dot: hasDoubleCount ? '候補があります' : undefined },
  ];
  return (
    <Page title="見直し" sub={<Segmented value={mode} onChange={setMode} tone="onHeader" options={options} />}>
      {mode === 'recurring' ? (
        <RecurringView />
      ) : mode === 'special' ? (
        <SpecialView />
      ) : (
        <Card>
          <DoubleCountPanel />
        </Card>
      )}
    </Page>
  );
}
