import { createElement, lazy, type ComponentType } from 'react';

/**
 * 動的 import（遅延読み込みの部品）を、失敗したら少し待って読み直す（#88）。
 * 電波の悪いときや、サービスワーカーにまだ入っていないときの一時的な失敗のため。読み直しは retries 回だけ
 */
export async function retryImport<T>(loader: () => Promise<T>, retries = 1, delayMs = 800, wait: (ms: number) => Promise<void> = sleep): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await loader();
    } catch (e) {
      if (i >= retries) throw e;
      await wait(delayMs);
    }
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

const failedResets = new Set<() => void>();

/**
 * 読み込みに失敗した lazyRetry の部品を、次に描くときに読み込み直すようにする（Error Boundary の「もう一度読み込む」から呼ぶ）。
 * 失敗した直後に作り直すと、React がエラーの画面を出す前に描き直すたびに読み込みが走るので、ここでまとめて作り直す
 */
export function resetFailedLazies() {
  const resets = [...failedResets];
  failedResets.clear();
  for (const reset of resets) reset();
}

/**
 * React の lazy の代わり。読み込みに失敗したら1回だけ読み直し、それでも失敗したらエラーを投げる（Error Boundary が受け止める）。
 * Error Boundary の「もう一度読み込む」で描き直すと、もう一度読み込みを試す
 */
export function lazyRetry<P extends object>(loader: () => Promise<ComponentType<P>>): ComponentType<P> {
  const make = () =>
    lazy(() =>
      retryImport(loader).then(
        (c) => ({ default: c }),
        (e) => {
          failedResets.add(reset);
          throw e;
        },
      ),
    );
  let current = make();
  function reset() {
    current = make();
  }
  function Lazy(props: P) {
    return createElement(current as unknown as ComponentType<P>, props);
  }
  return Lazy;
}
