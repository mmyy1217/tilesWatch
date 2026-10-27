"use strict";

const assert = require("node:assert/strict");
const reference = require("./source-reference.json");
const { settle } = require("../../scripts/check_browser.cjs");

async function assertSelected(page, chunk, thread) {
  assert.deepEqual(await page.evaluate(() => {
    const s = window.fp4Guide.getState(); return [s.chunk, s.thread];
  }), [chunk, thread]);
}

async function assertPrimaryContrast(page) {
  await page.locator("[data-play]").hover();
  const ratio = await page.locator("[data-play]").evaluate(button => {
    const style = getComputedStyle(button);
    const luminance = color => {
      const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
        const c = value / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
      });
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    };
    const a = luminance(style.color), b = luminance(style.backgroundColor);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  });
  assert.ok(ratio >= 4.5, `primary hover contrast: ${ratio}`);
}

module.exports = async function ({ page, context }) {
  await page.waitForFunction(() => Boolean(window.fp4Guide));
  await assertPrimaryContrast(page);
  await page.evaluate(() => window.fp4Guide.setView("matrix"));
  for (const key of ["index", "read", "repack", "write"]) {
    await page.locator(`.guide-source [data-pin="${key}"]`).click();
    const rows = await page.locator("[data-source-code]").evaluate(parent => [...parent.children].map(row => [row.children[0].textContent, row.children[1].textContent]));
    for (const [line, code] of rows) assert.equal(code.trim(), reference.lines[line].trim(), `source L${line}`);
    assert.ok((await page.locator("[data-source-link]").getAttribute("href")).includes(reference.commit));
  }
  for (const [chunk, thread] of [[0, 31], [1, 64], [2, 96], [3, 127]]) {
    await page.evaluate(([c, t]) => window.fp4Guide.select(c, t), [chunk, thread]);
    for (let panel = 0; panel < 3; panel++) {
      await page.locator(`[data-selected-lane="${panel}"]`).click();
      await assertSelected(page, chunk, thread);
    }
    const groupCheck = await page.evaluate(() => {
      const selected = [...document.querySelectorAll("[data-selected-lane]")];
      return [...document.querySelectorAll("[data-lane-group]")].every(group => {
        const lane = selected[Number(group.dataset.groupPanel)];
        const a = +group.getAttribute("width") * +group.getAttribute("height");
        const b = 32 * +lane.getAttribute("width") * +lane.getAttribute("height");
        return Math.abs(a - b) < 1e-7 && group.getAttribute("fill") === `var(--viz-series-${Number(group.dataset.laneGroup) + 1})`;
      });
    });
    assert.equal(groupCheck, true, "32-lane geometry/color identity");
  }

  await page.locator('.guide-source [data-pin="write"]').click();
  const pinned = await page.locator("[data-source-code]").innerText();
  for (const key of ["read", "index", "write"]) {
    await page.locator(`[data-matrix-plot] text[data-context="${key}"]`).first().hover();
    assert.equal(await page.locator("[data-source-code]").innerText(), pinned);
  }
  await page.locator("input[type=range]").focus();
  assert.equal(await page.locator("[data-source-code]").innerText(), pinned);
  await page.locator('[data-view="lane"]').click();
  await assertSelected(page, 3, 127);
  await page.evaluate(() => window.fp4Guide.select(0, 0));
  for (const [key, code] of Object.entries({ a: "8", b: "0", c: "2", d: "15" })) await page.locator(`[data-code="${key}"]`).selectOption(code);
  assert.deepEqual(await page.evaluate(() => window.fp4Guide.values()), { a: 8, b: 0, c: 2, d: 15, x: 8, y: 242, low: 40, high: 240 });
  assert.equal(await page.locator('[data-decoded="a"]').innerText(), "E2M1 −0");
  await page.locator("[data-binary]").check();
  await page.locator('[data-play]').click();
  await page.waitForFunction(() => window.fp4Guide.getState().source === "repack");
  assert.equal(await page.locator("[data-byte-plot] circle").count(), 4);
  await page.waitForFunction(() => !window.fp4Guide.getState().playing);
  assert.equal(await page.evaluate(() => window.fp4Guide.getState().source), "write");

  await page.locator('[data-view="matrix"]').click();
  await page.evaluate(() => window.fp4Guide.select(0, 1));
  await page.locator('[data-play]').click();
  await page.waitForFunction(() => window.fp4Guide.getState().source === "write");
  await page.waitForFunction(() => {
    const a = document.querySelector("[data-matrix-flow]").getAnimations({ subtree: true });
    return a.length === 4 && a.every(item => item.playState === "finished");
  });
  const landing = await page.evaluate(() => {
    const targets = [...document.querySelectorAll('[data-group-panel="2"]')];
    return [...document.querySelector("[data-matrix-flow]").children].map((mark, i) => {
      const a = mark.getBoundingClientRect(), b = targets[i].getBoundingClientRect();
      return Math.max(...["x", "y", "width", "height"].map(key => Math.abs(a[key] - b[key])));
    });
  });
  assert.ok(landing.every(error => error < .25), `animation landing: ${landing}`);
  await page.locator('[data-play]').click();
  assert.equal(await page.evaluate(() => window.fp4Guide.getState().playing), false);
  assert.equal(await page.locator("[data-matrix-flow]").evaluate(g => g.getAnimations({ subtree: true }).length), 0);

  for (const width of [1280, 1024, 736, 390, 320]) {
    await page.setViewportSize({ width, height: 1100 });
    await settle(page);
    for (const view of ["matrix", "lane"]) {
      await page.locator(`[data-view="${view}"]`).click();
      await settle(page);
      const layout = await page.evaluate(() => {
        const a = document.querySelector(".guide-visual-column").getBoundingClientRect(), b = document.querySelector(".guide-source").getBoundingClientRect();
        const rects = [...document.querySelectorAll("[data-hit-panel]")].map(n => n.getBoundingClientRect()).filter(r => r.width);
        const near = (x, y) => Math.abs(x - y) < 1;
        return {
          columns: b.left >= a.right + 16 && near(a.top, b.top),
          stacked: b.top >= a.bottom + 16,
          shapes: !rects.length || (near(rects[0].width, rects[1].height) && near(rects[0].height, rects[1].width) && near(rects[2].width, rects[1].width / 2) && near(rects[2].height, rects[1].height * 2)),
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        };
      });
      assert.equal(width >= 960 ? layout.columns : layout.stacked, true, `layout ${width}:${view}`);
      assert.equal(layout.shapes, true);
      assert.equal(layout.overflow, false);
    }
  }

  // Optional browser APIs must not be required to read or interact with the page.
  const restricted = await context.newPage();
  await restricted.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("storage unavailable"); } });
    window.ResizeObserver = undefined;
  });
  await restricted.goto(page.url());
  await restricted.waitForFunction(() => Boolean(window.fp4Guide));
  await restricted.locator('[data-view="lane"]').click();
  await restricted.locator('[data-code="a"]').selectOption("15");
  assert.equal(await restricted.evaluate(() => window.fp4Guide.values().a), 15);
  await restricted.locator('[data-view="matrix"]').click();
  await restricted.setViewportSize({ width: 390, height: 1100 });
  await settle(restricted);
  assert.equal(await restricted.evaluate(() => window.__tilesWatchErrors.length), 0);
  await restricted.close();

  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await assertPrimaryContrast(page);
  await page.setViewportSize({ width: 1280, height: 1100 });
  await settle(page);
  await page.locator('[data-view="matrix"]').click();
  await page.evaluate(() => window.fp4Guide.select(2, 1));
  await page.locator('[data-play]').click();
  await page.waitForFunction(() => !window.fp4Guide.getState().playing);
  assert.equal(await page.evaluate(() => window.fp4Guide.getState().chunk), 3);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.evaluate(() => { window.fp4Guide.setView("matrix"); window.fp4Guide.select(0, 1); });
};
