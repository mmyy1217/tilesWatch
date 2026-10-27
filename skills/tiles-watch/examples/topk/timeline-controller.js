(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TopKTimeline = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  function create(sim) {
    if (!sim || typeof sim.setValue !== 'function' || !sim.model || !sim.model.frames.length) {
      throw new TypeError('A TopKSimulation instance is required');
    }
    const state = { cursor: 0, detailOpen: false, selected: 0, vectorBlock: 0, window: 0 };
    const snapshot = () => Object.freeze({ ...state });
    const current = () => sim.model.frames[state.cursor];
    function integer(value, label) {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${label} must be a finite number`);
      return Math.trunc(value);
    }
    function clamp(value, maximum) { return Math.min(maximum, Math.max(0, value)); }
    function limitFocus() {
      const batch = current().batch;
      const input = batch >= 0 ? sim.model.batches[batch].inputIds : [];
      state.vectorBlock = clamp(state.vectorBlock, Math.max(0, Math.ceil(input.length / 128) - 1));
      state.window = clamp(state.window, batch >= 0 ? 7 : 0);
    }
    function seek(index) {
      const next = clamp(integer(index, 'Timeline index'), sim.model.frames.length - 1);
      const previousBatch = current().batch;
      state.cursor = next;
      if (current().batch !== previousBatch) {
        state.vectorBlock = 0;
        state.window = 0;
      }
      return snapshot();
    }
    function step(delta = 1) { return seek(state.cursor + integer(delta, 'Step delta')); }
    function toggleDetail(open) {
      if (open !== undefined && typeof open !== 'boolean') throw new TypeError('Detail visibility must be a boolean');
      state.detailOpen = open === undefined ? !state.detailOpen : open;
      return snapshot();
    }
    function select(id) {
      if (!Number.isInteger(id) || id < 0 || id >= sim.values.length) throw new RangeError('Selected element index is out of range');
      state.selected = id;
      return snapshot();
    }
    function focus(vectorBlock = state.vectorBlock, window = state.window) {
      // Validate both arguments before changing either observation field.
      const nextBlock = integer(vectorBlock, 'Vector block'), nextWindow = integer(window, 'Window');
      state.vectorBlock = nextBlock;
      state.window = nextWindow;
      limitFocus();
      return snapshot();
    }
    function edit(id, value) {
      const previous = current();
      // Validation and model rebuild finish before any controller state changes.
      const rounded = sim.setValue(id, value);
      let next = sim.model.frames.findIndex(frame => frame.key === previous.key);
      if (next < 0) next = sim.model.frames.findIndex(frame => frame.key === `batch.${previous.batch}.decide`);
      if (next < 0) next = clamp(state.cursor, sim.model.frames.length - 1);
      state.cursor = next;
      limitFocus();
      return rounded;
    }

    return Object.freeze({ get state() { return snapshot(); }, current, seek, step, toggleDetail, select, focus, edit });
  }

  return Object.freeze({ create });
});
