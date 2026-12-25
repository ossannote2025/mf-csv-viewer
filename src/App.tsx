import { useEffect } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Page } from './components/Page';
import { TabBar } from './components/TabBar';
import { SaveErrorDialog } from './components/SaveErrorDialog';
import { UpdateBanner } from './components/UpdateBanner';
import { Onboarding } from './features/onboarding/Onboarding';
import { DoubleCountSheet } from './features/doubleCount/DoubleCountSheet';
import { ImportDialogs } from './features/settings/ImportDialogs';
import { MissingSheet } from './features/settings/MissingSheet';
import { RescueScreen } from './features/settings/RescueScreen';
import { SettingsTab } from './features/settings/SettingsTab';
import { SummaryTab } from './features/summary/SummaryTab';
import { ReviewTab } from './features/review/ReviewTab';
import { TransactionsTab } from './features/transactions/TransactionsTab';
import { MonthlyPrintReport } from './features/report/MonthlyPrintReport';
import { useAppStore } from './store/useAppStore';

const TAB_TITLES = { transactions: '明細', summary: '集計', review: '見直し', settings: '設定' } as const;

export default function App() {
  const status = useAppStore((s) => s.status);
  const loadError = useAppStore((s) => s.loadError);
  const tab = useAppStore((s) => s.tab);
  const hasData = useAppStore((s) => s.transactions.length > 0);
  const init = useAppStore((s) => s.init);
  const reportYm = useAppStore((s) => s.reportYm);

  useEffect(() => {
    void init();
  }, [init]);

  // タブを切り替えたら先頭に戻す。明細タブの「‹ 集計」で戻ったときは、移る前の位置に戻す（0.16.0）
  useEffect(() => {
    const { restoreScroll, clearRestoreScroll } = useAppStore.getState();
    if (restoreScroll === null) {
      window.scrollTo(0, 0);
      return;
    }
    clearRestoreScroll();
    window.scrollTo(0, restoreScroll);
    // グラフなどの高さが決まるのを待ってから、もう一度合わせる
    const id = requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, restoreScroll)));
    return () => cancelAnimationFrame(id);
  }, [tab]);

  // 最初の画面で取り込んだあと（スクロールした位置のまま明細に切り替わるので）も先頭に戻す
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hasData]);

  let content;
  if (status === 'loading') {
    content = <p className="py-24 text-center text-muted">読み込み中…</p>;
  } else if (status === 'error') {
    content = <RescueScreen message={loadError ?? ''} />;
  } else if (!hasData) {
    // データがないあいだは最初の画面だけ（下のタブも出さない。復元は最初の画面から。#73）
    content = (
      <Page title="CSV取り込み">
        <Onboarding />
      </Page>
    );
  } else {
    // タブの中身でエラーが起きても、そのタブだけに「表示できませんでした」を出し、下のタブは使えるままにする（#88）
    content = (
      <ErrorBoundary page={TAB_TITLES[tab]} resetKey={tab}>
        {tab === 'transactions' ? <TransactionsTab /> : tab === 'summary' ? <SummaryTab /> : tab === 'review' ? <ReviewTab /> : <SettingsTab />}
      </ErrorBoundary>
    );
  }

  return (
    <>
      {content}
      {status === 'ready' && hasData && <TabBar />}
      {status === 'ready' && <DoubleCountSheet />}
      {status === 'ready' && <MissingSheet />}
      {status === 'ready' && hasData && reportYm && <MonthlyPrintReport ym={reportYm} />}
      <ImportDialogs />
      <SaveErrorDialog />
      <UpdateBanner aboveTabBar={status === 'ready' && hasData} />
    </>
  );
}
