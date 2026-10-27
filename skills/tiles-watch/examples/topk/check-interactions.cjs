"use strict";

const assert = require("node:assert/strict");
const manifest = require("./source-manifest.json");
const { settle } = require("../../scripts/check_browser.cjs");

async function seek(page, key) {
  await page.evaluate(name => {
    const api = window.topkTimeline, index = api.sim.model.frames.findIndex(frame => frame.key === name);
    if (index < 0) throw new Error(`Missing timeline step ${name}`);
    api.seek(index);
  }, key);
}

async function key(page) { return page.evaluate(() => window.topkTimeline.timeline.current().key); }

module.exports = async function ({ page, context }) {
  await page.waitForFunction(() => Boolean(window.topkTimeline));
  const initial = await page.evaluate(() => {
    const m = window.topkTimeline.sim.model;
    return { verified: m.verified, frames: m.frames.length, count: m.final.length, keys: m.frames.map(frame => frame.key) };
  });
  assert.equal(initial.verified, true);
  assert.equal(initial.frames, 33);
  assert.equal(initial.count, 512);
  await page.locator("#next").click();
  assert.equal(await key(page), "warm.load");
  await page.locator("#previous").click();
  assert.equal(await key(page), "ready");

  for (const name of initial.keys) {
    await seek(page, name);
    const source = await page.evaluate(() => {
      const frame = window.topkTimeline.timeline.current();
      return { key: frame.source, rows: [...document.querySelector("#sourceCode").children].map(row => row.textContent) };
    });
    assert.deepEqual(source.rows, manifest.snapshots[source.key].lines.map(line => `${line.number}  ${line.text}`), `source at ${name}`);
  }

  await seek(page, "batch.0.compare");
  await page.locator("#toggleDetail").click();
  assert.equal(await page.locator("#detailPanel").isVisible(), true);
  assert.equal(await key(page), "batch.0.compare");
  await page.locator("#vectorBlock").fill("17");
  await page.locator("#elementWindows button").last().click();
  assert.deepEqual(await page.evaluate(() => {
    const s = window.topkTimeline.timeline.state; return [s.vectorBlock, s.window];
  }), [17, 7]);
  assert.equal(await key(page), "batch.0.compare");
  const pinned = await page.locator("#sourceCode").innerText();
  await page.locator("#inputPages button").first().hover();
  await page.locator("#timeline").focus();
  assert.equal(await page.locator("#sourceCode").innerText(), pinned);

  await page.evaluate(() => {
    const api = window.topkTimeline;
    api.pick(api.sim.model.batches[0].accepted.find(id => id > 3));
  });
  const selected = await page.evaluate(() => window.topkTimeline.timeline.state.selected);
  await page.locator("#equalValue").click();
  assert.equal(await page.evaluate(id => window.topkTimeline.sim.model.batches[0].accepted.includes(id), selected), false);
  assert.equal(await key(page), "batch.0.compare");
  await page.locator("#greaterValue").click();
  assert.equal(await page.evaluate(id => window.topkTimeline.sim.model.batches[0].accepted.includes(id), selected), true);
  await page.locator("#restoreValue").click();
  assert.equal(await page.evaluate(() => window.topkTimeline.sim.edits.size), 0);
  assert.equal(await page.evaluate(() => window.topkTimeline.sim.model.verified), true);

  for (const name of ["warm.radix.high", "warm.radix.low", "warm.radix.keep", "batch.1.decide", "batch.1.continue", "output"]) {
    await seek(page, name);
    assert.equal(await page.locator("#detailPanel").isVisible(), true);
    assert.equal(await key(page), name);
  }
  assert.equal(await page.evaluate(() => window.topkTimeline.sim.model.final.length), 512);
  await page.locator("#closeDetail").click();
  assert.equal(await page.locator("#detailPanel").isVisible(), false);

  await seek(page, "ready");
  await page.locator("#play").click();
  assert.equal(await page.locator("#play").getAttribute("aria-pressed"), "true");
  await page.waitForFunction(() => window.topkTimeline.timeline.state.cursor > 0, null, { timeout: 4000 });
  await page.locator("#play").click();
  assert.equal(await page.locator("#play").getAttribute("aria-pressed"), "false");

  for (const width of [1440, 1024, 736, 390, 320]) {
    await page.setViewportSize({ width, height: 1100 });
    for (const name of ["batch.0.compare", "warm.radix.keep", "batch.1.decide", "output"]) {
      await seek(page, name);
      await page.evaluate(() => { window.topkTimeline.timeline.toggleDetail(true); window.topkTimeline.render(); });
      await settle(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `document overflow ${width}:${name}`);
    }
  }

  const reduced = await context.newPage();
  await reduced.emulateMedia({ reducedMotion: "reduce" });
  await reduced.goto(page.url());
  await reduced.waitForFunction(() => Boolean(window.topkTimeline));
  await seek(reduced, "batch.0.compact");
  assert.equal(await reduced.locator(".stage-motion").count(), 0);
  assert.deepEqual(await reduced.evaluate(() => window.__tilesWatchErrors || []), []);
  await reduced.close();

  await page.evaluate(() => { window.topkTimeline.timeline.toggleDetail(false); window.topkTimeline.seek(0); });
};
