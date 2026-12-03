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
  const doubleCount = useAppStore((s) => countCandidates(s.doubleCount).total);
  const options: { value: ReviewMode; label: string }[] = [
    { value: 'recurring', label: '固定費' },
    { value: 'special', label: '特別費' },
    // 候補があるときは件数を添える（タブの印だけでは、どこに候補があるか分からないため）
    { value: 'doubleCount', label: doubleCount > 0 ? `二重計上 ${doubleCount}` : '二重計上' },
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
