import { useLayoutEffect, useRef } from "react";
import {
  isNearBottom,
  NEAR_BOTTOM_THRESHOLD_PX,
  scrollBehaviorForMotion,
} from "./chatScroll";
import { PiStreamView } from "./PiStreamView";
import type { PiStreamBlock } from "./piStreamModel";

/**
 * Scrollable transcript region: sticks to bottom while streaming if the user
 * has not scrolled up; `sendSeq` bumps re-assert follow-after-send.
 */
export function PiStreamViewport({
  blocks,
  sendSeq,
}: {
  blocks: PiStreamBlock[];
  sendSeq: number;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const prevSendSeqRef = useRef<number | null>(null);

  const onScroll = () => {
    const el = viewportRef.current;
    if (!el) return;
    stickToBottomRef.current = isNearBottom(
      el.scrollTop,
      el.scrollHeight,
      el.clientHeight,
      NEAR_BOTTOM_THRESHOLD_PX,
    );
  };

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    if (
      prevSendSeqRef.current !== null &&
      sendSeq !== prevSendSeqRef.current
    ) {
      stickToBottomRef.current = true;
    }
    prevSendSeqRef.current = sendSeq;

    if (!stickToBottomRef.current) return;

    el.scrollTo({
      top: el.scrollHeight,
      behavior: scrollBehaviorForMotion(),
    });
  }, [blocks, sendSeq]);

  return (
    <div
      ref={viewportRef}
      className="pi-session-stream-viewport"
      onScroll={onScroll}
      role="region"
      aria-label="Pi conversation"
    >
      <PiStreamView blocks={blocks} layout="embedded" />
    </div>
  );
}
