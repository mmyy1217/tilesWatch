#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

function options(argv) {
  const result = { widths: [1280, 1024, 736, 390, 320] };
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i];
    if (value === "--help") return { help: true };
    if (!value.startsWith("--") && !result.file) result.file = value;
    else if (["--scenario", "--screenshots", "--browser", "--widths"].includes(value) && argv[i + 1]) {
      result[value.slice(2)] = argv[++i];
    } else throw new Error(`Unknown or incomplete argument: ${value}`);
  }
  if (!result.file) throw new Error("Supply a trusted local HTML file; use --help for options");
  if (typeof result.widths === "string") result.widths = result.widths.split(",").map(Number);
  if (!result.widths.length || !result.widths.every(width => Number.isInteger(width) && width >= 250 && width <= 4000)) throw new Error("Widths must be integers from 250 to 4000");
  return result;
}

async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
}

async function check(config) {
  let chromium;
  try {
    ({ chromium } = require(process.env.TILESWATCH_PLAYWRIGHT_MODULE || "playwright"));
  } catch (error) {
    throw new Error(`Playwright is unavailable. Install the development dependency or set TILESWATCH_PLAYWRIGHT_MODULE. ${error.message}`);
  }
  const launch = { headless: true };
  const executable = config.browser || process.env.TILESWATCH_BROWSER_EXECUTABLE;
  if (executable) launch.executablePath = executable;
  const browser = await chromium.launch(launch);
  const events = [], network = [], layouts = [];
  const context = await browser.newContext({ viewport: { width: config.widths[0], height: 1100 }, reducedMotion: "no-preference" });
  try {
    await context.route(/^https?:/, route => { network.push(route.request().url()); return route.abort(); });
    await context.addInitScript(() => {
      window.__tilesWatchErrors = [];
      window.addEventListener("error", event => window.__tilesWatchErrors.push({ type: "error", message: event.message }));
      window.addEventListener("unhandledrejection", event => window.__tilesWatchErrors.push({ type: "unhandledrejection", message: String(event.reason) }));
    });
    const pages = new Set();
    const listen = page => {
      pages.add(page);
      page.on("pageerror", error => events.push({ type: "pageerror", message: String(error) }));
      page.on("console", message => { if (message.type() === "error") events.push({ type: "consoleerror", message: message.text() }); });
    };
    context.on("page", listen);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(path.resolve(config.file)).href);
    await settle(page);
    if (config.scenario) {
      const scenario = require(path.resolve(config.scenario));
      if (typeof scenario !== "function") throw new Error("Scenario must export async function({page, context})");
      await scenario({ page, context });
    }
    for (const width of config.widths) {
      await page.setViewportSize({ width, height: 1100 });
      await settle(page);
      const layout = await page.evaluate(() => {
        const clipped = [];
        for (const svg of document.querySelectorAll("svg")) {
          const bounds = svg.getBoundingClientRect();
          if (!bounds.width || !bounds.height) continue;
          for (const label of svg.querySelectorAll("text")) {
            const box = label.getBoundingClientRect();
            if (box.left < bounds.left - 1 || box.right > bounds.right + 1 || box.top < bounds.top - 1 || box.bottom > bounds.bottom + 1) clipped.push(label.textContent);
          }
        }
        return { width: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth + 1, clipped };
      });
      layouts.push(layout);
      if (config.screenshots) {
        fs.mkdirSync(path.resolve(config.screenshots), { recursive: true });
        await page.screenshot({ path: path.join(path.resolve(config.screenshots), `light-${width}.png`), fullPage: true });
      }
    }
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.setViewportSize({ width: config.widths[0], height: 1100 });
    await settle(page);
    if (config.screenshots) await page.screenshot({ path: path.join(path.resolve(config.screenshots), "dark-reduced-motion.png"), fullPage: true });
    for (const inspected of pages) {
      if (inspected.isClosed()) continue;
      for (const frame of inspected.frames()) events.push(...await frame.evaluate(() => window.__tilesWatchErrors || []));
    }
    const report = { file: path.resolve(config.file), scenario: config.scenario || null, layouts, events, network, scope: "Browser and model behavior only; no device execution or performance claim" };
    console.log(JSON.stringify(report, null, 2));
    if (events.length || network.length || layouts.some(layout => layout.overflow || layout.clipped.length)) throw new Error("Browser verification failed; see report above");
    return report;
  } finally {
    await context.close();
    await browser.close();
  }
}

if (require.main === module) {
  Promise.resolve().then(() => options(process.argv.slice(2))).then(config => {
    if (config.help) console.log("Usage: node check_browser.cjs FILE [--scenario FILE.cjs] [--screenshots DIR] [--browser EXECUTABLE] [--widths 1280,1024,736,390,320]\nAll inputs are trusted local development files. External HTTP(S) requests are blocked and fail verification.");
    else return check(config);
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { check, options, settle };
