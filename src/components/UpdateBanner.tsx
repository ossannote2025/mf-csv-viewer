import { useRegisterSW } from 'virtual:pwa-register/react';
import { watchForUpdates } from '../lib/updateCheck';

/** 新しいバージョンが配信されたときの案内 */
export function UpdateBanner({ aboveTabBar = true }: { aboveTabBar?: boolean }) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) watchForUpdates(() => registration.update());
    },
  });

  if (!needRefresh) return null;
  return (
    <div
      className={`fixed inset-x-0 z-50 px-4 pb-2 ${aboveTabBar ? 'bottom-[calc(4rem+env(safe-area-inset-bottom))]' : 'bottom-[env(safe-area-inset-bottom)]'}`}
      role="status"
    >
      <div className="mx-auto flex max-w-lg items-center gap-2 rounded-xl bg-ink p-3 text-sm text-surface shadow-lg">
        <p className="flex-1">新しいバージョンがあります</p>
        <button type="button" onClick={() => setNeedRefresh(false)} className="h-11 px-2 text-surface/70">
          あとで
        </button>
        <button type="button" onClick={() => void updateServiceWorker(true)} className="h-11 rounded-lg bg-accent px-4 font-bold text-on-accent">
          更新
        </button>
      </div>
    </div>
  );
}
