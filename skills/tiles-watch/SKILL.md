---
name: tiles-watch
description: Build source-backed interactive HTML explanations of infrastructure operators, data layouts, thread mappings, bit packing, and algorithm state changes. Use when a user wants to see how code works or explore its behavior visually; not for unrelated websites, dashboards, or unsupported hardware-performance claims.
---

# tiles-watch

Turn a concrete source-backed question into a small executable model and an interactive visual explanation. The deliverable should make the code easier to understand, not merely decorate it.

## Establish the explanation

- Identify the source version, the user's question, and the relationship that needs to become visible. Reuse available local source; request missing code only when its absence prevents an honest explanation.
- Read the relevant implementation, including its shape constraints and surrounding producer/consumer assumptions. Record a commit, path, and line range for excerpts when available. Label pseudocode and inferred behavior explicitly.
- For an explanation without a source implementation, state the supplied algorithm and assumptions rather than inventing source locations.
- Select a tractable example that preserves the difficult relationship. Fixed example dimensions are acceptable when labeled; do not imply support for arbitrary parameters that the model cannot handle.

## Build a model before a view

Read [source-model.md](references/source-model.md) when the task involves layouts, packed types, parallel ownership, memory addresses, or state transitions.

- Separate logical coordinates, physical storage, execution ownership, and display geometry.
- Express the transformation as pure functions where practical. The view and animation should consume those functions rather than duplicate their arithmetic.
- Check the model against an independently constructed reference and useful invariants. Do not use a second copy of the same index formula as the only oracle.
- State unsupported cases, padding, units, precision and any visual distortion that affects interpretation.

## Choose the smallest useful interaction

Read [visual-interaction.md](references/visual-interaction.md) when arranging coordinated views, adding animation, or connecting code to a diagram.

- Start with the overall relationship; expose lane, byte, bit, or temporal detail only when it helps answer the question. Do not force a fixed number of levels or panels.
- Preserve visual identity through transformations. Related matrices may use compressed aspect ratios, but their relative geometry must preserve the transformation being taught.
- Use color for a stable category or ownership identity, not for every cell. Pair it with labels and a compact legend.
- Source selection should be explicit and stable. Clicks or deliberate playback may change the code panel; passive pointer movement or keyboard focus should not replace the text being read.
- Keep motion finite and cancellable; honor reduced-motion settings. Animation is a semantic explanation unless it is explicitly driven by real trace data.

## Deliver a portable page

- Default to a self-contained HTML file that opens locally with no server, external fonts, CDN, device, framework build, or AI-host API. Use a different delivery mode only when requested or justified by the task.
- Use native HTML controls and accessible SVG/canvas labeling. Support keyboard access, light/dark appearance, and narrow screens without shrinking labels into illegibility.
- [base.css](assets/base.css) is an optional, locally authored styling base; it does not prescribe a layout. Compose semantic HTML and task-specific drawing code around it.
- `scripts/build_html.py` can inline local CSS and JavaScript into a fragment. Script order is explicit; scripts run after the fragment. Run it with `--help` for options. It bundles trusted local inputs; it is not a sanitizer for untrusted HTML.
- Keep platform-specific embedding or state adapters optional. A missing storage or host API must not prevent the core explanation from working.
- Never copy personal paths, private source, credentials, or product-specific bundled runtimes into a public artifact. Preserve the attribution and permissions of source excerpts.

## Verify and hand off

Read [validation.md](references/validation.md) before claiming the result is verified.

- Run model checks, primary interactions, animation landing checks, responsive layout checks, and browser error monitoring in proportion to the change.
- `scripts/check_browser.cjs` checks a local page with Playwright, blocks external requests, and captures `window.error`, unhandled rejections, page errors and layout overflow. A task-specific `--scenario` supplies meaningful interaction assertions.
- If browser tooling is unavailable, preserve a runnable page and report the missing check. Do not silently install browsers or add heavyweight dependencies merely to hide a limitation.
- Explain the outcome and provide the resulting page. Distinguish model verification, browser verification, device execution and measured performance.
- Creating a local artifact is not permission to publish, upload, push, or open a PR.

## Reference cases

Browse the [example collection](examples/README.md) when a worked design would help. Read only the relevant case:

- [fp4-case.md](references/fp4-case.md): packed-data layout, spatial ownership and model-derived animation destinations. The complete case is under `examples/fp4-transpose/`.
- [TopK case](examples/topk/README.md): a shared chronological timeline, conditional algorithm stages, and detail views that preserve execution position.

Each case is optimized for its own algorithm and data flow. Reuse the design reasoning rather than treating its layout, dimensions or number of levels as a universal template.
