# UI errors (RiverOfPain web)

The web app surfaces failures as **`UserFacingError`** values (see `packages/web/src/user-facing-error.ts`). Every user-visible error is meant to include:

1. **Summary** — short title (what failed).
2. **Advice** — what to try next (commands, tabs to open, files to check).
3. **Technical details** — expandable JSON with HTTP status, API `code`, `details`, response snippets, and URLs. Use **Copy technical details** when reporting bugs or pasting into Cursor.

API routes return JSON shaped like:

```json
{
  "error": "Human-readable message",
  "code": "OPTIONAL_MACHINE_CODE",
  "details": { }
}
```

Common codes:

| Code | Meaning |
|------|---------|
| `OBJECTIVES_FILE_MISSING` | `OBJECTIVES.md` (or legacy `OUTCOMES.md`) is missing at the **active** project root. |
| `OBJECTIVES_READ_FAILED` | File exists but could not be read. |
| `CONSTRAINTS_FILE_MISSING` | `CONSTRAINTS.md` is missing at the active project root. |
| `CONSTRAINTS_READ_FAILED` | Constraints file could not be read. |

When adding new API errors, always return a **non-empty** `error` string and prefer a stable `code` plus structured `details` (paths, ids) so the UI can give specific advice.
