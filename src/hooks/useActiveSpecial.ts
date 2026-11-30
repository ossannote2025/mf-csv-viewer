import { useMemo } from 'react';
import { activeSpecialIds } from '../lib/special';
import { useAppStore } from '../store/useAppStore';

/** 集計で特別費として数える明細の ID（除外された明細は除外を優先して入れない） */
export function useActiveSpecial(): Set<string> {
  const special = useAppStore((s) => s.special);
  const excluded = useAppStore((s) => s.excluded);
  return useMemo(() => activeSpecialIds(special, excluded), [special, excluded]);
}
