/**
 * 端末への保存（IndexedDB への書き込み）の失敗（0.18.6。#103）。
 * 画面のボタンは保存の結果を待たずに呼んでいるものが多いので、失敗したらこの種類のエラーを投げ、
 * App の unhandledrejection でまとめて受け止めて案内を出す（SaveErrorDialog）。
 * ほかのエラー（共有シートなど）と見分けるために、専用の種類にしている
 */
export class SaveError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'SaveError';
  }
}

/** 書き込みの関数を、失敗したら SaveError を投げるようにする */
export function saving<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      throw new SaveError(e);
    }
  };
}
