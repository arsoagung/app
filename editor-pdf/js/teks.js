/* Editor PDF: render halaman, ekstrak teks, kotak teks */

/* ================= render halaman ================= */
function buildPages(){
  state.gen++;
  hideHandle();
  if(state.observer) state.observer.disconnect();
  const host = $('#pages'); host.innerHTML = ''; state.dom = {};
  state.observer = new IntersectionObserver(es => es.forEach(e => {
    if(e.isIntersecting){ state.observer.unobserve(e.target); renderPage(+e.target.dataset.n).catch(err => console.warn(err)); }
  }), {root: stage, rootMargin: '900px 0px'});
  for(const e of state.pages){
    const n = e.src, vp = state.pageObjs[n].getViewport({scale: state.scale}), rot = e.rot || 0, swap = rot % 180 !== 0;
    const W = swap ? vp.height : vp.width, H = swap ? vp.width : vp.height;
    const div = document.createElement('div');
    div.className = 'page'; div.dataset.n = n;
    div.style.width = W + 'px'; div.style.height = H + 'px';
    const pg = document.createElement('div'); pg.className = 'pg';
    Object.assign(pg.style, {width: vp.width + 'px', height: vp.height + 'px',
      left: ((W - vp.width) / 2) + 'px', top: ((H - vp.height) / 2) + 'px', transform: rot ? `rotate(${rot}deg)` : ''});
    pg.addEventListener('mousedown', ev => pageDown(ev, n));
    div.appendChild(pg); host.appendChild(div);
    state.dom[n] = {div, pg, vp, rot};
    state.observer.observe(div);
  }
  $('#zoomLbl').textContent = Math.round(state.scale * 100) + '%';
}

async function renderPage(n){
  const gen = state.gen, d = state.dom[n];
  if(!d) return;
  const page = state.pageObjs[n], vp = d.vp, os = state.os;
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(vp.width * os); canvas.height = Math.floor(vp.height * os);
  canvas.style.width = vp.width + 'px'; canvas.style.height = vp.height + 'px';
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  await page.render({canvasContext:ctx, viewport:vp, transform: os !== 1 ? [os,0,0,os,0,0] : null}).promise;
  if(gen !== state.gen) return;
  d.pg.appendChild(canvas);
  if(!state.data[n]) await readPageData(n, page, vp, ctx, os, gen);
  if(gen !== state.gen) return;
  upgradeBlocks(state.data[n] ? state.data[n].blocks : []);
  await ensureFonts(state.data[n] ? state.data[n].blocks : []);
  if(gen !== state.gen) return;
  const layer = document.createElement('div'); layer.className = 'layer';
  d.pg.appendChild(layer); d.layer = layer;
  mountPage(n);
  if(state.tool === 'select') addTextLayer(n);
}
async function readPageData(n, page, vp, ctx, os, gen){
  const blocks = await extractBlocks(n, page, vp, ctx, os);
  if(gen !== state.gen || state.data[n]) return;
  upgradeBlocks(blocks);
  state.data[n] = {blocks, shapes: state.stash[n] || [], tables: blocks.tables}; delete state.stash[n];
  registerExtracted(n);
}
// baca teks halaman yang belum tampil (dipakai cari dan ganti)
async function ensureData(n){
  if(state.data[n]) return;
  const gen = state.gen, d = state.dom[n], page = state.pageObjs[n], os = state.os;
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(d.vp.width * os); canvas.height = Math.floor(d.vp.height * os);
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  await page.render({canvasContext:ctx, viewport:d.vp, transform: os !== 1 ? [os,0,0,os,0,0] : null}).promise;
  if(gen === state.gen && !state.data[n]) await readPageData(n, page, d.vp, ctx, os, gen);
  canvas.width = canvas.height = 0;
}
function mountPage(n){
  const d = state.dom[n], D = state.data[n];
  D.shapes.forEach(s => mountShape(n, s));
  D.blocks.forEach(b => mountBlock(n, b));
  delete plans[n]; tableRefresh(n); syncImages(n);
  findRepaint();
  mountForm(n).catch(e => console.warn(e));
  mountDots(n).catch(e => console.warn(e));
}
function remountAll(){
  for(const p of state.pages){
    const d = state.dom[p.src]; if(!d || !d.layer) continue;
    d.layer.innerHTML = ''; mountPage(p.src);
    if(state.tool === 'select') addTextLayer(p.src);
  }
}

/* ================= ekstrak teks jadi blok ================= */
async function extractBlocks(n, page, vp, ctx, os){
  const content = await page.getTextContent();
  const finfo = {};
  function info(fn){
    if(finfo[fn]) return finfo[fn];
    let name = '', b = false, i = false;
    try{ const o = page.commonObjs.get(fn); name = o.name || ''; b = !!o.bold; i = !!o.italic; }catch(e){}
    const gen = (content.styles[fn] || {}).fontFamily || '';
    let font = 'Helvetica';
    if(/calibri|carlito/i.test(name)) font = 'Carlito';
    else if(/arial|arimo|liberation ?sans/i.test(name) && !/narrow|black|rounded/i.test(name)) font = 'Arimo';
    else if(/times ?new ?roman|tinos|liberation ?serif/i.test(name)) font = 'Tinos';
    else if(/mono|courier|consol/i.test(name) || gen === 'monospace') font = 'Courier';
    else if((/times|serif|georgia|garamond|minion|cambria|roman|palatino|bookman/i.test(name) && !/sans/i.test(name)) || gen === 'serif') font = 'Times';
    const src = name.replace(/^[A-Z]{6}\+/, ''), real = matchFamily(src);
    return finfo[fn] = {
      font: real ? 'l:' + real : font, sub: font, src,
      bold: b || /bold|black|heavy|semibold|demi/i.test(name),
      italic: i || /italic|oblique/i.test(name)
    };
  }

  // baris rata kanan-kiri juga bisa bercelah lebar, tapi lebarnya kembar di satu baris; celah kolom nggak
  const gaps = {};
  for(const it of content.items){
    const fs = it.transform && Math.hypot(it.transform[0], it.transform[1]);
    if(fs && typeof it.str === 'string' && !it.str.trim() && it.width > fs * 0.9) (gaps[Math.round(it.transform[5])] = gaps[Math.round(it.transform[5])] || []).push(it.width / fs);
  }
  const justified = (y, em) => {
    const g = gaps[Math.round(y)] || [];
    return g.some(u => em <= u * 2 && g.filter(v => Math.abs(v - u) < 0.02).length >= 2);
  };

  const grid = detectGrid(ctx, vp, os), cells = cellBlocks(n, grid, content, info, ctx, vp, os);

  const lines = []; let cur = null;
  for(const it of content.items){
    if(typeof it.str !== 'string') continue;
    if(cells.claimed.has(it)){ cur = null; continue; }
    const t = it.transform, fs = Math.hypot(t[0], t[1]);
    if(!fs || Math.abs(t[1]) > fs * 0.1 || t[0] < 0){ cur = null; continue; } // lewati teks miring/vertikal
    const x = t[4], y = t[5], w = it.width;
    if(!it.str.trim()){
      // spasi selebar ini bukan spasi kata, tapi jarak antar kolom: teks sesudahnya jadi blok sendiri
      const wide = !!cur && w > cur.fs * 0.9, spread = wide && justified(y, w / cur.fs);
      if(wide && !spread){ cur = null; continue; }
      if(cur && Math.abs(y - cur.y) < cur.fs * 0.3 && x - cur.end < cur.fs){ cur.str += it.str; cur.end = Math.max(cur.end, x + w); }
      continue;
    }
    if(cur && Math.abs(y - cur.y) < cur.fs * 0.25 && Math.abs(fs - cur.fs) < cur.fs * 0.2
       && x - cur.end > -cur.fs * 0.3 && x - cur.end < cur.fs * 0.5){
      const gap = x - cur.end;
      if(gap > cur.fs * 0.12 && !/\s$/.test(cur.str) && !/^\s/.test(it.str)) cur.str += ' ';
      cur.str += it.str; cur.end = x + w;
    }else{
      cur = {str: it.str, x, y, fs, end: x + w, fn: it.fontName};
      lines.push(cur);
    }
  }

  // gabung baris yang berurutan, rata kiri, gaya sama, dan jarak seragam jadi satu paragraf
  const ls = lines.map(L => ({...L, str: L.str.replace(/\s+$/, ''), fi: info(L.fn)})).filter(L => L.str.trim());
  const groups = [];
  const LIST = /^(\d+[.)]|[•·▪◦\-–*]|[a-zA-Z][.)])\s/;   // awal butir daftar = bukan lanjutan paragraf
  for(const L of ls){
    const G = groups[groups.length - 1], Pv = G && G.ls[G.ls.length - 1];
    const dy = Pv ? Pv.y - L.y : 0;
    let join = false, indent = false;
    if(state.group && G){
      const sameX = G.ls.length === 1 ? Math.abs(L.x - Pv.x) < Pv.fs * 0.4 : Math.abs(L.x - G.x0) < Pv.fs * 0.4;
      indent = G.ls.length === 1 && !sameX && L.x < Pv.x - Pv.fs * 0.4 && Pv.x - L.x <= Pv.fs * 6;   // baris pertama menjorok
      // kalau kata pertama baris ini sebenarnya muat di baris sebelumnya, ini bukan lanjutan paragraf
      const fw = (L.str.split(' ')[0].length / L.str.length) * (L.end - L.x), margin = Math.max(G.maxEnd, L.end);
      join = (sameX || indent) && !LIST.test(L.str)
        && Pv.fi.font === L.fi.font && Pv.fi.bold === L.fi.bold && Pv.fi.italic === L.fi.italic
        && Math.abs(L.fs - Pv.fs) < Pv.fs * 0.08
        && dy > Pv.fs * 0.9 && dy < Pv.fs * 2.1
        && (G.ls.length < 2 || Math.abs(dy - G.lh) < G.lh * 0.25)
        && Pv.end + Pv.fs * 0.3 + fw > margin - Pv.fs * 1.5;
    }
    if(join){
      if(G.ls.length === 1){ G.lh = dy; if(indent){ G.indent = Pv.x - L.x; G.x0 = L.x; } }
      G.ls.push(L); G.maxEnd = Math.max(G.maxEnd, L.end);
    }else groups.push({ls:[L], lh:0, maxEnd:L.end, x0:L.x, indent:0});
  }

  const blocks = [];
  for(const G of groups){
    const b = makeBlock(n, G.ls.map(l => ({str:l.str, x:l.x, y:l.y, end:l.end, fs:l.fs, fi:l.fi})), G.lh, G.x0, G.indent);
    Object.assign(b, sampleColors(ctx, vp, os, b));
    finishBlock(b);
    blocks.push(b);
  }
  blocks.push(...cells.blocks);
  blocks.tables = grid;
  return blocks;
}

// satu blok teks dari satu atau beberapa baris asli
function makeBlock(n, ls, lhPt, x0, indent){
  const F = ls[0], cnt = ls.length, fs = Math.round(F.fs * 10) / 10;
  const w = Math.max(2, ...ls.map(l => l.end - x0));
  // >=3 baris dengan sisi kanan rata = rata kanan-kiri. Paragraf panjang (justify atau >=4 baris) dialirkan ulang,
  // sisanya baris dipertahankan apa adanya (nanti digabung otomatis kalau lebar kotaknya ditarik)
  const ends = ls.slice(0, -1).map(l => l.end), spread = ends.length ? Math.max(...ends) - Math.min(...ends) : 0;
  const justify = cnt >= 3 && spread < F.fs * 0.6, flow = justify || cnt >= 4;
  const text = ls.map(l => l.str).join(flow ? ' ' : '\n');
  return {
    id: ++uidN, page: n, text, orig: text, parts: ls,
    x: x0, y: F.y, w, fs, indent: indent || 0, bw: flow ? w + F.fs * 0.35 : null, hard: cnt > 1 && !flow,
    n: cnt, lhr: cnt > 1 ? Math.min(3, Math.max(1, lhPt / F.fs)) : 1.2, align: justify ? 'justify' : 'left',
    font: F.fi.font, sub: F.fi.sub, src: F.fi.src, bold: F.fi.bold, italic: F.fi.italic,
    color: '#000000', bg: '#ffffff', edited: false, isNew: false
  };
}
function finishBlock(b){
  b.o = {x:b.x, y:b.y, w:b.w, n:b.n, lh:b.lhr * b.fs, fs:b.fs};   // geometri asli, buat nutup teks lama
  b.def = {font:b.font, bold:b.bold, italic:b.italic, color:b.color, fs:b.fs, x:b.x, y:b.y, lhr:b.lhr, align:b.align, bw:b.bw, hard:b.hard};
}

/* ---------- pecah per baris / gabung jadi paragraf, hanya untuk teks yang dipilih ---------- */
function replaceBlocks(n, old, fresh){
  clearSel();
  const arr = state.data[n].blocks, at = arr.indexOf(old[0]);
  old.forEach(b => { if(b.el) b.el.remove(); if(b.cv) b.cv.remove(); arr.splice(arr.indexOf(b), 1); });
  arr.splice(Math.min(at, arr.length), 0, ...fresh);
  fresh.forEach(b => mountBlock(n, b));
}
function splitLines(){
  const b = lastBlock(); if(!b || !b.parts || b.parts.length < 2) return;
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(b.edited && !confirm('Teks ini sudah diubah. Kalau dipecah per baris, isinya balik ke teks asli. Lanjut?')) return;
  if(ct) commit();
  const fresh = b.parts.map(l => {
    const x = makeBlock(b.page, [l], 0, l.x, 0);
    x.color = b.def.color; x.bg = b.bg; finishBlock(x);
    return x;
  });
  replaceBlocks(b.page, [b], fresh);
  markDirty();
  fresh.forEach(addSel);
  toast('Dipecah jadi ' + fresh.length + ' baris. Klik salah satu buat diedit');
}
function joinLines(){
  const sel = state.selSet.filter(o => !o.kind && o.parts);
  if(sel.length < 2) return;
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(ct) commit();
  sel.sort((a, c) => Math.abs(c.y - a.y) > a.fs * 0.3 ? c.y - a.y : a.x - c.x);
  const parts = sel.flatMap(b => b.parts).sort((a, c) => Math.abs(c.y - a.y) > a.fs * 0.3 ? c.y - a.y : a.x - c.x);
  // potongan yang sebaris disatukan dulu
  const rows = [];
  for(const l of parts){
    const r = rows[rows.length - 1];
    if(r && Math.abs(r.y - l.y) < r.fs * 0.3){ r.str += ' ' + l.str; r.end = Math.max(r.end, l.end); r.x = Math.min(r.x, l.x); }
    else rows.push({...l});
  }
  const x0 = Math.min(...rows.map(l => l.x)), lh = rows.length > 1 ? (rows[0].y - rows[rows.length - 1].y) / (rows.length - 1) : 0;
  const x = makeBlock(sel[0].page, rows, lh, x0, 0), first = sel[0];
  x.parts = parts;
  x.text = x.orig = rows.map(l => l.str).join(' ');
  x.hard = false; x.bw = x.w + x.fs * 0.35;
  x.color = first.def.color; x.bg = first.bg; finishBlock(x);
  if(sel.some(b => b.edited)){   // editan yang sudah ada ikut dibawa
    x.edited = true; x.text = sel.map(b => b.text.replace(/\n+/g, ' ').trim()).join(' ');
    ['font','bold','italic','color','fs'].forEach(k => x[k] = first[k]);
  }
  replaceBlocks(x.page, sel, [x]);
  markDirty(); selectOnly(x);
}
$('#btnSplitLines').onclick = splitLines;
$('#btnJoinLines').onclick = joinLines;

// ambil warna latar & warna teks dari canvas hasil render
function sampleColors(ctx, vp, os, b){
  try{
    const s = vp.scale, p = vp.convertToViewportPoint(b.x, b.y);
    let x0 = Math.floor((p[0] - 1) * os), y0 = Math.floor((p[1] - ASC * b.fs * s) * os);
    let w = Math.ceil((b.w * s + 2) * os), h = Math.ceil(((b.n - 1) * b.lhr * b.fs + BOXH * b.fs) * s * os);
    x0 = Math.max(0, x0); y0 = Math.max(0, y0);
    w = Math.min(w, ctx.canvas.width - x0); h = Math.min(h, ctx.canvas.height - y0);
    if(w < 3 || h < 3) return {};
    const d = ctx.getImageData(x0, y0, w, h).data;
    const counts = new Map();
    const add = (x, y) => {
      const i = (y * w + x) * 4, k = ((d[i] >> 3) << 10) | ((d[i+1] >> 3) << 5) | (d[i+2] >> 3);
      const c = counts.get(k); if(c) c.n++; else counts.set(k, {n:1, r:d[i], g:d[i+1], b:d[i+2]});
    };
    for(let x = 0; x < w; x++){ add(x, 0); add(x, h-1); }
    for(let y = 0; y < h; y++){ add(0, y); add(w-1, y); }
    let bg = null; for(const c of counts.values()) if(!bg || c.n > bg.n) bg = c;
    let far = -1, fd = 0;
    for(let i = 0; i < d.length; i += 4){
      const dr = d[i]-bg.r, dg = d[i+1]-bg.g, db = d[i+2]-bg.b, dist = dr*dr + dg*dg + db*db;
      if(dist > fd){ fd = dist; far = i; }
    }
    return {
      bg: hex(bg.r, bg.g, bg.b),
      color: fd > 4800 ? hex(d[far], d[far+1], d[far+2]) : '#000000'
    };
  }catch(e){ return {}; }
}

/* ================= kotak teks di atas halaman ================= */
function readText(el){ return el.innerText.replace(/\r/g, ''); }

function mountBlock(n, b){
  const d = state.dom[n];
  b.fl = null;
  if(!b.isNew && !(b.cell && b.cell.ins)){
    const cv = document.createElement('div'); cv.className = 'cv'; b.cv = cv; d.layer.appendChild(cv);
  }
  const el = document.createElement('div');
  el.className = 'tb';
  el.contentEditable = 'plaintext-only';
  if(el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.spellcheck = false;
  el.textContent = b.text;
  b.el = el;
  if(state.tool === 'select') setEditable(el, false);
  styleBlock(b);
  d.layer.appendChild(el);
  if(state.selSet.includes(b)) el.classList.add('sel');

  el.addEventListener('mousedown', e => {
    if(state.tool || e.button !== 0) return;     // alat aktif: biarkan sampai ke halaman
    e.stopPropagation();
    if(e.shiftKey && state.selSet.length && !(state.selSet.length === 1 && state.selSet[0] === b && document.activeElement === el)){
      e.preventDefault();
      if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
      toggleSel(b);
    }
  });
  el.addEventListener('focus', () => { if(!(state.selSet.length === 1 && state.selSet[0] === b)) selectOnly(b); });
  el.addEventListener('input', () => {
    b.text = readText(el); markDirty();
    if(!b.edited){ b.edited = true; styleBlock(b); }
    if(lastBlock() === b) placeHandle(b);
    tableRefresh(n);
  });
  el.addEventListener('keydown', e => {
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); el.blur(); return; }
    if(e.key === 'Enter' && !e.metaKey && !e.ctrlKey){ e.preventDefault(); document.execCommand('insertText', false, '\n'); return; }
    if((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey){
      const k = e.key.toLowerCase();
      if(k === 'b'){ e.preventDefault(); toggle('bold'); }
      else if(k === 'i'){ e.preventDefault(); toggle('italic'); }
      else if(k === 'u'){ e.preventDefault(); toggleUnderline(); }
    }
  });
  el.addEventListener('paste', e => {
    e.preventDefault();
    const t = (e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n');
    document.execCommand('insertText', false, t);
  });
  el.addEventListener('blur', () => { if(b.isNew && !b.text.trim()) removeBlock(b); });
  return el;
}

function styleBlock(b){
  const d = state.dom[b.page]; if(!d || !b.el) return;
  const s = d.vp.scale, sh = shiftOf(b), p = d.vp.convertToViewportPoint(b.x, b.y - sh), fs = b.fs * s, el = b.el;
  const LH = b.lhr * fs, moved = !!b.o && (b.x !== b.o.x || b.y !== b.o.y);
  Object.assign(el.style, {
    left: p[0] + 'px', top: (p[1] - (LH - 1.117 * fs) / 2 - ASC * fs) + 'px',
    fontSize: fs + 'px', lineHeight: LH + 'px', minHeight: LH + 'px',
    minWidth: b.bw ? '0' : (b.w * s) + 'px', width: b.bw ? (b.bw * s) + 'px' : '',
    whiteSpace: b.bw ? 'pre-wrap' : 'pre', textIndent: ((b.indent || 0) * s) + 'px',
    fontFamily: cssFamily(b.font), textAlign: b.align || 'left',
    fontWeight: b.bold ? 700 : 400, fontStyle: b.italic ? 'italic' : 'normal',
    textDecorationLine: b.u ? 'underline' : 'none', textDecorationThickness: Math.max(1, fs * ULINE.t) + 'px', textUnderlineOffset: (fs * .1) + 'px', textDecorationSkipInk: 'none'
  });
  el.classList.toggle('ed', !!b.edited);
  el.style.color = b.edited ? b.color : 'transparent';
  el.style.caretColor = b.edited ? b.color : 'var(--accent)';
  el.style.backgroundColor = (b.edited && !b.isNew && !moved && !b.cell) ? b.bg : 'transparent';
  if(b.cv){   // tutup teks asli di posisi lama
    const o = b.o, q = d.vp.convertToViewportPoint(o.x, o.y - sh), ofs = o.fs * s;
    Object.assign(b.cv.style, {
      display: b.edited && !b.fill ? 'block' : 'none', background: b.bg,
      left: (q[0] - 1) + 'px', top: (q[1] - ASC * ofs) + 'px',
      width: (o.w * s + 2) + 'px', height: (((o.n - 1) * o.lh + BOXH * o.fs) * s) + 'px'
    });
  }
  paintCell(b, d);
  if(lastBlock() === b) placeHandle(b);
}
// warna sel tabel: lapisan di bawah semua objek dan teks
function paintCell(b, d){
  if(!b.fill || !b.cell){ if(b.fl){ b.fl.remove(); b.fl = null; } return; }
  if(!b.fl){
    b.fl = document.createElement('div'); b.fl.className = 'cv';
    const t = d.layer.querySelector('.tblcv');
    d.layer.insertBefore(b.fl, t ? t.nextSibling : d.layer.firstChild);
  }
  const r = cellRect(b.page, b, plans[b.page]), q = d.vp.convertToViewportRectangle([r.x, r.y, r.x + r.w, r.y + r.h]);
  Object.assign(b.fl.style, {background: b.fill, left: Math.min(q[0], q[2]) + 'px', top: Math.min(q[1], q[3]) + 'px', width: Math.abs(q[2] - q[0]) + 'px', height: Math.abs(q[3] - q[1]) + 'px'});
}

function removeBlock(b){
  const arr = state.data[b.page].blocks, i = arr.indexOf(b);
  if(i >= 0) arr.splice(i, 1);
  if(b.el) b.el.remove();
  if(b.cv) b.cv.remove();
  if(b.fl) b.fl.remove();
  const j = state.selSet.indexOf(b);
  if(j >= 0){ state.selSet.splice(j, 1); state.sel = state.selSet[state.selSet.length - 1] || null; afterSel(); }
}
