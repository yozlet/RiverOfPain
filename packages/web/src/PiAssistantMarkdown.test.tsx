import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PiAssistantMarkdown } from "./PiAssistantMarkdown";

describe("PiAssistantMarkdown", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders a heading from markdown", () => {
    render(<PiAssistantMarkdown text={"# Hello Pi\n"} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Hello Pi" }),
    ).toBeInTheDocument();
  });

  it("renders a fenced code block with copy control", () => {
    const md = "```ts\nconst x = 1\n```";
    const { container } = render(<PiAssistantMarkdown text={md} />);
    const root = container.querySelector(".pi-md");
    expect(root).toBeTruthy();
    expect(within(root as HTMLElement).getByText("const x = 1")).toBeInTheDocument();
    expect(
      within(root as HTMLElement).getByRole("button", { name: /copy code/i }),
    ).toBeInTheDocument();
  });

  it("does not render raw HTML tags from markdown as live DOM", () => {
    render(
      <PiAssistantMarkdown
        text={'<img data-test-injection alt="" src="about:blank" />'}
      />,
    );
    expect(document.querySelector("img[data-test-injection]")).toBeNull();
  });

  it("copies fenced code to the clipboard when Copy is activated", async () => {
    const md = "```\nline one\nline two\n```";
    render(<PiAssistantMarkdown text={md} />);
    const btn = screen.getByRole("button", { name: /copy code/i });
    fireEvent.click(btn);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      "line one\nline two",
    );
  });
});
