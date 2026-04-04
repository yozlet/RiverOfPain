# RiverOfPain — prioritized objectives

Ordered: **O1** is highest priority. Reorder only when **strategy or definition of success** changes—not when you pick a different library or UI pattern.

These describe **what “good” means** for users and for the product—the **desired outcomes** you are steering toward. *How* we ship v1 (Pi, web stack, file layout) lives in [`CONSTRAINTS.md`](CONSTRAINTS.md).

| ID | Success signal (done means) |
|----|------------------------------|
| **O1** | **Steering primacy** — The user guides work mainly through **prioritized objectives and constraints**, not ad-hoc micromanaged instructions. Design specs and plans are subordinate: they are revised or thrown away when they fail against that steering surface, not the other way around (unless the steering surface was wrong). |
| **O2** | **Layered design** — Intent is broken into **multiple levels** of design (coarse → fine) until pieces are concrete enough to implement. The user can **validate at boundaries** so implementation does not run ahead of agreed design. |
| **O3** | **Bounded execution** — Running the agent does **not** mean unscoped power over the user’s machine. The **scope** of filesystem, shell, and network access is explicit, constrained, and documented—not an accidental “whole home directory” default. |
| **O4** | **Observable runs** — The user can **see** what the agent is doing as it works (e.g. streamed activity) and use an interface suited to **oversight**, not only an opaque one-shot terminal session. |
| **O5** | **Same practice on the tool** — Evolving RiverOfPain uses the **same** steering discipline as the work it supports: canonical priorities and rules for this product are **editable in the product** and are what drive agent runs when this repo is the target. |
| **O6** | **Test-led implementation** — Meaningful implementation is guided by **tests**: behavior is pinned by automated checks that can fail before the change and pass after it. “Done” implies those checks pass; regressions are caught by the same harness—not only by manual inspection. This applies both to **RiverOfPain itself** and to **software produced with** RiverOfPain. |
| **O7** | **In-product recovery** — When the product can **detect** a common failure (e.g. local API or Pi bridge unreachable), it tells the user **what to do next inside the app**, instead of depending on external troubleshooting docs for that case. |
| **O8** | **Joy in use** — The interface feels **confident and playful** enough that using RiverOfPain is **emotionally positive** and **invites regular use**, without sacrificing the clarity needed for oversight (**O4**) or steering (**O1**). |
| **O9** | **UX that scales across audiences** — Interaction and information design should remain **good for everyone** as the user base grows (developers **and** non-developers). **Near term**, decisions may **prioritize the maintainer’s** direct needs and tastes while keeping this bar in sight so later broadening does not require a ground-up rethink. |
