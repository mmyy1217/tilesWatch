"use strict";

const test = require("node:test");

test("TopK model agrees with independent full sort, tie quotas and page/index restoration", () => {
  require("../skills/tiles-watch/examples/topk/verify-model.cjs");
});

test("TopK observation and edits preserve one coherent execution timeline", () => {
  require("../skills/tiles-watch/examples/topk/verify-timeline-controller.cjs");
});
