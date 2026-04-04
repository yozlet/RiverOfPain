import { isValidElement } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

function flattenText(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(flattenText).join("");
  }
  if (isValidElement(node)) {
    const ch = (node.props as { children?: React.ReactNode }).children;
    return flattenText(ch);
  }
  return "";
}

function normalizeCodeForCopy(raw: string): string {
  return raw.replace(/\n+$/, "");
}

function MarkdownPre({ children }: { children?: React.ReactNode }) {
  const codeText = normalizeCodeForCopy(flattenText(children));
  return (
    <div className="pi-md-code-block">
      <div className="pi-md-code-toolbar">
        <button
          type="button"
          className="secondary pi-md-copy"
          onClick={() => {
            void navigator.clipboard?.writeText(codeText);
          }}
        >
          Copy code
        </button>
      </div>
      <pre className="pi-md-pre">{children}</pre>
    </div>
  );
}

const markdownComponents = {
  pre: MarkdownPre,
};

export function PiAssistantMarkdown({ text }: { text: string }) {
  return (
    <div className="pi-md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
