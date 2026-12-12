import type { ComponentType } from 'react';
import { backupIsStale } from '../lib/backup';
import { countCandidates } from '../lib/doubleCount';
import { hasOwnTransactions } from '../lib/sample';
import { useAppStore, type Tab } from '../store/useAppStore';
import { GearIcon, ListIcon, ReviewIcon, SumIcon } from './Icons';

const TABS: { id: Tab; label: string; Icon: ComponentType<{ className?: string }> }[] = [
  { id: 'transactions', label: '明細', Icon: ListIcon },
  { id: 'summary', label: '集計', Icon: SumIcon },
  { id: 'review', label: '見直し', Icon: ReviewIcon },
  { id: 'settings', label: '設定', Icon: GearIcon },
];

export function TabBar() {
  const tab = useAppStore((s) => s.tab);
  const setTab = useAppStore((s) => s.setTab);
  // バックアップが30日以上前（または未実施）なら設定タブに印を付ける。サンプルの明細だけなら付けない（#76）
  const needBackup = useAppStore((s) => backupIsStale(s.meta.lastBackupAt, hasOwnTransactions(s.transactions)));
  // 二重計上の候補があるときは見直しタブに印を付ける
  const hasDoubleCount = useAppStore((s) => countCandidates(s.doubleCount).total > 0);
  const notices: Partial<Record<Tab, string>> = {
    settings: needBackup ? 'バックアップをおすすめします' : undefined,
    review: hasDoubleCount ? '二重計上の候補があります' : undefined,
  };
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur" aria-label="メインメニュー">
      <ul className="mx-auto flex max-w-3xl">
        {TABS.map(({ id, label, Icon }) => {
          const active = id === tab;
          return (
            <li key={id} className="flex-1">
              <button
                type="button"
                onClick={() => setTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] ${active ? 'font-bold text-accent' : 'text-muted'}`}
              >
                <span className="relative">
                  <Icon className="size-6" />
                  {notices[id] && (
                    <span className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-amber-500 ring-2 ring-surface" aria-label={notices[id]} />
                  )}
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
