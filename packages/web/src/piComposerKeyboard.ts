export type KeyEventLike = {
  key: string;
  shiftKey: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
};

/** Shift+Enter sends; plain Enter is newline. Ignore when modifier chords would clash. */
export function shouldSendOnShiftEnter(ev: KeyEventLike): boolean {
  if (ev.key !== "Enter" || !ev.shiftKey) return false;
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return false;
  return true;
}
