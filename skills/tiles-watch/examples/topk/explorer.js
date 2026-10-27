(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const sim = TopKSimulation.create();
  const timeline = TopKTimeline.create(sim);
  const {N, K, PAGE, WIDTH} = TopKSimulation.constants;
  const snapshots = JSON.parse($('source-snapshots').textContent);
  const fmt = value => value.toLocaleString('en-US');
  const hex = (value, digits = 4) => '0x' + value.toString(16).padStart(digits, '0').toUpperCase();
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const colors = ['#83b9ed', '#d7b37c', '#8bc8a5', '#c3a4e2'];
  const identity = id => colors[Math.floor(id / 4) % colors.length];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer = null, editorId = null, editMessage = '';
  const current = () => timeline.current();
  const state = () => timeline.state;
  const batchContext = () => sim.model.batches[current().batch];
  function virtualIndex(id) { return sim.model.virtualPage[Math.floor(id / PAGE)] * PAGE + id % PAGE; }
  function context(frame = current()) { return frame.kind === 'ready' ? '输入' : frame.kind === 'output' ? '输出' : frame.batch < 0 ? '预热' : `第 ${frame.batch + 1} / 4 批`; }
  function node(tag, attrs = {}, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function label(svg, x, y, text, attrs = {}) { const el = node('text', {x, y, ...attrs}, text); svg.append(el); return el; }
  function rect(svg, x, y, width, height, fill, attrs = {}) { const el = node('rect', {x, y, width, height, fill, ...attrs}); svg.append(el); return el; }
  function path(svg, d, stroke, attrs = {}) { const el = node('path', {d, fill:'none', stroke, ...attrs}); svg.append(el); return el; }
  function tooltip(event, html) {
    const el = $('tooltip'); el.innerHTML = html; el.style.display = 'block';
    el.style.left = Math.max(6, Math.min(innerWidth - 290, event.clientX + 13)) + 'px';
    el.style.top = Math.max(6, Math.min(innerHeight - 130, event.clientY + 13)) + 'px';
  }
  function hideTooltip() { $('tooltip').style.display = 'none'; }
  function elementTip(id) { return `原索引 ${fmt(id)} · P${Math.floor(id / PAGE)}<br>BF16 ${sim.values[id]} · ${hex(sim.bits[id])}`; }
  function bindElement(el, id) {
    el.setAttribute('data-element', id); el.setAttribute('tabindex', '0'); el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `元素 ${id}，值 ${sim.values[id]}`); el.style.cursor = 'pointer';
    el.onclick = () => pick(id);
    el.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(id); } };
    el.onpointermove = event => tooltip(event, elementTip(id)); el.onpointerleave = hideTooltip;
  }
  function stop() { if (timer) clearInterval(timer); timer = null; $('play').textContent = '播放流程'; $('play').setAttribute('aria-pressed', 'false'); }
  function seek(index) { stop(); timeline.seek(index); render(true); }
  function play() {
    if (timer) return stop();
    if (state().cursor === sim.model.frames.length - 1) timeline.seek(0);
    $('play').textContent = '暂停'; $('play').setAttribute('aria-pressed', 'true'); render();
    timer = setInterval(() => {
      if (state().cursor === sim.model.frames.length - 1) return stop();
      timeline.step(); render(true);
      if (state().cursor === sim.model.frames.length - 1) stop();
    }, 2200);
  }
  function pick(id) {
    timeline.select(id);
    const frame = current(), scan = sim.model.pageToScan[Math.floor(id / PAGE)];
    const batch = scan < 2 ? -1 : Math.floor((scan - 2) / 8);
    if (frame.batch >= 0 && batch === frame.batch) {
      const position = ((scan - 2) % 8) * PAGE + id % PAGE;
      timeline.focus(Math.floor(position / WIDTH), Math.floor(position % WIDTH / 16));
    }
    $('selectedDetails').open = true; editMessage = ''; render();
  }
  function renderProcess() {
    const svg = $('processMap'), frame = current(); svg.replaceChildren();
    const defs = node('defs');
    for (const [id, fill] of [['arrow','#586c79'], ['activeArrow','#83b9ed']]) {
      const marker = node('marker',{id,viewBox:'0 0 8 8',refX:7,refY:4,markerWidth:6,markerHeight:6,orient:'auto'});
      marker.append(node('path',{d:'M0,0 L8,4 L0,8 Z',fill})); defs.append(marker);
    }
    svg.append(defs);
    const active = frame.kind === 'ready' ? -1 : frame.kind === 'warm-load' ? 0 : frame.kind.startsWith('radix-') ? frame.batch < 0 ? 1 : 5 : frame.kind === 'load' ? 2 : ['compare','compact'].includes(frame.kind) ? 3 : ['decide','continue'].includes(frame.kind) ? 4 : 6;
    const centers = [70,240,410,580,750,920,1110];
    const items = [['预热读取 2 页','4096 项进入候选池'],['初选 512 项','Radix · 建立 θ'],['读取下一批','最多 8 页'],['过滤并追加','value > θ → 压紧'],['需要重选？','槽位 > 2048 或末批'],['缩回 512 项','Radix · 更新 θ'],['写回输出','512 对 value / index']];
    const connect = (d, on = false) => path(svg,d,on?'#83b9ed':'#586c79',{'stroke-width':on?2:1,'marker-end':`url(#${on?'activeArrow':'arrow'})`});
    centers.slice(0,-1).forEach((x,i) => connect(`M${x+66},38 H${centers[i+1]-68}`, active === i+1));
    const bypass = frame.kind === 'continue' || (frame.kind === 'decide' && !batchContext().triggered);
    const repeat = frame.kind === 'radix-keep' && frame.batch >= 0 && frame.batch < 3;
    connect('M750,64 V85 H410 V65',bypass);
    connect('M920,64 V110 H393 V66',repeat);
    label(svg,575,81,'否：保留候选池与 θ，读下一批',{'text-anchor':'middle',class:'route-label',style:bypass?'fill:#83b9ed':''});
    label(svg,668,106,'重选后还有输入：使用新 θ，读下一批',{'text-anchor':'middle',class:'route-label',style:repeat?'fill:#83b9ed':''});
    label(svg,835,26,'是',{'text-anchor':'middle',class:'route-label'});
    label(svg,1015,26,'输入结束',{'text-anchor':'middle',class:'route-label'});
    items.forEach(([title, sub], i) => {
      const purple = i === 1 || i === 5, on = active === i;
      rect(svg,centers[i]-65,11,130,53,on?'#2a3f4e':purple?'#292937':'#22292e',{rx:5,stroke:on?'#83b9ed':purple?'#77628f':'#46535d','stroke-width':on?2:1});
      label(svg,centers[i],33,title,{'text-anchor':'middle',style:purple?'fill:#d2b9ec':''});
      label(svg,centers[i],51,sub,{'text-anchor':'middle',class:'sub'});
    });
  }
  function renderTransport() {
    const frames = sim.model.frames, cursor = state().cursor;
    $('previous').disabled = cursor === 0; $('next').disabled = cursor === frames.length - 1;
    $('positionLabel').textContent = current().kind === 'ready' ? '从这里开始，按 → 跟着数据走' : `${context()} · ${current().title}`;
    $('stepLabel').textContent = `${cursor + 1} / ${frames.length}`;
    $('timeline').max = frames.length - 1; $('timeline').value = cursor;
    const targets = [0,1,...[0,1,2,3].map(b => frames.findIndex(f => f.key === `batch.${b}.load`)), frames.length - 1];
    $('chapters').replaceChildren();
    ['输入','预热 / 初选','第 1 批','第 2 批','第 3 批','最后一批','输出'].forEach((name,i) => {
      const button = document.createElement('button'); button.textContent = name;
      button.className = cursor >= targets[i] && cursor < (targets[i+1] ?? Infinity) ? 'active' : '';
      button.onclick = () => seek(targets[i]); $('chapters').append(button);
    });
    $('verification').textContent = `模拟结果已核对：512 项与全量排序一致 ✓${sim.edits.size ? ` · 修改 ${sim.edits.size} 项` : ''}`;
  }
  function canvasPool(canvas, slots, retained, output = false) {
    const cols = output ? 32 : 128, rows = Math.max(output ? 16 : 8, Math.ceil(slots.length / cols));
    canvas.width = cols * 6; canvas.height = rows * 6;
    const ctx = canvas.getContext('2d'), kept = new Set(retained);
    ctx.fillStyle = '#1b2023'; ctx.fillRect(0,0,canvas.width,canvas.height);
    slots.forEach((id, i) => {
      const x = i % cols * 6, y = Math.floor(i / cols) * 6;
      ctx.fillStyle = id === null ? '#424a50' : id === state().selected ? identity(id) : output || kept.has(id) ? '#608d73' : '#9a815a';
      ctx.fillRect(x+1,y+1,id===null?3:5,id===null?3:5);
      if (id !== null && id === state().selected) { ctx.strokeStyle='#f8e6bf'; ctx.lineWidth=1; ctx.strokeRect(x+.5,y+.5,5,5); }
    });
    if (!slots.length) {
      ctx.fillStyle='#303b43'; for(let i=0;i<(output?K:1024);i++)ctx.fillRect(i%cols*6+1,Math.floor(i/cols)*6+1,4,4);
    }
    const slotAt = event => { const b=canvas.getBoundingClientRect(); return Math.floor((event.clientY-b.top)/b.height*rows)*cols+Math.floor((event.clientX-b.left)/b.width*cols); };
    canvas.onclick = event => {const id=slots[slotAt(event)]; if(id!==undefined&&id!==null)pick(id);};
    canvas.onpointermove = event => {const slot=slotAt(event), id=slots[slot]; if(id===undefined)return hideTooltip(); tooltip(event,id===null?`槽位 ${slot}：16 项对齐产生的空位`:`${output?'输出':'候选'}槽位 ${slot}<br>${elementTip(id)}`);};
    canvas.onpointerleave = hideTooltip;
  }
  function renderData() {
    const frame = current(), pool = new Set(frame.poolIds), kept = new Set(frame.kept);
    const scanned = new Set(frame.scanned), activePages = new Set(frame.current);
    $('inputCount').textContent = `${frame.scanned.length} / 32 页已读`;
    [...$('inputPages').children].forEach((button,page) => {
      button.classList.toggle('current',activePages.has(page)); button.classList.toggle('selected',Math.floor(state().selected/PAGE)===page && $('selectedDetails').open);
      const ctx=button.querySelector('canvas').getContext('2d');
      for(let local=0;local<PAGE;local++) {
        const id=page*PAGE+local;
        ctx.fillStyle = id===state().selected && $('selectedDetails').open ? identity(id) : kept.has(id)?'#608d73':pool.has(id)?'#9a815a':activePages.has(page)?'#506a7e':scanned.has(page)?'#262e34':'#3b454c';
        ctx.fillRect(local%64*2,Math.floor(local/64)*2,2,2);
      }
    });
    $('pageOrder').innerHTML=sim.model.order.map((page,i)=>`<span class="${i<2?'warm ':''}${scanned.has(page)?'done ':''}${activePages.has(page)?'current':''}" title="第 ${i+1} 个读取：P${page}">${String(page).padStart(2,'0')}</span>`).join('');
    $('readProgress').style.width=frame.scanned.length/32*100+'%';
    $('readCaption').textContent=`已读 ${fmt(frame.scanned.length*PAGE)} / ${fmt(N)} 项。${frame.current.length?'当前：'+frame.current.map(p=>'P'+p).join('、'):frame.kind==='output'?'全部扫描完成。':'尚未读取。'}`;
    $('candidateCount').textContent=`${fmt(frame.poolIds.length)} 项 / ${fmt(frame.slots.length)} 槽`;
    $('candidateCaption').textContent=frame.slots.length?`一格一个槽位；含 ${frame.slots.length-frame.poolIds.length} 个对齐空位。触发线 2048 槽。`:'尚无候选。预热读取后，先从 4096 项中选出 512 项。';
    canvasPool($('candidateCanvas'),frame.slots,frame.kept);
    $('theta').textContent=frame.theta===null?'未建立':String(frame.theta);
    const committed=sim.model.frames.slice(0,state().cursor+1).filter(f=>f.kind==='radix-keep').at(-1);
    $('thetaOrigin').textContent=committed?`来自${committed.batch<0?'预热初选':`第 ${committed.batch+1} 批重选`}。${frame.kind==='radix-low'?'新分界值已找到，下一步才提交。':'只有重选完成时才更新。'}`:'先做一次初选，才能用 θ 过滤后续输入。';
    $('poolChange').textContent=frame.kind==='compact'?`本批追加 ${fmt(batchContext().accepted.length)} 项 → ${fmt(frame.slots.length)} 槽`:frame.kind==='radix-keep'?`${fmt(frame.radix.candidates.length)} 个有效候选 → 512 项`:frame.kind==='compare'?`掩码已生成；候选池尚未追加`:frame.kind==='continue'?'本批跳过 Radix，候选池和 θ 原样保留':frame.kind==='decide'?(batchContext().triggered?'进入重选分支':'进入继续分支'):'';
    const output=frame.kind==='output';
    $('outputCount').textContent=output?'512 对':'待写回'; canvasPool($('outputCanvas'),output?frame.slots:[],output?frame.slots:[],true);
    $('outputCaption').textContent=output?'已还原全部原始索引。点击格点查看配对。':'必须扫描完整行，并完成最后一次重选。';
  }
  function reason(frame) {
    if(frame.kind==='ready')return '不必把全部 65,536 项排好序。先取得一个可靠下界，再丢弃不可能进入 TopK 的输入。';
    if(frame.kind==='warm-load')return '刚开始没有阈值，无法安全过滤。先用预热输入建立最初的 512 项候选和第 512 大值。';
    if(frame.kind==='load')return '一次只处理有限的输入批。读取下一批时，上一轮保留的候选和阈值仍然有效。';
    if(frame.kind==='compare')return '当前已经有 512 个值不小于 θ；新值只有严格大于 θ 才可能替换它们。相等的新值也可以安全过滤。';
    if(frame.kind==='compact')return '把掩码为 1 的项连续写到候选池末尾，保持顺序。压紧索引后，再 gather 相应的值与索引高位。';
    if(['decide','continue'].includes(frame.kind))return frame.batch===3?'结束前必须从所有剩余候选中收缩到恰好 512 项。候选槽位是否达到触发线，已经不影响这个要求。':'每批都做 Radix 会有额外工作。候选池未超过触发线时，可以保持 θ 继续过滤下一批。';
    if(frame.kind==='radix-key')return '浮点数的原始位模式不能直接当作无符号排序键。变换符号相关的位后，字节计数才对应数值大小。';
    if(frame.kind==='radix-high')return '只需确定第 512 大值所在的高字节桶，不必把桶内每一项都排好序。';
    if(frame.kind==='radix-low')return '只对分界高桶统计低字节，得到精确 BF16 分界值。此刻 θ 仍是旧值。';
    if(frame.kind==='radix-keep')return '大于分界值的全部保留；相等项按候选遍历顺序补足缺额，保证最终恰好 512 项。候选与 θ 同时提交。';
    return '内部页编号服务于分批读取；通过页映射恢复原始索引，输出的值与索引始终一一对应。';
  }
  function nextAction(frame) {
    const next=sim.model.frames[state().cursor+1];
    if(!next)return '执行完成。可以回拖时间线，或修改一个元素后观察同一步的变化。';
    if(frame.kind==='decide'||frame.kind==='continue')return batchContext().triggered?'进入本轮 Radix，处理当前这个候选池。':'沿下方回路读取下一批，保持当前候选池和 θ。';
    if(frame.kind==='radix-keep')return frame.batch===3?'还原原始索引，写回 512 对结果。':frame.batch<0?'首次阈值已经就绪；开始读取第 1 批。':'沿下方回路读取下一批，使用刚提交的新 θ。';
    return next.title+'。';
  }
  function renderStory() {
    const frame=current(); $('currentContext').textContent=frame.kind==='ready'?'完整流程 · 尚未开始':frame.kind==='output'?'完整流程 · 执行完成':context();
    $('currentTitle').textContent=frame.title; $('currentDescription').textContent=frame.description;
    $('reason').textContent=reason(frame); $('nextAction').textContent=nextAction(frame);
  }
  function detailType(frame) {
    if(frame.kind==='ready')return 'Intro';
    if(frame.kind==='warm-load'||frame.kind==='load')return 'Input';
    if(frame.kind==='compare'||frame.kind==='compact')return 'Filter';
    if(frame.kind.startsWith('radix-'))return 'Radix';
    if(frame.kind==='output')return 'Output';
    return 'Decision';
  }
  function renderDetail(animate) {
    const frame=current(), type=detailType(frame), open=state().detailOpen;
    $('detailPanel').hidden=!open; $('toggleDetail').setAttribute('aria-expanded',String(open));
    $('toggleDetail').textContent=open?'收起这一步 ↑':'展开这一步 ↓';
    const hints={Intro:['先看清整行数据如何流动','点击 → 从预热开始，或展开阅读算法约束。'],Input:['这一步读了哪些页？','展开查看当前批；页的位置与读取次序分别表示。'],Filter:[frame.kind==='compare'?'这一步如何生成 SIMD 掩码？':'这一步如何压紧并追加？','展开同一批的 128 元素向量；观察窗口不改变执行位置。'],Radix:['这一次 Radix 如何从候选中选出 512 项？','展开本轮高低字节计数；θ 只在保留步骤结束时提交。'],Decision:['这一批为什么重选，或为什么直接继续？','展开两个触发条件，查看当前分支的实际判断。'],Output:['内部索引如何回到原始输入？','展开数值与原始索引的配对。']};
    $('detailPrompt').textContent=hints[type][0]; $('detailHint').textContent=hints[type][1];
    $('detailBreadcrumb').textContent=`${context()} → 当前步骤 · ${state().cursor+1}/${sim.model.frames.length}`;
    $('detailTitle').textContent=frame.title; $('detailDescription').textContent=frame.description;
    for(const name of ['Intro','Input','Filter','Radix','Decision','Output'])$('detail'+name).hidden=name!==type;
    if(!open)return;
    if(type==='Intro')$('introContent').innerHTML='<div><b>预热：先有 θ</b><p>读取 2 页，Radix 选出 512 项。最小保留值成为后续过滤下界。</p></div><div><b>扫描：按需重选</b><p>每批最多 8 页；比较 → 压紧追加 → 判断。未触发重选就沿回路继续。</p></div><div><b>结束：恰好 512 对</b><p>最后一批必须重选。通过 page_map 恢复索引，写回数值与原始位置。</p></div>';
    if(type==='Input') {
      $('currentPages').innerHTML=frame.current.map(p=>`<div class="current-page">物理页 P${p}<small>原索引 ${fmt(p*PAGE)}–${fmt((p+1)*PAGE-1)}</small><small>内部页 ${sim.model.virtualPage[p]}</small></div>`).join('');
      $('inputExplanation').textContent=frame.batch<0?'预热读取第一页置换页与 P31；这 4096 项未经阈值过滤，全部进入首次 Radix。':'页间按置换顺序读取，页内仍连续。当前批读取完成后，下一步才比较 θ；读取本身不会修改候选池。';
    }
    if(type==='Filter')renderFilter(animate);
    if(type==='Radix')renderRadix();
    if(type==='Decision')renderDecision();
    if(type==='Output')renderOutput();
  }
  function renderFilter(animate) {
    const batch=batchContext(), start=state().vectorBlock*WIDTH, ids=batch.inputIds.slice(start,start+WIDTH);
    const offset=state().window*16, visible=ids.slice(offset,offset+16), appended=current().kind==='compact';
    $('vectorBlock').max=Math.ceil(batch.inputIds.length/WIDTH)-1; $('vectorBlock').value=state().vectorBlock;
    $('vectorLabel').textContent=`${state().vectorBlock+1} / ${Math.ceil(batch.inputIds.length/WIDTH)}`;
    $('elementWindows').replaceChildren();
    for(let w=0;w<8;w++) {
      const button=document.createElement('button'); button.setAttribute('aria-pressed',String(w===state().window));
      button.innerHTML=`${w*16}–${w*16+15}<span class="mini-elements">${ids.slice(w*16,w*16+16).map(id=>`<i style="background:${sim.values[id]>batch.oldTheta?identity(id):'#41484e'}"></i>`).join('')}</span>`;
      button.onclick=()=>{timeline.focus(state().vectorBlock,w);render();$('elementWindows').children[w].focus({preventScroll:true});}; $('elementWindows').append(button);
    }
    const svg=$('vectorDiagram'); svg.replaceChildren();
    const left=92, cell=55, center=i=>left+i*cell+cell/2;
    label(svg,3,18,'元素位置',{class:'label'}); label(svg,3,50,'BF16 值',{class:'label'}); label(svg,3,74,'原始索引',{class:'label'});
    label(svg,3,108,'> θ 掩码',{class:'label'}); label(svg,3,191,appended?'追加槽位':'下一步追加',{class:'label'});
    label(svg,3,218,appended?'压紧后数值':'尚未写入',{class:'label'});
    let taken=0;
    visible.forEach((id,i)=>{
      const pass=sim.values[id]>batch.oldTheta, fill=identity(id), selected=id===state().selected;
      label(svg,center(i),18,String(offset+i),{'text-anchor':'middle',style:'fill:#a6b2ba'});
      const g=node('g'); rect(g,left+i*cell+2,29,cell-4,30,fill,{'fill-opacity':.15,rx:3,stroke:selected?'#f5dfb2':'none'});
      label(g,center(i),49,sim.values[id].toFixed(2),{'text-anchor':'middle',style:`fill:${fill}`}); svg.append(g); bindElement(g,id);
      label(svg,center(i),74,String(id),{'text-anchor':'middle',style:'font-size:9px;fill:#91a4b1'});
      rect(svg,left+i*cell+2,89,cell-4,27,pass?'#2b4938':'#30383f',{rx:3}); label(svg,center(i),107,pass?'1':'0',{'text-anchor':'middle',style:`fill:${pass?'#8bc8a5':'#81919c'}`});
      if(pass) {
        const destination=taken++, x=center(destination), slot=batch.beforeSlots.length+batch.prefix[start+offset+i];
        path(svg,`M${center(i)},120 C${center(i)},148 ${x},145 ${x},171`,appended?fill:'#47535c',{'stroke-width':selected?2:1,'stroke-dasharray':appended?'none':'3 4',opacity:appended?.8:.5});
        label(svg,x,190,appended?'#'+slot:'待写',{'text-anchor':'middle',style:`fill:${appended?fill:'#617783'}`});
        if(appended){const target=node('g'); rect(target,left+destination*cell+2,198,cell-4,28,fill,{'fill-opacity':.16,rx:3});label(target,x,217,sim.values[id].toFixed(2),{'text-anchor':'middle',style:`fill:${fill}`});svg.append(target);bindElement(target,id);
          if(animate&&!reducedMotion){const ghost=rect(svg,left+i*cell+2,29,cell-4,30,fill,{opacity:.7,rx:3,'pointer-events':'none'});ghost.animate([{transform:'translate(0,0)',opacity:.8},{transform:`translate(${(destination-i)*cell}px,169px)`,opacity:0}],{duration:800,easing:'ease-in-out',fill:'forwards'}).onfinish=()=>ghost.remove();}
        }
      } else if(appended)label(svg,center(i),139,'丢弃',{'text-anchor':'middle',style:'font-size:9px;fill:#657782'});
    });
    if(!taken)label(svg,left+15,191,'当前 16 个元素全部被过滤；上方可换观察窗口。',{class:'label'});
    const vectorPass=batch.prefix[start+ids.length]-batch.prefix[start];
    $('filterEquation').textContent=`θ = ${batch.oldTheta}   ·   本向量 ${vectorPass} / 128 项通过   ·   本批 ${fmt(batch.accepted.length)} / ${fmt(batch.inputIds.length)} 项通过`;
    $('filterExplanation').textContent=appended?`只放大 128 元素向量中的 ${offset}–${offset+15} 号位置。通过项顺序不变；追加槽位 = 原候选槽位数 ${batch.beforeSlots.length} + 本批此前通过项数。值与拆分索引写入同一槽位。`:'128 个 BF16 元素由向量指令比较，生成对应的 128 位掩码。图中箭头只是下一步的追加关系；此刻候选池还没增加。这里表示数据元素与谓词，不表示独立线程。';
  }
  function histogram(svg, counts, cdf, chosen, reached, high) {
    svg.replaceChildren();
    if(!reached){label(svg,230,72,high?'下一步：统计高字节桶':'先定位高桶，再统计低字节',{'text-anchor':'middle'});return;}
    const begin=Math.max(0,Math.min(245,chosen-5)), bins=Array.from({length:11},(_,i)=>begin+i), max=Math.max(1,...bins.map(i=>counts[i]));
    path(svg,'M27,108 H454','#4d5d68');
    bins.forEach((bin,i)=>{
      const x=29+i*38, height=counts[bin]/max*68, selected=bin===chosen;
      rect(svg,x,108-height,28,Math.max(1,height),selected?'#b196cc':'#516879',{rx:2});
      label(svg,x+14,101-height,String(counts[bin]),{'text-anchor':'middle',class:selected?'chosen':''});
      label(svg,x+14,124,hex(bin,2).slice(2),{'text-anchor':'middle',class:selected?'chosen':''});
      const target=rect(svg,x,16,30,112,'transparent');
      target.onpointermove=event=>tooltip(event,`${high?'高字节降序桶':'低字节正序桶'} ${hex(bin,2)}<br>本桶 ${fmt(counts[bin])} 项 · 累计 ${fmt(cdf[bin])} 项`);target.onpointerleave=hideTooltip;
    });
    label(svg,29,13,`分界桶附近 11 / 256 桶 · ${high?'键由大到小 →':'键由小到大 →'}`);
  }
  function renderRadix() {
    const frame=current(), r=frame.radix, phase=['radix-key','radix-high','radix-low','radix-keep'].indexOf(frame.kind);
    const chosen=r.slotById.has(state().selected)?state().selected:r.candidates[0], raw=sim.bits[chosen], key=TopKSimulation.orderedKey(raw);
    $('radixSummary').textContent=phase===0?`${r.label} · 示例原索引 ${chosen}：BF16 位 ${hex(raw)} → 单调递增键 ${hex(key)}。高字节从大到小累计，低字节在分界桶内细分。`:`本轮：${r.label}。使用同一个候选池，按字节定位第 512 大值；无需全量排序。`;
    $('highPanel').classList.toggle('pending',phase<1); $('lowPanel').classList.toggle('pending',phase<2);
    histogram($('highHistogram'),r.high,r.highCdf,r.highBin,phase>=1,true); histogram($('lowHistogram'),r.low,r.lowCdf,r.lowBin,phase>=2,false);
    $('highLabel').textContent=phase>=1?`分界桶 ${hex(r.highBin,2)}`:'待统计';
    $('lowLabel').textContent=phase>=2?`分界桶 ${hex(r.lowBin,2)}`:'待定位';
    $('highCaption').textContent=phase>=1?`此前 ${r.preceding} 项 + 本桶 ${r.high[r.highBin]} 项，累计首次达到 512。`:'256 个桶表示字节键空间，不表示执行线程。';
    $('lowCaption').textContent=phase>=2?`本桶还需第 ${r.rank} 大；转为正序累计第 ${r.lowTarget} 项，得到 ${r.theta}。`:'只统计分界高桶里的候选；其他高桶不必继续细分。';
    $('radixEquation').textContent=phase<2?phase===0?'准备排序键；θ 与候选池暂不改变。':`高桶内所需名次 = 512 − ${r.preceding} = ${r.rank}`:phase===2?`已定位分界值 ${r.theta}  ·  尚未提交  ·  当前 θ = ${frame.theta===null?'未建立':frame.theta}`:`${r.greater} 项 > ${r.theta}  +  ${r.quota} 项 = ${r.theta}  =  512 项；提交 θ = ${r.theta}`;
    $('equalSection').hidden=phase<3; $('equalCandidates').replaceChildren();
    if(phase>=3){
      $('equalQuota').textContent=`${r.equal} 个相等项中，保留前 ${r.quota} 个${r.equal>24?'（展示前24个）':''}`;
      r.equalIds.slice(0,24).forEach((id,i)=>{const b=document.createElement('button');b.className=(i<r.quota?'retained ':'')+(id===state().selected?'selected':'');b.textContent=`#${id} ${i<r.quota?'✓':'×'}`;b.onclick=()=>pick(id);$('equalCandidates').append(b);});
    }
    $('radixExplanation').textContent=phase===0?'位变换只提供可比较的键，不改变 BF16 数值和原始索引。直方图计数会在接下来的两个步骤发生。':phase===1?'图中横坐标使用实现里的高字节降序桶编号。直方图做局部放大，累计值仍由完整 256 桶计算。':phase===2?'低字节正序累计先定位该桶的第 count − rank + 1 小项，即所需的第 rank 大项。分界值已知，但要在下一步完成相等项配额后才更新 θ。':'大于分界值的项全部保留。相等项按当前候选顺序补足；不按原始索引另做排序。绿色表示选中的相等项。';
  }
  function renderDecision() {
    const batch=batchContext(), size=current().slots.length, overflow=size>2048, final=current().batch===3;
    $('capacityTest').className=overflow?'true':''; $('capacityTest').innerHTML=`${fmt(size)} ${overflow?'>':'≤'} 2048 槽<small>候选池超过触发线？${overflow?'是':'否'}</small>`;
    $('finalTest').className=final?'true':''; $('finalTest').innerHTML=`当前是第 ${current().batch+1} / 4 批<small>是否最后一批？${final?'是':'否'}</small>`;
    $('decisionResult').textContent=batch.triggered?`至少一项成立 → Radix → 恰好 512 项 → 更新 θ`:`两项都不成立 → 保留 ${fmt(size)} 个槽位与 θ=${batch.oldTheta} → 读取下一批`;
    $('decisionExplanation').textContent=final?'最后一批即使不足 2048 槽，也必须收缩到 K=512。否则结果数量和 TopK 选择都还没有最终完成。':overflow?'超过触发线，先对现有候选做选择，再继续扫描。阈值在这次选择完成之前保持不变。':'此处真的没有调用 Radix；候选数量暂时多于 512 是允许的。上方流程的“否”回路直达下一次读取。';
  }
  function renderOutput() {
    $('outputExamples').replaceChildren();
    current().slots.slice(0,6).forEach((id,i)=>{
      const virtual=virtualIndex(id), page=virtual>>>11, offset=virtual&2047;
      const b=document.createElement('button');b.innerHTML=`槽位 ${i}<br>${esc(sim.values[id])}<small>内部页 ${page} + ${offset}</small><small>原始 index = ${id}</small>`;b.onclick=()=>pick(id);$('outputExamples').append(b);
    });
  }
  function renderSelected() {
    const id=state().selected, frame=current(), page=Math.floor(id/PAGE), slot=frame.slots.indexOf(id), scan=sim.model.pageToScan[page];
    $('selectedColor').style.background=identity(id); $('selectedLabel').textContent=`元素 #${fmt(id)} · ${sim.values[id]}`;
    let status=slot>=0?(frame.kind==='output'?`已写回输出槽位 ${slot}`:`位于当前候选槽位 ${slot}`):frame.scanned.includes(page)?'已经读过；当前不在候选池':'尚未读取，后续才会处理';
    if(slot<0&&frame.current.includes(page)) {
      if(frame.kind==='load')status='位于当前输入批；下一步比较后才决定是否追加';
      else if(frame.batch>=0&&sim.values[id]<=batchContext().oldTheta)status='本批比较掩码为 0，已被过滤';
      else if(frame.kind==='compare')status='本批比较掩码为 1，等待下一步压紧追加';
      else if(frame.kind==='radix-keep')status='在本轮 Radix 选择中未保留';
    }
    $('selectedState').textContent=`物理页 P${page} · 页内偏移 ${id%PAGE} · 第 ${scan+1} 个读取页。${status}。`;
    if(editorId!==id||document.activeElement!==$('valueEditor')){$('valueEditor').value=String(sim.values[id]);editorId=id;}
    $('equalValue').disabled=frame.theta===null; $('greaterValue').disabled=frame.theta===null;
    $('editStatus').textContent=editMessage||'修改会重新计算整条算法；执行位置尽量保持在当前步骤。';
    const virtual=virtualIndex(id), key=TopKSimulation.orderedKey(sim.bits[id]);
    $('selectedBits').textContent=`BF16 bits  ${hex(sim.bits[id])}\n排序键     ${hex(key)}\n虚拟索引   ${virtual}\nindex.low  ${hex(virtual&65535)}\nindex.high ${hex(virtual>>>16)}`;
  }
  function renderSource() {
    const frame=current(), snapshot=snapshots[frame.source];
    $('sourceMeta').textContent=`${snapshot.file}:${snapshot.start}–${snapshot.end}`;
    $('sourceCode').innerHTML=snapshot.lines.map(line=>`<span${snapshot.highlight.includes(line.number)?' class="highlight"':''}>${line.number}  ${esc(line.text)}</span>`).join('\n');
    $('sourceResolved').textContent=`源码 SHA256 ${snapshot.sha256.slice(0,16)}… 。当前 macro 的 value、index.low、index.high 各占 37,376 字节；输入缓冲 S0/S1/S2 各 32 KiB。索引拆分用于 SIMD 压紧，写回时再组合与还原。`;
  }
  function animateTransfer() {
    document.querySelector('.stage-motion')?.remove(); if(reducedMotion)return;
    const frame=current(); if(!['compact','output'].includes(frame.kind))return;
    const container=$('dataStage'), bounds=container.getBoundingClientRect();
    const from=(frame.kind==='compact'?document.querySelector('.input-card'):document.querySelector('.candidate-card')).getBoundingClientRect();
    const to=(frame.kind==='compact'?document.querySelector('.candidate-card'):document.querySelector('.output-card')).getBoundingClientRect();
    const startX=from.left-bounds.left+from.width*.65, endX=to.left-bounds.left+to.width*.35;
    const y=from.top-bounds.top+65, deltaY=to.top-from.top;
    const svg=node('svg',{class:'stage-motion',viewBox:`0 0 ${bounds.width} ${bounds.height}`,'aria-hidden':'true'});container.append(svg);
    const ids=(frame.kind==='compact'?batchContext().accepted:frame.slots).slice(0,3);
    ids.forEach((id,i)=>{
      const g=node('g');rect(g,startX-31,y+i*24,62,20,identity(id),{rx:3});label(g,startX,y+i*24+14,'#'+id,{'text-anchor':'middle',style:'font-size:10px;fill:#14212a'});svg.append(g);
      g.animate([{transform:'translate(0,0)',opacity:0},{transform:'translate(0,0)',opacity:1,offset:.1},{transform:`translate(${endX-startX}px,${deltaY}px)`,opacity:1,offset:.85},{transform:`translate(${endX-startX}px,${deltaY}px)`,opacity:0}],{duration:950,delay:i*90,easing:'ease-in-out',fill:'forwards'});
    });
    setTimeout(()=>svg.remove(),1400);
  }
  function render(animate=false) {
    hideTooltip(); renderProcess();renderTransport();renderData();renderStory();renderDetail(animate);renderSelected();renderSource();
    if(animate)animateTransfer();
  }
  function edit(value) {
    stop();
    try {const rounded=timeline.edit(state().selected,value);editMessage=`已设为 BF16 ${rounded}；整条流程与全量排序校验通过。`;render();}
    catch(error){editMessage=error.message;$('editStatus').textContent=editMessage;}
  }
  function initialize() {
    for(let page=0;page<32;page++){
      const button=document.createElement('button');button.className='input-page';button.setAttribute('aria-label',`物理页 P${page}，2048个元素`);
      button.innerHTML=`<canvas width="128" height="64"></canvas><span>P${String(page).padStart(2,'0')}</span>`;
      button.onclick=event=>{const b=button.querySelector('canvas').getBoundingClientRect();const within=event.clientX>=b.left&&event.clientX<=b.right&&event.clientY>=b.top&&event.clientY<=b.bottom;const offset=within?Math.min(31,Math.max(0,Math.floor((event.clientY-b.top)/b.height*32)))*64+Math.min(63,Math.max(0,Math.floor((event.clientX-b.left)/b.width*64))):0;pick(page*PAGE+offset);};
      $('inputPages').append(button);
    }
    $('previous').onclick=()=>seek(state().cursor-1);$('next').onclick=()=>seek(state().cursor+1);$('play').onclick=play;
    $('timeline').oninput=event=>seek(Number(event.target.value));
    $('toggleDetail').onclick=()=>{timeline.toggleDetail();render();};$('closeDetail').onclick=()=>{timeline.toggleDetail(false);render();};
    $('vectorBlock').oninput=event=>{timeline.focus(Number(event.target.value),state().window);render();};
    $('editForm').onsubmit=event=>{event.preventDefault();edit($('valueEditor').valueAsNumber);};
    $('equalValue').onclick=()=>{if(current().theta!==null)edit(current().theta);};
    $('greaterValue').onclick=()=>{if(current().theta!==null)edit(current().theta+1);};
    $('restoreValue').onclick=()=>edit(sim.original[state().selected]);
    document.addEventListener('keydown',event=>{if(event.target.closest('input,button,summary')||event.ctrlKey||event.metaKey||event.altKey)return;if(event.key==='ArrowRight'){event.preventDefault();seek(state().cursor+1);}if(event.key==='ArrowLeft'){event.preventDefault();seek(state().cursor-1);}});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});render();
  }
  window.topkTimeline=Object.freeze({sim,timeline,seek,pick,render,stop});
  initialize();
})();
