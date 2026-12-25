import { useEffect, type ReactNode } from 'react';
import { CloseIcon } from './Icons';
import { useDialogFocus } from './useDialogFocus';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/** 画面下からせり出すシート（PCでは中央のダイアログ） */
export function Sheet({ open, title, onClose, children, footer }: Props) {
  const { rootRef, titleRef } = useDialogFocus(open, onClose);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;
  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative flex max-h-[90dvh] w-full flex-col rounded-t-2xl bg-surface shadow-xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-line px-4">
          <h2 ref={titleRef} tabIndex={-1} className="py-3 text-base font-bold outline-none">{title}</h2>
          <button type="button" onClick={onClose} className="-mr-2 flex size-11 items-center justify-center text-muted" aria-label="閉じる">
            <CloseIcon />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3">{children}</div>
        {footer && <div className="pb-safe border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}
