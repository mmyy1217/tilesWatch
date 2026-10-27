# Packed FP4 transpose reference case

The example explains the implementation in `yangsichan/tilelang-asc` PR #9 at commit `acda78bffca3fb2bb105837337930c9d771bf78b`, `src/ascend/transform/insert_nd2nz.cc:578–650`. See `examples/fp4-transpose/source-reference.json` for retained excerpts and `THIRD_PARTY_NOTICES.md` for their original notice.

## Files and use

- `examples/fp4-transpose/model.js`: pure address, packing and display-geometry functions, usable in browsers and Node.js.
- `examples/fp4-transpose/view.html` and `view.js`: the two detail levels and explicit source selection.
- `examples/fp4-transpose/verify-model.cjs`: independent elementwise transpose followed by blocked serialization.
- `examples/fp4-transpose/check-interactions.cjs`: model/view continuity, source excerpts, editing, click mapping and animation destinations.
- `scripts/build_html.py`: combines trusted local inputs into a standalone page.

Build and verification commands are in [the example README](../examples/fp4-transpose/README.md). Alternatively, run the builder's `--help` and supply the fragment, base CSS, model script and view script in that order. For an installed skill, resolve these paths from the skill directory rather than depending on the repository root.

## Semantics

The fixed page shows A[128,16] → logical B[16,128] → NZ[32,64], with 128 threads visiting four chunks. Each task rearranges a 2×2 group of raw FP4 encodings using two input and two output bytes. B is an explanatory logical view, not a materialized intermediate in the SIMT path.

One fine grid cell means one `(chunk, lane)` task. Four colors track the active chunk's four groups of 32 indices. This grouping does not establish a hardware warp or cross-lane shuffle.

The display compresses the 8:1 logical aspect ratio to 4.5:1. A and B still exchange exact displayed dimensions; NZ halves B's width and doubles its height. Their displayed areas and the element dimensions from B to NZ remain consistent.

The pure address model checks positive destination rows divisible by 16 and columns divisible by 64. The view itself is fixed to R=16, C=128. There is no NPU compilation, device execution, hardware timing or performance result in this example.

## Generalize the method, not the page

Carry forward source provenance, independent model checks, stable identity, explicit code selection and cancellable motion. Do not copy the fixed shape, L layout, FP4 packing rules, subgroup size or number of levels into unrelated algorithms.
