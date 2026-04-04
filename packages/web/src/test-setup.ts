import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

/* jsdom: scrollTo is used by PiStreamViewport; real browsers always have it. */
if (
  typeof HTMLElement !== "undefined" &&
  typeof HTMLElement.prototype.scrollTo !== "function"
) {
  HTMLElement.prototype.scrollTo = function (
    options?: ScrollToOptions | number,
    y?: number,
  ) {
    if (typeof options === "object" && options) {
      if (options.top != null) this.scrollTop = options.top;
      if (options.left != null) this.scrollLeft = options.left;
    } else if (typeof options === "number") {
      this.scrollTop = options;
      this.scrollLeft = y ?? 0;
    }
  };
}

afterEach(() => {
  cleanup();
});
