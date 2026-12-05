/* Editor PDF: tabel (deteksi dari garis, edit per sel, baris meninggi) */

/* ---------- deteksi: cari garis panjang di hasil render, yang membentuk kisi penuh ---------- */
function detectGrid(ctx, vp, os){
  const none = {list:[], bands:[]};
  try{
    if(vp.rotation % 360 !== 0) return none;
    const W = ctx.canvas.width, H = ctx.canvas.height, d = ctx.getImageData(0, 0, W, H).data;
    const pt = vp.scale * os, lum = new Uint8Array(W * H);
    for(let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = (d[i] * 3 + d[i+1] * 6 + d[i+2]) / 10;
    const minLen = 12 * pt, maxT = Math.max(3, 3.5 * pt), tol = Math.max(3, 2 * pt);
    // along = arah garis, across = ketebalan
    function scan(nAcross, nAlong, at, edges){
      const done = []; let open = [];
      for(let a = 0; a < nAcross; a++){
        const next = [];
        let s = -1, gap = 0;
        for(let l = 0; l <= nAlong; l++){
          const dark = l < nAlong && lum[at(a, l)] < 170;
          if(dark){ if(s < 0) s = l; gap = 0; continue; }
          if(s < 0) continue;
          if(l < nAlong && ++gap <= 1) continue;
          const e = l - Math.max(gap, 1);
          if(e - s >= minLen){
            const k = open.findIndex(o => Math.abs(o.s - s) <= tol && Math.abs(o.e - e) <= tol);
            if(k >= 0){ const o = open.splice(k, 1)[0]; o.a1 = a; o.s = Math.min(o.s, s); o.e = Math.max(o.e, e); next.push(o); }
            else next.push({a0:a, a1:a, s, e});
          }
          s = -1; gap = 0;
        }
        done.push(...open); open = next;
      }
      done.push(...open);
      // seberapa gelap satu baris/kolom piksel sepanjang potongan itu
      const dim = (a, o) => { if(a < 0 || a >= nAcross) return 0; let n = 0; for(let l = o.s; l <= o.e; l++) if(lum[at(a, l)] < 170) n++; return n / (o.e - o.s + 1); };
      // celah di antara huruf putih pada latar gelap mirip garis tipis: dibuang kalau kiri-kanannya sama-sama gelap
      const out = done.filter(o => o.a1 - o.a0 + 1 <= maxT && !(dim(o.a0 - 2, o) > .55 && dim(o.a1 + 2, o) > .55)).map(o => ({c:(o.a0 + o.a1 + 1) / 2, t:o.a1 - o.a0 + 1, s:o.s, e:o.e + 1}));
      if(edges){
        // baris berwarna gelap (header biru dsb.) menelan garisnya: tepi blok yang berbatasan dengan area terang dihitung garis
        const t = Math.max(1, Math.round(pt * .8));
        for(const o of done){
          if(o.a1 - o.a0 + 1 <= maxT) continue;
          if(dim(o.a0 - 2, o) < .3) out.push({c: o.a0 + t / 2, t, s:o.s, e:o.e + 1, fill:true});
          if(dim(o.a1 + 2, o) < .3) out.push({c: o.a1 + 1 - t / 2, t, s:o.s, e:o.e + 1, fill:true});
        }
      }
      return out;
    }
    const hs = scan(H, W, (y, x) => y * W + x, true), vs = scan(W, H, (x, y) => y * W + x);
    const all = hs.concat(vs), root = all.map((_, i) => i);
    const find = i => root[i] === i ? i : (root[i] = find(root[i]));
    hs.forEach((h, i) => vs.forEach((v, j) => {
      if(v.c >= h.s - tol && v.c <= h.e + tol && h.c >= v.s - tol && h.c <= v.e + tol) root[find(i)] = find(hs.length + j);
    }));
    const comp = {};
    all.forEach((l, i) => { const k = find(i), c = comp[k] || (comp[k] = {h:[], v:[]}); (i < hs.length ? c.h : c.v).push(l); });
    const merge = L => L.sort((a, b) => a.c - b.c).reduce((r, l) => {
      const p = r[r.length - 1];
      if(p && l.c - p.c <= tol){
        if(p.fill && !l.fill){ p.c = l.c; p.t = l.t; p.fill = false; } else if(!l.fill || p.fill) p.t = Math.max(p.t, l.t);
        p.s = Math.min(p.s, l.s); p.e = Math.max(p.e, l.e);
      }
      else r.push({...l});
      return r;
    }, []);
    const list = [];
    for(const c of Object.values(comp)){
      const h = merge(c.h), v = merge(c.v);
      if(h.length < 2 || v.length < 2 || h.length + v.length < 5) continue;
      const x0 = v[0].c, x1 = v[v.length-1].c, y0 = h[0].c, y1 = h[h.length-1].c;
      // sel gabungan belum didukung: semua garis harus tembus dari ujung ke ujung
      if(!h.every(l => l.s <= x0 + tol && l.e >= x1 - tol) || !v.every(l => l.s <= y0 + tol && l.e >= y1 - tol)) continue;
      // baris piksel "bersih" tiap baris tabel (cuma garis tegak, tanpa huruf): dipakai buat memanjangkan sel
      const clean = h.slice(1).map((l, r) => {
        const lo = Math.ceil(h[r].c + h[r].t / 2) + 1, hi = Math.floor(l.c - l.t / 2) - 2;
        for(let y = hi; y >= lo; y--){
          let ok = true;
          for(let x = Math.ceil(x0); x < x1 && ok; x++) if(lum[y * W + x] < 170 && !v.some(q => Math.abs(x + .5 - q.c) <= q.t / 2 + 1)) ok = false;
          if(ok) return y;
        }
        return hi;
      });
      list.push({
        xs: v.map(l => vp.convertToPdfPoint(l.c / os, 0)[0]),
        ys: h.map(l => vp.convertToPdfPoint(0, l.c / os)[1]),
        clean: clean.map(y => vp.convertToPdfPoint(0, (y + .5) / os)[1]),
        lw: Math.max(.4, v[0].t / pt)
      });
    }
    if(!list.length) return none;
    list.sort((a, b) => b.ys[0] - a.ys[0]);
    // pita kosong selebar halaman: tempat menampung isi yang terdorong ke bawah
    const bands = []; let from = -1;
    for(let y = 0; y <= H; y++){
      let blank = y < H;
      if(blank) for(let x = 0; x < W; x++) if(lum[y * W + x] < 245){ blank = false; break; }
      if(blank){ if(from < 0) from = y; continue; }
      if(from >= 0 && y - from >= 4 * pt) bands.push([vp.convertToPdfPoint(0, from / os)[1], vp.convertToPdfPoint(0, y / os)[1]]);
      from = -1;
    }
    return {list, bands};
  }catch(e){ console.warn(e); return none; }
}

/* ---------- isi sel jadi satu kotak teks ---------- */
function cellBlocks(n, grid, content, info, ctx, vp, os){
  const claimed = new Set(), blocks = [];
  grid.list.forEach((T, ti) => {
    const made = [], empty = [];
    for(let r = 0; r < T.ys.length - 1; r++) for(let c = 0; c < T.xs.length - 1; c++){
      const left = T.xs[c], right = T.xs[c+1], top = T.ys[r], bot = T.ys[r+1];
      const inside = content.items.filter(it => {
        if(typeof it.str !== 'string' || claimed.has(it)) return false;
        const t = it.transform;
        return t[4] >= left - 1 && t[4] < right && t[5] > bot && t[5] < top && (!it.str.trim() || t[4] + it.width <= right + 2);
      });
      const words = inside.filter(it => it.str.trim() && Math.abs(it.transform[1]) < 1e-3 + Math.abs(it.transform[0]) * .1 && it.transform[0] > 0)
        .sort((a, b) => Math.abs(a.transform[5] - b.transform[5]) > 2 ? b.transform[5] - a.transform[5] : a.transform[4] - b.transform[4]);
      const cell = {t:ti, r, c, left, right, bot, pad:3};
      if(!words.length){ if(!inside.some(i => i.str.trim())){ inside.forEach(i => claimed.add(i)); empty.push({cell, top}); } continue; }
      const rows = [];
      for(const it of words){
        const x = it.transform[4], y = it.transform[5], fs = Math.hypot(it.transform[0], it.transform[1]), fi = info(it.fontName);
        let L = rows[rows.length - 1];
        if(L && Math.abs(L.y - y) < L.fs * .35){
          const gap = x - L.end;
          if(gap > L.fs * .12) L.str += ' ';
          if(gap > L.fs * .6) L.wide = true;
          L.str += it.str; L.end = Math.max(L.end, x + it.width);
        }else rows.push({str: it.str, x, y, fs, end: x + it.width, fi, wide:false});
      }
      rows.forEach(l => l.str = l.str.replace(/\s+/g, ' ').trim());
      const F = rows[0];
      // gaya campur dalam satu sel: biarkan jadi teks biasa supaya gayanya nggak hilang
      if(!rows.every(l => l.fi.font === F.fi.font && l.fi.bold === F.fi.bold && l.fi.italic === F.fi.italic && Math.abs(l.fs - F.fs) < F.fs * .08)) continue;
      inside.forEach(i => claimed.add(i));
      const x0 = Math.min(...rows.map(l => l.x)), maxEnd = Math.max(...rows.map(l => l.end)), pad = Math.min(8, Math.max(2, x0 - left));
      const mid = (left + right) / 2;
      const centered = x0 - left > 4 && rows.every(l => Math.abs((l.x + l.end) / 2 - mid) < 2.5);
      const head = rows.slice(0, -1);
      const justify = !centered && head.length > 0 && head.every(l => maxEnd - l.end < 1.5) && (rows.length > 2 || head.some(l => l.wide));
      const limit = Math.max(maxEnd, right - pad);
      let text = rows[0].str;
      for(let i = 1; i < rows.length; i++){
        const p = rows[i-1], l = rows[i], first = (l.str.split(' ')[0].length / l.str.length) * (l.end - l.x);
        text += (justify || (!centered && p.end + p.fs * .3 + first > limit) ? ' ' : '\n') + l.str;
      }
      const lh = rows.length > 1 ? (rows[0].y - rows[rows.length-1].y) / (rows.length - 1) : 0;
      const b = makeBlock(n, rows, lh, x0, 0);
      b.text = b.orig = text; b.hard = false;
      b.align = centered ? 'center' : justify ? 'justify' : 'left';
      if(centered){ b.x = left + 2; b.w = b.bw = right - left - 4; }
      else{ b.w = maxEnd - x0; b.bw = Math.max(right - pad - x0, b.w + b.fs * .2); }
      cell.pad = Math.min(6, Math.max(1.5, rows[rows.length-1].y - b.fs * .25 - bot));
      b.cell = cell;
      Object.assign(b, sampleColors(ctx, vp, os, b));
      finishBlock(b); made.push(b);
    }
    // sel kosong ikut bisa diisi, gayanya mengikuti sel lain di tabel itu
    const filled = made.slice();
    if(filled.length) empty.forEach(({cell, top}) => {
      // posisi mendatar ikut sel lain sekolom, posisi tegak ikut sel lain sebaris
      const col = filled.filter(b => b.cell.c === cell.c).pop(), row = filled.find(b => b.cell.r === cell.r);
      const ref = col || row || filled[filled.length - 1], fs = ref.fs;
      const x = col ? col.x : cell.left + 5, y = row ? row.y : top - fs * 1.15;
      const end = col ? col.x + col.bw : cell.right - 5;
      if(end - x < 8 || y - fs * .25 < cell.bot - 1) return;
      const b = makeBlock(n, [{str:'', x, y, end, fs, fi:{font: ref.font, sub: ref.sub, src: ref.src, bold:false, italic:false}}], 0, x, 0);
      b.bw = b.w; b.cell = cell; b.parts = null; if(col) b.align = col.align;
      Object.assign(b, sampleColors(ctx, vp, os, b)); b.color = ref.color;
      finishBlock(b); made.push(b);
    });
    blocks.push(...made);
  });
  return {claimed, blocks};
}

/* ---------- tata letak: baris meninggi, isi di bawahnya turun (masih di halaman yang sama) ---------- */
const plans = {};
const inCell = b => !!(b.cell && b.o && b.y === b.o.y && b.x === b.o.x);
const rowH = (T, r) => T.ys[r] - T.ys[r+1];
// bagian halaman yang dibuang waktu satu baris dihapus: dari bawah garis atasnya sampai bawah garis bawahnya
function delBox(T, r){ const top = T.ys[r] - T.lw / 2 - .6; return {top, bot: top - rowH(T, r)}; }
const planDraws = p => !!p && !!(p.segs.length || p.ext.length || p.cuts.length);
const inCut = (p, y) => !!p && p.cuts.some(c => y <= c.top && y > c.bot);
function tablePlan(n, linesOf){
  const D = state.data[n], G = D && D.tables;
  if(!G || !G.list.length) return null;
  const tr = D.tr || {};
  const gone = (t, r) => !!tr[t] && tr[t].del.includes(r);
  const short = b => b.cell.bot + b.cell.pad - (b.y - (linesOf(b) - 1) * b.lhr * b.fs - b.fs * .25);   // kurang tinggi berapa
  const rows = {};
  for(const b of D.blocks){
    if(!b.edited || !inCell(b) || b.cell.ins || gone(b.cell.t, b.cell.r)) continue;
    const need = short(b);
    if(need <= .8) continue;
    const k = b.cell.t + ':' + b.cell.r, T = G.list[b.cell.t];
    const R = rows[k] || (rows[k] = {t: b.cell.t, r: b.cell.r, y: T.ys[b.cell.r + 1], lw: T.lw, add:0, ids:[]});
    R.add = Math.max(R.add, need); R.ids.push({id: b.id, need});
  }
  const events = Object.values(rows).map(c => ({y: c.y + c.lw / 2 + .6, cut:c}));
  const dels = [];
  for(const t in tr){
    const T = G.list[t]; if(!T) continue;
    tr[t].del.forEach(r => { const box = {t: +t, r, ...delBox(T, r)}; dels.push(box); events.push({y: box.top, del: box}); });
    // baris sisipan, tinggi dasarnya j.h, meninggi lagi kalau isinya panjang
    tr[t].ins.forEach(j => {
      const mine = D.blocks.filter(b => b.cell && b.cell.ins === j.id && inCell(b)).map(b => ({id: b.id, need: short(b)})).filter(x => x.need > .8);
      const add = j.h + Math.max(0, ...mine.map(x => x.need));
      const cut = {t: +t, r: j.after, tpl: j.tpl, ins: j.id, h: j.h, lw: T.lw, add, ids: mine.map(x => ({id: x.id, need: x.need + j.h}))};
      events.push({y: gone(+t, j.after) ? delBox(T, j.after).bot : T.ys[j.after + 1] + T.lw / 2 + .6, cut});
    });
  }
  if(!events.length) return null;
  // ruang kosong yang jatuh di dalam baris terhapus nggak bisa dipakai menampung
  const bands = [];
  for(let [top, bot] of G.bands){
    for(const d of dels) if(top > d.bot && top < d.top) top = d.bot - .01;
    if(top - bot > 2) bands.push([top, bot]);
  }
  events.push(...bands.map(([top, bot]) => ({y: top, h: top - bot})));
  events.sort((a, b) => b.y - a.y);
  const segs = [], ext = [], cuts = [], over = new Set(), full = new Set();
  let off = 0, open = null;
  const moved = () => Math.abs(off) > .01;
  const close = y => { if(open && open - y > .05 && moved()) segs.push({top: open, bot: y, dy: off}); open = null; };
  const widest = e => !bands.some(b => b[0] < e.y - .1 && b[0] - b[1] > e.h);
  for(const e of events){
    if(e.del){
      close(e.del.top); cuts.push({...e.del, before: off}); off -= e.del.top - e.del.bot; open = e.del.bot;
    }else if(e.cut){
      const room = Math.max(0, ...bands.filter(b => b[0] < e.y).map(b => b[0] - b[1] - 2)) - off;
      const add = Math.min(e.cut.add, Math.max(0, room));
      if(add < e.cut.add - .1) e.cut.ids.filter(i => i.need > add + .1).forEach(i => over.add(i.id));
      if(e.cut.ins && add < e.cut.h - .1) full.add(e.cut.ins);
      if(add <= 0) continue;
      close(e.y); ext.push({...e.cut, edge: e.y, before: off, add}); off += add; open = e.y;
    }else if(moved() && (off < 0 || e.h - 2 >= off) && widest(e)){ close(e.y); off = 0; }   // yang menampung: ruang kosong terlega, biar jarak antar paragraf utuh
  }
  if(moved()) close(0);
  return {segs, ext, cuts, over, full};
}
// geseran satu kotak teks; baris sisipan ikut posisi sisipannya
function blockShift(plan, b){
  if(b.isNew || !b.o || !plan) return 0;
  if(b.cell && b.cell.ins){ const e = plan.ext.find(e => e.ins === b.cell.ins); return e ? e.before : 0; }
  return tableShift(plan, b.o.y);
}
// urutan baris yang tampil: baris asli yang masih ada, diselingi baris sisipan
function rowList(n, t){
  const D = state.data[n], T = D.tables.list[t], x = (D.tr && D.tr[t]) || {ins:[], del:[]}, out = [];
  for(let r = 0; r < T.ys.length - 1; r++){
    if(!x.del.includes(r)) out.push({r});
    x.ins.filter(j => j.after === r).forEach(j => out.push({ins: j.id, after: r, tpl: j.tpl}));
  }
  return out;
}
const origTop = (T, row) => row.ins ? T.ys[row.after + 1] : T.ys[row.r];
// batas atas dan bawah satu baris sesudah semua pergeseran
function rowSpan(n, t, row, plan){
  const T = state.data[n].tables.list[t];
  if(row.ins){
    const e = plan && plan.ext.find(e => e.ins === row.ins), top = origTop(T, row) - (e ? e.before : 0);
    return {top, bot: top - (e ? e.add : 0)};
  }
  const r = row.r, ext = plan ? plan.ext.filter(e => e.t === t) : [], sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
  const drop = tableShift(plan, T.ys[0] - .1) + sum(ext.filter(e => e.r < r), e => e.add) - sum(plan ? plan.cuts.filter(c => c.t === t && c.r < r) : [], c => c.top - c.bot);
  const top = T.ys[r] - drop;
  return {top, bot: top - rowH(T, r) - sum(ext.filter(e => !e.ins && e.r === r), e => e.add)};
}
function tableShift(plan, y){
  if(!plan) return 0;
  const s = plan.segs.find(s => y <= s.top && y > s.bot);
  return s ? s.dy : 0;
}
const shiftOf = b => blockShift(plans[b.page], b);
// potongan setipis rambut dari baris yang meninggi, ditarik ke bawah buat mengisi tambahannya (garis & warna ikut persis)
function stretch(n, e){
  const T = state.data[n].tables.list[e.t];
  const r = e.ins ? e.tpl : e.r;
  return {x0: T.xs[0] - T.lw - .5, x1: T.xs[T.xs.length - 1] + T.lw + .5, y: T.clean[r], line: T.ys[r+1], half: T.lw / 2 + .25};
}

// gambar bawaan yang sudah jadi objek tetap ikut turun bareng isi halaman di sekitarnya
const shapeShift = (s, plan) => s.oy === undefined ? 0 : tableShift(plan, s.oy);
// posisi di layar (sudah turun) balik ke posisi di halaman asli
function unshift(plan, y){
  const g = plan && plan.segs.find(g => y <= g.top - g.dy && y > g.bot - g.dy);
  return g ? y + g.dy : y;
}
// kotak isi satu sel (di dalam garisnya), sudah ikut baris yang meninggi
function cellRect(n, b, plan){
  const T = state.data[n].tables.list[b.cell.t], c = b.cell.c, i = Math.max(.4, T.lw / 2);
  const span = rowSpan(n, b.cell.t, b.cell.ins ? {ins: b.cell.ins, after: b.cell.r} : {r: b.cell.r}, plan);
  return {x: T.xs[c] + i, y: span.bot + i, w: T.xs[c+1] - T.xs[c] - 2 * i, h: span.top - span.bot - 2 * i};
}

function tableRefresh(n){
  const d = state.dom[n], D = state.data[n];
  if(!d || !d.layer || !D || !D.tables || !D.tables.list.length) return;
  const s = d.vp.scale, before = plans[n], wasOver = before ? before.over.size : 0;
  const plan = plans[n] = tablePlan(n, b => b.el ? Math.max(1, Math.round(b.el.offsetHeight / (b.lhr * b.fs * s))) : 1);
  D.blocks.forEach(b => { if(b.el){ if(before || plan) styleBlock(b); b.el.classList.toggle('over', !!(plan && plan.over.has(b.id))); } });
  if(before || plan) D.shapes.forEach(styleShape);
  let cv = d.layer.querySelector('.tblcv');
  const sig = JSON.stringify(plan && [plan.segs, plan.ext, plan.cuts]);
  if(cv && cv.dataset.sig === sig) return;
  if(cv) cv.remove();
  if(cv || plan) imageSpots(n).catch(e => console.warn(e));
  if(plan && plan.over.size > wasOver) toast('Halaman ini sudah penuh, teks di sel merah nggak muat', 4000);
  if(planDraws(plan)) drawTables(n, plan, sig);
  if(state.tool === 'select' && (before || plan)) refreshTextSoon();
}
function drawTables(n, plan, sig){
  const d = state.dom[n], base = d.pg.querySelector('canvas'); if(!base) return;
  const os = state.os, s = d.vp.scale, k = s * os;
  const cv = document.createElement('canvas'); cv.className = 'tblcv'; cv.dataset.sig = sig;
  cv.width = base.width; cv.height = base.height; cv.style.width = base.style.width; cv.style.height = base.style.height;
  const c = cv.getContext('2d');
  const X = x => d.vp.convertToViewportPoint(x, 0)[0] * os, Y = y => Math.round(d.vp.convertToViewportPoint(0, y)[1] * os);
  const white = (top, bot, x = 0, w = base.width) => { const a = Y(top); c.fillStyle = '#fff'; c.fillRect(x, a, w, Math.min(base.height, Y(bot)) - a); };
  for(const g of plan.segs) white(Math.max(g.top, g.top - g.dy), Math.min(g.bot, g.bot - g.dy));
  plan.cuts.forEach(x => white(x.top, x.bot));
  for(const g of plan.segs){
    const a = Y(g.top), h = Math.min(base.height, Y(g.bot)) - a;
    if(h > 0) c.drawImage(base, 0, a, base.width, h, 0, a + Math.round(g.dy * k), base.width, h);
  }
  for(const e of plan.ext){
    const q = stretch(n, e), a = Y(e.edge - e.before) - 1, h = Math.round(e.add * k) + 2, x = Math.max(0, Math.floor(X(q.x0))), w = Math.ceil(X(q.x1)) - x;
    if(e.ins) white(e.edge - e.before, e.edge - e.before - e.add, x, w);
    c.drawImage(base, x, Math.floor(d.vp.convertToViewportPoint(0, q.y)[1] * os), w, 1, x, a, w, h);
    if(!e.ins) continue;
    // garis atas dan bawah baris sisipan, disalin dari garis aslinya supaya warna dan tebalnya sama
    const T = state.data[n].tables.list[e.t], top = T.ys[e.r + 1] - e.before, sy = Y(q.line + q.half), sh = Math.max(1, Y(q.line - q.half) - sy);
    for(const at of [top, top - e.add]) c.drawImage(base, x, sy, w, sh, x, Y(at + q.half), w, sh);
  }
  d.layer.insertBefore(cv, d.layer.firstChild);
}
function refreshTables(){ if(state.pdf) state.pages.forEach(p => tableRefresh(p.src)); }

// export: pindahkan potongan halaman asli (tetap vektor) sebelum objek dan teks baru digambar di atasnya
async function exportTables(doc, source, page, n, plan){
  if(!planDraws(plan)) return;
  const {rgb} = PDFLib, box = page.getMediaBox(), orig = source.getPage(n - 1);
  const piece = (left, right, bottom, top) => doc.embedPage(orig, {left, right, bottom, top});
  const white = (top, bot, x = box.x, w = box.width) => { bot = Math.max(box.y, bot); if(top > bot) page.drawRectangle({x, y: bot, width: w, height: top - bot, color: rgb(1, 1, 1)}); };
  const parts = [];
  for(const g of plan.segs) parts.push([g, await piece(box.x, box.x + box.width, g.bot, g.top)]);
  for(const g of plan.segs) white(Math.max(g.top, g.top - g.dy), Math.min(g.bot, g.bot - g.dy));
  plan.cuts.forEach(x => white(x.top, x.bot));
  for(const [g, emb] of parts) page.drawPage(emb, {x: box.x, y: g.bot - g.dy, width: box.width, height: g.top - g.bot});
  for(const e of plan.ext){
    const q = stretch(n, e), y = e.edge - e.before - e.add;
    if(e.ins) white(e.edge - e.before, y, q.x0, q.x1 - q.x0);
    page.drawPage(await piece(q.x0, q.x1, q.y - .1, q.y + .1), {x: q.x0, y: y - .3, width: q.x1 - q.x0, height: e.add + .6});
    if(!e.ins) continue;
    const top = state.data[n].tables.list[e.t].ys[e.r + 1] - e.before, line = await piece(q.x0, q.x1, q.line - q.half, q.line + q.half);
    for(const at of [top, top - e.add]) page.drawPage(line, {x: q.x0, y: at - q.half, width: q.x1 - q.x0, height: 2 * q.half});
  }
}

/* ---------- salin tabel: ke Sheets / Excel, dan ke halaman lain di editor ---------- */
// letak sebuah teks di kisi tabel (dipakai juga buat teks yang nggak jadi blok sel, misalnya gaya campur)
function cellAt(T, b){
  const at = b.o && !b.isNew ? b.o : b, x = at.x + 1, y = at.y + b.fs * .2;
  const c = T.xs.findIndex((v, i) => i < T.xs.length - 1 && x >= v - 1 && x < T.xs[i+1]);
  const r = T.ys.findIndex((v, i) => i < T.ys.length - 1 && y <= v + 1 && y > T.ys[i+1]);
  return r < 0 || c < 0 ? null : {r, c};
}
function cellsOf(n, t){
  const D = state.data[n], T = D.tables.list[t], rows = rowList(n, t);
  const grid = rows.map(() => T.xs.slice(1).map(() => []));
  for(const b of D.blocks){
    const p = b.cell ? (b.cell.t === t ? b.cell : null) : cellAt(T, b);
    const i = p ? rowIndex(rows, p) : -1;
    if(i >= 0) grid[i][p.c].push(b);
  }
  grid.forEach(row => row.forEach(l => l.sort((a, b) => Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x)));
  return grid;
}
const rowIndex = (rows, p) => rows.findIndex(x => p.ins ? x.ins === p.ins : x.r === p.r);
// tabel yang kena seleksi, plus rentang selnya (nomor baris = urutan yang tampil)
function tableOfSel(){
  const S = state.selSet.filter(o => !o.kind); if(!S.length) return null;
  const n = S[0].page, D = state.data[n], first = S.find(b => b.cell);
  if(!first || !D.tables) return null;
  const t = first.cell.t, T = D.tables.list[t], pos = S.map(b => b.cell ? (b.cell.t === t ? b.cell : null) : cellAt(T, b));
  if(pos.some(p => !p)) return null;
  const rows = rowList(n, t), rs = pos.map(p => rowIndex(rows, p)), cs = pos.map(p => p.c);
  if(rs.some(r => r < 0)) return null;
  return {n, t, cells: new Set(rs.map((r, i) => r + ':' + cs[i])).size, r0: Math.min(...rs), r1: Math.max(...rs), c0: Math.min(...cs), c1: Math.max(...cs)};
}
const wholeTable = q => { const T = state.data[q.n].tables.list[q.t]; return {...q, r0:0, c0:0, r1: rowList(q.n, q.t).length - 1, c1: T.xs.length - 2}; };

// salinan untuk di dalam editor: garis + isian jadi objek, teks jadi kotak teks baru
function tablePack(q){
  const {n, t} = q, D = state.data[n], T = D.tables.list[t], grid = cellsOf(n, t), plan = plans[n];
  const rows = rowList(n, t), spans = rows.map(r => rowSpan(n, t, r, plan));
  const rowDrop = i => origTop(T, rows[i]) - spans[i].top;
  const Y = i => i < spans.length ? spans[i].top : spans[spans.length - 1].bot, X = i => T.xs[i], lw = Math.round(Math.min(1.5, Math.max(.5, T.lw * .7)) * 10) / 10, grp = 'g' + (++uidN);
  const items = [], images = {}, fonts = {};
  const shape = (kind, x, y, w, h, color) => items.push({kind, x, y, w, h, color, op:1, grp});
  for(let r = q.r0; r <= q.r1; r++) for(let c = q.c0; c <= q.c1; c++){
    const b = grid[r][c][0];
    const bg = b && (b.fill || b.bg);
    if(bg){ const k = hexRgb(bg); if(k.r + k.g + k.b < 2.9) shape('rect', X(c), Y(r+1), X(c+1) - X(c), Y(r) - Y(r+1), bg); }
  }
  for(let i = q.r0; i <= q.r1 + 1; i++) shape('line', X(q.c0) - lw / 2, Y(i) - lw / 2, X(q.c1+1) - X(q.c0) + lw, lw, '#000000');
  for(let i = q.c0; i <= q.c1 + 1; i++) shape('line', X(i) - lw / 2, Y(q.r1+1) - lw / 2, lw, Y(q.r0) - Y(q.r1+1) + lw, '#000000');
  for(let r = q.r0; r <= q.r1; r++) for(let c = q.c0; c <= q.c1; c++) for(const b of grid[r][c]){
    if(!b.text.trim()) continue;
    const o = JSON.parse(JSON.stringify(pickO(b)));
    o.y = b.y - rowDrop(r); o.grp = grp; delete o.fill;
    if(o.font[0] === 'c') fonts[o.font] = state.custom[+o.font.slice(1)];
    items.push(o);
  }
  const d = state.dom[n];
  return {items, images, fonts, doc: cur.id, page: n, height: (Y(q.r0) - Y(q.r1+1)) * d.vp.scale, table: true};
}

function rowsText(n, q){
  const grid = cellsOf(n, q.t), out = [];
  for(let r = q.r0; r <= q.r1; r++) out.push(grid[r].slice(q.c0, q.c1 + 1).map(l => l.map(b => b.text.replace(/\n+$/, '')).filter(Boolean).join('\n')));
  return out;
}
// data halaman yang belum pernah digambar disiapkan dulu
async function pageData(n){
  if(!state.data[n] && state.dom[n]){ state.observer.unobserve(state.dom[n].div); await renderPage(n); }
  return state.data[n];
}
const sameCols = (a, b) => a.xs.length === b.xs.length && a.xs.every((x, i) => Math.abs(x - a.xs[0] - (b.xs[i] - b.xs[0])) < 4);
// seluruh tabel, termasuk sambungannya di halaman sebelum / sesudahnya (header kembar dibuang)
async function fullTable(q){
  const order = state.pages.map(p => p.src), at = order.indexOf(q.n), T = state.data[q.n].tables.list[q.t];
  const parts = [{n: q.n, t: q.t}];
  for(const dir of [-1, 1]){
    let i = at, t = q.t, n = q.n;
    while(true){
      const list = state.data[n].tables.list;
      if(dir < 0 ? t !== 0 : t !== list.length - 1) break;   // cuma tabel paling atas / bawah halaman yang bisa nyambung
      const m = order[i += dir]; if(m === undefined) break;
      const D = await pageData(m); if(!D || !D.tables || !D.tables.list.length) break;
      const u = dir < 0 ? D.tables.list.length - 1 : 0;
      if(!sameCols(T, D.tables.list[u])) break;
      n = m; t = u; parts[dir < 0 ? 'unshift' : 'push']({n, t});
    }
  }
  let rows = [], head = null;
  for(const p of parts){
    let r = rowsText(p.n, wholeTable(p));
    const key = JSON.stringify(r[0].map(s => s.replace(/\s+/g, ' ')));
    if(head === null) head = key; else if(key === head) r = r.slice(1);
    rows = rows.concat(r);
  }
  return {rows, from: order.indexOf(parts[0].n) + 1, to: order.indexOf(parts[parts.length-1].n) + 1};
}
const toTsv = rows => rows.map(r => r.map(s => /[\t\n"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s).join('\t')).join('\n');
function toHtml(rows){
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<table border="1" style="border-collapse:collapse">' + rows.map(r => '<tr>' + r.map(s =>
    '<td style="vertical-align:top;mso-number-format:\'\\@\'">' + esc(s).replace(/\n/g, '<br style="mso-data-placement:same-cell">') + '</td>').join('') + '</tr>').join('') + '</table>';
}
// whole = tombol "Salin tabel" (ikut sambungan antar halaman), selain itu cuma rentang sel yang diblok
async function copyTable(q, whole){
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(ct) commit();
  if(whole) q = wholeTable(q);
  clip = tablePack(q);
  const data = whole ? fullTable(q) : Promise.resolve({rows: rowsText(q.n, q)});
  clearSel();
  try{
    const blob = (type, fn) => data.then(d => new Blob([fn(d.rows)], {type}));
    await navigator.clipboard.write([new ClipboardItem({'text/plain': blob('text/plain', toTsv), 'text/html': blob('text/html', toHtml)})]);
    const d = await data;
    toast('Disalin ' + d.rows.length + ' baris' + (d.to > d.from ? ' (halaman ' + d.from + '–' + d.to + ')' : '') + '. ⌘V di Sheets / Excel, atau di halaman lain di sini', 5000);
  }catch(err){ console.warn(err); toast('Tabel siap ditempel di editor (⌘V), tapi clipboard komputer ditolak browser', 5000); }
}

/* ---------- tambah dan hapus baris ---------- */
function rowEdit(kind){
  const q = tableOfSel(); if(!q) return;
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(ct) commit();
  if(kind === 'del') deleteRows(q); else insertRow(q, kind === 'above');
}
function deleteRows(q){
  const {n, t} = q, D = state.data[n], rows = rowList(n, t), pick = rows.slice(q.r0, q.r1 + 1);
  if(pick.length >= rows.length){ toast('Minimal harus tersisa satu baris'); return; }
  const grid = cellsOf(n, t), doomed = grid.slice(q.r0, q.r1 + 1).flat(2);
  const tr = D.tr || (D.tr = {}), x = tr[t] || (tr[t] = {ins:[], del:[]});
  clearSel();
  doomed.forEach(removeBlock);
  pick.forEach(row => { if(row.ins) x.ins = x.ins.filter(j => j.id !== row.ins); else x.del.push(row.r); });
  tableRefresh(n); markDirty(); commit();
  toast(pick.length + ' baris dihapus. ⌘Z buat membatalkan');
}
function insertRow(q, above){
  const {n, t} = q, D = state.data[n], T = D.tables.list[t], rows = rowList(n, t), at = above ? q.r0 : q.r1, row = rows[at];
  if(above && !row.ins && row.r === 0){ toast('Belum bisa nambah baris di atas baris paling atas'); return; }
  const count = T.ys.length - 1, body = [...Array(count).keys()].filter(r => count === 1 || r > 0);
  const cells = D.blocks.filter(b => b.cell && b.cell.t === t && b.o);
  if(!cells.length){ toast('Tabel ini nggak punya isi buat dicontoh'); return; }
  // contoh gaya: baris yang dipilih, atau baris isi pertama kalau yang dipilih baris judul
  let tpl = row.ins ? row.tpl : body.includes(row.r) ? row.r : body[0];
  const anchor = row.ins ? row.after : above ? row.r - 1 : row.r;
  const refs = [...Array(T.xs.length - 1).keys()].map(c => {
    const same = cells.filter(b => b.cell.c === c);
    return same.find(b => !b.cell.ins && b.cell.r === tpl) || same.find(b => body.includes(b.cell.r)) || same[0] || null;
  });
  const fallback = refs.find(Boolean) || cells[cells.length - 1];
  const fs = fallback.o.fs, h = Math.max(Math.min(...body.map(r => rowH(T, r))), fs * 1.2 + 4);
  const base = h / 2 + fs * .35;   // jarak garis atas ke baris huruf pertama: pas di tengah untuk isi satu baris
  const pad = Math.max(1, Math.min(base - fs * .8, h - base - fs * .25 - .3));   // sisa bawah disamakan dengan atas
  const squeezed = plans[n] ? plans[n].over.size : 0;
  const id = 'r' + (++uidN), tr = D.tr || (D.tr = {}), x = tr[t] || (tr[t] = {ins:[], del:[]}), j = {id, after: anchor, tpl, h};
  let pos;
  if(row.ins) pos = x.ins.findIndex(k => k.id === row.ins) + (above ? 0 : 1);
  else if(above){ pos = x.ins.length; }
  else{ pos = x.ins.findIndex(k => k.after === anchor); if(pos < 0) pos = x.ins.length; }
  x.ins.splice(pos, 0, j);
  const made = refs.map((ref, c) => {
    const m = ref || fallback, left = T.xs[c], right = T.xs[c+1];
    const bx = ref ? ref.o.x : left + 5, bw = ref ? (ref.bw || ref.w) : right - left - 10, y = T.ys[anchor + 1] - base;
    const b = makeBlock(n, [{str:'', x: bx, y, end: bx + bw, fs: m.o.fs, fi:{font: m.def.font, sub: m.sub, src: m.src, bold: m.def.bold, italic: m.def.italic}}], 0, bx, 0);
    Object.assign(b, {bw, w: bw, parts: null, lhr: m.def.lhr, align: ref ? ref.def.align : 'left', font: m.font, color: m.color, bg: m.bg, edited: true});
    b.cell = {t, r: anchor, ins: id, c, left, right, bot: T.ys[anchor + 1] - h, pad};
    finishBlock(b);
    return b;
  });
  D.blocks.push(...made);
  setTool('edit');
  const d = state.dom[n];
  if(d && d.layer) made.forEach(b => mountBlock(n, b));
  tableRefresh(n);
  if(plans[n] && (plans[n].full.size || plans[n].over.size > squeezed)){   // nggak muat: batalkan
    made.forEach(removeBlock); x.ins = x.ins.filter(k => k.id !== id); tableRefresh(n);
    toast('Halaman ini sudah penuh, baris barunya nggak muat', 4000); return;
  }
  markDirty(); commit();
  if(made[0].el){ made[0].el.focus(); made[0].el.scrollIntoView({block:'nearest'}); }
}
