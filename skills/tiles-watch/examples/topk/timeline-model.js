(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TopKSimulation = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const N = 65536, K = 512, PAGE = 2048, WIDTH = 128;
  const scratch = new ArrayBuffer(4);
  const float = new Float32Array(scratch), integer = new Uint32Array(scratch);
  const frozen = items => Object.freeze(items);
  const format = value => value.toLocaleString('en-US');
  const hex = (value, width = 2) => '0x' + value.toString(16).padStart(width, '0').toUpperCase();

  function bf16(value) {
    float[0] = value;
    const raw = ((integer[0] + 0x7fff + ((integer[0] >>> 16) & 1)) >>> 16) & 65535;
    integer[0] = raw << 16;
    return { value: float[0], bits: raw };
  }

  function decode(raw) { integer[0] = raw << 16; return float[0]; }
  function orderedKey(raw) { return raw & 32768 ? (~raw & 65535) : (raw ^ 32768); }
  function highDigit(raw) { return (raw >>> 8) ^ (raw & 32768 ? 0 : 127); }
  function lowDigit(raw) { return (raw & 255) ^ (raw & 32768 ? 255 : 0); }
  function cumulative(counts) {
    let total = 0;
    return frozen(counts.map(count => (total += count)));
  }

  function create() {
    const original = new Float32Array(N), values = new Float32Array(N), bits = new Uint16Array(N);
    const edits = new Map();
    let randomState = 193701;
    function random() {
      randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
      return (randomState + .5) / 4294967296;
    }
    for (let id = 0; id < N; id++) {
      const raw = Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
      const item = bf16(raw === 0 ? .001 : raw);
      original[id] = values[id] = item.value;
      bits[id] = item.bits;
    }

    // The selection algorithm uses byte histograms, never the full-sort reference below.
    function radixSelect(slots, label, batch = -1) {
      const candidates = frozen(slots.filter(id => id !== null));
      const high = Array(256).fill(0), low = Array(256).fill(0);
      for (const id of candidates) high[highDigit(bits[id])]++;
      const highCdf = cumulative(high), highBin = highCdf.findIndex(count => count >= K);
      if (highBin < 0) throw new Error('A radix round requires at least K candidates');
      const preceding = highBin ? highCdf[highBin - 1] : 0, rank = K - preceding;
      for (const id of candidates) if (highDigit(bits[id]) === highBin) low[lowDigit(bits[id])]++;
      const lowCdf = cumulative(low), lowTarget = high[highBin] - rank + 1;
      const lowBin = lowCdf.findIndex(count => count >= lowTarget);
      const rawHigh = highBin < 128 ? highBin ^ 127 : highBin;
      const rawLow = highBin < 128 ? lowBin : lowBin ^ 255;
      const thresholdBits = (rawHigh << 8) | rawLow, theta = decode(thresholdBits);
      const greater = preceding + high[highBin] - lowCdf[lowBin];
      const equal = low[lowBin], quota = K - greater;
      let equalSeen = 0;
      const kept = [], equalIds = [], slotById = new Map();
      slots.forEach((id, slot) => { if (id !== null) slotById.set(id, slot); });
      for (const id of candidates) {
        if (values[id] === theta) equalIds.push(id);
        if (values[id] > theta || (values[id] === theta && equalSeen++ < quota)) kept.push(id);
      }
      if (kept.length !== K) throw new Error('Radix selection must retain exactly K candidates');
      return Object.freeze({
        slots, candidates, high: frozen(high), low: frozen(low), highCdf, lowCdf,
        highBin, lowBin, preceding, rank, lowTarget, theta, thresholdBits,
        greater, equal, quota, kept: frozen(kept), equalIds: frozen(equalIds), slotById, label, batch
      });
    }

    function buildModel() {
      // Preserve the explorer's input-dependent page permutation exactly.
      const seed = (BigInt(bits[0]) | (BigInt(bits[1]) << 16n) | (BigInt(bits[2]) << 32n) | (BigInt(bits[3]) << 48n)) ^ BigInt(N);
      const a = Number(seed & 65535n), b = Number((seed >> 16n) & 65535n) % 30, first = a % 30;
      const reflected = first <= b ? b - first : 30 + b - first;
      const start = (reflected * 65521 + b) % 30;
      const order = [start, 31];
      for (let i = 1; i < 30; i++) order.push((start + 13 * i) % 30);
      order.push(30);
      frozen(order);
      const pageToScan = Array(32), virtualPage = Array(32);
      order.forEach((page, scan) => {
        pageToScan[page] = scan;
        virtualPage[page] = scan < 2 ? scan : 8 + scan - 2;
      });
      frozen(pageToScan); frozen(virtualPage);
      const idsForPages = pages => frozen(pages.flatMap(page => Array.from({ length: PAGE }, (_, i) => page * PAGE + i)));
      const frames = [], batches = [], radices = [];
      let slots = frozen([]), kept = frozen([]), theta = null;
      let scanned = frozen([]), current = frozen([]), batch = -1;

      function frame(key, kind, stage, title, description, source, radix = null) {
        frames.push(Object.freeze({
          key, kind, stage, batch, slots,
          poolIds: frozen(slots.filter(id => id !== null)),
          kept, theta, scanned, current, radix, title, description, source
        }));
      }

      function select(selection, warm = false, final = false) {
        radices.push(selection);
        const key = warm ? 'warm.radix' : `batch.${batch}.radix`;
        frame(`${key}.key`, 'radix-key', 'reselect', '将当前候选的 BF16 位模式映射为排序键',
          `本次只处理当前 ${format(selection.candidates.length)} 个有效候选；padding 不计入直方图。先翻转非负数符号位、对负数按位取反，得到单调递增键。`, 'key', selection);
        frame(`${key}.high`, 'radix-high', 'reselect', '高字节累计计数，找到分界桶',
          `第一个累计达到 512 的高字节降序桶为 ${hex(selection.highBin)}；此前已有 ${selection.preceding} 个较大值。`, 'high', selection);
        frame(`${key}.low`, 'radix-low', 'reselect', '在分界高桶中细分低字节',
          `高桶内还需要取第 ${selection.rank} 大，低字节正序累计目标为 ${selection.lowTarget}，定位待提交阈值 ${selection.theta}。当前过滤阈值尚未更新。`, 'low', selection);
        // The newly calculated threshold and K candidates commit together here.
        slots = selection.kept;
        kept = selection.kept;
        theta = selection.theta;
        frame(`${key}.keep`, 'radix-keep', 'reselect',
          warm ? '预热选出 512 项，建立过滤阈值' : final ? '最后一次重选，完成 TopK' : '候选池缩回 512 项，更新过滤阈值',
          `保留 ${selection.greater} 个严格更大的值，再按候选顺序取 ${selection.quota} 个等于阈值的值；此时提交 θ=${theta}。`, 'quota', selection);
      }

      frame('ready', 'ready', 'input', '32 个输入页，沿时间线完成 TopK',
        '每行有 65536 个 BF16 元素。先读取 2 页预热，后续每批最多读取 8 页；页间置换，页内顺序保持不变。', 'page');
      current = frozen(order.slice(0, 2));
      scanned = current;
      slots = idsForPages(current);
      frame('warm.load', 'warm-load', 'warmup', '预热：读取 2 页，共 4096 项',
        `物理页 P${current[0]} 和 P31 组成候选池；尚未建立 θ，下一步对这 4096 项执行 Radix。`, 'page');
      select(radixSelect(slots, '预热 · 4096 → 512'), true);

      for (batch = 0; batch < 4; batch++) {
        current = frozen(order.slice(2 + 8 * batch, 2 + 8 * (batch + 1)));
        scanned = frozen(order.slice(0, 2 + 8 * (batch + 1)));
        const inputIds = idsForPages(current), beforeSlots = slots;
        const oldTheta = theta, beforeKept = kept;
        const accepted = [], prefix = new Uint32Array(inputIds.length + 1);
        for (let i = 0; i < inputIds.length; i++) {
          if (values[inputIds[i]] > oldTheta) accepted.push(inputIds[i]);
          prefix[i + 1] = accepted.length;
        }
        frozen(accepted);
        frame(`batch.${batch}.load`, 'load', 'read', `第 ${batch + 1} 批：读取 ${current.length} 个物理页`,
          `${format(inputIds.length)} 项进入 S${batch % 3}；候选池仍占 ${beforeSlots.length} 个槽位，过滤阈值为 θ=${oldTheta}。`, 'load');
        frame(`batch.${batch}.compare`, 'compare', 'filter', `第 ${batch + 1} 批：向量比较并生成掩码`,
          `保持 θ=${oldTheta}。${format(accepted.length)} 项通过，${format(inputIds.length - accepted.length)} 项被过滤；比较阶段尚未追加候选。`, 'compare');
        const appended = beforeSlots.concat(accepted);
        while (appended.length % 16) appended.push(null);
        slots = frozen(appended);
        const afterSlots = slots, triggered = slots.length > 2048 || batch === 3;
        frame(`batch.${batch}.compact`, 'compact', 'filter', `第 ${batch + 1} 批：压紧索引并追加 ${format(accepted.length)} 项`,
          `通过项按输入顺序追加，value / index.low / index.high 对齐到同一槽位；${slots.length - slots.filter(id => id !== null).length} 个 padding 不参与选择。当前占 ${format(slots.length)} 个槽位。`, 'compact');
        frame(`batch.${batch}.decide`, 'decide', 'decide',
          batch === 3 ? '最后一批：必须执行最终重选' : triggered ? '候选槽位超过 2048，进入重选分支' : '候选槽位未超过 2048，进入继续分支',
          batch === 3
            ? `最后一批已读完。无论 ${slots.length} 个槽位是否超过 2048，都要完成最终 512 项选择；θ 仍为 ${oldTheta}。`
            : `${slots.length} ${triggered ? '>' : '≤'} 512 + 1536 = 2048；${triggered ? '接下来执行 Radix，完成后更新 θ。' : `继续累积，θ 保持 ${oldTheta}。`}`, 'trigger');
        let selection = null;
        if (triggered) {
          selection = radixSelect(slots, `第 ${batch + 1} 批 · ${slots.filter(id => id !== null).length} → 512`, batch);
          select(selection, false, batch === 3);
        } else {
          frame(`batch.${batch}.continue`, 'continue', 'decide', '保留当前候选池，继续读取下一批',
            `本批不执行 Radix。候选池保留 ${slots.length} 个槽位，后续输入继续使用已提交阈值 θ=${theta}。`, 'trigger');
        }
        batches.push(Object.freeze({
          batch, pages: current, inputIds, beforeSlots, oldTheta, beforeKept,
          accepted, prefix, afterSlots, triggered, selection, afterTheta: theta, finalSlots: slots
        }));
      }
      current = frozen([]);
      batch = 3;
      frame('output', 'output', 'output', '写回 512 对数值与原始索引',
        '扫描完成。通过 page_map 把拆分的虚拟索引还原成原始索引，写回 BF16 值与 INT32 索引；输出保持候选遍历顺序。', 'output');

      // Independent verification: full numeric sort, candidate-order tie reference,
      // and page-map reconstruction. None of these drive algorithm decisions.
      const reference = Array.from({ length: N }, (_, id) => id).sort((x, y) => values[y] - values[x] || x - y);
      const sorted = slots.map(id => values[id]).sort((x, y) => y - x);
      const correctValues = slots.length === K && new Set(slots).size === K &&
        sorted.every((value, i) => value === values[reference[i]]);
      const correctTies = radices.every(selection => {
        const expected = selection.candidates.map((id, position) => ({ id, position }))
          .sort((x, y) => values[y.id] - values[x.id] || x.position - y.position).slice(0, K);
        const expectedSet = new Set(expected.map(item => item.id));
        return selection.kept.length === K && selection.greater + selection.quota === K &&
          selection.equalIds.length === selection.equal && selection.quota > 0 && selection.quota <= selection.equal &&
          selection.kept.every(id => expectedSet.has(id));
      });
      const pageMap = new Map(virtualPage.map((vpage, page) => [vpage, page * 16]));
      let correctIndices = true;
      for (let id = 0; id < N; id++) {
        const virtual = virtualPage[Math.floor(id / PAGE)] * PAGE + id % PAGE;
        const low = virtual & 65535, high = virtual >>> 16;
        const reassembled = (high << 16) | low;
        const restored = pageMap.get(reassembled >>> 11) * 128 + (reassembled & 2047);
        if (restored !== id) { correctIndices = false; break; }
      }
      const verified = correctValues && correctTies && correctIndices;
      if (!verified) throw new Error('Simulation does not match independent full-sort, tie, or index-map reference');
      return Object.freeze({
        order, pageToScan, virtualPage, batches: frozen(batches), radices: frozen(radices),
        frames: frozen(frames), final: slots, finalSet: new Set(slots), verified
      });
    }

    let model = buildModel();
    function setValue(id, input) {
      if (!Number.isInteger(id) || id < 0 || id >= N) throw new RangeError('Element index must be an integer from 0 to 65535');
      if (typeof input !== 'number' || !Number.isFinite(input)) throw new TypeError('Please enter a finite number');
      const converted = bf16(input);
      if (!Number.isFinite(converted.value)) throw new RangeError('Rounded value exceeds the finite BF16 range');
      const previousValue = values[id], previousBits = bits[id];
      values[id] = converted.value;
      bits[id] = converted.bits;
      let rebuilt;
      try { rebuilt = buildModel(); }
      catch (error) {
        values[id] = previousValue;
        bits[id] = previousBits;
        throw error;
      }
      if (Object.is(converted.value, original[id])) edits.delete(id);
      else edits.set(id, converted.value);
      model = rebuilt;
      return converted.value;
    }

    return Object.freeze({ values, bits, original, edits, get model() { return model; }, setValue });
  }

  return Object.freeze({ create, constants: Object.freeze({ N, K, PAGE, WIDTH }), bf16, decode, orderedKey, highDigit, lowDigit });
});
