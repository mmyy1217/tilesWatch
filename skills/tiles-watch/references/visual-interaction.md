# Visual and interaction decisions

## Shape and layout

Choose layout from the transformation. A transpose benefits from swapping displayed width and height; blocked serialization benefits from preserving the size of corresponding cells. Compress extreme aspect ratios when needed, but preserve relationships between coordinated views and keep real shape labels visible.

Use a compact flow, aligned panels, or a timeline according to the problem. A left-to-right step followed by a downward step can be clearer than forcing all panels into a row or column. On desktop, source and the active diagram may sit side by side; stack them when labels or code become cramped.

Do not maximize every diagram. Size marks to the actual container and use the space needed for the detail being taught. Fit the important relationship and source context into one reading area when practical; exact equal heights are not a requirement.

## Hierarchy and identity

Use fine neutral grids for elementary tasks and clearer boundaries for larger ownership groups. Color only the categories being compared or tracked; keep inactive regions quiet. Explain what a cell, color and highlight mean. Avoid putting an unreadable lane ID in every small cell.

Stable identity is more useful than decoration: if a lane group is blue in the source, its destination and moving marks should remain blue. Use neutral text and pair colors with labels so meaning survives grayscale or color-vision differences.

## Interaction

- Prefer a small number of meaningful controls: select an iteration/lane, play or pause, edit an encoding, or reveal a needed detail.
- Keep source reading stable. Hover may show a short hint; it should not replace the code panel or cause layout jumps. Keyboard focus alone should not switch excerpts either.
- Clicking a cell may select its owner and update the source context. Show selection in text as well as color.
- Keep essential information available without hover. Use native buttons, labels, inputs and selects, with visible focus and readable touch targets.
- Preserve meaningful state when switching detail levels. Optional local persistence must fail safely in restricted browsers.

## Animation

Interpolate between actual model-derived regions. If a group changes orientation, transform its geometry instead of fading unrelated pictures in and out. Check the final bounding boxes against the static destinations.

Do not loop motion by default. Pause/cancel stale animation when controls change or the view is resized. Honor `prefers-reduced-motion` and keep the static view useful.

Resize callbacks should measure and schedule work, not synchronously redraw an observed element in a way that changes its size. Coalesce work with `requestAnimationFrame` and ignore height-only notifications when only width determines the diagram. Catch resize-observer loop errors during testing rather than suppressing them.

## Portability

Use local assets and native browser APIs. An exported explanation should not need a chat client's theme variables, iframe bridge, state API, remote font or hidden global helper. Styling variables may be defined by the page itself. Host embedding is a separate optional adapter.
