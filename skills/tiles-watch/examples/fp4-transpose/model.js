/* Mathematical teaching model adapted from the pinned TileLang source.
 * See source-reference.json and ../../THIRD_PARTY_NOTICES.md.
 */
(function (root, factory) {
  const model = factory();
  if (typeof module === "object" && module.exports) module.exports = model;
  else root.FP4TransposeModel = model;
})(globalThis, function () {
  "use strict";

  const THREADS_PER_CHUNK = 128;
  function mapTask(R, C, chunk, thread) {
    if (!Number.isSafeInteger(R) || R <= 0 || R % 16 || !Number.isSafeInteger(C) || C <= 0 || C % 64 || !Number.isSafeInteger(R * C)) throw new RangeError("Destination rows must be positive multiples of 16 and columns positive multiples of 64");
    if (!Number.isInteger(chunk) || chunk < 0 || !Number.isInteger(thread) || thread < 0 || thread >= THREADS_PER_CHUNK || chunk * THREADS_PER_CHUNK + thread >= R * C / 4) throw new RangeError("Task is outside the declared shape");
    const index = chunk * THREADS_PER_CHUNK + thread;
    const p = Math.floor(index / 32) % (R / 2);
    const q = Math.floor(index / (R * 16)) * 64 + (index % 32) * 2;
    const dst0 = Math.floor(index / 32) * 64 + index % 32;
    return { index, p, q, r: 2 * p, c: q, src0: q * (R / 2) + p, src1: (q + 1) * (R / 2) + p, dst0, dst1: dst0 + 32 };
  }
  function pack(low, high) { return (low & 15) | ((high & 15) << 4); }
  function repack(first, second) { return { low: pack(first & 15, second & 15), high: pack(first >>> 4, second >>> 4) }; }
  function codeAt(row, col, edits) { return edits?.get(`${row},${col}`) ?? ((row + 3 * col + 1) & 15); }
  function decoded(value) {
    if (!Number.isInteger(value) || value < 0 || value > 15) throw new RangeError("E2M1 code must be an integer from 0 to 15");
    const magnitude = [0, .5, 1, 1.5, 2, 3, 4, 6][value & 7];
    return magnitude === 0 ? (value & 8 ? "−0" : "+0") : `${value & 8 ? "−" : ""}${magnitude}`;
  }
  function matrixLayout(width) {
    if (!Number.isFinite(width) || width < 250) throw new RangeError("Diagram width must be at least 250 CSS pixels");
    const long = Math.min(300, (width - 104) * 4.5 / 5.5), short = long / 4.5, gap = 64;
    const ax = 32 + (width - 40 - short - gap - long) / 2, bx = ax + short + gap, y = 45;
    const nzY = Math.max(y + long - 2 * short, y + short + 92);
    return [
      { name: "A[128,16]", title: "GM · ND", rows: 128, cols: 16, key: "read", x: ax, y, w: short, h: long },
      { name: "B[16,128]", title: "逻辑转置", rows: 16, cols: 128, key: "index", x: bx, y, w: long, h: short },
      { name: "NZ[32,64]", title: "UB · NZ", rows: 32, cols: 64, key: "write", x: bx + long / 4, y: nzY, w: long / 2, h: 2 * short },
    ];
  }
  return Object.freeze({ THREADS_PER_CHUNK, mapTask, pack, repack, codeAt, decoded, matrixLayout });
});
