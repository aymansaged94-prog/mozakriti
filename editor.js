// محرر الصفحات: الكتابة والرسم فوق كتاب PDF أو ورقة
export function createEditor({ $, S, pdfjs, icon, esc, uid, get, put, save, toast, view, exit, askPage }) {
  const TOOLS = [['pen','قلم'],['hl','تظليل'],['eraser','ممحاة'],['shapes','أشكال'],['text','كتابة'],['lasso','تحديد'],['hand','تحريك']];
  const COLORS = ['#15131f','#2457ff','#e5262b','#0f9d58','#8a3ffc','#ff7a00','#ffd400'];
  const P = Object.assign({ tool:'pen', colors:{ pen:'#15131f', hl:'#ffd400', shapes:'#2457ff', text:'#15131f' }, sizes:{ pen:3, hl:3, eraser:3, shapes:3, text:3 }, shape:'line', paper:'lines', penOnly:false }, JSON.parse(localStorage.getItem('pen') || '{}'));
  const keep = () => localStorage.setItem('pen', JSON.stringify(P));
  let doc = null, pdf = null, pdfId = null, loading = null, pageNo = 1, zoom = 1, items = [], hist = [], future = [], sel = [], seq = 0, renderTask = null, key = '', timer = 0;

  /* ---- رسم العناصر ---- */
  function draw(g, s) {
    const W = g.canvas.width, p = s.pts.map(([x,y,f]) => [x*W, y*W, f]);
    g.save(); g.strokeStyle = g.fillStyle = s.c; g.lineCap = g.lineJoin = 'round'; g.lineWidth = s.w * W;
    if (s.t === 'text') {
      g.font = `${s.w*W}px system-ui,"Noto Sans Arabic",sans-serif`; g.textBaseline = 'top'; g.direction = 'rtl'; g.textAlign = 'right';
      s.text.split('\n').forEach((l,i) => g.fillText(l, p[1][0], p[0][1] + i*s.w*W*1.4));
    } else if (s.t) {
      const [[a,b],[c,d]] = p; g.beginPath();
      if (s.t === 'rect') g.rect(a,b,c-a,d-b);
      else if (s.t === 'oval') g.ellipse((a+c)/2,(b+d)/2,Math.abs(c-a)/2,Math.abs(d-b)/2,0,0,7);
      else { g.moveTo(a,b); g.lineTo(c,d); if (s.t === 'arrow') { const r = Math.atan2(d-b,c-a), h = Math.max(14*W/900, s.w*W*5);
        for (const k of [-.5,.5]) { g.moveTo(c,d); g.lineTo(c - h*Math.cos(r+k), d - h*Math.sin(r+k)); } } }
      g.stroke();
    } else if (p.length === 1) { g.beginPath(); g.arc(p[0][0], p[0][1], s.w*W/2, 0, 7); g.fill(); }
    else {
      // منحنيات ناعمة، وسمك القلم بيتغير مع الضغط
      const press = !s.hl && s.pts[0].length > 2;
      if (s.hl) { g.globalAlpha = .35; g.lineCap = 'butt'; }
      g.beginPath(); g.moveTo(p[0][0], p[0][1]); let from = p[0];
      for (let i = 1; i < p.length; i++) {
        const mid = i === p.length-1 ? p[i] : [(p[i][0]+p[i+1][0])/2, (p[i][1]+p[i+1][1])/2];
        if (press) { g.beginPath(); g.moveTo(from[0], from[1]); g.lineWidth = s.w*W*(.45 + (p[i][2] ?? .5)*1.1); }
        g.quadraticCurveTo(p[i][0], p[i][1], mid[0], mid[1]);
        if (press) g.stroke(); from = mid;
      }
      if (!press) g.stroke();
    }
    g.restore();
  }
  const clear = c => c.getContext('2d').clearRect(0,0,c.width,c.height);
  function box(list) { const xs = list.flatMap(s => s.pts.map(p => p[0])), ys = list.flatMap(s => s.pts.map(p => p[1])); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
  function redraw() { const c = $('#ink'); if (!c) return; clear(c); const g = c.getContext('2d'); items.forEach(s => draw(g,s)); showSel(); }
  function showSel() {
    const c = $('#live'); if (!c) return; clear(c); $('#selbar').hidden = !sel.length; if (!sel.length) return;
    const g = c.getContext('2d'), W = c.width, [a,b,x,y] = box(sel); g.save(); g.setLineDash([10,8]); g.lineWidth = 2.5; g.strokeStyle = '#7c5cff'; g.strokeRect(a*W-10, b*W-10, (x-a)*W+20, (y-b)*W+20); g.restore();
  }
  const persist = () => put('ink', key, items).catch(() => toast('المساحة خلصت، الكتابة متحفظتش'));
  const history = () => { if ($('#undo')) { $('#undo').disabled = !hist.length; $('#redo').disabled = !future.length; } };
  function commit(next, before = items) { hist.push(before); if (hist.length > 60) hist.shift(); future = []; items = next; redraw(); persist(); history(); }
  function undo() { if (!hist.length) return; future.push(items); items = hist.pop(); sel = []; redraw(); persist(); history(); }
  function redo() { if (!future.length) return; hist.push(items); items = future.pop(); sel = []; redraw(); persist(); history(); }

  /* ---- الواجهة ---- */
  function options() {
    const t = P.tool, el = $('#opts'); let h = '';
    if (t === 'shapes') h += [['line','خط'],['arrow','سهم'],['rect','مستطيل'],['oval','دايرة']].map(([k,l]) => `<button data-s="${k}" class="${P.shape === k ? 'sel' : ''}">${icon(k)} ${l}</button>`).join('');
    if (t in P.colors) h += COLORS.map(c => `<button class="dot ${P.colors[t] === c ? 'sel' : ''}" data-c="${c}" style="background:${c}" aria-label="لون"></button>`).join('') + `<input type="color" id="cc" value="${P.colors[t]}" aria-label="لون تاني">`;
    if (t in P.sizes) h += [1,3,6,10].map(n => `<button class="ib sz ${P.sizes[t] === n ? 'sel' : ''}" data-z="${n}" aria-label="سمك ${n}"><i style="width:${n*1.6+4}px;height:${n*1.6+4}px"></i></button>`).join('');
    if (t === 'eraser') h += '<button id="wipe">امسح الصفحة كلها</button>';
    if (t === 'lasso') h = 'ارسم دايرة حوالين الكلام، وبعدين اسحبه';
    if (t === 'hand') h = 'اسحب بصباعك، وكبّر بصباعين';
    if (doc.type === 'note') h += `<button id="paper">${icon('paper')} شكل الورقة</button>`;
    h += `<button id="po" class="${P.penOnly ? 'sel' : ''}">القلم بس يكتب</button>`;
    el.innerHTML = h;
    el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { P.shape = b.dataset.s; keep(); options(); });
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { P.colors[t] = b.dataset.c; keep(); options(); });
    el.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { P.sizes[t] = +b.dataset.z; keep(); options(); });
    if ($('#cc')) $('#cc').onchange = e => { P.colors[t] = e.target.value; keep(); options(); };
    if ($('#wipe')) $('#wipe').onclick = () => { if (items.length && confirm('تمسح كل الكتابة في الصفحة دي؟')) commit([]); };
    if ($('#paper')) $('#paper').onclick = () => { const k = ['lines','grid','dots','blank']; doc.paper = k[(k.indexOf(doc.paper || P.paper)+1) % 4]; P.paper = doc.paper; keep(); save(); render(); };
    $('#po').onclick = () => { P.penOnly = !P.penOnly; keep(); options(); };
  }

  function open(d) {
    close(); doc = d; d.at = Date.now(); pageNo = d.last || 1; zoom = 1; document.body.classList.add('editing');
    const b = (id, i, label) => `<button id="${id}" class="ib" aria-label="${label}">${icon(i)}</button>`;
    view.innerHTML = `<div class="editor enter">
      <div class="bar2">${b('exit','back','رجوع')}<b>${esc(d.title)}</b>${b('pages','list','الصفحات')}<span class="grow"></span>
        ${b('prev','back','السابقة')}<button id="pn"></button>${b('next','next','التالية')}${b('zo','minus','تصغير')}${b('zi','plus','تكبير')}${b('ask','spark','اسألني في الصفحة')}${b('full','full','ملء الشاشة')}</div>
      <div class="tools glass"><button id="undo">${icon('undo')}تراجع</button><button id="redo">${icon('redo')}إعادة</button><hr>${TOOLS.map(([k,l]) => `<button data-t="${k}" class="${P.tool === k ? 'sel' : ''}">${icon(k)}${l}</button>`).join('')}</div>
      <div id="opts"></div>
      <div id="stage"><div id="page"><canvas id="pdfc"></canvas><canvas id="ink"></canvas><canvas id="live"></canvas></div></div>
      <div id="selbar" class="glass" hidden><button id="seldel">${icon('trash')} مسح المحدد</button></div></div>`;
    $('#exit').onclick = () => { document.body.classList.remove('focus'); exit(); };
    view.querySelectorAll('[data-t]').forEach(x => x.onclick = () => { finishText(); P.tool = x.dataset.t; keep(); sel = []; showSel(); view.querySelectorAll('[data-t]').forEach(y => y.classList.toggle('sel', y === x)); options(); });
    $('#undo').onclick = undo; $('#redo').onclick = redo;
    $('#prev').onclick = () => turn(pageNo-1, 'turnP');
    $('#next').onclick = () => { if (doc.type === 'note' && pageNo === doc.pages) doc.pages++; turn(pageNo+1, 'turnN'); };
    $('#pn').onclick = () => { const n = +prompt(`رقم الصفحة (من 1 لـ ${doc.pages || 1})`, pageNo); if (n) turn(n, n > pageNo ? 'turnN' : 'turnP'); };
    $('#zo').onclick = () => setZoom(zoom/1.25); $('#zi').onclick = () => setZoom(zoom*1.25);
    $('#full').onclick = () => { document.body.classList.toggle('focus'); setTimeout(render, 50); };
    $('#ask').onclick = () => { finishText(); const c = $('#pdfc'), o = document.createElement('canvas'); o.width = 1000; o.height = 1000*c.height/c.width;
      for (const x of [c, $('#ink')]) o.getContext('2d').drawImage(x, 0,0, o.width, o.height);
      const img = o.toDataURL('image/jpeg', .8).split(',')[1]; document.body.classList.remove('focus'); askPage(img); };
    $('#pages').onclick = drawer;
    $('#seldel').onclick = () => { const gone = new Set(sel); sel = []; commit(items.filter(s => !gone.has(s))); };
    bind($('#live')); options(); history(); load();
  }

  function drawer() {
    if ($('#drawer')) return $('#drawer').remove();
    const el = document.createElement('div'); el.id = 'drawer'; el.className = 'glass';
    el.innerHTML = S.docs.filter(d => d.book === doc.book).map(d => `<button data-i="${d.id}" class="${d === doc ? 'sel' : ''}">${icon(d.type === 'pdf' ? 'book' : 'pen')}${esc(d.title)}</button>`).join('') + `<button id="ren">${icon('text')} تغيير الاسم</button><button id="rm">${icon('trash')} مسح المفتوح</button>`;
    view.firstElementChild.append(el);
    el.querySelectorAll('[data-i]').forEach(x => x.onclick = () => open(S.docs.find(d => d.id === x.dataset.i)));
    el.querySelector('#ren').onclick = () => { const n = prompt('الاسم الجديد', doc.title)?.trim(); if (n) { doc.title = n; save(); open(doc); } };
    el.querySelector('#rm').onclick = async () => { if (!confirm(`تمسح "${doc.title}" وكل اللي كتبته فيه؟`)) return; const d = doc; await put('files', d.id, null);
      for (let i = 1; i <= (d.pages || 1); i++) await put('ink', `${d.id}:${i}`, []); S.docs = S.docs.filter(x => x !== d); save(); exit(); };
  }

  function close() { finishText(); clearTimeout(timer); doc = null; seq++; renderTask?.cancel(); document.body.classList.remove('editing', 'focus'); }

  async function load() {
    const d = doc, mine = ++seq; key = ''; items = [];
    if (d.type === 'pdf' && pdfId !== d.id) {
      loading?.destroy(); pdf = null; pdfId = null;
      const blob = await get('files', d.id);
      if (!blob) return toast('ملف الكتاب مش موجود. ضيفه تاني بنفس الاسم');
      // بنقرا الكتاب حتة حتة عشان الكتب الكبيرة متملاش الرام
      const range = new pdfjs.PDFDataRangeTransport(blob.size, null);
      range.requestDataRange = (a, b) => blob.slice(a, b).arrayBuffer().then(x => range.onDataRange(a, new Uint8Array(x)));
      loading = pdfjs.getDocument({ range, rangeChunkSize:1<<19, disableAutoFetch:true, disableStream:true, isEvalSupported:false,
        wasmUrl:'./lib/wasm/', cMapUrl:'./lib/cmaps/', cMapPacked:true, standardFontDataUrl:'./lib/standard_fonts/' });
      try { const p = await loading.promise; if (mine !== seq) return; pdf = p; pdfId = d.id; d.pages = p.numPages; }
      catch { return toast('مقدرتش أفتح الملف ده (ممكن يكون تالف أو بباسورد)'); }
    }
    if (mine === seq) turn(pageNo);
  }

  async function turn(n, anim) {
    if (!doc) return; finishText();
    pageNo = Math.min(Math.max(1, n || 1), doc.pages || 1); doc.last = pageNo; save();
    $('#pn').textContent = `${pageNo} / ${doc.pages || 1}`;
    const k = `${doc.id}:${pageNo}`; key = ''; items = []; sel = []; hist = []; future = []; history(); redraw();
    const saved = await get('ink', k) || []; if (!doc || k !== `${doc.id}:${pageNo}`) return;
    key = k; items = saved; $('#stage').scrollTo(0,0); await render();
    const pg = $('#page'); if (pg && anim) { pg.classList.remove('turnN','turnP'); void pg.offsetWidth; pg.classList.add(anim); }
  }

  async function render() {
    if (!doc || (doc.type === 'pdf' && (!pdf || pdfId !== doc.id))) return;
    const page = $('#page'), mine = ++seq, W = Math.max(260, $('#stage').clientWidth - 28)*zoom; renderTask?.cancel();
    let ratio = 1.414, p = null;
    if (doc.type === 'pdf') { p = await pdf.getPage(pageNo); if (mine !== seq) return; const v = p.getViewport({ scale:1 }); ratio = v.height/v.width; }
    const k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(7e6/(W*W*ratio)));
    page.style.width = W+'px'; page.style.height = W*ratio+'px';
    for (const id of ['#pdfc','#ink','#live']) { $(id).width = W*k; $(id).height = W*ratio*k; }
    redraw();
    const c = $('#pdfc'), g = c.getContext('2d');
    if (p) { renderTask = p.render({ canvas:c, canvasContext:g, viewport:p.getViewport({ scale:c.width/p.getViewport({ scale:1 }).width }) }); try { await renderTask.promise; } catch {} return; }
    const style = doc.paper || P.paper, step = c.width/22; g.fillStyle = '#fff'; g.fillRect(0,0,c.width,c.height); g.strokeStyle = '#dde1f2'; g.fillStyle = '#b9bfdc';
    for (let y = step*2; style !== 'blank' && y < c.height; y += step) {
      if (style === 'dots') for (let x = step; x < c.width; x += step) g.fillRect(x-1.5, y-1.5, 3, 3);
      else { g.beginPath(); g.moveTo(0,y); g.lineTo(c.width,y); g.stroke(); }
    }
    if (style === 'grid') for (let x = step; x < c.width; x += step) { g.beginPath(); g.moveTo(x,0); g.lineTo(x,c.height); g.stroke(); }
  }
  async function setZoom(z, fx = .5, fy = .5) {
    const st = $('#stage'), r = st.getBoundingClientRect(), pg = $('#page').getBoundingClientRect(), cx = r.left + r.width*fx, cy = r.top + r.height*fy;
    const u = (cx - pg.left)/pg.width, v = (cy - pg.top)/pg.height; zoom = Math.min(4, Math.max(.5, z)); await render();
    const n = $('#page').getBoundingClientRect(); st.scrollLeft += n.left + u*n.width - cx; st.scrollTop += n.top + v*n.height - cy;
  }

  /* ---- الكتابة على الصفحة بالإيد ---- */
  function finishText() {
    const t = $('#txt'); if (!t) return; const text = t.value.trim(), m = t.meta; t.remove();
    if (text && key === m.key) commit([...items, { t:'text', text, c:m.c, w:m.w, pts:[[m.x, m.y], [m.right, m.y + text.split('\n').length*m.w*1.4]] }]);
  }
  function typeAt(x, y) {
    finishText(); const pg = $('#page'), W = pg.clientWidth, w = (12 + P.sizes.text*3)/900, t = document.createElement('textarea'); t.id = 'txt'; t.dir = 'rtl';
    const right = Math.max(x*W, 170)/W; t.meta = { key, x:Math.max(0, right - .3), y, right, w, c:P.colors.text };
    Object.assign(t.style, { right:(W - right*W)+'px', top:y*W+'px', fontSize:w*W+'px', color:P.colors.text }); pg.append(t); setTimeout(() => t.focus(), 30); t.onblur = finishText;
  }

  /* ---- اللمس والقلم ---- */
  function bind(c) {
    const touches = new Map(); let pid = null, s = null, pan = null, before = null, lasso = null, drag = null, pinch = null, holdAt = null, straight = false;
    const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX-r.left)/r.width, (e.clientY-r.top)/r.width]; };
    const live = () => c.getContext('2d');
    const near = (t, x, y, rad) => {
      if (t.t === 'text') { const [a,b,cx,d] = box([t]); return x > a && x < cx && y > b && y < d; }
      let pts = t.pts; if (t.t === 'rect' || t.t === 'oval') { const [[a,b],[e,f]] = pts; pts = [[a,b],[e,b],[e,f],[a,f],[a,b]]; }
      return pts.some(([a,b],i) => { const [e,f] = pts[i+1] || [a,b], dx = e-a, dy = f-b, u = Math.max(0, Math.min(1, ((x-a)*dx + (y-b)*dy)/(dx*dx+dy*dy || 1))); return Math.hypot(x-a-u*dx, y-b-u*dy) < rad + t.w/2; });
    };
    const erase = e => {
      const [x,y] = at(e), rad = .006 + P.sizes.eraser*.004, left = items.filter(t => !near(t,x,y,rad));
      if (left.length !== items.length) { items = left; redraw(); }
      clear(c); const g = live(); g.beginPath(); g.arc(x*c.width, y*c.width, rad*c.width, 0, 7); g.strokeStyle = '#7c5cff'; g.lineWidth = 2; g.stroke();
    };
    const move = (list, dx, dy) => list.map(t => ({ ...t, pts:t.pts.map(([x,y,...r]) => [x+dx, y+dy, ...r]) }));
    const preview = () => { clear(c); draw(live(), s); };
    const abort = () => { clearTimeout(timer); if (before) items = before; pid = s = pan = before = lasso = drag = null; redraw(); };

    c.onpointerdown = e => {
      e.preventDefault(); c.setPointerCapture(e.pointerId);
      if (e.pointerType === 'pen' && !P.penOnly && !sessionStorage.getItem('pen')) { sessionStorage.setItem('pen','1'); P.penOnly = true; keep(); options(); toast('لقيت قلم: صباعك دلوقتي للتحريك بس'); }
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, [e.clientX, e.clientY]);
        if (touches.size === 2) { if (pid !== null && s?.pen) return; abort(); const [a,b] = [...touches.values()], r = $('#page').getBoundingClientRect();
          pinch = { d:Math.hypot(a[0]-b[0], a[1]-b[1]), m:[(a[0]+b[0])/2, (a[1]+b[1])/2], last:[(a[0]+b[0])/2, (a[1]+b[1])/2], k:1, t:Date.now(), moved:false, o:[r.left, r.top] }; return; }
        if (touches.size > 2 || pinch) return;
      }
      if (pid !== null) { if (e.pointerType !== 'pen') return; abort(); }
      if (!key) return;
      pid = e.pointerId; const [x,y] = at(e), t = P.tool;
      if (t === 'hand' || (P.penOnly && e.pointerType === 'touch')) { pan = [e.clientX, e.clientY]; return; }
      if (t === 'eraser') { before = items; erase(e); }
      else if (t === 'text') { pid = null; typeAt(x,y); }
      else if (t === 'lasso') {
        const b = sel.length && box(sel);
        if (b && x > b[0]-.02 && x < b[2]+.02 && y > b[1]-.02 && y < b[3]+.02) { drag = { x, y, from:sel, rest:items.filter(i => !sel.includes(i)) }; before = items; }
        else { sel = []; showSel(); lasso = [[x,y]]; }
      } else if (t === 'shapes') s = { t:P.shape, c:P.colors.shapes, w:P.sizes.shapes/1000, pts:[[x,y],[x,y]], pen:e.pointerType === 'pen' };
      else {
        const pt = e.pointerType === 'pen' && t === 'pen' ? [x,y,e.pressure || .5] : [x,y];
        s = { c:P.colors[t], hl:t === 'hl', w:(t === 'hl' ? 8 + P.sizes.hl*4 : P.sizes.pen)/1000, pts:[pt], pen:e.pointerType === 'pen' };
        straight = false; holdAt = null; preview();
      }
    };

    c.onpointermove = e => {
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch) {
        if (touches.size < 2) return; const [a,b] = [...touches.values()], m = [(a[0]+b[0])/2, (a[1]+b[1])/2], k = Math.hypot(a[0]-b[0], a[1]-b[1])/pinch.d;
        if (Math.abs(k-1) > .08 || Math.hypot(m[0]-pinch.m[0], m[1]-pinch.m[1]) > 14) pinch.moved = true;
        $('#stage').scrollBy(pinch.last[0]-m[0], pinch.last[1]-m[1]); pinch.last = m;
        if (Math.abs(k-1) > .08) pinch.k = k; const pg = $('#page'); pg.classList.remove('turnN','turnP');
        pg.style.transformOrigin = `${pinch.m[0]-pinch.o[0]}px ${pinch.m[1]-pinch.o[1]}px`; pg.style.transform = `scale(${pinch.k})`; return;
      }
      if (e.pointerId !== pid) return;
      if (pan) { $('#stage').scrollBy(pan[0]-e.clientX, pan[1]-e.clientY); pan = [e.clientX, e.clientY]; return; }
      const [x,y] = at(e);
      if (P.tool === 'eraser') erase(e);
      else if (drag) { const moved = move(drag.from, x-drag.x, y-drag.y); items = [...drag.rest, ...moved]; sel = moved; redraw(); }
      else if (lasso) { lasso.push([x,y]); clear(c); const g = live(), W = c.width; g.save(); g.setLineDash([8,8]); g.strokeStyle = '#7c5cff'; g.lineWidth = 2.5; g.beginPath(); lasso.forEach(([a,b],i) => g[i ? 'lineTo' : 'moveTo'](a*W, b*W)); g.stroke(); g.restore(); }
      else if (s?.t) { s.pts[1] = [x,y]; preview(); }
      else if (s) {
        if (straight) { s.pts[s.pts.length-1] = [x,y]; preview(); return; }
        const events = e.getCoalescedEvents?.(); for (const ev of events?.length ? events : [e]) { const q = at(ev); if (s.pts[0].length > 2) q.push(ev.pressure || .5); s.pts.push(q); }
        preview();
        // لو ثبّت القلم لحظة في آخر الخط، بيتعدل لخط مستقيم
        if (!holdAt || Math.hypot(x-holdAt[0], y-holdAt[1]) > .006) { holdAt = [x,y]; clearTimeout(timer); timer = setTimeout(() => {
          const a = s?.pts[0], b = s?.pts.at(-1); if (!a || Math.hypot(b[0]-a[0], b[1]-a[1]) < .06) return; straight = true; s.pts = [a.slice(0,2), b.slice(0,2)]; preview(); navigator.vibrate?.(15); }, 550); }
      }
    };

    c.onpointerup = c.onpointercancel = e => {
      touches.delete(e.pointerId);
      if (pinch) {
        if (touches.size) return; const p = pinch; pinch = null; const pg = $('#page'); pg.style.transform = '';
        if (!p.moved && Date.now()-p.t < 300) return undo();
        if (p.k !== 1) { const r = $('#stage').getBoundingClientRect(); setZoom(zoom*p.k, (p.last[0]-r.left)/r.width, (p.last[1]-r.top)/r.height); }
        return;
      }
      if (e.pointerId !== pid) return; clearTimeout(timer);
      if (s) { const [a,b] = s.pts, done = { ...s }; delete done.pen; clear(c); if (!s.t || Math.hypot(b[0]-a[0], b[1]-a[1]) > .01) commit([...items, done]); }
      else if (lasso) {
        const inside = ([x,y]) => lasso.reduce((r,[a,b],i) => { const [d,f] = lasso.at(i-1); return (b > y) !== (f > y) && x < (d-a)*(y-b)/(f-b)+a ? !r : r; }, false);
        sel = items.filter(t => t.pts.filter(inside).length > t.pts.length/2); showSel();
      } else if (before && items !== before) commit(items, before);
      else if (P.tool === 'eraser') clear(c);
      if (P.tool === 'eraser') clear(c);
      pid = s = pan = before = lasso = drag = null;
    };
  }

  let rt; return { open, close, resize() { clearTimeout(rt); rt = setTimeout(render, 250); } };
}
