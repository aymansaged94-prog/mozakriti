import * as pdfjs from './lib/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = './lib/pdf.worker.min.mjs';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const hms = s => [s/3600, s/60%60, s%60].map(n => String(Math.floor(n)).padStart(2,'0')).join(':');

/* ---------- storage ---------- */
const db = await new Promise((ok, no) => { const r = indexedDB.open('mozakra', 1);
  r.onupgradeneeded = () => ['kv','files','ink'].forEach(n => r.result.createObjectStore(n));
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = (store, mode, fn) => new Promise((ok, no) => { const t = db.transaction(store, mode), r = fn(t.objectStore(store));
  t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
const get = (s,k) => tx(s,'readonly',o => o.get(k)), put = (s,k,v) => tx(s,'readwrite',o => o.put(v,k)), del = (s,k) => tx(s,'readwrite',o => o.delete(k));

const S = Object.assign({ name:'', goal:120, days:{}, books:['عربي','إنجليزي','رياضيات','فيزياء'], docs:[],
  links:[{n:'بنك المعرفة المصري',u:'https://www.ekb.eg'},{n:'وزارة التربية والتعليم',u:'https://moe.gov.eg'}], bank:[], key:'' }, await get('kv','state'));
const save = () => put('kv','state',S);
const today = () => S.days[day()] ||= { sec:0, bonus:0, me:0, bot:0 };
const points = d => Math.floor(d.sec/60) + d.bonus;
const total = () => Object.values(S.days).reduce((a,d) => a + points(d), 0);
navigator.storage?.persist?.();

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3500); }

/* ---------- study timer + camera ---------- */
let running = false, lastInput = Date.now(), lastSeen = 0, stream = null, detector = null, prev = null, last = 0, away = null;
['pointerdown','pointermove','keydown','wheel'].forEach(e => addEventListener(e, () => lastInput = Date.now(), { passive:true, capture:true }));

$('#startBtn').onclick = () => { running = !running; lastInput = last = Date.now(); $('#startBtn').textContent = running ? '⏸ إيقاف' : '▶ ابدأ المذاكرة'; if (!running) { away = null; save(); $('#status').textContent = 'متوقف'; } };

$('#camBtn').onclick = async () => {
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; prev = null; $('#cam').classList.remove('on'); $('#camBtn').textContent = '📷 الكاميرا: مقفولة'; return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:'user', width:320, height:240 } });
    const v = $('#cam'); v.srcObject = stream; await v.play(); v.classList.add('on'); lastSeen = Date.now(); $('#camBtn').textContent = '📷 جاري التجهيز…';
    if (!detector) try {
      const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
      const m = await import(base + '/vision_bundle.mjs');
      detector = await m.FaceDetector.createFromOptions(await m.FilesetResolver.forVisionTasks(base + '/wasm'), { runningMode:'VIDEO',
        baseOptions:{ modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite' } });
    } catch { toast('كشف الوش محتاج نت أول مرة. هستخدم كشف الحركة مؤقتًا'); }
    if (stream) $('#camBtn').textContent = detector ? '📷 كشف الوش شغال' : '📷 كشف الحركة شغال';
  } catch { toast('مقدرتش أفتح الكاميرا. راجع إذن الكاميرا من المتصفح'); }
};

const probe = Object.assign(document.createElement('canvas'), { width:32, height:24 }).getContext('2d', { willReadFrequently:true });
function look() {
  const v = $('#cam'); if (!stream || v.readyState < 2) return;
  if (detector) { if (detector.detectForVideo(v, performance.now()).detections.length) lastSeen = Date.now(); return; }
  probe.drawImage(v, 0, 0, 32, 24); const p = probe.getImageData(0,0,32,24).data;
  if (prev) { let d = 0; for (let i = 1; i < p.length; i += 4) d += Math.abs(p[i] - prev[i]); if (d / 768 > 2) lastSeen = Date.now(); }
  prev = p;
}

setInterval(() => {
  const now = Date.now(), dt = Math.min(2, (now - last) / 1000); last = now;
  if (running && !document.hidden) {
    look();
    const ok = stream ? now - lastSeen < (detector ? 20000 : 90000) : (!$('#video').hidden && $('#ytBox').firstChild) || now - lastInput < 180000;
    if (ok) { today().sec += dt; if (Math.floor(today().sec) % 15 === 0) save(); }
    $('#status').textContent = ok ? '✅ بيتحسب' : stream ? '⏸ مش شايفك' : '⏸ مفيش نشاط، المس الشاشة';
  }
  $('#clock').textContent = hms(today().sec);
}, 1000);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { save(); return; }
  last = Date.now(); lastSeen = Date.now(); lastInput = Date.now();
  if (away && running) {
    const mins = Math.min(90, Math.floor((Date.now() - away) / 60000)); away = null;
    if (mins >= 1 && confirm(`كنت برا التطبيق. أحسب ${mins} دقيقة مذاكرة على المنصة؟`)) { today().sec += mins * 60; save(); }
  }
});

/* ---------- youtube ---------- */
$('#vidBtn').onclick = () => $('#video').hidden = !$('#video').hidden;
$('#ytClose').onclick = () => { $('#video').hidden = true; $('#ytBox').innerHTML = ''; };
$('#ytGo').onclick = () => {
  const u = $('#yt').value.trim();
  const id = u.match(/(?:youtu\.be\/|[?&]v=|shorts\/|live\/|embed\/)([\w-]{11})/)?.[1], list = u.match(/[?&]list=([\w-]+)/)?.[1];
  if (!id && !list) return toast('اللينك ده مش لينك يوتيوب');
  $('#ytBox').innerHTML = `<iframe allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube.com/embed/${id || 'videoseries'}${list ? '?list=' + list : ''}"></iframe>`;
};

/* ---------- views ---------- */
const view = $('#view');
let cur = 'home', book = S.books[0], doc = null, pdf = null, pageNo = 1, zoom = 1, tool = 'pen', color = '#14141c', width = 3, penOnly = false, strokes = [], renderTask = null, seq = 0;

function go(name) { cur = name; document.querySelectorAll('nav [data-go]').forEach(b => b.classList.toggle('sel', b.dataset.go === name)); views[name](); }
document.querySelectorAll('nav [data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
const on = (sel, fn) => view.querySelectorAll(sel).forEach(el => el.onclick = () => fn(el));

const views = {
  home() {
    const t = today(), mins = Math.floor(t.sec/60), sun = new Date(); sun.setDate(sun.getDate() - sun.getDay());
    const week = [...Array(7)].map((_, i) => { const d = new Date(sun); d.setDate(d.getDate() + i);
      return `<div class="${day(d) === day() ? 'today' : ''}">${['أحد','اتنين','تلات','أربع','خميس','جمعة','سبت'][i]}<br><b>${d.getDate()}</b><br>${S.days[day(d)]?.sec > 60 ? '●' : '&nbsp;'}</div>`; }).join('');
    let streak = 0; const d = new Date(); if (!(t.sec >= 600)) d.setDate(d.getDate() - 1); while (S.days[day(d)]?.sec >= 600) { streak++; d.setDate(d.getDate() - 1); }
    const rival = Math.round(S.goal * Math.min(1, Math.max(0, new Date().getHours() - 8) / 14));
    const recent = [...S.docs].sort((a,b) => (b.at||0) - (a.at||0)).slice(0,2);
    view.innerHTML = `<div class="wrap"><h2>أهلًا ${esc(S.name)} 👋</h2>
    <div class="card purple hero"><h1>تحدي<br>النهارده</h1><p>ذاكر ${S.goal} دقيقة · خلصت ${mins}</p><div class="bar"><i style="width:${Math.min(100, mins/S.goal*100)}%"></i></div><i class="shape s1"></i><i class="shape s2"></i><i class="shape s3"></i></div>
    <div class="week">${week}</div>
    <div class="grid"><div class="card orange"><b>⭐ نقطك</b><h1>${total()}</h1><p>النهارده ${points(t)} · 🔥 ${streak} يوم ورا بعض</p></div>
    <div class="card blue"><b>🤖 منافسك</b><h2>${rival} دقيقة</h2><p>${mins >= rival ? 'إنت سابقه، كمّل!' : `سابقك بـ ${rival - mins} دقيقة`}</p><p>الأسئلة: إنت ${t.me} · هو ${t.bot}</p></div>
    ${recent.map(r => `<button class="card pink" data-doc="${r.id}"><b>📖 كمّل</b><h3>${esc(r.title)}</h3><p>صفحة ${r.last || 1}</p></button>`).join('')}</div></div>`;
    on('[data-doc]', el => { doc = S.docs.find(x => x.id === el.dataset.doc); book = doc.book; go('books'); });
  },

  books() {
    const list = S.docs.filter(d => d.book === book);
    if (doc && doc.book !== book) doc = null;
    view.innerHTML = `<div class="one">
    <div class="col glass">${S.books.map((b,i) => `<button data-b="${i}" class="${b === book ? 'sel' : ''}">📓 ${esc(b)}</button>`).join('')}<button id="addBook">＋ مادة</button></div>
    <div class="col glass"><button id="addPdf" class="dark">＋ كتاب PDF</button><button id="addNote">＋ صفحة فاضية</button>${list.map(d => `<button data-d="${d.id}" class="${d === doc ? 'sel' : ''}">${d.type === 'pdf' ? '📕' : '📝'} ${esc(d.title)}</button>`).join('')}${doc ? '<button id="rm">🗑 مسح المفتوح</button>' : ''}</div>
    <div class="editor">
      <div class="tools glass">${[['pen','🖊 قلم'],['hl','🖍 تعليم'],['erase','🧽 ممحاة'],['hand','✋ تحريك']].map(([k,l]) => `<button data-t="${k}" class="${tool === k ? 'sel' : ''}">${l}</button>`).join('')}
      ${['#14141c','#1d5cff','#e5262b','#0f9d58','#ffd400'].map(c => `<button class="dot ${c === color ? 'sel' : ''}" data-c="${c}" style="background:${c}" aria-label="لون"></button>`).join('')}
      <input type="range" id="w" min="1" max="10" value="${width}" aria-label="سمك القلم"><button id="po" class="${penOnly ? 'sel' : ''}">القلم فقط</button><button id="undo">↶</button></div>
      <div class="tools glass"><button id="prev">السابقة</button><input id="pn" type="number" min="1" style="width:80px"><span id="pc"></span><button id="next">التالية</button><button id="zo">－</button><button id="zi">＋</button><button id="ask">🤖 اسألني في الصفحة</button></div>
      <div id="stage">${doc ? '<div id="page"><canvas id="pdfc"></canvas><canvas id="ink"></canvas></div>' : '<p dir="rtl" style="text-align:center;margin-top:60px">اختار كتاب أو صفحة، أو ضيف جديد</p>'}</div>
    </div></div>`;
    on('[data-b]', el => { book = S.books[el.dataset.b]; doc = null; views.books(); });
    on('#addBook', () => { const n = prompt('اسم المادة'); if (n?.trim()) { if (!S.books.includes(n.trim())) S.books.push(n.trim()); book = n.trim(); save(); views.books(); } });
    on('#addPdf', () => $('#file').click());
    on('#addNote', () => { doc = { id:uid(), type:'note', book, title:`صفحة ${list.filter(d => d.type === 'note').length + 1}`, pages:1 }; S.docs.push(doc); save(); views.books(); });
    on('[data-d]', el => { doc = S.docs.find(d => d.id === el.dataset.d); views.books(); });
    on('#rm', async () => { if (!confirm(`تمسح "${doc.title}" وكل اللي كتبته فيه؟`)) return; await del('files', doc.id);
      await tx('ink','readwrite', o => o.delete(IDBKeyRange.bound(doc.id + ':', doc.id + ':\uffff'))); S.docs = S.docs.filter(d => d !== doc); doc = null; save(); views.books(); });
    on('[data-t]', el => { tool = el.dataset.t; view.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('sel', b === el)); });
    on('[data-c]', el => { color = el.dataset.c; view.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('sel', b === el)); });
    $('#w').oninput = e => width = +e.target.value;
    on('#po', el => { penOnly = !penOnly; el.classList.toggle('sel', penOnly); });
    on('#undo', () => { strokes.pop(); drawInk(); saveInk(); });
    on('#prev', () => turn(pageNo - 1)); on('#zo', () => { zoom = Math.max(.6, zoom - .2); render(); }); on('#zi', () => { zoom = Math.min(2.6, zoom + .2); render(); });
    on('#next', () => { if (doc?.type === 'note' && pageNo === doc.pages) doc.pages++; turn(pageNo + 1); });
    $('#pn').onchange = e => turn(+e.target.value);
    on('#ask', async () => { if (!doc) return toast('افتح صفحة الأول'); const img = snapshot(); go('ai'); ask(img); });
    if (doc) open();
  },

  platforms() {
    view.innerHTML = `<div class="wrap"><h2>منصاتي</h2><p>ابدأ العداد وافتح المنصة. لما ترجع هسألك أحسب الوقت ولا لأ. الأفضل تقسم الشاشة بين التطبيق والمتصفح.</p>
    <div class="grid">${S.links.map((l,i) => `<div class="card ${['orange','blue','pink','purple'][i%4]}"><h3>${esc(l.n)}</h3><div class="row"><button class="dark" data-o="${i}">فتح</button><button data-x="${i}">مسح</button></div></div>`).join('')}</div>
    <div class="card row"><input id="ln" placeholder="اسم المنصة"><input id="lu" placeholder="https://..." dir="ltr"><button class="dark" id="la">إضافة</button></div></div>`;
    on('[data-o]', el => { if (running) away = Date.now(); else toast('العداد واقف، الوقت مش هيتحسب'); window.open(S.links[el.dataset.o].u, '_blank', 'noopener'); });
    on('[data-x]', el => { S.links.splice(el.dataset.x, 1); save(); views.platforms(); });
    on('#la', () => { let u = $('#lu').value.trim(); const n = $('#ln').value.trim(); if (!u || !n) return toast('اكتب الاسم واللينك'); if (!/^https?:\/\//i.test(u)) u = 'https://' + u; S.links.push({n,u}); save(); views.platforms(); });
  },

  ai() {
    const t = today();
    view.innerHTML = `<div class="wrap"><div class="card purple"><h2>🤖 المنافس</h2><h1>إنت ${t.me} — هو ${t.bot}</h1><p>الإجابة الصح = 5 نقط</p></div>
    <div class="card"><div class="row"><input id="topic" placeholder="اسألني في إيه؟ مثلًا: قوانين نيوتن"><button class="dark" id="askT">اسألني</button></div><div id="q"></div></div>
    <details class="card"><summary>أسئلتي الخاصة (شغالة من غير نت) · ${S.bank.length}</summary>
    <div class="row" style="margin-top:10px"><input id="bq" placeholder="السؤال"><input id="ba" placeholder="الإجابة الصح"><input id="bw" placeholder="3 إجابات غلط مفصولين بـ |"><button id="bs">حفظ</button></div></details></div>`;
    on('#askT', () => ask(null, $('#topic').value.trim()));
    on('#bs', () => { const q = $('#bq').value.trim(), a = $('#ba').value.trim(), w = $('#bw').value.split('|').map(x => x.trim()).filter(Boolean);
      if (!q || !a || !w.length) return toast('اكمل الخانات'); S.bank.push({q,a,w}); save(); views.ai(); });
  },

  me() {
    view.innerHTML = `<div class="wrap"><div class="card"><h2>حسابي</h2><p>الاسم</p><div class="row"><input id="nm" value="${esc(S.name)}"></div><p>هدف اليوم بالدقايق</p><div class="row"><input id="gl" type="number" min="10" value="${S.goal}"></div>
    <p>مفتاح Gemini (للأسئلة الذكية). بيتعمل من aistudio.google.com بحساب شخص بالغ</p><div class="row"><input id="ky" type="password" value="${esc(S.key)}" dir="ltr"></div><br><button class="dark" id="sv">حفظ</button></div>
    <div class="card"><h3>نسخة احتياطية</h3><p>للنقط والكتابة بالقلم (ملفات الـ PDF نفسها مش جواها)</p><div class="row"><button id="ex">تنزيل نسخة</button><label>استرجاع <input type="file" id="im" accept=".json"></label></div></div></div>`;
    on('#sv', () => { S.name = $('#nm').value.trim(); S.goal = Math.max(10, +$('#gl').value || 120); S.key = $('#ky').value.trim(); model = null; save(); toast('اتحفظ'); });
    on('#ex', async () => { const keys = await tx('ink','readonly', o => o.getAllKeys()), vals = await tx('ink','readonly', o => o.getAll());
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ state:{ ...S, key:'' }, ink:keys.map((k,i) => [k, vals[i]]) })])); a.download = `mozakra-backup-${day()}.json`; a.click(); });
    $('#im').onchange = async e => { try { const b = JSON.parse(await e.target.files[0].text()); if (!b.state?.days) throw 0; Object.assign(S, b.state, { key:S.key }); for (const [k,v] of b.ink) await put('ink',k,v); await save(); toast('اترجعت. لو كتاب ناقص ضيفه تاني من "استرجاع ملف"'); views.me(); } catch { toast('الملف ده مش نسخة صحيحة'); } };
  }
};

/* ---------- books: import, render, ink ---------- */
$('#file').onchange = async e => {
  for (const f of e.target.files) {
    const title = f.name.replace(/\.pdf$/i, '');
    const old = S.docs.find(d => d.type === 'pdf' && d.title === title && d.book === book);
    const d = old || { id:uid(), type:'pdf', book, title };
    try { toast('بحفظ الكتاب…'); await put('files', d.id, f); if (!old) S.docs.push(d); doc = d; await save(); }
    catch { toast('مفيش مساحة كفاية على الجهاز للكتاب ده'); }
  }
  e.target.value = ''; views.books();
};

let pdfId = null, loading = null;
async function open() {
  const d = doc, mine = ++seq; pageNo = d.last || 1; d.at = Date.now();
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

async function turn(n) {
  if (!doc) return;
  pageNo = Math.min(Math.max(1, n || 1), doc.pages || 1); doc.last = pageNo; save();
  $('#pn').value = pageNo; $('#pc').textContent = '/ ' + doc.pages;
  const key = `${doc.id}:${pageNo}`; strokes = []; const s = await get('ink', key) || [];
  if (key !== `${doc.id}:${pageNo}`) return;
  strokes = s; $('#stage').scrollTop = 0; render();
}

async function render() {
  const page = $('#page'); if (!page || !doc) return;
  if (doc.type === 'pdf' && (!pdf || pdfId !== doc.id)) return;
  const mine = ++seq, W = Math.max(280, $('#stage').clientWidth - 20) * zoom, dpr = Math.min(devicePixelRatio || 1, 2);
  renderTask?.cancel();
  const c = $('#pdfc'), ink = $('#ink'); let ratio = 1.414, p = null;
  if (doc.type === 'pdf') { p = await pdf.getPage(pageNo); if (mine !== seq) return; const v = p.getViewport({ scale:1 }); ratio = v.height / v.width; }
  const k = Math.min(dpr, Math.sqrt(8e6 / (W * W * ratio)));
  page.style.width = W + 'px'; page.style.height = W * ratio + 'px';
  for (const el of [c, ink]) { el.width = W * k; el.height = W * ratio * k; }
  drawInk(); bind(ink);
  const g = c.getContext('2d');
  if (p) { renderTask = p.render({ canvas:c, canvasContext:g, viewport:p.getViewport({ scale:c.width / p.getViewport({scale:1}).width }) }); try { await renderTask.promise; } catch {} }
  else { g.fillStyle = '#fff'; g.fillRect(0,0,c.width,c.height); g.strokeStyle = '#dfe3f2'; for (let y = c.height/28; y < c.height; y += c.height/28) { g.beginPath(); g.moveTo(0,y); g.lineTo(c.width,y); g.stroke(); } }
}

function drawStroke(g, s) {
  const W = g.canvas.width;
  g.strokeStyle = g.fillStyle = s.c; g.lineCap = g.lineJoin = 'round'; g.globalAlpha = s.hl ? .35 : 1;
  g.beginPath(); s.pts.forEach(([x,y], i) => i ? g.lineTo(x*W, y*W) : g.moveTo(x*W, y*W));
  if (s.pts.length === 1) g.lineTo(s.pts[0][0]*W + .1, s.pts[0][1]*W);
  g.lineWidth = s.w * W; g.stroke(); g.globalAlpha = 1;
}
function drawInk() { const c = $('#ink'); if (!c) return; const g = c.getContext('2d'); g.clearRect(0,0,c.width,c.height); strokes.forEach(s => drawStroke(g, s)); }
const saveInk = () => doc && put('ink', `${doc.id}:${pageNo}`, strokes).catch(() => toast('المساحة خلصت، الكتابة متحفظتش'));

function bind(c) {
  let s = null, pan = null, pid = null;
  const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width]; };
  const erase = e => { const [x,y] = at(e), n = strokes.length; strokes = strokes.filter(t => !t.pts.some(([a,b], i) => {
      const [c2,d] = t.pts[i+1] || [a,b], dx = c2-a, dy = d-b, u = Math.max(0, Math.min(1, ((x-a)*dx + (y-b)*dy) / (dx*dx + dy*dy || 1)));
      return Math.hypot(x-a-u*dx, y-b-u*dy) < .015; })); if (n !== strokes.length) { drawInk(); saveInk(); } };
  c.onpointerdown = e => {
    if (pid !== null) { if (e.pointerType !== 'pen') return; s = pan = null; }
    pid = e.pointerId; c.setPointerCapture(pid);
    if (tool === 'hand' || (penOnly && e.pointerType === 'touch')) pan = [e.clientX, e.clientY];
    else if (tool === 'erase') erase(e);
    else s = { c:color, hl:tool === 'hl', w:(tool === 'hl' ? width * 6 : width) / 1000, pts:[at(e)] };
  };
  c.onpointermove = e => {
    if (e.pointerId !== pid) return;
    if (pan) { $('#stage').scrollBy(pan[0] - e.clientX, pan[1] - e.clientY); pan = [e.clientX, e.clientY]; }
    else if (tool === 'erase') erase(e);
    else if (s) { s.pts.push(at(e)); drawInk(); drawStroke(c.getContext('2d'), s); }
  };
  c.onpointerup = c.onpointercancel = e => { if (e.pointerId !== pid) return; if (s) { strokes.push(s); drawInk(); saveInk(); } s = pan = pid = null; };
}

function snapshot() {
  const c = $('#pdfc'), o = document.createElement('canvas'); o.width = 1000; o.height = 1000 * c.height / c.width;
  const g = o.getContext('2d'); g.drawImage(c, 0, 0, o.width, o.height); g.drawImage($('#ink'), 0, 0, o.width, o.height);
  return o.toDataURL('image/jpeg', .8).split(',')[1];
}

/* ---------- AI rival ---------- */
let model = null;
async function gemini(parts) {
  const api = 'https://generativelanguage.googleapis.com/v1beta/', headers = { 'x-goog-api-key':S.key, 'Content-Type':'application/json' };
  if (!model) {
    const r = await fetch(api + 'models?pageSize=1000', { headers }); if (!r.ok) throw new Error(r.status);
    const names = (await r.json()).models.filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name)
      .filter(n => /gemini-[\d.]+-flash(-lite)?$|gemini-flash-latest$/.test(n)).sort();
    model = names.find(n => n.endsWith('flash-latest')) || names.filter(n => n.endsWith('-flash')).pop() || names.pop();
  }
  const r = await fetch(api + model + ':generateContent', { method:'POST', headers, body:JSON.stringify({ contents:[{ parts }], generationConfig:{ responseMimeType:'application/json' } }) });
  if (!r.ok) throw new Error(r.status);
  return JSON.parse((await r.json()).candidates[0].content.parts.map(p => p.text || '').join(''));
}

async function ask(img, topic = '') {
  const box = $('#q'); let q;
  if (!img && !topic && !S.bank.length) return void (box.textContent = 'اكتب موضوع، أو ضيف أسئلتك تحت');
  if (S.key && (img || topic)) {
    box.textContent = 'بفكر في سؤال…';
    const prompt = `أنت منافس ودود لطالب ثانوي مصري. اسأله سؤال اختيار من متعدد ${img ? 'من محتوى الصفحة المصورة فقط' : 'عن: ' + topic}. بلغة المادة. رد JSON فقط: {"q":"","options":["","","",""],"answer":0,"why":""} حيث answer رقم الاختيار الصحيح من 0.`;
    try { q = await gemini(img ? [{ text:prompt }, { inlineData:{ mimeType:'image/jpeg', data:img } }] : [{ text:prompt }]); if (!q.options?.[q.answer]) throw new Error('bad'); }
    catch (e) { return void (box.textContent = `مقدرتش أجيب سؤال (${e.message}). راجع المفتاح والنت وجرب تاني`); }
  } else if (S.bank.length) {
    const b = S.bank[Math.random() * S.bank.length | 0], options = [b.a, ...b.w].sort(() => Math.random() - .5);
    q = { q:b.q, options, answer:options.indexOf(b.a), why:'' };
  } else return void (box.textContent = 'ضيف مفتاح Gemini من "حسابي"، أو ضيف أسئلتك تحت');
  if (!box.isConnected) return;
  box.innerHTML = `<h3 style="margin-top:14px" dir="auto">${esc(q.q)}</h3>${q.options.map((o,i) => `<button class="opt" dir="auto" data-a="${i}">${esc(o)}</button>`).join('')}<p id="why" dir="auto"></p>`;
  let done = false;
  box.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
    if (done) return; done = true;
    const right = +b.dataset.a === q.answer, bot = Math.random() < .65, t = today();
    if (right) { t.me++; t.bonus += 5; } else box.querySelector(`[data-a="${q.answer}"]`).classList.add('ok');
    if (bot) t.bot++;
    b.classList.add(right ? 'ok' : 'bad'); save();
    $('#why').textContent = `${right ? 'صح! +5' : 'غلط'} · المنافس جاوب ${bot ? 'صح' : 'غلط'}. ${q.why || ''}`;
  });
}

addEventListener('resize', () => { if (cur === 'books') { clearTimeout(render.t); render.t = setTimeout(render, 250); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
go('home');
