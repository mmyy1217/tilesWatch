"use strict";

const SHAPES = [
  [16, 64],
  [16, 128],
  [32, 128],
  [48, 192],
  [64, 256],
];
const THREADS_PER_CHUNK = 128;

function check(condition, message) {
  if (!condition) throw new Error(`FP4 model verification failed: ${message}`);
}

function equal(actual, expected, context) {
  check(actual === expected, `${context}: expected ${expected}, received ${actual}`);
}

function integerInRange(value, end, context) {
  check(Number.isInteger(value) && value >= 0 && value < end,
    `${context}: expected an integer in [0, ${end}), received ${value}`);
}

function referencePack(low, high) {
  return low + 16 * high;
}

function verifyPacking(model) {
  for (let low = 0; low < 16; low++) {
    for (let high = 0; high < 16; high++) {
      equal(model.pack(low, high), referencePack(low, high), `pack(${low}, ${high})`);
    }
  }

  // Enumerate all four independent nibbles as two complete source bytes.
  for (let first = 0; first < 256; first++) {
    for (let second = 0; second < 256; second++) {
      const source = [
        [first % 16, Math.floor(first / 16)],
        [second % 16, Math.floor(second / 16)],
      ];
      const transposed = [[0, 0], [0, 0]];
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 2; col++) {
          transposed[col][row] = source[row][col];
        }
      }
      const actual = [
        model.repack(first, second).low,
        model.repack(first, second).high,
      ];
      for (let row = 0; row < 2; row++) {
        equal(actual[row], referencePack(...transposed[row]),
          `2x2 bytes (${first}, ${second}), output row ${row}`);
      }
    }
  }
}

function verifyShape(model, R, C) {
  const label = `R=${R}, C=${C}`;
  const byteCount = R * C / 2;
  const sourceElements = new Uint8Array(R * C);
  const sourceBytes = new Uint8Array(byteCount);
  const transposedElements = new Uint8Array(R * C);
  const referenceBytes = new Uint8Array(byteCount);

  for (let sourceRow = 0; sourceRow < C; sourceRow++) {
    for (let sourceCol = 0; sourceCol < R; sourceCol++) {
      const value = model.codeAt(sourceRow, sourceCol);
      integerInRange(value, 16, `${label}, A[${sourceRow},${sourceCol}]`);
      equal(model.codeAt(sourceRow, sourceCol), value,
        `${label}, codeAt(${sourceRow}, ${sourceCol}) determinism`);
      sourceElements[sourceRow * R + sourceCol] = value;
    }
    for (let pair = 0; pair < R / 2; pair++) {
      sourceBytes[sourceRow * (R / 2) + pair] = referencePack(
        sourceElements[sourceRow * R + 2 * pair],
        sourceElements[sourceRow * R + 2 * pair + 1],
      );
    }
  }

  // Build B by elementwise transpose, then serialize the [C/64, R, 32] layout.
  for (let sourceRow = 0; sourceRow < C; sourceRow++) {
    for (let sourceCol = 0; sourceCol < R; sourceCol++) {
      transposedElements[sourceCol * C + sourceRow] =
        sourceElements[sourceRow * R + sourceCol];
    }
  }
  let referenceOffset = 0;
  for (let block = 0; block < C / 64; block++) {
    for (let row = 0; row < R; row++) {
      for (let byteCol = 0; byteCol < 32; byteCol++) {
        const col = block * 64 + byteCol * 2;
        referenceBytes[referenceOffset++] = referencePack(
          transposedElements[row * C + col],
          transposedElements[row * C + col + 1],
        );
      }
    }
  }
  equal(referenceOffset, byteCount, `${label}, reference byte count`);

  // Enumerate spatial 2x2 tiles without using the model's index decomposition.
  const expectedTasks = [];
  for (let block = 0; block < C / 64; block++) {
    for (let row = 0; row < R; row += 2) {
      for (let byteCol = 0; byteCol < 32; byteCol++) {
        const col = block * 64 + byteCol * 2;
        expectedTasks.push({
          index: expectedTasks.length,
          p: row / 2,
          q: col,
          r: row,
          c: col,
          src0: (col * R + row) / 2,
          src1: ((col + 1) * R + row) / 2,
          dst0: (block * R + row) * 32 + byteCol,
          dst1: (block * R + row + 1) * 32 + byteCol,
        });
      }
    }
  }

  const taskCount = R * C / 4;
  const chunks = taskCount / THREADS_PER_CHUNK;
  equal(expectedTasks.length, taskCount, `${label}, spatial task count`);
  check(Number.isInteger(chunks), `${label}, tasks must fill complete chunks`);
  const actualBytes = new Uint8Array(byteCount);
  const sourceReads = new Uint16Array(byteCount);
  const destinationWrites = new Uint16Array(byteCount);

  for (let chunk = 0; chunk < chunks; chunk++) {
    for (let thread = 0; thread < THREADS_PER_CHUNK; thread++) {
      const taskIndex = chunk * THREADS_PER_CHUNK + thread;
      const context = `${label}, chunk=${chunk}, thread=${thread}`;
      const mapped = model.mapTask(R, C, chunk, thread);
      check(mapped && typeof mapped === "object", `${context}, missing mapping`);
      for (const key of Object.keys(expectedTasks[taskIndex])) {
        equal(mapped[key], expectedTasks[taskIndex][key], `${context}, ${key}`);
      }
      for (const key of ["src0", "src1", "dst0", "dst1"]) {
        integerInRange(mapped[key], byteCount, `${context}, ${key}`);
      }
      for (const source of [mapped.src0, mapped.src1]) sourceReads[source]++;
      const first = sourceBytes[mapped.src0];
      const second = sourceBytes[mapped.src1];
      const outputs = [
        [mapped.dst0, model.repack(first, second).low],
        [mapped.dst1, model.repack(first, second).high],
      ];
      for (const [destination, value] of outputs) {
        integerInRange(value, 256, `${context}, output byte at ${destination}`);
        equal(destinationWrites[destination], 0,
          `${context}, destination ${destination} previous writes`);
        destinationWrites[destination]++;
        actualBytes[destination] = value;
      }
    }
  }

  for (let offset = 0; offset < byteCount; offset++) {
    equal(sourceReads[offset], 1, `${label}, source byte ${offset} read coverage`);
    equal(destinationWrites[offset], 1,
      `${label}, destination byte ${offset} write coverage`);
    equal(actualBytes[offset], referenceBytes[offset],
      `${label}, destination byte ${offset} bit encoding`);
  }

  return { R, C, chunks, threadsPerChunk: THREADS_PER_CHUNK, tasks: taskCount,
    elements: R * C, sourceBytes: byteCount, destinationBytes: byteCount };
}

function verify(model) {
  for (const name of ["mapTask", "codeAt", "pack", "repack"]) {
    check(model && typeof model[name] === "function", `model.${name} must be a function`);
  }
  verifyPacking(model);
  const shapes = SHAPES.map(([R, C]) => verifyShape(model, R, C));
  return {
    ok: true,
    scope: "JavaScript address and bit-encoding mathematics only",
    packCases: 256,
    local2x2BytePairs: 65536,
    tasks: shapes.reduce((total, shape) => total + shape.tasks, 0),
    destinationBytes: shapes.reduce((total, shape) => total + shape.destinationBytes, 0),
    shapes,
  };
}

module.exports = { verify };

if (require.main === module) console.log(JSON.stringify(verify(require('./model.js')), null, 2));
