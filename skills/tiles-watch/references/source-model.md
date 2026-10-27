# Source to executable model

## Evidence and scope

Record the repository, immutable commit, file and relevant line range. Keep exact excerpts separate from equivalent JavaScript and explanatory pseudocode. Source constraints are part of the algorithm: shape divisibility, strides, offsets, bounds and padding cannot disappear during visualization.

Build only what the user needs to understand. A small fixed example can teach a relationship more accurately than a broad parameter UI whose edge cases are unimplemented. State fixed dimensions and known limits near the controls or source context.

## Four coordinate spaces

Keep these spaces explicit instead of making one array index carry several meanings:

1. Logical: tensor/matrix coordinates and mathematical transformations.
2. Physical: byte addresses, element order, blocked layout and padding.
3. Ownership: loop iteration, tile, thread/lane, subgroup and execution scope.
4. Display: SVG/canvas positions, compressed aspect ratios and panel placement.

Use named mapping functions between spaces. A display rearrangement should not change an address formula. A logical transpose need not correspond to a materialized intermediate buffer.

## Packed data

- Name the units of every shape, offset and stride: FP4 elements, packed bytes and 32-byte blocks are different quantities.
- Preserve raw encodings through layout changes. Decoding for labels is separate from rearranging bits; signed zero and special encodings should not disappear.
- Specify nibble/byte order explicitly. Display order alone does not establish machine endianness.
- Show widened arithmetic and final storage width when it explains a shift or mask.

## Parallel ownership

Derive ownership from the source index expressions. A group of 32 indices is not automatically proof of a hardware warp, lockstep execution, shuffle, or inter-lane communication. State the abstraction actually supported by the source.

If a physical thread visits several chunks, a grid cell represents one `(chunk, thread)` task, not an additional physical thread. Highlight the active iteration and keep repeated thread IDs unambiguous.

## Independent checks

For a transpose/layout case, construct a reference by elementwise transpose followed by explicit serialization, not by reusing the optimized decomposition. Check destination coverage, collisions, bounds and exact packed bytes.

For reductions, compare against an independent scalar reference and state floating-point reassociation/tolerance. For pipelines, check dependencies and buffer lifetimes; do not invent cycle counts. For traces, keep measured events separate from inferred or illustrative events.

Use the same model functions for rendering and animation destinations. Tests should then validate those functions independently and confirm that the view uses their results.
