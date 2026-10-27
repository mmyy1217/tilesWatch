# Validation boundaries

## Model

Check against independent reference behavior and invariants relevant to the task. For layouts: bounds, coverage, collisions, ownership and units. For packed formats: exhaustive small encoding domains when affordable. For numerical operations: a reference, tolerances and exceptional cases.

Check input validation, fixed-shape limits and nontrivial boundaries. Do not claim arbitrary shapes are supported because one example is correct.

## View and animation

Verify the primary controls and click-to-model mapping. Changing panels should preserve relevant state; changing an input should update the displayed result and source example coherently.

Test geometric relationships, not just the presence of SVG elements. If the teaching claim is a transpose, width and height should swap. If a serialized block retains element dimensions, test that. Check moving marks land on their model-derived destinations and stop when canceled.

Inspect representative desktop, narrow desktop and phone widths, plus dark appearance and reduced motion. Check for horizontal overflow, clipped labels, overlapping labels and unusable controls. Screenshots complement assertions; neither replaces the other.

## Runtime

Capture all of:

- `window.error`, including resize-observer delivery errors;
- `unhandledrejection`;
- Playwright `pageerror`;
- unwanted external requests;
- primary interaction failures.

`pageerror` alone can miss a resize-observer loop. Do not filter such errors away to make a test pass.

The bundled checker accepts a trusted, local HTML file and an optional trusted scenario module:

```sh
node scripts/check_browser.cjs page.html --scenario check-interactions.cjs --screenshots artifacts/example
```

Paths above are relative to the current directory. Run `--help` for tool options. Playwright and its browser are development dependencies only; viewers need neither. When using an already provisioned environment, `TILESWATCH_PLAYWRIGHT_MODULE` and `TILESWATCH_BROWSER_EXECUTABLE` can select its installations without hardcoding them in the skill.

## Evidence levels

Report exactly what ran:

1. Source/static reasoning: implementation read, no execution claimed.
2. Model verification: address/encoding/numerical model checked.
3. Browser verification: interactions, geometry and runtime checked.
4. Device correctness: actual target hardware execution, if separately authorized and performed.
5. Performance: specified hardware/toolchain/workload and real measurements.

The first three do not establish the last two. Illustrative pipeline timing must not be presented as a measured trace.
