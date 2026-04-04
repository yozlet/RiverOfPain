# Sandbox strategy (macOS / local v1)

## Decision

**Primary v1 approach: managed workspace directory**

1. **`SANDBOX_MODE=copy` (default)**  
   - Before each Pi session, the backend copies the **project root** into `os.tmpdir()/riverofpain-sandboxes/<projectKey>/<sessionId>/` (excluding `node_modules`, `.git`, `.riverofpain`, `dist`, `build` to keep copies fast). The copy **cannot** live under the project root: Node’s `fs.cpSync` rejects “copy directory into its own subdirectory.”  
   - Pi’s session **`cwd`** is that directory (embedded in-process by default, or a subprocess if `RIVEROFPAIN_PI_SUBPROCESS=1`; see [`PI_LLM.md`](PI_LLM.md#how-riverofpain-runs-pi-embedded-vs-subprocess)). A root **`.env`** file is **included** in the copy so tools that read `.env` from `cwd` still see it; the server also loads `.env` at startup and passes matching keys through `process.env` to Pi.  
   - **Git / credentials**: the copy **excludes `.git`** in v1; Pi operates on a plain tree. Reconcile changes manually or via future “apply patch back” workflow. This avoids leaking host credentials into the sandbox.  
   - **Trade-off**: No `git push` from inside sandbox without a later enhancement.

2. **`SANDBOX_MODE=workspace` (dogfood / dev)**  
   - Pi’s `cwd` is the **repository root** (RiverOfPain itself).  
   - **Use when**: **Same practice on the tool** (steering this product with its own O&C) or when you accept weaker filesystem isolation. Prefer a **working clone** rather than the checkout that is simultaneously running the API server.  
   - Still satisfies **C-isolation** in the letter “managed sandbox root” = repo root as declared root, not `$HOME`.

## Apply-back from `copy` sandboxes (design)

`copy` mode deliberately omits `.git` and keeps Pi off the host working tree. To reconcile edits back into a real repository:

1. **Diff-oriented workflow:** From the temp sandbox path (shown in the Pi session stream as `[sandbox] cwd=…`), generate a patch (e.g. `diff -ruN` against a fresh export, or Pi/`git`-style patch if the tool writes one). Apply with `git apply` or `patch -p1` from the **real** repo root, then run tests.
2. **Manual promotion:** Copy changed files selectively from the sandbox into the repo (respecting `node_modules`, generated artifacts, and secrets).
3. **Future automation:** A dedicated **`apply-back`** command could copy only tracked-like paths from the session cwd to `projectRoot`, optionally behind a confirmation step in the UI — not implemented in v1; this section documents intent and safe manual steps.
4. **Alternative:** Use `SANDBOX_MODE=workspace` on a **clone** so Pi always edits a git checkout; then apply-back is ordinary `git commit`.

Until apply-back is automated, prefer **workspace on a clone** for **Test-led** work that needs version control.

## Future (not v1)

### Apple Containerization (macOS with native container stack — e.g. macOS 26)

Apple’s **Containerization** framework (WWDC 2025, [*Meet Containerization*](https://developer.apple.com/videos/play/wwdc2025/346/)) is an **open-source Swift** stack for building and running **Linux** containers on the Mac without Docker. The companion **`container`** CLI and APIs live in the [`apple/container`](https://github.com/apple/container) repo.

**Relevant properties for RiverOfPain:**

- **Isolation model:** Each container runs in its **own lightweight Linux VM** (not a single shared “big VM” for all containers), with sub-second startup, **per-container IP**, and **per-container directory sharing** (only the container that mounts a path sees it) — aligned with **Bounded execution** / **C-isolation**.
- **Images:** OCI-compatible pulls (e.g. `container image pull alpine:latest`, `container run -t -i alpine:latest sh` as shown in the session).
- **Integration caveat:** Containers are **Linux userlands**. Today Pi runs inside the **host macOS** RiverOfPain server process (or an optional local subprocess). A future **`SANDBOX_MODE=containerization`** (or similar) would mean running **Node + Pi inside a Linux image** (e.g. arm64 Linux), mounting only the workspace into that environment — not a trivial swap for “run Pi on the host,” but a strong candidate when you want **first-party, Mac-native** container infrastructure instead of Docker/Podman.

**When to reconsider v1 copy/workspace:** Once you target only OS versions that ship or support this stack reliably, evaluate Containerization vs **Docker/Podman** for the same “Pi in isolated Linux + bind-mounted repo” pattern (**S-docker**).

### Other options

- **Docker/Podman:** run Pi inside a container with bind-mount read-only source + writable overlay; mature ecosystem, extra install (**S-docker**).  
- **Apple `sandbox-exec`:** possible seatbelt profile around the `pi` binary; macOS-specific maintenance, different threat model than a Linux VM.

## Environment variables

| Variable | Values | Meaning |
|----------|--------|---------|
| `SANDBOX_MODE` | `copy` \| `workspace` | See above |
| `RIVEROFPAIN_PROJECT_ROOT` | absolute path | Repo root (default: auto-detect from server cwd) |
| `RIVEROFPAIN_PROJECT_ALLOWLIST` | comma-separated absolute paths | When set, UI may switch among these roots; see root README |
| `RIVEROFPAIN_ACTIVE_PROJECT_STORE` | absolute path to JSON file | Optional override for persisted active project when using allowlist |
| `OPENAI_API_KEY` | string | Passed through to Pi when using OpenAI / OpenAI-compatible providers |
| `OPENAI_BASE_URL` | URL | Optional; custom base URL for OpenAI-compatible APIs (same convention as the OpenAI Node SDK); passed through to Pi. When set in the project `.env`, it overrides the shell value for that key (see root README / [`docs/PI_LLM.md`](PI_LLM.md)). |

## Credential story

- v1: **No** automatic injection of SSH keys or `.git` into copy sandboxes.  
- For `workspace` mode, the user’s normal git credentials apply—documented risk for local dev only.  
- **`.env` in copy mode:** API keys from `.env` end up in the child process environment (via server startup) and/or as a file inside the temp sandbox directory. Treat copy sandboxes like any other location that briefly holds secrets on disk.
