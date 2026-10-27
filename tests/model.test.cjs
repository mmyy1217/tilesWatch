"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("../skills/tiles-watch/examples/fp4-transpose/model.js");
const { verify } = require("../skills/tiles-watch/examples/fp4-transpose/verify-model.cjs");
const { options } = require("../skills/tiles-watch/scripts/check_browser.cjs");

test("packed transpose matches independent elementwise reference across five shapes", () => {
  const report = verify(model);
  assert.equal(report.ok, true);
  assert.equal(report.local2x2BytePairs, 65536);
  assert.equal(report.tasks, 8192);
  assert.equal(report.destinationBytes, 16384);
});

test("shape and task boundaries are explicit", () => {
  for (const [r, c] of [[0, 128], [8, 128], [16, 63], [17, 64], [NaN, 64], [16, Infinity]]) assert.throws(() => model.mapTask(r, c, 0, 0), RangeError);
  for (const [chunk, thread] of [[-1, 0], [4, 0], [0, -1], [0, 128], [.5, 0]]) assert.throws(() => model.mapTask(16, 128, chunk, thread), RangeError);
  const last = model.mapTask(16, 128, 3, 127);
  assert.equal(last.index, 511);
  assert.equal(last.dst1, 1023);
});

test("E2M1 display preserves all raw encodings including both zeros", () => {
  assert.deepEqual(Array.from({ length: 16 }, (_, i) => model.decoded(i)), ["+0", "0.5", "1", "1.5", "2", "3", "4", "6", "−0", "−0.5", "−1", "−1.5", "−2", "−3", "−4", "−6"]);
  assert.throws(() => model.decoded(16), RangeError);
  assert.throws(() => model.decoded(-1), RangeError);
});

test("source edits stay local to their exact logical element", () => {
  const edits = new Map([["0,0", 8]]);
  assert.equal(model.codeAt(0, 0, edits), 8);
  assert.equal(model.codeAt(0, 0), 1);
  assert.equal(model.codeAt(0, 1, edits), model.codeAt(0, 1));
});

test("display geometry preserves transpose, area and B-to-NZ cell size", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
  for (const width of [250, 280, 320, 424, 526, 736, 1280]) {
    const [a, b, nz] = model.matrixLayout(width);
    near(a.w, b.h); near(a.h, b.w); near(nz.w, b.w / 2); near(nz.h, b.h * 2);
    near(a.w * a.h, nz.w * nz.h);
    near(b.w / b.cols, nz.w / nz.cols); near(b.h / b.rows, nz.h / nz.rows);
    assert.ok(a.h > a.w && b.w > b.h && nz.w > nz.h);
    assert.ok(b.x > a.x + a.w && nz.y > b.y + b.h);
    for (const box of [a, b, nz]) assert.ok(box.x >= 0 && box.x + box.w <= width);
  }
  assert.throws(() => model.matrixLayout(249), RangeError);
});

test("browser checker CLI validates widths without loading a browser", () => {
  assert.deepEqual(options(["page.html", "--widths", "1280,320"]).widths, [1280, 320]);
  assert.deepEqual(options(["--help"]), { help: true });
  assert.throws(() => options(["page.html", "--widths", "NaN"]));
  assert.throws(() => options(["page.html", "--unknown"]));
});
