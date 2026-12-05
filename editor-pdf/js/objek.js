/* Editor PDF: objek, seleksi, toolbar, salin tempel, align, alat, upload font */

/* ================= objek: kotak, sorot, gambar, redaksi ================= */
function addShape(n, kind, x, y, w, h, extra){
  const s = Object.assign({
    id: ++uidN, page: n, kind, x, y, w, h,
    color: kind === 'hl' ? '#FFE14D' : kind === 'redact' || kind === 'line' ? '#000000' : '#FFFFFF',
    op: kind === 'hl' ? 0.45 : 1
  }, extra || {});
  state.data[n].shapes.push(s); mountShape(n, s);
  return s;
}

function mountShape(n, s){
  const d = state.dom[n];
  const el = document.createElement('div'); el.className = 'sh ' + s.kind + (s.kind === 'line' ? (s.w >= s.h ? ' hz' : ' vt') : ''); s.el = el;
  if(s.kind === 'img'){
    const im = document.createElement('img'); im.src = state.images[s.imgId].url; im.draggable = false; el.appendChild(im);
  }
  ['tl','tr','bl','br'].forEach(c => {
    const k = document.createElement('div'); k.className = 'rz ' + c;
    k.addEventListener('mousedown', e => startResize(e, s, c)); el.appendChild(k);
  });
  if(s.kind === 'img'){
    const k = document.createElement('div'); k.className = 'rk'; k.title = 'Putar (Shift: per 15°, klik dua kali: luruskan)';
    k.innerHTML = svg(P.turn, 13);
    k.addEventListener('mousedown', e => startRotate(e, s));
    k.addEventListener('dblclick', e => { e.stopPropagation(); setAngle(s, 0); markDirty(); });
    el.appendChild(k);
  }
  el.addEventListener('mousedown', e => shapeDown(e, s));
  d.layer.appendChild(el);
  if(state.selSet.includes(s)) el.classList.add('sel');
  styleShape(s);
  return el;
}

function styleShape(s){
  const d = state.dom[s.page]; if(!d || !s.el) return;
  const sh = shapeShift(s, plans[s.page]);
  const r = d.vp.convertToViewportRectangle([s.x, s.y - sh, s.x + s.w, s.y + s.h - sh]);
  Object.assign(s.el.style, {
    left: Math.min(r[0], r[2]) + 'px', top: Math.min(r[1], r[3]) + 'px',
    width: Math.max(1, Math.abs(r[2] - r[0])) + 'px', height: Math.max(1, Math.abs(r[3] - r[1])) + 'px'
  });
  s.el.classList.toggle('under', !!s.under);
  s.el.style.transform = s.ang ? `rotate(${s.ang}deg)` : '';
  if(s.kind === 'img') s.el.firstChild.style.opacity = s.op;
  else s.el.style.background = rgba(s.color, s.op);
}

function shapeDown(e, s){
  if((state.tool && state.tool !== 'select') || e.button !== 0) return;
  e.stopPropagation(); e.preventDefault();
  getSelection().removeAllRanges();
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(e.shiftKey){ toggleSel(s); if(!state.selSet.includes(s)) return; }
  else if(!state.selSet.includes(s)){
    selectOnly(s);
    if(s.grp){ const D = state.data[s.page]; [...D.shapes, ...D.blocks].forEach(o => { if(o !== s && o.grp === s.grp && o.el) addSel(o); }); }
  }
  startDrag(e);
}

function startResize(e, s, corner){
  e.preventDefault(); e.stopPropagation();
  const n = s.page, d = state.dom[n];
  const r = d.vp.convertToViewportRectangle([s.x, s.y, s.x + s.w, s.y + s.h]);
  const L = Math.min(r[0], r[2]), T = Math.min(r[1], r[3]), R = Math.max(r[0], r[2]), B = Math.max(r[1], r[3]);
  const sx = e.clientX, sy = e.clientY;
  // rasio yang dikunci waktu Shift: gambar pakai rasio aslinya, kotak pakai rasio saat mulai ditarik
  const im = s.kind === 'img' && state.images[s.imgId];
  const ratio = im ? (d.vp.rotation % 180 ? im.h / im.w : im.w / im.h) : (R - L) / Math.max(1, B - T);
  const mv = ev => {
    let [dx, dy] = localDelta(n, ev.clientX - sx, ev.clientY - sy);
    // objek miring: gerakan mouse dibaca searah sisi objeknya
    const a = (s.ang || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
    [dx, dy] = [dx * co + dy * si, dy * co - dx * si];
    let l = L, t = T, rr = R, bb = B;
    if(corner.includes('l')) l = L + dx; else rr = R + dx;
    if(corner.includes('t')) t = T + dy; else bb = B + dy;
    if(ev.shiftKey){
      const W = Math.max(Math.abs(rr - l), Math.abs(bb - t) * ratio), H = W / ratio;
      const kx = Math.sign(rr - l) || 1, ky = Math.sign(bb - t) || 1;
      if(corner.includes('l')) l = rr - kx * W; else rr = l + kx * W;
      if(corner.includes('t')) t = bb - ky * H; else bb = t + ky * H;
    }
    if(s.kind === 'line'){ if(R - L >= B - T){ t = T; bb = B; } else { l = L; rr = R; } }   // garis cuma bisa dipanjang-pendekkan
    let x1 = Math.min(l, rr), x2 = Math.max(l, rr), y1 = Math.min(t, bb), y2 = Math.max(t, bb);
    if(a){   // sudut seberangnya harus tetap di tempat
      const mx = (x1 + x2) / 2 - (L + R) / 2, my = (y1 + y2) / 2 - (T + B) / 2, ox = mx * co - my * si - mx, oy = mx * si + my * co - my;
      x1 += ox; x2 += ox; y1 += oy; y2 += oy;
    }
    const p1 = d.vp.convertToPdfPoint(x1, y2), p2 = d.vp.convertToPdfPoint(x2, y1);
    s.x = Math.min(p1[0], p2[0]); s.y = Math.min(p1[1], p2[1]);
    const min = s.kind === 'line' ? .3 : 2;
    s.w = Math.max(min, Math.abs(p2[0] - p1[0])); s.h = Math.max(min, Math.abs(p2[1] - p1[1]));
    styleShape(s);
  };
  const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); markDirty(); };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}

function drawStart(ev, n, kind){
  ev.preventDefault();
  if(!state.data[n]) return;
  if(kind === 'line'){ lineStart(ev, n); return; }
  const d = state.dom[n], q0 = toLocal(n, ev.clientX, ev.clientY), x0 = q0[0], y0 = q0[1];
  const pv = document.createElement('div'); pv.className = 'sh ' + kind; pv.style.pointerEvents = 'none';
  pv.style.background = rgba(kind === 'hl' ? '#FFE14D' : kind === 'redact' ? '#000000' : '#FFFFFF', kind === 'hl' ? .45 : 1);
  if(kind === 'crop') pv.style.background = 'rgba(20,115,230,.18)';
  if(kind === 'rect') pv.style.boxShadow = '0 0 0 3px rgba(20,115,230,.35)';   // kotak putih tetap kelihatan waktu di-drag
  d.layer.appendChild(pv);
  let x1 = x0, y1 = y0;
  const mv = e => {
    const q = toLocal(n, e.clientX, e.clientY); x1 = q[0]; y1 = q[1];
    Object.assign(pv.style, {left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px'});
  };
  const up = () => {
    removeEventListener('mousemove', mv); removeEventListener('mouseup', up); pv.remove();
    setTool(null);
    if(Math.abs(x1 - x0) < 6 || Math.abs(y1 - y0) < 6) return;
    const p1 = d.vp.convertToPdfPoint(Math.min(x0, x1), Math.max(y0, y1)), p2 = d.vp.convertToPdfPoint(Math.max(x0, x1), Math.min(y0, y1));
    if(kind === 'crop'){ cropArea(n, Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.abs(p2[0] - p1[0]), Math.abs(p2[1] - p1[1])).catch(err => { console.error(err); toast('Gagal memotong area', 4000); }); return; }
    const s = addShape(n, kind, Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.abs(p2[0] - p1[0]), Math.abs(p2[1] - p1[1]));
    selectOnly(s); markDirty();
  };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}

// garis selalu lurus: arah drag yang paling panjang yang dipakai
const LINE_W = .8;
function lineStart(ev, n){
  const d = state.dom[n], s = d.vp.scale, q0 = toLocal(n, ev.clientX, ev.clientY);
  const pv = document.createElement('div'); pv.className = 'sh line'; pv.style.pointerEvents = 'none'; pv.style.background = '#000';
  d.layer.appendChild(pv);
  let box = null;
  const mv = e => {
    const q = toLocal(n, e.clientX, e.clientY), dx = q[0] - q0[0], dy = q[1] - q0[1], t = LINE_W * s;
    box = Math.abs(dx) >= Math.abs(dy) ? [Math.min(q0[0], q[0]), q0[1] - t / 2, Math.abs(dx), t] : [q0[0] - t / 2, Math.min(q0[1], q[1]), t, Math.abs(dy)];
    Object.assign(pv.style, {left: box[0] + 'px', top: box[1] + 'px', width: box[2] + 'px', height: Math.max(1, box[3]) + 'px'});
  };
  const up = () => {
    removeEventListener('mousemove', mv); removeEventListener('mouseup', up); pv.remove();
    setTool(null);
    if(!box || Math.max(box[2], box[3]) < 6) return;
    const p1 = d.vp.convertToPdfPoint(box[0], box[1] + box[3]), p2 = d.vp.convertToPdfPoint(box[0] + box[2], box[1]);
    const o = addShape(n, 'line', Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.abs(p2[0] - p1[0]), Math.abs(p2[1] - p1[1]));
    selectOnly(o); markDirty();
  };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}
function setLineWidth(s, v){
  if(s.w >= s.h){ s.y += (s.h - v) / 2; s.h = v; } else { s.x += (s.w - v) / 2; s.w = v; }
}

/* gambar */
/* ---------- tanda tangan: digambar sekali, disimpan di browser ini ---------- */
const SIGN_KEY = 'editorpdf.sign';
let signMem = null;
const getSign = () => { try{ return localStorage.getItem(SIGN_KEY) || signMem; }catch(e){ return signMem; } };
function setSign(url){ signMem = url; try{ if(url) localStorage.setItem(SIGN_KEY, url); else localStorage.removeItem(SIGN_KEY); }catch(e){} }
async function placeSign(){
  const url = getSign(); if(!url) return;
  const blob = await (await fetch(url)).blob();
  setTool(null);
  await addImage(new File([blob], 'tanda-tangan.png', {type:'image/png'}), 150);
}
function showSignPop(){
  const pop = $('#signPop'); pop.innerHTML = '';
  const sig = document.createElement('button'); sig.className = 'sig'; sig.title = 'Tempel di halaman ini';
  const im = document.createElement('img'); im.src = getSign(); im.alt = 'Tanda tangan'; sig.appendChild(im);
  sig.onclick = () => { pop.hidden = true; placeSign(); };
  const row = document.createElement('div'); row.className = 'row';
  const redo_ = document.createElement('button'); redo_.className = 'btn'; redo_.textContent = 'Gambar ulang';
  redo_.onclick = () => { pop.hidden = true; openSignPad(); };
  const del = document.createElement('button'); del.className = 'btn'; del.textContent = 'Hapus';
  del.onclick = () => { setSign(null); pop.hidden = true; toast('Tanda tangan tersimpan dihapus'); };
  row.append(redo_, del); pop.append(sig, row);
  const r = $('#btnSign').getBoundingClientRect();
  pop.hidden = false;
  pop.style.top = r.bottom + 8 + 'px'; pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 258)) + 'px';
}
const PEN_KEY = 'editorpdf.pen';
let pen = {w:7, taper:true, color:'#111111'};
try{ Object.assign(pen, JSON.parse(localStorage.getItem(PEN_KEY))); }catch(e){}
const savePen = () => { try{ localStorage.setItem(PEN_KEY, JSON.stringify(pen)); }catch(e){} };
// titik-titik rapat di sepanjang goresan (dihaluskan), tiap titik bawa jarak dari awal
function trace(l){
  const out = [[l[0][0], l[0][1], 0]];
  let from = l[0], len = 0;
  const seg = (c, to) => {
    const a = from, n = Math.max(1, Math.ceil((Math.hypot(c[0] - a[0], c[1] - a[1]) + Math.hypot(to[0] - c[0], to[1] - c[1])) / .8));
    for(let i = 1; i <= n; i++){
      const t = i / n, u = 1 - t, x = u*u*a[0] + 2*u*t*c[0] + t*t*to[0], y = u*u*a[1] + 2*u*t*c[1] + t*t*to[1], q = out[out.length - 1];
      len += Math.hypot(x - q[0], y - q[1]); out.push([x, y, len]);
    }
    from = to;
  };
  for(let i = 1; i < l.length - 1; i++) seg(l[i], [(l[i][0] + l[i+1][0]) / 2, (l[i][1] + l[i+1][1]) / 2]);
  if(l.length > 1){ const z = l[l.length - 1]; seg([(from[0] + z[0]) / 2, (from[1] + z[1]) / 2], z); }
  return out;
}
function inkStroke(ctx, l){
  const pts = trace(l), L = pts[pts.length - 1][2], ramp = Math.min(L * .4, pen.w * 14);
  ctx.beginPath();
  for(const [x, y, d] of pts){
    let r = pen.w / 2;
    if(pen.taper && ramp > 1){ const k = Math.min(1, d / ramp, (L - d) / ramp); r *= .12 + .88 * Math.sin(k * Math.PI / 2); }
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
}
function openSignPad(){
  const m = $('#signModal');
  m.innerHTML = '<div class="sheet"><h3>Gambar tanda tangan</h3><canvas width="1200" height="480"></canvas>'
    + '<div class="row pen"><label>Tebal pena<input type="range" min="3" max="20" step="0.5"></label><span class="gap"></span><button class="btn" data-a="taper" title="Awal dan akhir goresan meruncing">Ujung runcing</button></div>'
    + '<div class="row"><button class="ink" data-c="#111111" style="background:#111" title="Hitam"></button><button class="ink" data-c="#1238A8" style="background:#1238A8" title="Biru"></button>'
    + '<span class="gap"></span><button class="btn" data-a="clear">Ulangi</button><button class="btn" data-a="cancel">Batal</button><button class="btn primary" data-a="ok">Simpan &amp; tempel</button></div></div>';
  const cv = m.querySelector('canvas'), ctx = cv.getContext('2d', {willReadFrequently:true});
  let strokes = [], line = null, queued = false;
  const draw = () => {
    queued = false;
    ctx.clearRect(0, 0, cv.width, cv.height); ctx.fillStyle = pen.color;
    strokes.forEach(l => inkStroke(ctx, l));
  };
  const later = () => { if(!queued){ queued = true; requestAnimationFrame(draw); } };
  const paintPen = () => {
    m.querySelectorAll('.ink').forEach(k => k.classList.toggle('on', k.dataset.c === pen.color));
    m.querySelector('[data-a=taper]').classList.toggle('on', pen.taper);
  };
  const range = m.querySelector('input[type=range]'); range.value = pen.w;
  range.oninput = () => { pen.w = +range.value; savePen(); draw(); };
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.onpointerdown = e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); line = [at(e)]; strokes.push(line); draw(); };
  cv.onpointermove = e => { if(line){ line.push(at(e)); later(); } };
  cv.onpointerup = cv.onpointercancel = () => { line = null; draw(); };
  m.querySelector('.sheet').onclick = e => {
    const x = e.target.closest('button'); if(!x) return;
    if(x.dataset.c || x.dataset.a === 'taper'){ if(x.dataset.c) pen.color = x.dataset.c; else pen.taper = !pen.taper; savePen(); paintPen(); draw(); return; }
    if(x.dataset.a === 'clear'){ strokes = []; draw(); return; }
    if(x.dataset.a === 'cancel'){ m.hidden = true; return; }
    if(!strokes.length){ toast('Gambar dulu tanda tangannya'); return; }
    draw(); setSign(trimCanvas(cv).toDataURL('image/png')); m.hidden = true; placeSign();
  };
  paintPen(); m.hidden = false;
}
// buang ruang kosong di sekeliling coretan
function trimCanvas(cv){
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
  for(let y = 0; y < cv.height; y++) for(let x = 0; x < cv.width; x++) if(d[(y * cv.width + x) * 4 + 3]){
    if(x < x0) x0 = x; if(x > x1) x1 = x; if(y < y0) y0 = y; if(y > y1) y1 = y;
  }
  x0 = Math.max(0, x0 - 6); y0 = Math.max(0, y0 - 6); x1 = Math.min(cv.width - 1, x1 + 6); y1 = Math.min(cv.height - 1, y1 + 6);
  const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}
new MutationObserver(() => $('#btnSign').classList.toggle('on', !$('#signPop').hidden || !$('#signModal').hidden))
  .observe(document.body, {subtree:true, attributes:true, attributeFilter:['hidden']});
$('#btnSign').onclick = () => { if(!$('#signPop').hidden){ $('#signPop').hidden = true; return; } if(getSign()) showSignPop(); else openSignPad(); };
document.addEventListener('mousedown', e => { if(!e.target.closest('#signPop,#btnSign')) $('#signPop').hidden = true; }, true);

$('#btnImg').onclick = () => $('#imgIn').click();
$('#imgIn').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if(f) await addImage(f); };
function visiblePage(){
  const sr = stage.getBoundingClientRect(), cy = sr.top + sr.height / 2; let best = null, bd = 1e9;
  for(const p of state.pages){
    const d = state.dom[p.src]; if(!d || !state.data[p.src] || !d.layer) continue;
    const r = d.div.getBoundingClientRect();
    const dist = (r.top <= cy && r.bottom >= cy) ? 0 : Math.min(Math.abs(r.top - cy), Math.abs(r.bottom - cy));
    if(dist < bd){ bd = dist; best = p.src; }
  }
  return best;
}
async function addImage(f, maxW){
  try{
    const buf = new Uint8Array(await f.arrayBuffer());
    let bytes = buf, mime = f.type;
    const bmp = await createImageBitmap(new Blob([buf], {type: mime}));
    if(mime !== 'image/png' && mime !== 'image/jpeg'){
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      bytes = new Uint8Array(await blob.arrayBuffer()); mime = 'image/png';
    }
    const n = visiblePage(); if(!n){ toast('Tunggu halamannya selesai dimuat'); return; }
    const id = 'i' + (++uidN);
    state.images[id] = {bytes, mime, url: URL.createObjectURL(new Blob([bytes], {type: mime})), w: bmp.width, h: bmp.height};
    const v = state.pageObjs[n].view, pw = v[2] - v[0], ph = v[3] - v[1];
    const w = Math.min(maxW || bmp.width * 0.75, pw * 0.5), h = w * bmp.height / bmp.width;
    const s = addShape(n, 'img', (v[0] + v[2]) / 2 - w / 2, (v[1] + v[3]) / 2 - h / 2, w, h, {imgId: id});
    selectOnly(s); markDirty();
  }catch(err){ console.error(err); toast('Gambar nggak bisa dibaca', 4000); }
}

/* ================= seleksi ================= */
function lastBlock(){ for(let i = state.selSet.length - 1; i >= 0; i--) if(!state.selSet[i].kind) return state.selSet[i]; return null; }
function afterSel(){
  const S = state.selSet;
  S.forEach(o => { if(o.el){ o.el.classList.add('sel'); o.el.classList.toggle('one', S.length === 1); } });
  const b = lastBlock(); if(b) placeHandle(b); else hideHandle();
  syncToolbar();
}
function clearSel(){
  state.selSet.forEach(o => o.el && o.el.classList.remove('sel'));
  state.selSet = []; state.sel = null; hideHandle(); syncToolbar();
}
function selectOnly(o){
  state.selSet.forEach(x => x.el && x.el.classList.remove('sel'));
  state.selSet = [o]; state.sel = o; afterSel();
}
function addSel(o){
  if(state.selSet.includes(o)) return;
  if(state.selSet.length && state.selSet[0].page !== o.page) clearSel();
  state.selSet.push(o); state.sel = o; afterSel();
}
function toggleSel(o){
  const i = state.selSet.indexOf(o);
  if(i < 0){ addSel(o); return; }
  o.el && o.el.classList.remove('sel'); state.selSet.splice(i, 1);
  state.sel = state.selSet[state.selSet.length - 1] || null; afterSel();
}
const select = selectOnly, deselect = clearSel;

/* ---- handle geser (teks) ---- */
let mh = null;
function placeHandle(b){
  const d = state.dom[b.page]; if(!d || !d.layer || !b.el) return;
  if(!mh){
    mh = document.createElement('div'); mh.id = 'mh'; mh.title = 'Geser';
    mh.innerHTML = svg(P.move, 14);
    mh.addEventListener('mousedown', startDrag);
  }
  if(mh.parentNode !== d.layer) d.layer.appendChild(mh);
  const left = parseFloat(b.el.style.left), top = parseFloat(b.el.style.top), side = left > 32;
  mh.style.left = (side ? left - 30 : left - 2) + 'px';
  mh.style.top = (side ? top : top - 30) + 'px';
  if(state.selSet.length === 1) placeKnobs(b); else hideKnobs();
}
function hideHandle(){ if(mh && mh.parentNode) mh.remove(); hideKnobs(); }

/* ---- titik tarik lebar kotak teks ---- */
let wk = null;
function placeKnobs(b){
  const d = state.dom[b.page]; if(!d || !d.layer || !b.el) return;
  if(!wk) wk = ['l', 'r'].map(side => {
    const k = document.createElement('div'); k.className = 'wk'; k.title = 'Tarik buat atur lebar kotak';
    k.addEventListener('mousedown', e => startWidth(e, side)); return k;
  });
  wk.forEach(k => { if(k.parentNode !== d.layer) d.layer.appendChild(k); });
  const el = b.el, y = el.offsetTop + el.offsetHeight / 2;
  wk[0].style.left = (el.offsetLeft - 9) + 'px'; wk[1].style.left = (el.offsetLeft + el.offsetWidth + 9) + 'px';
  wk.forEach(k => k.style.top = y + 'px');
}
function hideKnobs(){ if(wk) wk.forEach(k => k.parentNode && k.remove()); }
// baris-baris hasil ekstraksi digabung jadi satu aliran supaya bisa dibungkus ulang
function ensureFlow(b){
  if(!b.hard) return;
  b.hard = false; b.text = b.text.replace(/\n/g, ' ');
  if(!b.bw) b.bw = b.w + b.fs * 0.35;
  b.edited = true;
  if(b.el) b.el.textContent = b.text;
}
function startWidth(e, side){
  const b = lastBlock(); if(!b || state.selSet.length !== 1) return;
  e.preventDefault(); e.stopPropagation();
  const n = b.page, s = state.dom[n].vp.scale;
  if(b.hard){ ensureFlow(b); styleBlock(b); toast('Baris digabung jadi satu paragraf'); }
  const w0 = b.bw || (b.el.offsetWidth / s), x0 = b.x, sx = e.clientX;
  const mv = ev => {
    const dx = localDelta(n, ev.clientX - sx, 0)[0] / s;
    const nw = Math.max(24, side === 'r' ? w0 + dx : w0 - dx);
    if(side === 'l') b.x = x0 + (w0 - nw);
    b.bw = nw; b.edited = true; styleBlock(b);
  };
  const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); markDirty(); };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}

// geser semua yang terpilih sekaligus
function startDrag(e){
  const S = state.selSet.slice(); if(!S.length) return;
  e.preventDefault(); e.stopPropagation();
  const n = S[0].page, sx = e.clientX, sy = e.clientY, start = S.map(o => [o.x, o.y]);
  const mv = ev => {
    const [dx, dy] = localDelta(n, ev.clientX - sx, ev.clientY - sy), [px, py] = pdfDelta(n, dx, dy);
    S.forEach((o, i) => {
      o.x = start[i][0] + px; o.y = start[i][1] + py;
      if(o.kind) styleShape(o); else { o.edited = true; styleBlock(o); }
    });
  };
  const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); markDirty(); };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}

/* ---- marquee ---- */
function startMarquee(ev, n){
  ev.preventDefault();
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(!ev.shiftKey) clearSel();
  const d = state.dom[n], q0 = toLocal(n, ev.clientX, ev.clientY), x0 = q0[0], y0 = q0[1];
  const mq = document.createElement('div'); mq.className = 'mq'; d.layer.appendChild(mq);
  let x1 = x0, y1 = y0, moved = false;
  const mv = e => {
    const q = toLocal(n, e.clientX, e.clientY); x1 = q[0]; y1 = q[1];
    moved = moved || Math.hypot(x1 - x0, y1 - y0) > 4;
    Object.assign(mq.style, {left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px'});
  };
  const up = () => {
    removeEventListener('mousemove', mv); removeEventListener('mouseup', up); mq.remove();
    if(!moved || !state.data[n]) return;
    const L = Math.min(x0, x1), R = Math.max(x0, x1), T = Math.min(y0, y1), B = Math.max(y0, y1);
    const D = state.data[n];
    [...D.shapes, ...D.blocks].forEach(o => {
      const el = o.el; if(!el) return;
      if(el.offsetLeft < R && el.offsetLeft + el.offsetWidth > L && el.offsetTop < B && el.offsetTop + el.offsetHeight > T) addSel(o);
    });
  };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}

/* ================= toolbar ================= */
function refreshFontSelect(){
  const s = $('#fontSel'), v = s.value;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const group = (label, names) => names.length ? `<optgroup label="${label}">` + names.map(n => `<option value="l:${esc(n)}">${esc(n)}</option>`).join('') + '</optgroup>' : '';
  const names = [...fams.keys()].sort((a, b) => a.localeCompare(b)), used = new Set(allBlocks().map(b => b.font));
  const main = ['Arial', 'Calibri', 'Times New Roman'].filter(n => fams.has(n)), rest = names.filter(n => !main.includes(n));
  const up = rest.filter(n => fams.get(n).up.length), mac = rest.filter(n => !up.includes(n) && fams.get(n).mac.length && (!fams.get(n).pseudo || used.has('l:' + n)));
  const doc = rest.filter(n => !fams.get(n).up.length && !fams.get(n).mac.length);
  s.innerHTML = '<option id="optSrc" disabled hidden></option>'
    + group('Font asli', main) + group('Font upload', up) + group('Font dokumen', doc)
    + '<optgroup label="Bawaan PDF"><option value="Helvetica">Sans (Helvetica)</option><option value="Times">Serif (Times)</option><option value="Courier">Mono (Courier)</option></optgroup>'
    + '<optgroup label="Pengganti font Office"><option value="Carlito">Carlito (mirip Calibri)</option><option value="Arimo">Arimo (mirip Arial)</option><option value="Tinos">Tinos (mirip Times New Roman)</option></optgroup>'
    + (state.custom.length ? '<optgroup label="Font sendiri">' + state.custom.map((c,i) => `<option value="c${i}">${esc(c.name)}</option>`).join('') + '</optgroup>' : '')
    + group('Font komputer', mac)
    + (window.queryLocalFonts && macState !== 2 ? '<option value="mac:ask">Ambil font dari komputer…</option>' : '');
  if(v) s.value = v;
}
refreshFontSelect();

// flex yang isinya turun baris selalu melebar penuh, jadi lebarnya dipaskan ke baris terpanjang
function hugFmt(){
  const bar = $('#fmt'); bar.style.width = '';
  // grup .tg/.sg bisa turun baris sendiri di layar sempit, jadi yang diukur isinya
  const leaves = e => e.matches('#ag.row2') ? [] : e.matches('.tg,.sg') ? [...e.children].flatMap(leaves) : [e];
  const boxes = [...bar.children].flatMap(leaves), rows = [];
  const side = (e, k) => parseFloat(getComputedStyle(e)[k]) || 0;
  for(const e of boxes){
    const r = e.getBoundingClientRect(); if(!r.width) continue;
    const mid = r.top + r.height / 2, left = r.left - side(e, 'marginLeft'), right = r.right + side(e, 'marginRight');
    const row = rows.find(x => Math.abs(x.mid - mid) < 12);
    if(row){ row.left = Math.min(row.left, left); row.right = Math.max(row.right, right); }
    else rows.push({mid, left, right});
  }
  const widths = rows.map(x => x.right - x.left), ag = $('#ag');
  if(ag.matches('.row2') && !ag.hidden){
    const inner = [...ag.children].map(e => [e, e.getBoundingClientRect().width]).filter(x => x[1]);
    widths.push(inner.reduce((a, [e, w]) => a + w + side(e, 'marginLeft') + side(e, 'marginRight'), 0) + (inner.length - 1) * side(ag, 'columnGap'));
  }
  if(widths.length) bar.style.width = Math.ceil(Math.max(...widths) + side(bar, 'paddingLeft') + side(bar, 'paddingRight') + 1) + 'px';
}
// bar format pindah ke bawah kalau di atas bakal menutupi yang lagi diedit
function placeFmt(){
  const wrap = $('#fmtWrap'); wrap.classList.remove('low');
  if($('#fmt').hidden) return;
  hugFmt();
  const f = $('#fmt').getBoundingClientRect();
  if(state.selSet.some(o => { if(!o.el) return false; const r = o.el.getBoundingClientRect(); return r.top < f.bottom + 8 && r.bottom > f.top && r.left < f.right && r.right > f.left; })) wrap.classList.add('low');
}
function syncToolbar(){
  fillToolbar(); placeFmt();
}
function fillToolbar(){
  const S = state.selSet, bl = S.filter(o => !o.kind), sh = S.filter(o => o.kind), vis = sh.filter(o => o.kind !== 'redact');
  $('#fmt').hidden = !S.length;
  $('#tg').hidden = !bl.length;
  $('#btnSplitLines').hidden = !(S.length === 1 && bl.length === 1 && bl[0].parts && bl[0].parts.length > 1);
  $('#btnJoinLines').hidden = !(bl.length > 1 && !sh.length && bl.every(b => b.parts && !b.cell && b.page === bl[0].page));
  $('#sg').hidden = !vis.length;
  const ln = vis.filter(o => o.kind === 'line').pop();
  $('#lg').hidden = !ln;
  if(ln && document.activeElement !== $('#lwIn')) $('#lwIn').value = +Math.min(ln.w, ln.h).toFixed(1);
  const tq = tableOfSel();
  $('#btnTable').hidden = !tq;
  $('#rg').hidden = !tq || !!sh.length;
  const cells = bl.length && !sh.length && bl.every(b => b.cell);
  $('#cg').hidden = !cells;
  if(cells){ const c = bl[bl.length - 1]; $('#cellIn').value = c.fill || c.bg; }
  $('#zg').hidden = !vis.length;
  const wash = vis.filter(o => o.kind === 'rect' || o.kind === 'img');
  $('#btnUnder').hidden = !wash.length;
  $('#btnUnder').classList.toggle('on', !!wash.length && wash.every(o => o.under));
  $('#colorIn').hidden = !(bl.length || vis.some(o => o.kind !== 'img'));
  $('#btnReset').hidden = !bl.length;
  $('#sep1').hidden = !S.length;
  $('#ag').hidden = S.length < 2;
  $('#ag').classList.toggle('row2', bl.length > 0);   // ada teks: bar sudah panjang, perataan turun ke baris sendiri
  document.querySelectorAll('[data-align^=d]').forEach(x => x.disabled = S.length < 3);
  // satu tabel hasil tempel terpilih utuh: barnya cukup yang perlu aja
  if(S.length > 1 && S[0].grp && S.every(o => o.grp === S[0].grp)) ['#lg','#sg','#ag'].forEach(i => $(i).hidden = true);
  const s = vis.filter(o => o.kind !== 'img').pop() || vis[vis.length - 1];
  if(s){ $('#opIn').value = Math.round(s.op * 100); if(s.kind !== 'img') $('#colorIn').value = s.color; }
  const b = bl[bl.length - 1];
  if(!b) return;
  $('#fontSel').value = b.font;
  const os = $('#optSrc'); os.hidden = !b.src; os.textContent = b.src ? 'Asli di PDF: ' + b.src : '';
  $('#fontSel').title = b.src ? 'Font asli di PDF: ' + b.src : 'Font';
  if(document.activeElement !== $('#sizeIn')) $('#sizeIn').value = +b.fs.toFixed(1);
  if(document.activeElement !== $('#lhIn')) $('#lhIn').value = +b.lhr.toFixed(2);
  const cust = b.font[0] === 'c';
  $('#btnB').classList.toggle('on', b.bold); $('#btnI').classList.toggle('on', b.italic); $('#btnU').classList.toggle('on', !!b.u);
  const off = k => cust || (isLocal(b.font) && !b[k] && !hasStyle(b.font, k));
  $('#btnB').classList.toggle('dim', off('bold')); $('#btnI').classList.toggle('dim', off('italic'));
  ['alL','alC','alR','alJ'].forEach((id, i) => $('#' + id).classList.toggle('on', (b.align || 'left') === ['left','center','right','justify'][i]));
  $('#colorIn').value = b.color;
}

// terapkan ke semua blok teks yang terpilih
function mutate(fn){
  const bl = state.selSet.filter(o => !o.kind); if(!bl.length) return;
  bl.forEach(b => { fn(b); b.edited = true; styleBlock(b); });
  markDirty(); syncToolbar();
}
function mutateShape(fn){
  const sh = state.selSet.filter(o => o.kind); if(!sh.length) return;
  sh.forEach(s => { fn(s); styleShape(s); });
  markDirty(); syncToolbar();
}
function toggleUnderline(){
  const bl = state.selSet.filter(o => !o.kind), on = !bl.every(b => b.u);
  mutate(b => { if(on) b.u = true; else delete b.u; });
}
function toggle(k){
  mutate(b => {
    if(b.font[0] === 'c') return;
    if(isLocal(b.font) && !b[k] && !hasStyle(b.font, k)){ toast('File ' + (k === 'bold' ? 'Bold' : 'Italic') + ' buat font ini belum ada'); return; }
    b[k] = !b[k];
  });
}

// tombol toolbar jangan nyuri fokus dari teks
document.querySelectorAll('.fmt .btn').forEach(x => x.addEventListener('mousedown', e => e.preventDefault()));

$('#fontSel').onchange = async e => {
  const key = e.target.value;
  if(key === 'mac:ask'){
    await loadMacFonts(); syncToolbar();
    if(macState !== 2) toast('Font komputer belum bisa dibaca. Cek izin "Fonts" di ikon sebelah alamat web', 5000);
    return;
  }
  try{ await ensureFont(key); }catch(err){ toast('Font gagal dimuat, cek koneksi', 4000); return; }
  mutate(b => { b.font = key; if(b.font[0] === 'c'){ b.bold = false; b.italic = false; } });
};
$('#sizeIn').oninput = e => { const v = parseFloat(e.target.value); if(v >= 4 && v <= 300) mutate(b => b.fs = v); };
$('#szMinus').onclick = () => mutate(b => b.fs = Math.max(4, Math.round((b.fs - 1) * 10) / 10));
$('#szPlus').onclick = () => mutate(b => b.fs = Math.min(300, Math.round((b.fs + 1) * 10) / 10));
$('#btnB').onclick = () => toggle('bold');
$('#btnI').onclick = () => toggle('italic');
$('#btnU').onclick = toggleUnderline;
$('#alL').onclick = () => mutate(b => b.align = 'left');
$('#alC').onclick = () => mutate(b => b.align = 'center');
$('#alR').onclick = () => mutate(b => b.align = 'right');
$('#alJ').onclick = () => mutate(b => { ensureFlow(b); b.align = 'justify'; });
$('#lhIn').oninput = e => { const v = parseFloat(e.target.value); if(v >= 0.8 && v <= 4) mutate(b => b.lhr = v); };
$('#colorIn').oninput = e => { const v = e.target.value; mutate(b => b.color = v); mutateShape(s => { if(s.kind === 'rect' || s.kind === 'hl' || s.kind === 'line') s.color = v; }); };
$('#lwIn').oninput = e => { const v = parseFloat(e.target.value); if(v >= .3 && v <= 20) mutateShape(s => { if(s.kind === 'line') setLineWidth(s, v); }); };
$('#opIn').oninput = e => { const v = e.target.value / 100; mutateShape(s => s.op = v); };
$('#cellIn').oninput = e => { const v = e.target.value; mutate(b => { if(b.cell) b.fill = v; }); };
// susunan: urutan di daftar objek = urutan tumpukan
function arrange(front){
  const pick = new Set(state.selSet.filter(o => o.kind && o.kind !== 'redact')); if(!pick.size) return;
  new Set([...pick].map(o => o.page)).forEach(n => {
    const D = state.data[n], mine = D.shapes.filter(s => pick.has(s)), rest = D.shapes.filter(s => !pick.has(s));
    D.shapes = front ? rest.concat(mine) : mine.concat(rest);
    D.shapes.forEach(s => s.el && s.el.parentNode.appendChild(s.el));
  });
  markDirty();
}
$('#btnFront').onclick = () => arrange(true);
$('#btnBack').onclick = () => arrange(false);
$('#btnRowAbove').onclick = () => rowEdit('above');
$('#btnRowBelow').onclick = () => rowEdit('below');
$('#btnRowDel').onclick = () => rowEdit('del');
$('#btnUnder').onclick = () => {
  const list = state.selSet.filter(o => o.kind === 'rect' || o.kind === 'img'), on = !list.every(o => o.under);
  mutateShape(s => { if(s.kind === 'rect' || s.kind === 'img') s.under = on; });
};

$('#btnReset').onclick = () => {
  state.selSet.filter(o => !o.kind).forEach(b => {
    if(b.isNew){ removeBlock(b); return; }
    Object.assign(b, b.def); b.text = b.orig; b.edited = false; delete b.fill; delete b.u;
    if(b.cell && b.cell.ins) b.edited = true;
    b.el.textContent = b.orig; styleBlock(b);
  });
  markDirty(); syncToolbar();
};
$('#btnDel').onclick = () => deleteSelected();
function deleteSelected(){
  const S = state.selSet.slice(); if(!S.length) return;
  clearSel();
  S.forEach(o => {
    if(o.kind){
      const arr = state.data[o.page].shapes, i = arr.indexOf(o); if(i >= 0) arr.splice(i, 1);
      if(o.el) o.el.remove();
    }else if(o.isNew) removeBlock(o);
    else{ o.text = ''; o.edited = true; o.el.textContent = ''; styleBlock(o); }
  });
  markDirty();
}

/* ================= salin, tempel, duplikat objek ================= */
let clip = null;
const screenBox = list => {
  const r = list.map(o => o.el.getBoundingClientRect());
  return {left: Math.min(...r.map(x => x.left)), right: Math.max(...r.map(x => x.right)), top: Math.min(...r.map(x => x.top)), bottom: Math.max(...r.map(x => x.bottom))};
};
function moveScreen(o, dx, dy){
  const [lx, ly] = localDelta(o.page, dx, dy), [px, py] = pdfDelta(o.page, lx, ly);
  o.x += px; o.y += py;
  if(o.kind) styleShape(o); else { o.edited = true; styleBlock(o); }
}
function packSel(){
  const S = state.selSet.filter(o => o.el); if(!S.length) return null;
  const items = S.map(o => JSON.parse(JSON.stringify(pickO(o)))), images = {}, fonts = {};
  items.forEach(o => {
    if(o.imgId) images[o.imgId] = state.images[o.imgId];
    if(!o.kind && o.font[0] === 'c') fonts[o.font] = state.custom[+o.font.slice(1)];
  });
  return {items, images, fonts, doc: cur.id, page: S[0].page, height: screenBox(S).bottom - screenBox(S).top};
}
// salinan ditaruh tepat di bawah aslinya; kalau halamannya beda, di posisi yang sama
function placeCopies(pack, n){
  const D = state.data[n]; if(!D) return [];
  if(ct) commit();
  const groups = {};
  const same = pack.doc === cur.id, made = pack.items.map(src => {
    const o = JSON.parse(JSON.stringify(src));
    o.id = ++uidN; o.page = n; delete o.oy;
    if(o.grp) o.grp = groups[o.grp] || (groups[o.grp] = 'g' + (++uidN));
    if(o.kind){
      if(o.imgId && !same){
        const im = pack.images[o.imgId], id = 'i' + (++uidN);
        state.images[id] = {...im, url: URL.createObjectURL(new Blob([im.bytes], {type: im.mime}))}; o.imgId = id;
      }
      D.shapes.push(o); mountShape(n, o);
    }else{
      if(o.font[0] === 'c' && !same){
        const f = pack.fonts[o.font]; let i = state.custom.findIndex(c => c.name === f.name);
        if(i < 0){ state.custom.push(f); i = state.custom.length - 1; refreshFontSelect(); }
        o.font = 'c' + i;
      }
      Object.assign(o, {isNew:true, edited:true, orig:'', hard:false});
      delete o.o; delete o.parts; delete o.cell; delete o.fill;
      o.def = {font:o.font, bold:o.bold, italic:o.italic, color:o.color, fs:o.fs};
      D.blocks.push(o); mountBlock(n, o);
    }
    return o;
  });
  if(made.some(o => !o.kind)) setTool('edit');   // teks hasil salinan langsung bisa diatur
  if(same && n === pack.page && !pack.cut){   // habis dipotong: balik ke tempat semula
    const box = screenBox(made), page = state.dom[n].div.getBoundingClientRect();
    let dx = 0, dy = pack.height + 8;
    if(box.bottom + dy > page.bottom){ dx = 14; dy = 14; }
    made.forEach(o => moveScreen(o, dx, dy));
  }
  clearSel(); made.forEach(addSel);
  markDirty();
  return made;
}
function duplicateSel(){ const p = packSel(); if(p) placeCopies(p, p.page); }
function copySel(){
  const q = tableOfSel();
  if(q && q.cells > 1){ copyTable(q, false); return true; }
  const p = packSel(); if(!p) return false;
  clip = p;
  const text = p.items.filter(o => !o.kind).map(o => o.text).join('\n');
  if(text && navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
  toast(p.items.length + ' objek disalin. ⌘V buat tempel');
  return true;
}
function cutSel(){
  const S = state.selSet.slice();
  if(!copySel()) return false;
  if(!state.selSet.length) S.forEach(addSel);   // salin rentang tabel melepas pilihan, pilih lagi sebelum dihapus
  clip.cut = true; deleteSelected();
  return true;
}
function pasteClip(){
  const n = clip && (clip.doc === cur.id && state.dom[clip.page] && state.pages.some(p => p.src === clip.page) && visiblePage() === clip.page ? clip.page : visiblePage());
  if(!n) return;
  const made = placeCopies(clip, n);
  if(made.length) clip = packSel();   // tempel berikutnya turun lagi, nggak numpuk
}
// teks halaman yang disalin lewat blok biasa menggantikan salinan objek
document.addEventListener('copy', () => { clip = null; });

/* ---------- ratakan banyak objek ---------- */
function alignSel(how){
  const S = state.selSet.filter(o => o.el); if(S.length < 2) return;
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(ct) commit();
  const box = screenBox(S), R = new Map(S.map(o => [o, o.el.getBoundingClientRect()])), move = new Map();
  if(how === 'dh' || how === 'dv'){
    if(S.length < 3) return;
    const a = how === 'dh' ? 'left' : 'top', len = how === 'dh' ? 'width' : 'height', end = how === 'dh' ? 'right' : 'bottom';
    const list = S.slice().sort((x, y) => (R.get(x)[a] + R.get(x)[len] / 2) - (R.get(y)[a] + R.get(y)[len] / 2));
    const gap = (box[end] - box[a] - list.reduce((t, o) => t + R.get(o)[len], 0)) / (list.length - 1);
    let at = box[a];
    list.forEach(o => { const d = at - R.get(o)[a]; move.set(o, how === 'dh' ? [d, 0] : [0, d]); at += R.get(o)[len] + gap; });
  }else S.forEach(o => {
    const r = R.get(o);
    move.set(o, {left: [box.left - r.left, 0], right: [box.right - r.right, 0], hc: [(box.left + box.right - r.left - r.right) / 2, 0],
      top: [0, box.top - r.top], bottom: [0, box.bottom - r.bottom], vc: [0, (box.top + box.bottom - r.top - r.bottom) / 2]}[how]);
  });
  let moved = false;
  move.forEach(([dx, dy], o) => { if(Math.abs(dx) > .4 || Math.abs(dy) > .4){ moveScreen(o, dx, dy); moved = true; } });
  const b = lastBlock(); if(b) placeHandle(b);
  placeFmt();
  if(moved) markDirty();
}
document.querySelectorAll('[data-align]').forEach(x => x.onclick = () => alignSel(x.dataset.align));
$('#btnDup').onclick = duplicateSel;

/* ================= alat (teks / kotak / sorot / redaksi) ================= */
const toolBtn = {select:'#btnSelect', text:'#btnAdd', rect:'#btnRect', line:'#btnLine', hl:'#btnHl', redact:'#btnRedact', crop:'#btnCrop'};
let baseTool = 'select';   // mode diam: 'select' (blok & copy) atau 'edit' (ubah tulisan)
function setTool(t){
  const before = state.tool;
  if(t === 'select' || t === 'edit') baseTool = t;
  const draw = t && t !== 'select' && t !== 'edit' && before !== t ? t : null;
  state.tool = draw || (baseTool === 'select' ? 'select' : null);
  if(!state.tool || t === 'text') loadMacFonts();   // izin font diminta saat mulai berurusan sama teks
  for(const k in toolBtn) $(toolBtn[k]).classList.toggle('on', state.tool === k);
  $('#btnEdit').classList.toggle('on', !state.tool);
  stage.classList.toggle('adding', !!state.tool && state.tool !== 'select');
  stage.classList.toggle('picking', state.tool === 'select');
  if(draw || t === 'select') clearSel();
  if((before === 'select') !== (state.tool === 'select')) textMode(state.tool === 'select');
}
function textMode(on){
  getSelection().removeAllRanges();
  if(document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
  document.querySelectorAll('.tb').forEach(el => setEditable(el, !on));
  document.querySelectorAll('.textLayer').forEach(el => el.remove());
  if(on) state.pages.forEach(p => addTextLayer(p.src));
}
function setEditable(el, on){
  if(!on){ el.contentEditable = 'false'; return; }
  el.contentEditable = 'plaintext-only';
  if(el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
}
async function addTextLayer(n){
  const d = state.dom[n]; if(!d || !d.layer) return;
  d.pg.querySelectorAll('.textLayer').forEach(el => el.remove());
  const el = document.createElement('div'); el.className = 'textLayer';
  el.style.setProperty('--scale-factor', d.vp.scale);
  d.pg.appendChild(el);
  try{
    const content = await state.pageObjs[n].getTextContent();
    if(!el.isConnected) return;
    await pdfjsLib.renderTextLayer({textContentSource: content, container: el, viewport: d.vp, textDivs: []}).promise;
    if(!el.isConnected) return;
    if(plans[n]){   // teks yang terdorong tabel ikut turun
      const top = el.getBoundingClientRect().top;
      el.querySelectorAll('span').forEach(sp => {
        const r = sp.getBoundingClientRect(), y = d.vp.convertToPdfPoint(0, r.top - top + r.height * .75)[1], sh = tableShift(plans[n], y);
        if(inCut(plans[n], y)) sp.remove();
        else if(sh) sp.style.marginTop = (sh * d.vp.scale) + 'px';
      });
    }
    // teks asli yang sudah diganti, ditutup kotak, atau diredaksi nggak ikut ter-copy
    const D = state.data[n];
    const covers = D.blocks.filter(b => b.edited && b.cv).map(b => b.fl || b.cv)
      .concat(D.shapes.filter(s => (s.kind === 'redact' || s.kind === 'rect' && !s.under) && s.el).map(s => s.el))
      .map(x => x.getBoundingClientRect());
    if(covers.length) el.querySelectorAll('span').forEach(sp => {
      const r = sp.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if(covers.some(c => x >= c.left && x <= c.right && y >= c.top && y <= c.bottom)) sp.remove();
    });
    if(!content.items.some(i => (i.str || '').trim()) && n === visiblePage()) toast('Halaman ini berupa gambar, nggak ada teks yang bisa diblok', 4000);
  }catch(err){ console.warn(err); }
}
$('#btnSelect').onclick = () => setTool('select');
$('#btnEdit').onclick = () => setTool('edit');
// isi lapisan teks ikut berubah kalau kotak / redaksi digeser
let textT = null;
function refreshTextSoon(){ clearTimeout(textT); textT = setTimeout(() => { if(state.pdf && state.tool === 'select') state.pages.forEach(p => addTextLayer(p.src)); }, 350); }
// klik area kosong di luar halaman = selesai mengedit
$('#stage').addEventListener('mousedown', e => {
  if(!e.target.matches('#stage, #pages, .page') || !state.selSet.length) return;
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  clearSel();
});
$('#btnAdd').onclick = () => setTool('text');
$('#btnRect').onclick = () => setTool('rect');
$('#btnHl').onclick = () => setTool('hl');
$('#btnLine').onclick = () => setTool('line');
$('#btnRedact').onclick = () => setTool('redact');
$('#btnCrop').onclick = () => setTool('crop');

function pageDown(ev, n){
  if(ev.button !== 0) return;
  if(state.tool === 'select'){ if(state.selSet.length) clearSel(); return; }
  if(state.tool === 'text'){ placeText(ev, n); return; }
  if(state.tool){ drawStart(ev, n, state.tool); return; }
  if(ev.target.tagName === 'CANVAS' || ev.target.classList.contains('layer')) startMarquee(ev, n);
}

function placeText(ev, n){
  ev.preventDefault();
  const D = state.data[n]; if(!D) return;
  const d = state.dom[n], fs = 14, q = toLocal(n, ev.clientX, ev.clientY);
  const pt = d.vp.convertToPdfPoint(q[0], q[1] + ASC * fs * d.vp.scale);
  const b = {
    id: ++uidN, page: n, text: 'Teks baru', orig: '', x: pt[0], y: pt[1], w: 0, fs, n: 1, lhr: 1.2, align: 'left', o: null,
    font: 'Helvetica', bold: false, italic: false, color: '#000000', bg: '#ffffff',
    edited: true, isNew: true
  };
  b.def = {font:b.font, bold:b.bold, italic:b.italic, color:b.color, fs:b.fs};
  D.blocks.push(b);
  markDirty();
  mountBlock(n, b);
  setTool('edit');
  b.el.focus();
  const rg = document.createRange(); rg.selectNodeContents(b.el);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(rg);
}

/* ================= upload font ================= */
$('#btnFont').onclick = () => $('#fontIn').click();
$('#fontIn').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  const added = [], bad = [];
  for(const file of files){
    try{
      const bytes = new Uint8Array(await file.arrayBuffer()), info = fontkit.create(bytes);
      await new FontFace('EP cek', bytes.slice().buffer).load();
      let v = styleIdx(info.subfamilyName), family = info.familyName, pseudo = false;
      if(v < 0){ v = 0; family = info.fullName; pseudo = true; }
      const rec = {id: family + '|' + v, family, v, pseudo: false, bytes};
      addUpload(rec); added.push(family);
      try{ await libTx('readwrite', st => st.put(rec)); }catch(err){ console.warn(err); }
    }catch(err){ console.warn(err); bad.push(file.name); }
  }
  if(!added.length){ if(bad.length) toast('Font nggak bisa dibaca, coba file .ttf / .otf lain', 4000); return; }
  const key = 'l:' + added[0], chosen = state.selSet.filter(o => !o.kind);
  await fontsChanged();
  try{ await ensureFont(key); }catch(err){ console.warn(err); }
  if(chosen.length){
    clearSel(); chosen.forEach(o => { const b = allBlocks().find(x => x.id === o.id); if(b && b.el) addSel(b); });
    mutate(b => { b.font = key; b.bold = b.bold && hasStyle(key, 'bold'); b.italic = b.italic && hasStyle(key, 'italic'); });
  }
  toast('Font ' + [...new Set(added)].join(', ') + ' tersimpan di browser ini' + (bad.length ? '. Gagal: ' + bad.join(', ') : ''), 4500);
};

let leaving = false;
window.addEventListener('beforeunload', e => { if(!leaving && tabs.some(t => tabVal(t, 'dirty'))){ e.preventDefault(); e.returnValue = ''; } });
addEventListener('resize', placeFmt);
