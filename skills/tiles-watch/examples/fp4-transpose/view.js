(() => {
  'use strict';
  const root=document.getElementById('fp4-transpose-guide');
  const one=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)];
  const sourceBase='https://github.com/yangsichan/tilelang-asc/blob/acda78bffca3fb2bb105837337930c9d771bf78b/src/ascend/transform/insert_nd2nz.cc';
  const panels={matrix:one('#fp4-matrix-panel'),lane:one('#fp4-lane-panel')};
  const ui={matrix:one('[data-matrix-plot]'),lane:one('[data-byte-plot]'),slider:one('input[type=range]'),play:one('[data-play]')};
  const groupColors=['var(--viz-series-1)','var(--viz-series-2)','var(--viz-series-3)','var(--viz-series-4)'];
  const nibbleColors={a:'var(--viz-series-1)',b:'var(--viz-series-2)',c:'var(--viz-series-3)',d:'var(--viz-series-4)'};
  let state={view:'matrix',chunk:0,thread:1,binary:false,source:'index'},edits=new Map(),playing=false,generation=0,flow=null,geometry=[],matrixSvg=null;
  let lastWidth=-1,resizeFrame=null;
  const snippets={
    index:{title:'线程索引与目标地址 · 原始源码摘录',line:599,rows:[
      [599,'constexpr int kSimtVFLanes = 128;'],
      [602,'PrimExpr index = chunk * kSimtVFLanes + thread;'],
      [605,'PrimExpr pair_count = Integer(rows * cols / 4);'],
      [606,'PrimExpr row = FloorMod(FloorDiv(index, 32), Integer(rows / 2));'],
      [607,'PrimExpr col ='],
      [608,'    FloorDiv(index, Integer(rows * 16)) * 64 + FloorMod(index, 32) * 2;'],
      [609,'PrimExpr dst_index = FloorDiv(index, 32) * 64 + FloorMod(index, 32);']
    ]},
    read:{title:'读取两个 packed FP4 字节 · 原始源码',line:618,rows:[
      [618,'Bind(first_byte,'],[619,'     cast(DataType::UInt(32),'],
      [620,'          BufferLoad(source, {col * Integer(rows / 2) + row}))),'],
      [621,'Bind(second_byte,'],[622,'     cast(DataType::UInt(32),'],
      [623,'          BufferLoad(source, {(col + 1) * Integer(rows / 2) + row}))),']
    ]},
    repack:{title:'4-bit 编码重组 · 原始源码',line:610,rows:[
      [610,'Var first_byte("fp4_transpose_first_byte", DataType::UInt(32));'],
      [611,'Var second_byte("fp4_transpose_second_byte", DataType::UInt(32));'],
      [612,'PrimExpr mask = make_const(DataType::UInt(32), 15);'],
      [613,'PrimExpr low = bitwise_or(bitwise_and(first_byte, mask),'],
      [614,'                          left_shift(bitwise_and(second_byte, mask), 4));'],
      [615,'PrimExpr high = bitwise_or(right_shift(first_byte, 4),'],
      [616,'                           left_shift(right_shift(second_byte, 4), 4));']
    ]},
    write:{title:'NZ 字节地址与两次写入 · 原始源码摘录',line:609,rows:[
      [609,'PrimExpr dst_index = FloorDiv(index, 32) * 64 + FloorMod(index, 32);'],
      [624,'BufferStore(scratch, cast(DataType::UInt(8), low), {dst_index}),'],
      [625,'BufferStore(scratch, cast(DataType::UInt(8), high), {dst_index + 32}),']
    ]}
  };
  one('[data-pr-link]').href='https://github.com/yangsichan/tilelang-asc/pull/9';
  const mapTask=FP4TransposeModel.mapTask;
  function current(){const t=mapTask(16,128,state.chunk,state.thread);return{...t,g:Math.floor(t.c/64),nzRow:Math.floor(t.c/64)*16+t.r,nzCol:t.c%64};}
  const pack=FP4TransposeModel.pack;
  function codeAt(r,c){return FP4TransposeModel.codeAt(r,c,edits);}
  function values(){const m=current(),a=codeAt(m.c,m.r),b=codeAt(m.c,m.r+1),c=codeAt(m.c+1,m.r),d=codeAt(m.c+1,m.r+1),x=pack(a,b),y=pack(c,d);return{a,b,c,d,x,y,...FP4TransposeModel.repack(x,y)};}
  function hex(v,n=2){return v.toString(16).toUpperCase().padStart(n,'0');}
  function bits(v,n=4){return v.toString(2).padStart(n,'0');}
  const decoded=FP4TransposeModel.decoded;
  function restore(saved){const d=saved?.privateContent||saved?.modelContent||saved;if(d?.kind!=='fp4-final-guide')return;state={view:d.view==='lane'?'lane':'matrix',chunk:Number.isInteger(d.chunk)&&d.chunk>=0&&d.chunk<4?d.chunk:0,thread:Number.isInteger(d.thread)&&d.thread>=0&&d.thread<128?d.thread:1,binary:!!d.binary,source:Object.hasOwn(snippets,d.source)?d.source:'index'};edits=new Map(Array.isArray(d.edits)?d.edits.filter(e=>Array.isArray(e)&&/^\d+,\d+$/.test(e[0])&&Number.isInteger(e[1])&&e[1]>=0&&e[1]<16).slice(-64):[]);}
  const storageKey='tiles-watch:fp4:acda78bf';
  try{restore(JSON.parse(localStorage.getItem(storageKey)||'null'));}catch{}
  function persist(){try{localStorage.setItem(storageKey,JSON.stringify({kind:'fp4-final-guide',...state,edits:[...edits].slice(-64)}));}catch{}}
  function node(name,attrs={},text=null){const n=document.createElementNS('http://www.w3.org/2000/svg',name);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text!==null)n.textContent=text;return n;}
  function rect(svg,b,color,opacity=1,attrs={}){const n=node('rect',{x:b.x,y:b.y,width:b.w,height:b.h,fill:color,opacity,...attrs});svg.append(n);return n;}
  function label(svg,x,y,text,anchor='start',attrs={}){svg.append(node('text',{x,y,'text-anchor':anchor,...attrs},text));}
  function line(svg,x1,y1,x2,y2,attrs={}){svg.append(node('line',{x1,y1,x2,y2,stroke:'var(--border)','stroke-width':1,...attrs}));}
  function pixel(p,r,c,nr,nc){return{x:p.x+c/p.cols*p.w,y:p.y+r/p.rows*p.h,w:nc/p.cols*p.w,h:nr/p.rows*p.h};}
  function groupBoxes(panel){return Array.from({length:4},(_,group)=>{const m=mapTask(16,128,state.chunk,group*32),p=geometry[panel];return panel===0?pixel(p,m.c,m.r,64,2):panel===1?pixel(p,m.r,m.c,2,64):pixel(p,Math.floor(m.c/64)*16+m.r,0,2,64);});}
  function chunkBoxes(){const g=Math.floor(state.chunk/2),r=state.chunk%2*8;return[pixel(geometry[0],g*64,r,64,8),pixel(geometry[1],r,g*64,8,64),pixel(geometry[2],g*16+r,0,8,64)].map((b,i)=>({...b,groups:groupBoxes(i)}));}
  const matrixLayout=FP4TransposeModel.matrixLayout;
  function drawMatrix(){
    const width=Math.max(250,ui.matrix.getBoundingClientRect().width);geometry=matrixLayout(width);
    const height=Math.max(...geometry.map(p=>p.y+p.h))+32;
    const svg=node('svg',{class:'guide-svg',viewBox:`0 0 ${width} ${height}`,role:'img'});matrixSvg=svg;
    svg.append(node('title',{},'A 在左，B 在右，NZ 在 B 下方。A 与 B 的显示长宽互换；NZ 将 B 的两个64列半块上下堆叠。细格表示一次 lane 的2×2 FP4操作，四种颜色对应当前 chunk 的四个32-lane索引组。'));
    geometry.forEach((p,i)=>{
      label(svg,p.x+p.w/2,p.y-27,p.name,'middle',{'data-context':p.key});
      label(svg,p.x+p.w/2,p.y+p.h+20,p.title,'middle',{'data-context':p.key});
      rect(svg,p,'var(--muted)',.35);
      groupBoxes(i).forEach((b,group)=>rect(svg,b,groupColors[group],group===Math.floor(state.thread/32) ? .38 : .2,{'data-lane-group':group,'data-group-panel':i,'data-context':p.key}));
      const grid=node('g',{'data-lane-grid':i,stroke:'var(--foreground)','stroke-width':.45,opacity:.16,'pointer-events':'none'});
      for(let r=2;r<p.rows;r+=2)grid.append(node('line',{x1:p.x,y1:p.y+r/p.rows*p.h,x2:p.x+p.w,y2:p.y+r/p.rows*p.h}));
      for(let c=2;c<p.cols;c+=2)grid.append(node('line',{x1:p.x+c/p.cols*p.w,y1:p.y,x2:p.x+c/p.cols*p.w,y2:p.y+p.h}));
      svg.append(grid);
      const edges={opacity:.4,'data-group-edge':i,'pointer-events':'none'};
      if(i===0){for(let c=2;c<16;c+=2)line(svg,p.x+c/16*p.w,p.y,p.x+c/16*p.w,p.y+p.h,edges);line(svg,p.x,p.y+p.h/2,p.x+p.w,p.y+p.h/2,edges);}
      else {for(let r=2;r<p.rows;r+=2)line(svg,p.x,p.y+r/p.rows*p.h,p.x+p.w,p.y+r/p.rows*p.h,edges);if(i===1)line(svg,p.x+p.w/2,p.y,p.x+p.w/2,p.y+p.h,edges);}
      const rowTicks=p.h<64?[0,p.rows-1]:[0,p.rows/2,p.rows-1],colTicks=p.w<64?[0,p.cols-1]:[0,p.cols/2,p.cols-1];
      for(const r of rowTicks)label(svg,p.x-7,p.y+(r+.5)/p.rows*p.h+4,String(r),'end');
      for(const c of colTicks)label(svg,p.x+(c+.5)/p.cols*p.w,p.y-9,String(c),c===0?'start':c===p.cols-1?'end':'middle');
      rect(svg,p,'transparent',1,{'data-context':p.key,'data-hit-panel':i});
    });
    const [a,b,nz]=geometry,arrowY=a.y+b.h/2,arrowStart=a.x+a.w+8,arrowEnd=b.x-28;
    line(svg,arrowStart,arrowY,arrowEnd,arrowY,{stroke:'var(--foreground)',opacity:.5});
    svg.append(node('polygon',{points:`${arrowEnd},${arrowY} ${arrowEnd-5},${arrowY-3} ${arrowEnd-5},${arrowY+3}`,fill:'var(--foreground)',opacity:.5}));
    label(svg,(arrowStart+arrowEnd)/2,arrowY+23,'转置','middle');
    const arrowX=b.x+b.w/2,downStart=b.y+b.h+31,downEnd=nz.y-47;
    line(svg,arrowX,downStart,arrowX,downEnd,{stroke:'var(--foreground)',opacity:.5});
    svg.append(node('polygon',{points:`${arrowX},${downEnd} ${arrowX-3},${downEnd-5} ${arrowX+3},${downEnd-5}`,fill:'var(--foreground)',opacity:.5}));
    label(svg,arrowX+12,b.y+b.h+46,'64 列分块');
    const m=current();
    const points=[pixel(geometry[0],m.c,m.r,2,2),pixel(geometry[1],m.r,m.c,2,2),pixel(geometry[2],m.nzRow,m.nzCol,2,2)];
    points.forEach((p,i)=>rect(svg,p,'var(--foreground)',.9,{'data-context':geometry[i].key,'data-selected-lane':i}));
    flow=node('g',{opacity:0,'pointer-events':'none','data-matrix-flow':''});groupBoxes(0).forEach((p,group)=>rect(flow,p,groupColors[group],.65));svg.append(flow);ui.matrix.replaceChildren(svg);
    all('[data-group-label]').forEach(item=>item.setAttribute('data-active',String(Number(item.dataset.groupLabel)===Math.floor(state.thread/32))));
    one('[data-matrix-selection]').textContent=`当前 lane ${state.thread}：A[${m.c}:${m.c+2}, ${m.r}:${m.r+2}] → B[${m.r}:${m.r+2}, ${m.c}:${m.c+2}] → NZ[${m.nzRow}:${m.nzRow+2}, ${m.nzCol}:${m.nzCol+2}]`;
  }
  function drawLane(animate=false){
    const m=current(),v=values(),width=Math.max(250,ui.lane.getBoundingClientRect().width),narrow=width<600;
    const height=state.binary?304:276,svg=node('svg',{class:'guide-svg',viewBox:`0 0 ${width} ${height}`,role:'img'});
    svg.append(node('title',{},'一个线程读取两字节 [b|a]、[d|c]，重组为两字节 [c|a]、[d|b]，高4位在左。'));
    const sx=width*.23,dx=width*.77,nw=narrow?43:72,nh=state.binary?60:48,ys=[94,state.binary?218:190],positions={};
    label(svg,sx,20,'GM · packed FP4','middle',{'data-context':'read'});label(svg,dx,20,'UB · NZ 字节','middle',{'data-context':'write'});
    label(svg,sx,41,'高 4 bit | 低 4 bit','middle');label(svg,dx,41,'高 4 bit | 低 4 bit','middle');
    const groups=[{side:'src',center:sx,row:0,keys:['b','a'],address:`source[${m.src0}]`,value:v.x,key:'read'},
      {side:'src',center:sx,row:1,keys:['d','c'],address:`source[${m.src1}]`,value:v.y,key:'read'},
      {side:'dst',center:dx,row:0,keys:['c','a'],address:`scratch[${m.dst0}]`,value:v.low,key:'write'},
      {side:'dst',center:dx,row:1,keys:['d','b'],address:`scratch[${m.dst1}]`,value:v.high,key:'write'}];
    for(const item of groups)for(let j=0;j<2;j++){const x=item.center+(j-.5)*nw,y=ys[item.row];positions[`${item.side}-${item.keys[j]}`]={x,y};}
    for(const key of['a','b','c','d']){const a=positions[`src-${key}`],b=positions[`dst-${key}`];line(svg,a.x,a.y,b.x,b.y,{stroke:nibbleColors[key],opacity:.32,'data-context':'repack'});}
    for(const item of groups){
      label(svg,item.center,ys[item.row]-nh/2-9,narrow?item.address:`${item.address} = 0x${hex(item.value)}`,'middle',{'data-context':item.key});
      item.keys.forEach((key,j)=>{const x=item.center+(j-.5)*nw,y=ys[item.row];rect(svg,{x:x-nw*.46,y:y-nh/2,w:nw*.92,h:nh},nibbleColors[key],.2,{'data-context':item.key});label(svg,x,y+(state.binary?-4:4),`${key} · ${hex(v[key],1)}`,'middle',{'data-context':item.key});if(state.binary)label(svg,x,y+17,bits(v[key]),'middle',{'data-context':item.key});});
      if(narrow)label(svg,item.center,ys[item.row]+nh/2+19,`${item.side==='src'?(item.row===0?'x':'y'):(item.row===0?'low':'high')} = 0x${hex(item.value)}`,'middle',{'data-context':item.side==='src'?'read':'repack'});
      else if(item.side==='dst')label(svg,item.center,ys[item.row]+nh/2+19,item.row===0?'low = [c | a]':'high = [d | b]','middle',{'data-context':'repack'});
    }
    ui.lane.replaceChildren(svg);
    if(animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      for(const key of['a','b','c','d']){const a=positions[`src-${key}`],b=positions[`dst-${key}`],dot=node('circle',{cx:b.x,cy:b.y,r:5,fill:nibbleColors[key],'pointer-events':'none'});svg.append(dot);dot.animate([{transform:`translate(${a.x-b.x}px,${a.y-b.y}px)`},{transform:'translate(0px,0px)'}],{duration:650,easing:'ease-in-out'});}
    }
    for(const input of all('[data-code]')){input.value=String(v[input.dataset.code]);one(`[data-decoded="${input.dataset.code}"]`).textContent=`E2M1 ${decoded(v[input.dataset.code])}`;}
    one('[data-lane-caption]').textContent=`lane ${state.thread} · chunk ${state.chunk} · 2 byte 读取 / 2 byte 写入`;
  }
  function drawSource(){
    const key=state.source,snippet=snippets[key],m=current(),v=values();
    one('[data-source-title]').textContent=snippet.title;
    const link=one('[data-source-link]');link.href=`${sourceBase}#L${snippet.line}`;link.textContent=`insert_nd2nz.cc:L${snippet.line} · acda78bf`;
    const box=one('[data-source-code]');box.replaceChildren();
    for(const[n,text]of snippet.rows){
      const row=document.createElement('div');row.className=`guide-code-line${n===(key==='index'?609:key==='read'?620:key==='repack'?613:624)?' is-current':''}`;
      const number=document.createElement('span');number.className='guide-line-number';number.textContent=String(n);
      const code=document.createElement('code');
      const tokens=text.split(/(\b(?:index|row|col|dst_index|first_byte|second_byte|low|high|source|scratch)\b)/g);
      tokens.forEach((token,i)=>{const part=document.createElement('span');if(i%2)part.className='guide-token';part.textContent=token;code.append(part);});
      row.append(number,code);box.append(row);
    }
    const resolved={
      index:`代入本例：index = ${state.chunk}×128 + ${state.thread} = ${m.index}；row = ${m.p}（目标行 ${m.r}, ${m.r+1}）；col = ${m.c}；dst_index = ${m.dst0}。`,
      read:`等价计算：x = source[${m.c}×8 + ${m.p}] = 0x${hex(v.x)}；y = source[${m.c+1}×8 + ${m.p}] = 0x${hex(v.y)}。先读 uint8，再零扩展为 uint32。`,
      repack:`等价运算：low = (x & 0xF) | ((y & 0xF) << 4) = 0x${hex(v.low)}；high = (x >> 4) | ((y >> 4) << 4) = 0x${hex(v.high)}。`,
      write:`代入本例：scratch[${m.dst0}] = 0x${hex(v.low)}；scratch[${m.dst1}] = 0x${hex(v.high)}。相差 32B，对应 NZ 的相邻两行 ${m.nzRow}, ${m.nzRow+1}。`
    };
    one('[data-source-resolved]').textContent=resolved[key];
    all('.guide-source [data-pin]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.pin===key)));
  }
  function draw(){
    panels.matrix.hidden=state.view!=='matrix';panels.lane.hidden=state.view!=='lane';
    all('[data-view]').forEach(button=>{const on=button.dataset.view===state.view;button.setAttribute('aria-selected',String(on));button.classList.toggle('active',on);});
    ui.slider.value=String(state.thread);one('[data-thread-label]').textContent=`${state.thread} · 逻辑组 ${Math.floor(state.thread/32)} / 组内 ${state.thread%32}`;
    all('[data-chunk]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.chunk)===state.chunk)));
    ui.play.textContent=playing?'暂停':state.view==='matrix'?'播放 chunk':'演示当前 lane';ui.play.setAttribute('aria-pressed',String(playing));
    one('[data-binary]').checked=state.binary;
    if(state.view==='matrix')drawMatrix();else drawLane();drawSource();
  }
  function stop(){generation++;playing=false;if(flow){flow.getAnimations({subtree:true}).forEach(a=>a.cancel());flow.setAttribute('opacity','0');}ui.lane.querySelectorAll('circle').forEach(n=>n.getAnimations().forEach(a=>a.cancel()));ui.play.textContent=state.view==='matrix'?'播放 chunk':'演示当前 lane';ui.play.setAttribute('aria-pressed','false');}
  function sourceTo(key){state.source=key;drawSource();}
  async function move(from,to,token){
    if(token!==generation)return false;
    flow.setAttribute('opacity','1');
    const animations=[...flow.children].map((mark,i)=>{
      const a=from.groups[i],b=to.groups[i];Object.entries({x:a.x,y:a.y,width:a.w,height:a.h}).forEach(([k,v])=>mark.setAttribute(k,String(v)));mark.style.transformOrigin=`${a.x}px ${a.y}px`;
      return mark.animate([{transform:'translate(0px,0px) scale(1,1)'},{transform:`translate(${b.x-a.x}px,${b.y-a.y}px) scale(${b.w/a.w},${b.h/a.h})`}],{duration:window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:800,easing:'ease-in-out',fill:'forwards'});
    });
    try{await Promise.all(animations.map(animation=>animation.finished));}catch{return false;}return token===generation;
  }
  async function matrixSequence(token,advance){
    while(token===generation){
      const b=chunkBoxes();sourceTo('index');if(!await move(b[0],b[1],token))return;flow.getAnimations({subtree:true}).forEach(a=>a.cancel());
      sourceTo('write');if(!await move(b[1],b[2],token))return;
      await new Promise(resolve=>setTimeout(resolve,400));if(token!==generation)return;
      if(!advance||state.chunk===3){stop();persist();return;}
      state.chunk++;draw();persist();
    }
  }
  async function laneSequence(token){
    sourceTo('read');await new Promise(resolve=>setTimeout(resolve,700));if(token!==generation)return;
    sourceTo('repack');drawLane(true);await new Promise(resolve=>setTimeout(resolve,900));if(token!==generation)return;
    sourceTo('write');await new Promise(resolve=>setTimeout(resolve,600));if(token!==generation)return;stop();persist();
  }
  all('[data-view]').forEach(button=>button.addEventListener('click',()=>{stop();state.view=button.dataset.view;state.source=state.view==='matrix'?'index':'repack';draw();persist();}));
  all('[data-chunk]').forEach(button=>button.addEventListener('click',()=>{stop();state.chunk=Number(button.dataset.chunk);draw();persist();if(state.view==='matrix')matrixSequence(generation,false);}));
  ui.slider.addEventListener('input',()=>{stop();state.thread=Number(ui.slider.value);draw();persist();});
  ui.play.addEventListener('click',()=>{if(playing){stop();persist();return;}stop();if(state.view==='matrix'&&state.chunk===3)state.chunk=0;playing=true;draw();if(state.view==='matrix')matrixSequence(generation,true);else laneSequence(generation);});
  one('[data-binary]').addEventListener('change',()=>{stop();state.binary=one('[data-binary]').checked;draw();persist();});
  all('[data-pin]').forEach(button=>button.addEventListener('click',()=>{stop();sourceTo(button.dataset.pin);if(state.view==='lane')drawLane(button.dataset.pin==='repack');persist();}));
  ui.matrix.addEventListener('click',event=>{
    if(!matrixSvg)return;const bounds=matrixSvg.getBoundingClientRect(),vb=matrixSvg.viewBox.baseVal,x=(event.clientX-bounds.left)/bounds.width*vb.width,y=(event.clientY-bounds.top)/bounds.height*vb.height;
    const i=geometry.findIndex(p=>x>=p.x&&x<p.x+p.w&&y>=p.y&&y<p.y+p.h);if(i<0)return;
    const p=geometry[i],row=Math.floor((y-p.y)/p.h*p.rows),col=Math.floor((x-p.x)/p.w*p.cols),r=i===0?col:i===1?row:row%16,c=i===0?row:i===1?col:Math.floor(row/16)*64+col;
    const index=(Math.floor(c/64)*8+Math.floor(r/2))*32+Math.floor((c%64)/2);stop();state.chunk=Math.floor(index/128);state.thread=index%128;state.source=p.key;draw();persist();
  });
  for(const select of all('[data-code]')){
    for(let i=0;i<16;i++){const option=document.createElement('option');option.value=String(i);option.textContent=`0x${hex(i,1)}`;select.append(option);}
    select.addEventListener('change',()=>{stop();const m=current(),coords={a:[m.c,m.r],b:[m.c,m.r+1],c:[m.c+1,m.r],d:[m.c+1,m.r+1]},[r,c]=coords[select.dataset.code];edits.set(`${r},${c}`,Number(select.value));draw();persist();});
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.fp4Guide={model:{mapTask,codeAt,pack,matrixLayout,repack:FP4TransposeModel.repack},getState:()=>({...state,playing}),values,current,select(chunk,thread){stop();state.chunk=chunk;state.thread=thread;draw();},setView(view){stop();state.view=view;state.source=view==='matrix'?'index':'repack';draw();},stop};
  draw();
  lastWidth=root.getBoundingClientRect().width;
  function redrawForWidth(){
    const width=root.getBoundingClientRect().width;
    if(Math.abs(width-lastWidth)<.5)return;
    lastWidth=width;
    // The host also observes content height. Never change it during resize delivery.
    if(resizeFrame!==null)return;
    resizeFrame=requestAnimationFrame(()=>{resizeFrame=null;stop();draw();});
  }
  if(typeof ResizeObserver==='function')new ResizeObserver(redrawForWidth).observe(root);
  else window.addEventListener('resize',redrawForWidth);
})();
