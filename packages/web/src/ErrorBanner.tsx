import { useState } from "react";
import { UI_ERRORS_DOC_PATH, type UserFacingError } from "./user-facing-error";

export function ErrorBanner({
  error,
  variant = "default",
}: {
  error: UserFacingError | null;
  variant?: "default" | "compact";
}) {
  const [copied, setCopied] = useState(false);
  if (!error) return null;

  const debugJson = JSON.stringify(
    {
      summary: error.summary,
      message: error.message,
      ...error.debug,
    },
    null,
    2,
  );

  const copy = () => {
    void navigator.clipboard.writeText(debugJson).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  if (variant === "compact") {
    return (
      <div className="error-banner error-banner--compact" role="alert">
        <p className="error-banner-advice">
          <strong>{error.summary}</strong> {error.advice}
        </p>
        <p className="meta error-banner-doc">
          Deeper context: <code>{UI_ERRORS_DOC_PATH}</code> in this repo.{" "}
          <button type="button" className="link-button" onClick={copy}>
            {copied ? "Copied" : "Copy technical details"}
          </button>
        </p>
        <details className="error-banner-details">
          <summary>Technical details</summary>
          <pre className="error-banner-pre">{debugJson}</pre>
        </details>
      </div>
    );
  }

  return (
    <div className="error-banner" role="alert">
      <h2 className="error-banner-title">{error.summary}</h2>
      <p className="error-banner-advice">{error.advice}</p>
      <p className="meta error-banner-doc">
        More on how we surface errors: <code>{UI_ERRORS_DOC_PATH}</code> in the
        repository. Expand <strong>Technical details</strong> for HTTP status,
        API codes, and response snippets to paste into issues or Cursor.
      </p>
      <div className="error-banner-actions">
        <button type="button" className="secondary" onClick={copy}>
          {copied ? "Copied" : "Copy technical details"}
        </button>
      </div>
      <details className="error-banner-details">
        <summary>Technical details</summary>
        <pre className="error-banner-pre">{debugJson}</pre>
      </details>
    </div>
  );
}
