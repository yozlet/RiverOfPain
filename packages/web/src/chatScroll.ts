/** Pixels from the bottom of a scroll container to still count as "at bottom" for auto-follow. */
export const NEAR_BOTTOM_THRESHOLD_PX = 48;

/**
 * Whether the scroll position is within `thresholdPx` of the bottom edge.
 * When there is no overflow (`scrollHeight <= clientHeight`), counts as at bottom.
 */
export function isNearBottom(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  thresholdPx: number,
): boolean {
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  return maxScroll - scrollTop <= thresholdPx;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function scrollBehaviorForMotion(): ScrollBehavior {
  return prefersReducedMotion() ? "auto" : "smooth";
}
