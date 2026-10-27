'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const TopKSimulation = require('./timeline-model.js');
const TopKTimeline = require('./timeline-controller.js');
const sim = TopKSimulation.create();
const timeline = TopKTimeline.create(sim);
const checks = [];
function check(name, test) { test(); checks.push(name); }
function index(key) { return sim.model.frames.findIndex(frame => frame.key === key); }

check('UMD exposes a browser global without starting timers', () => {
  const forbidden = () => { throw new Error('A controller must not schedule its own playback'); };
  const context = vm.createContext({ setTimeout: forbidden, setInterval: forbidden, requestAnimationFrame: forbidden });
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'timeline-controller.js'), 'utf8'), context);
  const browserTimeline = context.TopKTimeline.create(sim);
  browserTimeline.seek(1);
  browserTimeline.toggleDetail();
  browserTimeline.step();
  assert.equal(browserTimeline.current().key, 'warm.radix.key');
});

check('Opening detail, selecting elements, and observing vectors never move the timeline', () => {
  timeline.seek(index('batch.0.compare'));
  const cursor = timeline.state.cursor;
  timeline.toggleDetail(true);
  assert.deepEqual(timeline.state, { cursor, detailOpen: true, selected: 0, vectorBlock: 0, window: 0 });
  timeline.select(2059);
  assert.deepEqual(timeline.state, { cursor, detailOpen: true, selected: 2059, vectorBlock: 0, window: 0 });
  timeline.focus(19, 6);
  assert.deepEqual(timeline.state, { cursor, detailOpen: true, selected: 2059, vectorBlock: 19, window: 6 });
  timeline.toggleDetail();
  assert.deepEqual(timeline.state, { cursor, detailOpen: false, selected: 2059, vectorBlock: 19, window: 6 });
  assert.ok(Object.isFrozen(timeline.state));
  assert.throws(() => { timeline.state.cursor = 0; }, TypeError);
  assert.equal(timeline.current().key, 'batch.0.compare');
});

check('Steps visit every chronological frame in order and clamp to the ends', () => {
  timeline.seek(-100);
  const seen = [timeline.current().key];
  for (let i = 1; i < sim.model.frames.length; i++) {
    timeline.step(1);
    seen.push(timeline.current().key);
  }
  assert.deepEqual(seen, sim.model.frames.map(frame => frame.key));
  timeline.step(1000);
  assert.equal(timeline.current().key, 'output');
  timeline.step(-1000);
  assert.equal(timeline.current().key, 'ready');
});

check('Seeking preserves observation within a batch and resets it across batches', () => {
  timeline.seek(index('batch.0.compare'));
  timeline.focus(9, 5);
  timeline.seek(index('batch.0.radix.high'));
  assert.equal(timeline.state.vectorBlock, 9);
  assert.equal(timeline.state.window, 5);
  timeline.seek(index('batch.1.load'));
  assert.equal(timeline.state.vectorBlock, 0);
  assert.equal(timeline.state.window, 0);
  timeline.focus(1000, 99);
  assert.equal(timeline.state.vectorBlock, 127);
  assert.equal(timeline.state.window, 7);
  timeline.seek(index('batch.3.load'));
  timeline.focus(1000, 99);
  assert.equal(timeline.state.vectorBlock, 95);
  assert.equal(timeline.state.window, 7);
  timeline.seek(index('warm.load'));
  timeline.focus(1000, 99);
  assert.equal(timeline.state.vectorBlock, 0);
  assert.equal(timeline.state.window, 0);
});

check('An edit to the current threshold changes filtering while preserving the semantic step and final correctness', () => {
  timeline.seek(index('batch.0.compare'));
  timeline.toggleDetail(true);
  const batch = sim.model.batches[0];
  const id = batch.accepted[0], original = sim.original[id];
  timeline.select(id);
  timeline.focus(17, 3);
  const savedState = timeline.state, previousModel = sim.model;
  assert.equal(timeline.edit(id, batch.oldTheta), batch.oldTheta);
  assert.notEqual(sim.model, previousModel);
  assert.equal(timeline.current().key, 'batch.0.compare');
  assert.deepEqual(timeline.state, savedState);
  assert.ok(!sim.model.batches[0].accepted.includes(id));
  assert.ok(sim.model.verified);
  const reference = Array.from(sim.values).sort((a, b) => b - a).slice(0, 512);
  assert.deepEqual(sim.model.final.map(item => sim.values[item]).sort((a, b) => b - a), reference);
  timeline.edit(id, original);
  assert.deepEqual(timeline.state, savedState);
  assert.ok(sim.model.batches[0].accepted.includes(id));
});

check('Invalid edits and invalid observation arguments leave model and controller state unchanged', () => {
  const savedState = timeline.state, savedModel = sim.model;
  for (const value of [NaN, Infinity, '1', Number.MAX_VALUE]) assert.throws(() => timeline.edit(timeline.state.selected, value));
  assert.throws(() => timeline.edit(-1, 1));
  assert.throws(() => timeline.focus(9, NaN));
  assert.throws(() => timeline.seek(Infinity));
  assert.throws(() => timeline.select(65536));
  assert.throws(() => timeline.toggleDetail('yes'));
  assert.deepEqual(timeline.state, savedState);
  assert.equal(sim.model, savedModel);
});

check('A disappearing branch falls back to the same batch decision and clamps the updated observation bounds', () => {
  // A small simulation stub tests the branch transition without hundreds of expensive input edits.
  const frame = (key, batch) => ({ key, batch });
  const fake = {
    values: new Float32Array(65536),
    model: {
      frames: [frame('ready', -1), frame('batch.0.decide', 0), frame('batch.0.radix.high', 0)],
      batches: [{ inputIds: Array(16384).fill(0) }]
    },
    setValue(id, value) {
      this.model = {
        frames: [frame('ready', -1), frame('batch.0.decide', 0), frame('batch.0.continue', 0)],
        batches: [{ inputIds: Array(256).fill(0) }]
      };
      return value;
    }
  };
  const controller = TopKTimeline.create(fake);
  controller.seek(2);
  controller.toggleDetail(true);
  controller.select(123);
  controller.focus(127, 7);
  assert.equal(controller.edit(123, 2), 2);
  assert.equal(controller.current().key, 'batch.0.decide');
  assert.deepEqual(controller.state, { cursor: 1, detailOpen: true, selected: 123, vectorBlock: 1, window: 7 });
});

console.log(JSON.stringify({ passed: true, checks: checks.length, frames: sim.model.frames.length, api: ['state', 'current', 'seek', 'step', 'toggleDetail', 'select', 'focus', 'edit'] }));
