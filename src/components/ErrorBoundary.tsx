import { Component, type ErrorInfo, type ReactNode } from 'react';
import { resetFailedLazies } from '../lib/lazyRetry';
import { Card, Page } from './Page';

type Props = {
  children: ReactNode;
  /** タブの中身全体を包むときに渡す（ヘッダーごと消えるので、このタイトルのヘッダーを出す） */
  page?: string;
  /** アプリ全体を包む一番外側（タブも出せないので、アプリごと読み込み直す） */
  root?: boolean;
  /** この値が変わったら、エラーの表示を消して描き直す（タブ・画面・月を切り替えたとき） */
  resetKey?: unknown;
};

/**
 * 画面の一部でエラーが起きても、アプリ全体が真っ白にならないようにする（#88）。
 * エラーのときは、その部分だけに「表示できませんでした」と「もう一度読み込む」を出す（下のタブは使えるまま）
 */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.retry();
  }

  /** 描き直す（読み込みに失敗した部品は、読み込み直す） */
  retry() {
    resetFailedLazies();
    this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const { root, page } = this.props;
    const card = (
      <Card>
        <p className="font-bold text-danger" role="alert">
          表示できませんでした
        </p>
        <p className="mt-2 text-sm leading-relaxed">
          {root ? '一時的な不具合なら、アプリを読み込み直すと直ることがあります。' : '電波の状態が悪いときなどに起こることがあります。もう一度読み込むと直ることがあります。'}
        </p>
        <p className="mt-2 text-xs leading-relaxed break-words text-muted">{error.message}</p>
        <button
          type="button"
          onClick={() => (root ? window.location.reload() : this.retry())}
          className="mt-4 h-12 w-full rounded-xl bg-accent font-bold text-on-accent"
        >
          {root ? 'アプリを読み込み直す' : 'もう一度読み込む'}
        </button>
        {!root && (
          // 端末によっては、一度失敗した部品はページを読み込み直すまで読めないことがあるため
          <button type="button" onClick={() => window.location.reload()} className="mt-2 h-11 w-full rounded-xl bg-bg text-sm font-medium text-accent">
            直らないときは、アプリを読み込み直す
          </button>
        )}
      </Card>
    );
    if (root || page) return <Page title={page ?? 'エラー'}>{card}</Page>;
    return card;
  }
}
