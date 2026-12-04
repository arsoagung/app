/* Editor PDF: gambar bawaan PDF (jadi objek / dibuang beneran) dan potong area */

/* ---------- baca isi halaman: di mana saja gambar digambar ---------- */
const latin = u => { let s = ''; for(let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return s; };
const unlatin = s => { const u = new Uint8Array(s.length); for(let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
const mmul = (m, n) => [m[0]*n[0] + m[1]*n[2], m[0]*n[1] + m[1]*n[3], m[2]*n[0] + m[3]*n[2], m[2]*n[1] + m[3]*n[3], m[4]*n[0] + m[5]*n[2] + n[4], m[4]*n[1] + m[5]*n[3] + n[5]];
const boxOf = (m, x0, y0, x1, y1) => {
  const p = [[x0,y0],[x1,y0],[x0,y1],[x1,y1]].map(([x, y]) => [m[0]*x + m[2]*y + m[4], m[1]*x + m[3]*y + m[5]]);
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const cut = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];

// operator yang perlu saja: q Q cm re W Do, sisanya dilewati dengan aman (string, komentar, gambar inline)
function scanOps(s, on){
  const space = /[\s\0]/, delim = /[\s\0()<>\[\]{}\/%]/;
  let i = 0, args = [];
  const n = s.length;
  while(i < n){
    const ch = s[i];
    if(space.test(ch)){ i++; continue; }
    if(ch === '%'){ while(i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if(ch === '('){
      let depth = 1; i++;
      while(i < n && depth){ if(s[i] === '\\') i++; else if(s[i] === '(') depth++; else if(s[i] === ')') depth--; i++; }
      args.push(null); continue;
    }
    if(ch === '<' && s[i+1] !== '<'){ while(i < n && s[i] !== '>') i++; i++; args.push(null); continue; }
    if('<>[]{})'.includes(ch)){ i += (ch === '<' || ch === '>') ? 2 : 1; continue; }
    const from = i; i++;
    while(i < n && !delim.test(s[i])) i++;
    const t = s.slice(from, i);
    if(ch === '/'){ args.push({name: t.slice(1), from}); continue; }
    if(/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)){ args.push(+t); continue; }
    if(t === 'BI'){   // gambar inline: lompati datanya
      const id = s.indexOf('ID', i), re = /[\s\0]EI(?=[\s\0]|$)/g; re.lastIndex = id < 0 ? n : id + 3;
      const m = re.exec(s); i = m ? m.index + 3 : n; args = []; continue;
    }
    on(t, args, i);
    args = [];
  }
}
const nameKey = x => PDFLib.PDFName.of(x.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
function streamText(st){
  const {PDFRawStream, decodePDFRawStream} = PDFLib;
  if(st instanceof PDFRawStream) return latin(decodePDFRawStream(st).decode());
  return latin(st.getUnencodedContents());
}
function pageText(page){
  const c = page.node.Contents(); if(!c) return '';
  if(c instanceof PDFLib.PDFArray) return c.asArray().map((_, k) => streamText(c.lookup(k))).join('\n');
  return streamText(c);
}
function copyDict(lib, dict){
  const out = lib.context.obj({});
  if(dict) dict.keys().forEach(k => out.set(k, dict.get(k)));
  return out;
}

// jalan di isi halaman (termasuk Form di dalamnya). Gambar diberi nomor urut; nomor yang ada di `gone` dibuang.
function walkImages(lib, text, res, ctm, clip, gone, state_, depth){
  const {PDFName, PDFDict, PDFRef, PDFRawStream, PDFArray} = PDFLib, N = k => PDFName.of(k);
  const xo = res && res.lookup(N('XObject'));
  const edits = [], newXo = new Map(), drawn = new Map(), dropped = new Set();
  const stack = []; let path = null, clipping = false;
  scanOps(text, (op, a, end) => {
    if(op === 'q') stack.push([ctm, clip]);
    else if(op === 'Q'){ const s = stack.pop(); if(s) [ctm, clip] = s; }
    else if(op === 'cm' && a.length >= 6) ctm = mmul(a.slice(-6), ctm);
    else if(op === 're' && a.length >= 4){ const [x, y, w, h] = a.slice(-4); path = boxOf(ctm, x, y, x + w, y + h); }
    else if(op === 'W' || op === 'W*') clipping = true;
    else if(/^(n|f|F|f\*|S|s|B|B\*|b|b\*)$/.test(op)){ if(clipping && path) clip = cut(clip, path); clipping = false; path = null; }
    else if(op === 'Do' && xo instanceof PDFDict && a.length && a[a.length-1] && a[a.length-1].name !== undefined){
      const arg = a[a.length-1], key = nameKey(arg.name), ref = xo.get(key), obj = xo.lookup(key);
      if(!obj || !obj.dict) return;
      const sub = obj.dict.lookup(N('Subtype'));
      if(sub === N('Image')){
        const k = state_.count++;
        state_.list.push({k, ref, obj, ctm, box: cut(boxOf(ctm, 0, 0, 1, 1), clip), full: boxOf(ctm, 0, 0, 1, 1)});
        if(gone.has(k)){ edits.push([arg.from, end, '']); dropped.add(key); if(ref instanceof PDFRef) state_.removed.add(ref); }
        else drawn.set(key, true);
      }else if(sub === N('Form') && depth < 6){
        const mx = obj.dict.lookup(N('Matrix')), fm = mx instanceof PDFArray ? mx.asArray().map(v => v.asNumber()) : [1,0,0,1,0,0];
        const own = obj.dict.lookup(N('Resources')), inner = mmul(fm, ctm), bb = obj.dict.lookup(N('BBox'));
        const area = bb instanceof PDFArray ? cut(clip, boxOf(inner, ...bb.asArray().map(v => v.asNumber()))) : clip;
        if(!(obj instanceof PDFRawStream)) return;
        const r = walkImages(lib, streamText(obj), own || res, inner, area, gone, state_, depth + 1);
        if(!r.changed){ drawn.set(key, true); return; }
        const dict = {};
        obj.dict.keys().forEach(x => { const s = x.asString().slice(1); if(!['Length','Filter','DecodeParms','Resources'].includes(s)) dict[s] = obj.dict.get(x); });
        const form = lib.context.flateStream(unlatin(r.text), dict); form.dict.set(N('Resources'), r.res);
        const name = N('EpFm' + (state_.forms++));
        newXo.set(name, lib.context.register(form));
        edits.push([arg.from, end, name.asString() + ' Do']); dropped.add(key);
      }else drawn.set(key, true);
    }
  });
  if(!edits.length) return {changed:false, text, res};
  let out = '', at = 0;
  for(const [a, b, s] of edits){ out += text.slice(at, a) + ' ' + s + ' '; at = b; }
  out += text.slice(at);
  const nxo = copyDict(lib, xo);
  dropped.forEach(key => { if(!drawn.has(key)) nxo.delete(key); });
  newXo.forEach((ref, key) => nxo.set(key, ref));
  const nres = copyDict(lib, res); nres.set(N('XObject'), nxo);
  return {changed:true, text: out, res: nres};
}
const BIG = [-1e7, -1e7, 1e7, 1e7];
function readPage(lib, i, gone){
  const page = lib.getPage(i), st = {count:0, forms:0, list:[], removed:new Set()};
  const r = walkImages(lib, pageText(page), page.node.Resources(), [1,0,0,1,0,0], BIG, gone || new Set(), st, 0);
  return {page, r, st};
}
// buang gambar bernomor `gone` dari halaman ke-i; hasilnya daftar objek gambar yang tadinya dipakai
function stripImages(lib, i, gone){
  const {page, r, st} = readPage(lib, i, new Set(gone));
  if(r.changed){
    const N = k => PDFLib.PDFName.of(k);
    page.node.set(N('Contents'), lib.context.register(lib.context.flateStream(unlatin(r.text))));
    page.node.set(N('Resources'), r.res);
  }
  return st.removed;
}
// sebagian PDF memakai satu daftar gambar buat semua halaman: cabut dari halaman yang nggak menggambarnya
function pruneImages(lib, refs){
  if(!refs.size) return;
  const N = k => PDFLib.PDFName.of(k);
  lib.getPages().forEach((page, i) => {
    try{
      const res = page.node.Resources(), xo = res && res.lookup(N('XObject'));
      if(!xo || !xo.keys().some(k => refs.has(xo.get(k)))) return;
      const used = new Set(readPage(lib, i).st.list.map(x => x.ref)), nxo = copyDict(lib, xo);
      xo.keys().forEach(k => { const ref = xo.get(k); if(refs.has(ref) && !used.has(ref)) nxo.delete(k); });
      const nres = copyDict(lib, res); nres.set(N('XObject'), nxo); page.node.set(N('Resources'), nres);
    }catch(e){ console.warn(e); }
  });
}

/* ---------- daftar gambar per halaman dokumen yang sedang dibuka ---------- */
const libs = new WeakMap();
function srcLib(){
  const bytes = state.bytes;
  if(!libs.has(bytes)) libs.set(bytes, {doc: PDFLib.PDFDocument.load(bytes, {ignoreEncryption:true}), pages:{}});
  return libs.get(bytes);
}
async function pageImages(n){
  const c = srcLib(), lib = await c.doc;
  if(!c.pages[n]){
    try{
      const {page, st} = readPage(lib, n - 1), m = page.getMediaBox();
      const view = [m.x, m.y, m.x + m.width, m.y + m.height];
      c.pages[n] = st.list.map(x => ({...x, box: cut(x.box, view)})).filter(x => {
        const w = x.box[2] - x.box[0], h = x.box[3] - x.box[1];
        // yang kekecilan dilewati, yang menutup hampir satu halaman itu hasil scan (pakai Potong area)
        return w >= 6 && h >= 6 && w * h < m.width * m.height * .85;
      });
    }catch(e){ console.warn(e); c.pages[n] = []; }
  }
  return c.pages[n];
}

/* ---------- kotak yang bisa diklik di atas gambar asli (mode Edit teks) ---------- */
async function imageSpots(n){
  const d = state.dom[n]; if(!d || !d.layer) return;
  const layer = d.layer, list = await pageImages(n), D = state.data[n];
  if(!D || d.layer !== layer) return;
  layer.querySelectorAll('.pimg').forEach(x => x.remove());
  const gone = new Set(D.gone || []);
  for(const x of list){
    if(gone.has(x.k)) continue;
    const sh = tableShift(plans[n], (x.box[1] + x.box[3]) / 2);
    const r = d.vp.convertToViewportRectangle([x.box[0], x.box[1] - sh, x.box[2], x.box[3] - sh]), el = document.createElement('div');
    el.className = 'pimg'; el.title = 'Gambar asli PDF: klik buat digeser, disalin, atau dihapus';
    Object.assign(el.style, {left: Math.min(r[0], r[2]) + 'px', top: Math.min(r[1], r[3]) + 'px', width: Math.abs(r[2] - r[0]) + 'px', height: Math.abs(r[3] - r[1]) + 'px'});
    el.addEventListener('mousedown', e => {
      if(state.tool || e.button !== 0) return;
      e.stopPropagation();
      const sx = e.clientX, sy = e.clientY;
      startMarquee(e, n);   // di-drag = blok seperti biasa, cuma diklik = ambil gambarnya
      addEventListener('mouseup', ev => { if(Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) takeImage(n, x).catch(err => { console.error(err); toast('Gambar ini nggak bisa diambil. Coba pakai Potong area', 4500); }); }, {once:true});
    });
    layer.insertBefore(el, layer.firstChild);
  }
}

async function canvasBytes(cv, type){
  const blob = await new Promise(r => cv.toBlob(r, type, .95));
  return new Uint8Array(await blob.arrayBuffer());
}
// ambil isi gambar: JPG biasa dipakai apa adanya, selain itu digambar ulang jadi PNG (transparansi ikut)
async function imageData(x){
  const {PDFName, PDFDocument, PDFObjectCopier, PDFRawStream, PDFArray} = PDFLib, N = k => PDFName.of(k);
  const dict = x.obj.dict, num = k => { const v = dict.lookup(N(k)); return v ? v.asNumber() : 0; };
  const iw = num('Width'), ih = num('Height'), m = x.ctm, box = x.box;
  let f = dict.lookup(N('Filter')); if(f instanceof PDFArray && f.size() === 1) f = f.lookup(0);
  const cs = dict.lookup(N('ColorSpace'));
  const whole = x.box.every((v, i) => Math.abs(v - x.full[i]) < .5);
  if(x.obj instanceof PDFRawStream && f === N('DCTDecode') && (cs === N('DeviceRGB') || cs === N('DeviceGray'))
     && !['SMask','Mask','Decode'].some(k => dict.get(N(k))) && Math.abs(m[1]) < 1e-3 && Math.abs(m[2]) < 1e-3 && m[0] > 0 && m[3] > 0 && whole)
    return {bytes: x.obj.contents.slice(), mime:'image/jpeg', w: iw, h: ih};
  const lib = await srcLib().doc, tmp = await PDFDocument.create();
  const bw = box[2] - box[0], bh = box[3] - box[1];
  const dens = Math.max(1, iw / Math.max(1, Math.hypot(m[0], m[1])), ih / Math.max(1, Math.hypot(m[2], m[3])));
  const S = Math.min(dens, 3500 / Math.max(bw, bh));
  const ref = PDFObjectCopier.for(lib.context, tmp.context).copy(x.ref);
  const page = tmp.addPage([bw * S, bh * S]);
  page.node.set(N('Resources'), tmp.context.obj({XObject: {I: ref}}));
  const cm = [m[0], m[1], m[2], m[3], m[4] - box[0], m[5] - box[1]].map(v => +(v * S).toFixed(4));
  page.node.set(N('Contents'), tmp.context.register(tmp.context.flateStream('q ' + cm.join(' ') + ' cm /I Do Q')));
  const pdf = await pdfjsLib.getDocument({data: await tmp.save()}).promise;
  try{
    const p = await pdf.getPage(1), vp = p.getViewport({scale:1});
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height));
    await p.render({canvasContext: cv.getContext('2d'), viewport: vp, background:'rgba(0,0,0,0)'}).promise;
    return {bytes: await canvasBytes(cv, 'image/png'), mime:'image/png', w: cv.width, h: cv.height};
  }finally{ pdf.destroy(); }
}
function storeImage(im){
  const id = 'i' + (++uidN);
  state.images[id] = {...im, url: URL.createObjectURL(new Blob([im.bytes], {type: im.mime}))};
  return id;
}
// gambar yang menimpa tulisan dibuat "di belakang teks" supaya tulisannya nggak ketutup
const overText = (n, x, y, w, h) => state.data[n].blocks.some(b => {
  if(!b.o || !b.text.trim()) return false;
  const bx = b.o.x, by = b.o.y - (b.o.n - 1) * b.o.lh;
  return bx < x + w && bx + b.o.w > x && by < y + h && b.o.y + b.o.fs * .7 > y;
});
let taking = false;
async function takeImage(n, x){
  if(taking) return;
  const D = state.data[n];
  if((D.gone || []).includes(x.k)) return;
  taking = true;
  try{
    const im = await imageData(x);
    if(state.data[n] !== D) return;
    const id = storeImage(im), [x0, y0, x1, y1] = x.box;
    if(ct) commit();
    D.gone = (D.gone || []).concat(x.k);
    const s = addShape(n, 'img', x0, y0, x1 - x0, y1 - y0, {imgId: id, under: overText(n, x0, y0, x1 - x0, y1 - y0), oy: (y0 + y1) / 2});
    selectOnly(s); markDirty();
    syncImages(n);
    toast('Gambar sudah jadi objek: geser, ⌘C / ⌘V, atau Delete', 3500);
  }finally{ taking = false; }
}

/* ---------- tampilan halaman tanpa gambar yang sudah diambil ---------- */
async function pageWithout(n, gone){
  const {PDFDocument} = PDFLib, lib = await srcLib().doc;
  const one = await PDFDocument.create(), [pg] = await one.copyPages(lib, [n - 1]);
  one.addPage(pg); stripImages(one, 0, gone);
  return await one.save();
}
// gambar halaman asli (tanpa gambar yang sudah diambil) ke canvas dengan viewport pilihan
async function paintPage(n, gone, canvas, vp, os){
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  let pdf = null;
  try{
    let page = state.pageObjs[n];
    if(gone.length){ pdf = await pdfjsLib.getDocument({data: await pageWithout(n, gone)}).promise; page = await pdf.getPage(1); }
    const tmp = document.createElement('canvas'); tmp.width = canvas.width; tmp.height = canvas.height;
    await page.render({canvasContext: tmp.getContext('2d'), viewport: vp, transform: os !== 1 ? [os,0,0,os,0,0] : null}).promise;
    ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(tmp, 0, 0);
  }finally{ if(pdf) pdf.destroy(); }
}
async function syncImages(n){
  const d = state.dom[n], D = state.data[n]; if(!d || !d.layer || !D) return;
  imageSpots(n).catch(e => console.warn(e));
  const base = d.pg.querySelector(':scope > canvas'); if(!base) return;
  const gone = D.gone || [], want = gone.join(',');
  base.dataset.want = want;
  if((base.dataset.gone || '') === want) return;
  try{
    await paintPage(n, gone, base, d.vp, state.os);
    if(base.dataset.want !== want) return syncImages(n);
    base.dataset.gone = want;
    const tc = d.layer && d.layer.querySelector('.tblcv'); if(tc) tc.remove();
    delete plans[n]; tableRefresh(n);
  }catch(e){ console.warn(e); }
}

/* ---------- potong area: salin bagian halaman jadi gambar ---------- */
async function cropArea(n, x, y, w, h){
  const D = state.data[n], page = state.pageObjs[n];
  const m = page.view, S = Math.min(4, 4000 / Math.max(m[2] - m[0], m[3] - m[1]));
  const vp = page.getViewport({scale: S, rotation: 0});
  const full = document.createElement('canvas'); full.width = Math.ceil(vp.width); full.height = Math.ceil(vp.height);
  toast('Memotong area…', 8000);
  await paintPage(n, D.gone || [], full, vp, 1);
  const from = unshift(plans[n], y + h / 2) - h / 2;   // kalau isi halaman sedang terdorong tabel
  const r = vp.convertToViewportRectangle([x, from, x + w, from + h]);
  const out = document.createElement('canvas'); out.width = Math.max(1, Math.round(Math.abs(r[2] - r[0]))); out.height = Math.max(1, Math.round(Math.abs(r[3] - r[1])));
  out.getContext('2d').drawImage(full, Math.min(r[0], r[2]), Math.min(r[1], r[3]), out.width, out.height, 0, 0, out.width, out.height);
  full.width = full.height = 0;
  const id = storeImage({bytes: await canvasBytes(out, 'image/png'), mime:'image/png', w: out.width, h: out.height});
  if(state.data[n] !== D) return;
  const s = addShape(n, 'img', x + 12, y - 12, w, h, {imgId: id});
  selectOnly(s); markDirty();
  toast('Area disalin jadi gambar. Aslinya tetap di tempat', 4000);
}
