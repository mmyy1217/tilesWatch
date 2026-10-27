'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const TopKSimulation = require('./timeline-model.js');
const { N, K, PAGE } = TopKSimulation.constants;
const sim = TopKSimulation.create();
const baseline = sim.model;
const checks = [];
function check(name, test) { test(); checks.push({ name, passed: true }); }
const sources = new Set(['page', 'load', 'compare', 'compact', 'trigger', 'key', 'high', 'low', 'quota', 'output']);
const kinds = new Set(['ready', 'warm-load', 'radix-key', 'radix-high', 'radix-low', 'radix-keep', 'load', 'compare', 'compact', 'decide', 'continue', 'output']);
const stages = new Set(['input', 'warmup', 'read', 'filter', 'decide', 'reselect', 'output']);

check('Browser global and CommonJS expose the same API', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'timeline-model.js'), 'utf8'), context);
  assert.equal(typeof context.TopKSimulation.create, 'function');
  assert.equal(typeof TopKSimulation.create, 'function');
});

check('Deterministic BF16 data and expected baseline candidate counts are preserved', () => {
  assert.ok(sim.values instanceof Float32Array);
  assert.ok(sim.original instanceof Float32Array);
  assert.ok(sim.bits instanceof Uint16Array);
  assert.equal(sim.values.length, N);
  assert.deepEqual(baseline.batches.map(batch => batch.afterSlots.length), [2496, 944, 1392, 1744]);
  assert.deepEqual(baseline.radices.map(round => round.theta), [1.15625, 1.9375, 2.4375]);
  assert.deepEqual(baseline.batches.map(batch => batch.triggered), [true, false, false, true]);
  assert.equal(baseline.frames.length, 33);
  assert.ok(baseline.verified);
  for (let id = 0; id < N; id++) {
    assert.equal(sim.values[id], TopKSimulation.decode(sim.bits[id]));
    assert.equal(sim.values[id], sim.original[id]);
  }
});

check('One chronological timeline explicitly covers warmup and each batch branch', () => {
  const expected = ['ready', 'warm.load', 'warm.radix.key', 'warm.radix.high', 'warm.radix.low', 'warm.radix.keep'];
  for (let batch = 0; batch < 4; batch++) {
    expected.push(...['load', 'compare', 'compact', 'decide'].map(kind => `batch.${batch}.${kind}`));
    if (batch === 0 || batch === 3) expected.push(...['key', 'high', 'low', 'keep'].map(kind => `batch.${batch}.radix.${kind}`));
    else expected.push(`batch.${batch}.continue`);
  }
  expected.push('output');
  assert.deepEqual(baseline.frames.map(frame => frame.key), expected);
  assert.equal(new Set(expected).size, expected.length);
  assert.deepEqual(baseline.frames.filter(frame => frame.batch === 1 || frame.batch === 2).filter(frame => frame.radix !== null), []);
  for (const frame of baseline.frames) {
    for (const field of ['key', 'kind', 'stage', 'batch', 'slots', 'poolIds', 'kept', 'theta', 'scanned', 'current', 'radix', 'title', 'description', 'source']) {
      assert.ok(Object.hasOwn(frame, field), `${frame.key}: missing ${field}`);
    }
    assert.ok(kinds.has(frame.kind));
    assert.ok(stages.has(frame.stage));
    assert.ok(sources.has(frame.source));
    assert.ok(!/lane/i.test(frame.title + ' ' + frame.description));
    assert.ok(Object.isFrozen(frame.slots));
    assert.ok(Object.isFrozen(frame.poolIds));
    assert.ok(Object.isFrozen(frame.kept));
    assert.ok(Object.isFrozen(frame.scanned));
    assert.ok(Object.isFrozen(frame.current));
    assert.deepEqual(frame.poolIds, frame.slots.filter(id => id !== null));
    if (frame.kind.startsWith('radix-')) {
      assert.equal(frame.radix, baseline.radices.find(round => round.batch === frame.batch));
      assert.deepEqual(frame.kind === 'radix-keep' ? frame.radix.kept : frame.radix.slots, frame.slots);
    } else assert.equal(frame.radix, null, `${frame.key} shows an unrelated radix`);
  }
});

check('Theta and retained K commit only on radix-keep frames', () => {
  let theta = null, kept = [];
  for (const frame of baseline.frames) {
    if (frame.kind === 'radix-keep') {
      theta = frame.radix.theta;
      kept = frame.radix.kept;
    }
    assert.equal(frame.theta, theta, frame.key);
    assert.deepEqual(frame.kept, kept, frame.key);
  }
  for (const batch of baseline.batches) {
    const frame = kind => baseline.frames.find(item => item.key === `batch.${batch.batch}.${kind}`);
    assert.equal(frame('load').slots, batch.beforeSlots);
    assert.equal(frame('compare').slots, batch.beforeSlots);
    assert.equal(frame('compact').slots, batch.afterSlots);
    assert.equal(frame('decide').slots, batch.afterSlots);
    assert.equal(frame('decide').theta, batch.oldTheta);
    assert.equal(frame('compare').title, `第 ${batch.batch + 1} 批：向量比较并生成掩码`);
    assert.equal(batch.afterSlots.length % 16, 0);
    assert.deepEqual(batch.accepted, batch.inputIds.filter(id => sim.values[id] > batch.oldTheta));
    assert.equal(batch.prefix[batch.inputIds.length], batch.accepted.length);
  }
});

check('Physical page scan and split virtual index restore all original identities', () => {
  assert.equal(new Set(baseline.order).size, 32);
  assert.equal(baseline.order[1], 31);
  assert.equal(baseline.order[31], 30);
  const pageMap = new Map(baseline.virtualPage.map((virtual, page) => [virtual, page * 16]));
  for (let id = 0; id < N; id++) {
    const page = Math.floor(id / PAGE), virtual = baseline.virtualPage[page] * PAGE + id % PAGE;
    const low = virtual & 65535, high = virtual >>> 16, restoredVirtual = (high << 16) | low;
    assert.equal(pageMap.get(restoredVirtual >>> 11) * 128 + (restoredVirtual & 2047), id);
    assert.equal(baseline.order[baseline.pageToScan[page]], page);
  }
  for (const frame of baseline.frames) {
    assert.ok(frame.current.every(page => frame.scanned.includes(page)));
    assert.deepEqual(frame.scanned, baseline.order.slice(0, frame.scanned.length));
  }
  assert.deepEqual(baseline.batches.map(batch => batch.pages.length), [8, 8, 8, 6]);
});

check('Every radix tie quota retains exactly 512 and agrees with independent stable full sort', () => {
  for (const round of baseline.radices) {
    const reference = [...round.candidates].sort((a, b) => sim.values[b] - sim.values[a]);
    assert.equal(round.theta, sim.values[reference[K - 1]]);
    assert.equal(round.greater, round.candidates.filter(id => sim.values[id] > round.theta).length);
    assert.equal(round.equal, round.candidates.filter(id => sim.values[id] === round.theta).length);
    assert.equal(round.greater + round.quota, K);
    assert.equal(round.kept.filter(id => sim.values[id] === round.theta).length, round.quota);
    assert.deepEqual(new Set(round.kept), new Set(reference.slice(0, K)));
    assert.deepEqual(round.kept.filter(id => sim.values[id] === round.theta), round.equalIds.slice(0, round.quota));
    assert.equal(round.high.reduce((sum, count) => sum + count, 0), round.candidates.length);
    assert.equal(round.low.reduce((sum, count) => sum + count, 0), round.high[round.highBin]);
    assert.ok(round.highCdf[round.highBin] >= K);
    assert.ok((round.highBin ? round.highCdf[round.highBin - 1] : 0) < K);
    assert.ok(round.lowCdf[round.lowBin] >= round.lowTarget);
    assert.ok((round.lowBin ? round.lowCdf[round.lowBin - 1] : 0) < round.lowTarget);
  }
  const reference = Array.from(sim.values).sort((a, b) => b - a).slice(0, K);
  assert.deepEqual(baseline.final.map(id => sim.values[id]).sort((a, b) => b - a), reference);
  assert.equal(baseline.finalSet.size, K);
});

let editedId;
check('Editing a later input to theta filters it, theta+1 accepts it, restore resets it', () => {
  const batch = baseline.batches[0];
  editedId = batch.inputIds.find(id => sim.values[id] > batch.oldTheta);
  const original = sim.original[editedId], oldTheta = batch.oldTheta;
  assert.equal(sim.setValue(editedId, oldTheta), oldTheta);
  assert.equal(sim.model.batches[0].oldTheta, oldTheta);
  assert.ok(!sim.model.batches[0].accepted.includes(editedId));
  assert.equal(sim.edits.get(editedId), oldTheta);
  assert.ok(sim.model.verified);
  assert.equal(sim.setValue(editedId, oldTheta + 1), oldTheta + 1);
  assert.ok(sim.model.batches[0].accepted.includes(editedId));
  assert.ok(sim.model.verified);
  sim.setValue(editedId, original);
  assert.equal(sim.edits.size, 0);
  assert.deepEqual(sim.model.order, baseline.order);
  assert.deepEqual(sim.model.final, baseline.final);
  // Saved frame arrays cannot be changed by a later rebuild.
  assert.deepEqual(baseline.batches.map(item => item.afterSlots.length), [2496, 944, 1392, 1744]);
});

check('Editing the first four seed elements rebuilds the permutation and restores deterministically', () => {
  [0, 1, 2, 3].forEach((id, i) => sim.setValue(id, 4.125 + i));
  assert.notDeepEqual(sim.model.order, baseline.order);
  assert.equal(sim.edits.size, 4);
  assert.ok(sim.model.verified);
  [0, 1, 2, 3].forEach(id => sim.setValue(id, sim.original[id]));
  assert.equal(sim.edits.size, 0);
  assert.deepEqual(sim.model.order, baseline.order);
  assert.deepEqual(sim.model.final, baseline.final);
  assert.deepEqual(sim.model.frames.map(frame => frame.key), baseline.frames.map(frame => frame.key));
});

check('Invalid edits are rejected atomically and ordinary values round to BF16', () => {
  const savedModel = sim.model, savedValue = sim.values[editedId], savedBits = sim.bits[editedId];
  for (const input of [NaN, Infinity, -Infinity, '2', null, undefined]) assert.throws(() => sim.setValue(editedId, input), TypeError);
  for (const input of [Number.MAX_VALUE, -Number.MAX_VALUE, 3.4e38, -3.4e38]) assert.throws(() => sim.setValue(editedId, input), RangeError);
  for (const id of [-1, N, .5, NaN, '0']) assert.throws(() => sim.setValue(id, 2), RangeError);
  assert.equal(sim.model, savedModel);
  assert.equal(sim.values[editedId], savedValue);
  assert.equal(sim.bits[editedId], savedBits);
  assert.equal(sim.edits.size, 0);
  const rounded = sim.setValue(editedId, 1.2345);
  assert.equal(rounded, 1.234375);
  assert.equal(sim.values[editedId], rounded);
  assert.equal(TopKSimulation.decode(sim.bits[editedId]), rounded);
  sim.setValue(editedId, sim.original[editedId]);
  assert.equal(sim.edits.size, 0);
});

const result = {
  passed: true,
  runtime: process.version,
  input: { count: N, dtype: 'BF16', k: K, pageSize: PAGE },
  frames: baseline.frames.length,
  frameKeys: baseline.frames.map(frame => frame.key),
  pageOrder: baseline.order,
  batchAfterSlots: baseline.batches.map(batch => batch.afterSlots.length),
  batchAccepted: baseline.batches.map(batch => batch.accepted.length),
  thresholds: baseline.radices.map(round => round.theta),
  radixQuotas: baseline.radices.map(round => ({ batch: round.batch, greater: round.greater, equal: round.equal, quota: round.quota, retained: round.kept.length })),
  editedId,
  checks
};
console.log(JSON.stringify({ passed: true, checks: checks.length, frames: result.frames, batchAfterSlots: result.batchAfterSlots, thresholds: result.thresholds, editedId }));
