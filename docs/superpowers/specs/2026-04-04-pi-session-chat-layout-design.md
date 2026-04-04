# Design: Pi session chat-first layout (slice 1)

**Status:** Approved for implementation planning  
**Scope:** `packages/web` — **Pi session** tab only. **No** markdown, code highlighting, or message-editing in this slice.  
**Steering:** Aligns with **O4** (observable runs), **O8** (joy in use), **S-theme** / **S-accessibility** where noted; conflicts → **S-principle-conflicts**.

## 1. Problem

The Pi session UI stacks long instructional copy, controls, composer, and a capped stream in a **single vertical panel**. The transcript does not **dominate** the viewport; scrolling and composer placement feel closer to **settings + log** than to **rich chat** (Cursor, Claude Desktop). Slice 1 fixes **layout and conversation ergonomics** while keeping **plain-text** rendering of assistant output.

## 2. Goals and non-goals

### Goals

- **Chat-first hierarchy:** Transcript is the **largest** persistent region; composer stays **reachable** while reading history.
- **Predictable scroll:** Stream scrolls in its own viewport; **stick to bottom** when the user is already at the bottom; **do not** jump scroll when they have scrolled up.
- **Composer keyboard:** **Enter** inserts a **newline**. **Shift+Enter** **sends** the message (document-like textarea, multi-line prompts first-class).
- **Less chrome noise:** Long “how it works” copy moves behind **progressive disclosure** (e.g. `<details>`), **collapsed by default**, without removing the information.

### Non-goals (slice 1)

- Markdown or GFM rendering for assistant messages.
- Syntax-highlighted code blocks.
- Edit/regenerate message, threads, or persistence of chat beyond current session behavior.
- Light/dark theme implementation (**S-theme** documents intent; slice 1 may stay on current tokens).

## 3. Information architecture

| Tier | Content | Behavior |
|------|---------|----------|
| **1** | Connection state, transcript, composer, Send | Always visible in normal use. |
| **2** | Model picker + apply, orchestrator mode, selected design node id | Visible; compact; predictable height (wrap on narrow widths). |
| **3** | Long meta / docs (WebSocket, sandbox, O&C, design-tree hints) | Single disclosure, **default closed** (e.g. “How Pi session works”). |

**Rationale:** Matches **distill** — primary job is **converse and observe**; education remains one click away.

## 4. Layout

- **Root:** `PiPanel` uses a **column flex** layout so the **chat block** can consume remaining vertical space.
- **Vertical order (top → bottom):** Tier 2 controls (and compact reconnect row) → **stream viewport** → **composer** (textarea + toolbar with Send).
- **Stream viewport:** `flex: 1`, `min-height: 0`, `overflow: auto` so it scrolls independently and does not push the composer off-screen.
- **Composer:** Sits **below** the stream viewport (not inside it) so it stays **on screen** while the transcript scrolls.
- **App shell:** If the tab content does not grow today, adjust parent layout (e.g. tab panel `flex: 1` / `min-height: 0`) so the Pi panel can fill available height below the header/tabs—exact CSS is an implementation detail; acceptance criterion is **transcript fills slack space** on a typical laptop viewport.

## 5. Scroll behavior

- Maintain an internal **“user is near bottom”** threshold (e.g. within N px of scrollHeight).
- On new stream content: if **near bottom**, scroll to bottom (instant or smooth per **§7**); if **not** near bottom, **do not** auto-scroll.
- After **send:** ensure the new **user** turn is visible (e.g. scroll so composer/user region is consistent—implementation may scroll to bottom or to the latest user block; choose the least surprising option and test).
- Stream **max-height** cap removed in favor of **flex growth** inside the tab; keep a **reasonable min-height** so empty state still looks balanced.

## 6. Composer and keyboard

- **Enter:** newline (default textarea behavior; do not hijack Enter for send).
- **Shift+Enter:** **send** if connected and message non-empty (same guards as current Send button).
- **Send button:** Unchanged semantically; disabled when disconnected or empty as today.
- **Textarea growth (optional in slice 1):** Prefer a **modest min-height** and optional **max rows** cap so very long drafts do not consume the entire column; if caps conflict with **O8** / usability, **S-principle-conflicts** applies.

**Note:** Shift+Enter-to-send is **less common** than Enter-to-send in consumer chat apps; it is an **explicit product choice** here to prioritize **multi-line drafting** (orchestrator prompts, pasted specs).

## 7. Accessibility and motion

- Composer and Send remain **keyboard operable**; visible focus styles preserved.
- Auto-scroll: use **`prefers-reduced-motion: reduce`** → **instant** scroll; otherwise optional smooth scroll if it does not fight stick-to-bottom logic.
- Disclosure for Tier 3: native `<details>` / `<summary>` or equivalent with proper semantics.

## 8. Visual / brand

- Reuse existing **CSS variables** and components (`panel`, `meta`, buttons); no new palette for slice 1.
- **O8:** Small affordances (clear empty state, calm spacing in chat column) are in scope; **playful** accents are optional and must not steal focus from the transcript.

## 9. Testing and acceptance

- **Manual:** Long assistant run → scroll up → new tokens do not move the viewport; Shift+Enter sends; Enter adds newline; disclosure opens/closes; disconnected state disables send.
- **Automated (optional):** Unit-test pure **“should stick to bottom”** helper if extracted; otherwise defer to keep slice 1 small.

## 10. Phase 2 (not this spec)

- Markdown + fenced code blocks + copy affordances.
- Further chrome reduction (e.g. split **setup | chat**).
- Theme switching per **S-theme**.

## 11. Open iteration

Some layout choices (exact heights, disclosure copy) are easier to judge **in the running app**; plan a short **visual polish** pass after the first build with **S-principle-conflicts** if tradeoffs appear (e.g. Tier 3 default open for onboarding vs **distill**).
