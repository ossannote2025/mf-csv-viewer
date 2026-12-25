import { useEffect, useRef } from 'react';

interface OpenDialog {
  root: HTMLElement;
  title: HTMLElement | null;
}

/** 開いているシート・ダイアログ（あとから開いた、上に重なっているものが最後） */
const stack: OpenDialog[] = [];

/** 最後に押したボタン。Safari はボタンを押してもフォーカスを移さないので、戻り先を activeElement だけでは決められない */
let lastPressed: HTMLElement | null = null;
/** 最後の操作がキーボードか（タップ・クリックで閉じたときに、戻り先に枠線を出さないため） */
let usingKeyboard = false;

if (typeof document !== 'undefined') {
  const onPress = (e: Event) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>('button, a[href], summary') : null;
    if (button) lastPressed = button;
  };
  document.addEventListener(
    'pointerdown',
    (e) => {
      usingKeyboard = false;
      onPress(e);
    },
    true,
  );
  document.addEventListener('click', onPress, true);
  document.addEventListener('keydown', () => (usingKeyboard = true), true);
}

/** Tab キーで選べる、見えている部品 */
function tabbables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]')].filter((el) => {
    if (el.tabIndex < 0 || el.matches(':disabled')) return false;
    // ラジオボタンは、選んでいる1つだけが Tab キーの対象
    if (el instanceof HTMLInputElement && el.type === 'radio' && !el.checked) return false;
    // 閉じた折りたたみの中も除く（checkVisibility は Safari 17.4 から）
    return el.checkVisibility?.() ?? el.getClientRects().length > 0;
  });
}

function focusQuietly(el: HTMLElement) {
  if (!usingKeyboard) {
    el.setAttribute('data-quiet-focus', '');
    el.addEventListener('blur', () => el.removeAttribute('data-quiet-focus'), { once: true });
  }
  el.focus({ preventScroll: true });
}

/**
 * シート・ダイアログのフォーカス（#92）。返した ref を、外側の要素と見出し（tabIndex={-1}）に付けて使う。
 * - 開いたら見出しに移す（読み上げが題名から始まる。「削除」などを Enter で誤って押さない。入力欄に移すと iPhone のキーボードが出るため、移さない）
 * - 開いているあいだは、Tab キーで外に出ない。Esc キーは一番上のものだけに効く
 * - 閉じたら、開く前のボタンに戻す（消えているときは、下に残っているシートの見出し）
 * シートはタブの中身の内側に描かれるため、後ろの画面に inert を付ける方法は使わない（シート自身も止まる）
 */
export function useDialogFocus(open: boolean, onEscape?: () => void) {
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const escapeRef = useRef(onEscape);
  useEffect(() => {
    escapeRef.current = onEscape;
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!open || !root) return;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body ? active : lastPressed;
    const entry: OpenDialog = { root, title: titleRef.current };
    stack.push(entry);
    entry.title?.focus({ preventScroll: true });

    const isTop = () => stack[stack.length - 1] === entry;
    let tab: 'forward' | 'back' | null = null;

    const onKeyDown = (e: KeyboardEvent) => {
      // 重なっているときは一番上だけ。日本語の変換中の Esc・Tab は、変換の操作なので使わない
      if (!isTop() || e.isComposing) return;
      if (e.key === 'Escape') {
        // 同じ Esc で、下のシートまで閉じないようにする
        e.stopImmediatePropagation();
        escapeRef.current?.();
        return;
      }
      tab = e.key === 'Tab' ? (e.shiftKey ? 'back' : 'forward') : null;
      if (!tab) return;
      const items = tabbables(root);
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      const outside = !root.contains(current);
      if (!first || !last) {
        e.preventDefault();
      } else if (tab === 'forward' && (outside || current === last)) {
        e.preventDefault();
        first.focus();
      } else if (tab === 'back' && (outside || current === first || current === entry.title)) {
        e.preventDefault();
        last.focus();
      }
    };
    // ブラウザの設定で Tab キーがボタンを飛ばすとき（Mac の Safari など）も、外に出たら中に戻す
    const onFocusIn = (e: FocusEvent) => {
      if (!tab || !isTop() || root.contains(e.target as Node)) return;
      const items = tabbables(root);
      items[tab === 'back' ? items.length - 1 : 0]?.focus();
    };
    const onPointerDown = () => (tab = null);

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', onPointerDown);
      stack.splice(stack.indexOf(entry), 1);

      // 閉じたあと、別の部品にフォーカスが移っていれば動かさない
      const now = document.activeElement;
      if (now && now !== document.body && !root.contains(now)) return;
      const below = stack[stack.length - 1];
      if (opener?.isConnected && !opener.matches(':disabled') && (!below || below.root.contains(opener))) focusQuietly(opener);
      else below?.title?.focus({ preventScroll: true });
    };
  }, [open]);

  return { rootRef, titleRef };
}
