import type { CSSProperties } from "react";
import { shouldSendOnShiftEnter } from "./piComposerKeyboard";

export function PiComposerTextarea({
  value,
  onChange,
  onShiftEnterSend,
  canSend,
  disabled,
  id,
  className,
  style,
  spellCheck = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onShiftEnterSend: () => void;
  /** Same guards as Send (e.g. connected + non-empty message). */
  canSend: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  style?: CSSProperties;
  spellCheck?: boolean;
}) {
  return (
    <textarea
      id={id}
      className={className}
      style={style}
      value={value}
      disabled={disabled}
      spellCheck={spellCheck}
      aria-label="Message to Pi"
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (shouldSendOnShiftEnter(e) && canSend) {
          e.preventDefault();
          onShiftEnterSend();
        }
      }}
    />
  );
}
