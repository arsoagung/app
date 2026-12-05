/* Editor PDF: export PDF dan unduh gambar */

/* ================= export ================= */
// pecah teks jadi baris-baris (pembungkusan kata greedy seperti browser) untuk export
function layoutText(text, b, f){
  const fs = b.fs, bw = b.bw, out = [];
  text.split('\n').forEach((para, pi) => {
    const first = pi === 0 ? (b.indent || 0) : 0;
    if(!bw){ out.push({t: para, ind: first, just: false}); return; }
    const lines = []; let cur = null, ind = first;
    for(const w of para.split(' ')){
      if(cur === null){ cur = w; continue; }
      const cand = cur + ' ' + w;
      if(f.widthOfTextAtSize(cand, fs) > bw - ind + 0.01){ lines.push({t: cur, ind}); cur = w; ind = 0; }
      else cur = cand;
    }
    lines.push({t: cur === null ? '' : cur, ind});
    lines.forEach((l, i) => { l.just = i < lines.length - 1; out.push(l); });
  });
  return out;
}
function safeText(f, t){
  let out = '', bad = false;
  for(const ch of t){
    try{ f.widthOfTextAtSize(ch, 10); out += ch; }catch(e){ out += '?'; bad = true; }
  }
  return {out, bad};
}

// halaman beredaksi dirender jadi gambar, jadi teks di bawah kotak hitam benar-benar hilang
// Link di halaman lain bisa menunjuk ke halaman yang diredaksi atau dibuang, dan penyalinan ikut membawa
// halaman itu sebagai objek tersembunyi. Jadi isinya dikosongkan dulu sebelum halaman lain disalin.
function scrub(lib, drop){
  const {PDFName, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream} = PDFLib, N = k => PDFName.of(k);
  if(!drop.size) return;
  const pages = lib.getPages();
  pages.forEach((page, i) => {
    const node = page.node;
    if(drop.has(i)){
      const annots = node.lookup(N('Annots'));
      if(annots instanceof PDFArray) for(let k = 0; k < annots.size(); k++){
        const a = annots.lookup(k);
        if(!(a instanceof PDFDict)) continue;
        const field = a.lookup(N('Parent'));
        if(field instanceof PDFDict) ['V','DV','RV'].forEach(x => field.delete(N(x)));
        a.keys().forEach(x => a.delete(x));
      }
      node.keys().forEach(x => { if(![N('Type'), N('Parent'), N('MediaBox')].includes(x)) node.delete(x); });
      node.set(N('Resources'), lib.context.obj({}));
      return;
    }
    // sebagian PDF memakai satu daftar gambar untuk semua halaman: sisakan yang benar-benar dipakai halaman ini
    try{
      const res = node.Resources(), xo = res && res.lookup(N('XObject'));
      if(!(xo instanceof PDFDict)) return;
      const c = node.Contents(); if(!c) return;
      const streams = c instanceof PDFArray ? c.asArray().map((_, k) => c.lookup(k)) : [c];
      let text = '';
      for(const st of streams){
        if(!(st instanceof PDFRawStream)) return;
        const u = decodePDFRawStream(st).decode();
        for(let k = 0; k < u.length; k += 8192) text += String.fromCharCode.apply(null, u.subarray(k, k + 8192));
        text += '\n';
      }
      const used = new Set((text.match(/\/[^\s\/\[\]<>(){}%]+(?=\s+Do\b)/g) || []));
      const kept = lib.context.obj({});
      for(const name of xo.keys()){
        if(!used.has(name.asString())) continue;
        const o = xo.lookup(name), d = o && o.dict;
        if(d && d.get(N('Subtype')) === N('Form') && !d.get(N('Resources'))) return;   // form numpang daftar halaman: biarkan utuh
        kept.set(name, xo.get(name));
      }
      const nr = lib.context.obj({});
      res.keys().forEach(k => nr.set(k, res.get(k)));
      nr.set(N('XObject'), kept); node.set(N('Resources'), nr);
    }catch(e){ console.warn(e); }
  });
}
// halaman yang diredaksi diganti isinya dengan gambar, langsung di objek halaman aslinya
async function rasterize(bytes, redacts){
  const {PDFDocument, degrees} = PDFLib;
  const src = await pdfjsLib.getDocument({data: bytes.slice()}).promise;
  const lib = await PDFDocument.load(bytes, {ignoreEncryption:true}), shots = new Map();
  for(const [i, list] of redacts){
    const pg = await src.getPage(i + 1), v1 = pg.getViewport({scale:1}), v = pg.getViewport({scale:2.5});
    const cv = document.createElement('canvas'); cv.width = Math.ceil(v.width); cv.height = Math.ceil(v.height);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({canvasContext: ctx, viewport: v}).promise;
    // hitamkan lagi di atas hasil render: komentar / isian form digambar pdf.js di atas isi halaman
    ctx.fillStyle = '#000';
    for(const s of list){
      const r = v.convertToViewportRectangle([s.x, s.y, s.x + s.w, s.y + s.h]);
      ctx.fillRect(Math.floor(Math.min(r[0], r[2])), Math.floor(Math.min(r[1], r[3])), Math.ceil(Math.abs(r[2] - r[0])) + 1, Math.ceil(Math.abs(r[3] - r[1])) + 1);
    }
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    shots.set(i, {png: new Uint8Array(await blob.arrayBuffer()), w: v1.width, h: v1.height});
    cv.width = cv.height = 0;
  }
  src.destroy();
  scrub(lib, new Set(redacts.keys()));
  for(const [i, x] of shots){
    const page = lib.getPage(i);
    page.setMediaBox(0, 0, x.w, x.h); page.setCropBox(0, 0, x.w, x.h); page.setRotation(degrees(0));
    page.drawImage(await lib.embedPng(x.png), {x:0, y:0, width: x.w, height: x.h});
  }
  return await lib.save();
}

// font file ditanam utuh (subset fontkit merusak huruf Carlito) dan tanpa ligatur (bikin celah di "ti")
const EMBED = {features:{liga:false, clig:false, dlig:false}};

// susun PDF hasil edit (dipakai unduh PDF maupun unduh gambar)
async function buildPdf(){
  const DD = n => state.data[n] || {blocks:[], shapes:[]};
  const identity = isIdentity();
  const {PDFDocument, StandardFonts, rgb, degrees, BlendMode} = PDFLib;
  const doc = await PDFDocument.load(state.bytes, {ignoreEncryption:true});
  doc.registerFontkit(fontkit);
  const std = {
    Helvetica:['Helvetica','HelveticaBold','HelveticaOblique','HelveticaBoldOblique'],
    Times:['TimesRoman','TimesRomanBold','TimesRomanItalic','TimesRomanBoldItalic'],
    Courier:['Courier','CourierBold','CourierOblique','CourierBoldOblique']
  };
  const cache = {}, imgCache = {};
  async function getFont(b){
    if(WEB[b.font]){
      const file = b.font + '-' + VARIANT[(b.bold ? 1 : 0) + (b.italic ? 2 : 0)];
      if(!cache[file]) cache[file] = await doc.embedFont(await fontBytes(file), EMBED);
      return {f:cache[file], isStd:false};
    }
    if(isLocal(b.font) && fams.has(b.font.slice(2))){
      const name = b.font.slice(2), i = pickStyle(fams.get(name), (b.bold ? 1 : 0) + (b.italic ? 2 : 0)), key = b.font + '|' + i;
      if(!cache[key]) cache[key] = await doc.embedFont(await famBytes(name, i), EMBED);
      return {f:cache[key], isStd:false};
    }
    if(b.font[0] !== 'c'){
      const idx = (b.bold ? 1 : 0) + (b.italic ? 2 : 0), base = std[b.font] ? b.font : 'Helvetica', key = base + idx;
      if(base !== b.font) substituted = true;
      if(!cache[key]) cache[key] = await doc.embedFont(StandardFonts[std[base][idx]]);
      return {f:cache[key], isStd:true};
    }
    if(!cache[b.font]) cache[b.font] = await doc.embedFont(state.custom[+b.font.slice(1)].bytes, EMBED);
    return {f:cache[b.font], isStd:false};
  }
  async function getImg(id){
    if(!imgCache[id]){ const im = state.images[id]; imgCache[id] = im.mime === 'image/png' ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes); }
    return imgCache[id];
  }
  let substituted = false;
  // isian formulir ditulis dulu, sebelum editan lain digambar di atasnya
  // formulirnya cuma disentuh kalau ada kolom bawaan yang diisi (isian titik-titik digambar biasa)
  if(hasForm() && Object.keys(state.form).some(k => !isDot(k))) await fillForm(doc, !identity || state.pages.some(p => { const D = DD(p.src); return (D.gone && D.gone.length) || D.shapes.some(s => s.kind === 'redact'); }));
  const srcPages = doc.getPages(), flatten = new Set();
  // gambar asli yang sudah diambil jadi objek dibuang dari isi halaman, bukan cuma ditutup
  const removed = new Set();
  state.pages.forEach(p => { const g = DD(p.src).gone; if(g && g.length) stripImages(doc, p.src - 1, g).forEach(r => removed.add(r)); });
  pruneImages(doc, removed);
  let original = null;
  for(const e of state.pages){
    const page = srcPages[e.src - 1], D = DD(e.src);
    // 0. tabel yang barisnya meninggi: hitung pakai ukuran font export, lalu geser isi halamannya
    const wrapped = new Map();
    for(const b of D.blocks.filter(b => b.edited && b.cell)){
      const {f, isStd} = await getFont(b);
      const txt = b.text.replace(/\n+$/, '');
      wrapped.set(b, layoutText(isStd ? txt.split('\n').map(t => safeText(f, t).out).join('\n') : txt, b, f).length);
    }
    const plan = tablePlan(e.src, b => wrapped.get(b) || 1);
    if(planDraws(plan)){
      if(!original){
        original = await PDFDocument.load(state.bytes, {ignoreEncryption:true});
        state.pages.forEach(p => { const g = DD(p.src).gone; if(g && g.length) stripImages(original, p.src - 1, g); });
      }
      await exportTables(doc, original, page, e.src, plan);
    }
    // warna sel tabel, paling bawah
    for(const b of D.blocks.filter(b => b.edited && b.cell && b.fill)){
      const r = cellRect(e.src, b, plan), c = hexRgb(b.fill);
      page.drawRectangle({x: r.x, y: r.y, width: r.w, height: r.h, color: rgb(c.r, c.g, c.b)});
    }
    // 1. kotak, sorot, gambar (di bawah teks)
    for(const s of D.shapes){
      if(s.kind === 'redact') continue;
      if(s.kind === 'img'){
        let x = s.x, y = s.y - shapeShift(s, plan);
        if(s.ang){   // pdf-lib memutar dari sudut kiri bawah, layar dari tengah
          const a = -s.ang * Math.PI / 180, cx = x + s.w / 2, cy = y + s.h / 2;
          x = cx - s.w / 2 * Math.cos(a) + s.h / 2 * Math.sin(a); y = cy - s.w / 2 * Math.sin(a) - s.h / 2 * Math.cos(a);
        }
        page.drawImage(await getImg(s.imgId), {x, y, width:s.w, height:s.h, opacity:s.op, ...(s.ang ? {rotate: degrees(-s.ang)} : {}), ...(s.under ? {blendMode: BlendMode.Multiply} : {})});
      }else{
        const c = hexRgb(s.color);
        page.drawRectangle({x:s.x, y:s.y, width:s.w, height:s.h, color: rgb(c.r, c.g, c.b), opacity: s.op,
          ...(s.kind === 'hl' || s.under ? {blendMode: BlendMode.Multiply} : {})});
      }
    }
    // 2. teks yang diedit
    for(const b of D.blocks.filter(b => b.edited)){
      const {f, isStd} = await getFont(b);
      const lh = b.lhr * b.fs;
      let txt = b.text.replace(/\n+$/, '');
      if(isStd) txt = txt.split('\n').map(t => { const r = safeText(f, t); if(r.bad) substituted = true; return r.out; }).join('\n');
      const tl = layoutText(txt, b, f);
      const maxW = Math.max(0, ...tl.map(l => l.t ? f.widthOfTextAtSize(l.t, b.fs) + l.ind : 0));
      const boxW = b.bw || Math.max(b.w, maxW);
      if(!b.isNew && !(b.cell && (b.fill || b.cell.ins))){
        // tutup teks lama; kalau posisinya nggak digeser, tutup juga area teks barunya
        const sh = blockShift(plan, b), o = {...b.o, y: b.o.y - sh}, moved = b.x !== o.x || b.y !== b.o.y;
        let x0 = o.x - 1, x1 = o.x + o.w + 1;
        let yb = o.y - (o.n - 1) * o.lh - (BOXH - ASC) * o.fs, yt = o.y + ASC * o.fs;
        if(!moved && !b.cell){
          x0 = Math.min(x0, b.x - 1); x1 = Math.max(x1, b.x + boxW + 1);
          yb = Math.min(yb, b.y - sh - (tl.length - 1) * lh - (BOXH - ASC) * b.fs);
          yt = Math.max(yt, b.y - sh + ASC * b.fs);
        }
        const c = hexRgb(b.bg);
        page.drawRectangle({x: x0, y: yb, width: x1 - x0, height: yt - yb, color: rgb(c.r, c.g, c.b)});
      }
      const c = hexRgb(b.color);
      tl.forEach((ln, k) => {
        if(!ln.t.trim()) return;
        const y = b.y - blockShift(plan, b) - k * lh, avail = boxW - ln.ind, lw = f.widthOfTextAtSize(ln.t, b.fs);
        let x = b.x + ln.ind;
        const full = b.align === 'justify' && ln.just && ln.t.includes(' ') && lw < avail;
        if(b.u){
          const ux = x + (full ? 0 : b.align === 'center' ? (avail - lw) / 2 : b.align === 'right' ? avail - lw : 0);
          page.drawRectangle({x: ux, y: y - b.fs * (ULINE.y + ULINE.t / 2), width: full ? avail : lw, height: b.fs * ULINE.t, color: rgb(c.r, c.g, c.b)});
        }
        if(full){
          // rata kanan-kiri: sisa ruang dibagi rata ke sela-sela kata
          const ws = ln.t.split(' '), tw = ws.reduce((a, w) => a + f.widthOfTextAtSize(w, b.fs), 0), gap = (avail - tw) / (ws.length - 1);
          ws.forEach(w => { if(w) page.drawText(w, {x, y, size: b.fs, font: f, color: rgb(c.r, c.g, c.b)}); x += f.widthOfTextAtSize(w, b.fs) + gap; });
        }else{
          if(b.align === 'center') x += (avail - lw) / 2; else if(b.align === 'right') x += avail - lw;
          page.drawText(ln.t, {x, y, size: b.fs, font: f, color: rgb(c.r, c.g, c.b)});
        }
      });
    }
    // isian titik-titik
    for(const v of Object.entries(state.form || {}).filter(([k, v]) => isDot(k) && v.page === e.src).map(x => x[1])){
      const {f, isStd} = await getFont({font: v.font, bold:false, italic:false});
      let t = v.t; if(isStd){ const r = safeText(f, t); if(r.bad) substituted = true; t = r.out; }
      const w = f.widthOfTextAtSize(t, 1), size = w ? Math.max(DOT_MIN, Math.min(v.fs, (v.w - DOT_PAD * 2) / w)) : v.fs;
      page.drawText(t, {x: v.x + DOT_PAD, y: v.y - tableShift(plan, v.y) + v.fs * DOT_LIFT, size, font: f, color: rgb(0, 0, 0)});
    }
    // 3. redaksi paling atas
    for(const s of D.shapes.filter(s => s.kind === 'redact')){
      page.drawRectangle({x:s.x, y:s.y, width:s.w, height:s.h, color: rgb(0, 0, 0)});
      flatten.add(e.src);
    }
    if(e.rot) page.setRotation(degrees((((page.getRotation().angle + e.rot) % 360) + 360) % 360));
  }
  // halaman diredaksi / dibuang / diurutkan: salin ke dokumen baru, jadi cuma yang masih terpakai yang ikut
  let out = await doc.save(), nFlat = 0;
  // (disalin ulang juga kalau ada gambar yang dibuang, supaya datanya nggak tertinggal di file)
  if(!identity || flatten.size || removed.size){
    if(flatten.size){
      const redacts = new Map();
      state.pages.forEach(p => { if(flatten.has(p.src)) redacts.set(p.src - 1, DD(p.src).shapes.filter(s => s.kind === 'redact')); });
      nFlat = redacts.size;
      out = await rasterize(out, redacts);
    }
    const source = await PDFDocument.load(out, {ignoreEncryption:true});
    source.getPages().forEach(p => p.node.normalize());
    const order = state.pages.map(p => p.src - 1), kept = new Set(order);
    scrub(source, new Set(source.getPageIndices().filter(i => !kept.has(i))));
    const finalDoc = await PDFDocument.create();
    (await finalDoc.copyPages(source, order)).forEach(p => finalDoc.addPage(p));
    out = await finalDoc.save();
  }
  return {out, substituted, nFlat};
}

const isIdentity = () => state.pages.length === state.pdf.numPages && state.pages.every((p, i) => p.src === i + 1 && !p.rot);
const hasRows = D => !!D.tr && Object.values(D.tr).some(x => x.ins.length || x.del.length);
const hasChanges = () => state.altered || !isIdentity() || hasForm() || state.pages.some(p => { const D = state.data[p.src]; return D && (D.blocks.some(b => b.edited) || D.shapes.length || (D.gone && D.gone.length) || hasRows(D)); });

let exporting = false;
async function exportPdf(){
  if(!state.bytes || exporting) return;
  if(ct) commit();
  if(!hasChanges() && !state.fresh){ toast('Belum ada perubahan'); return; }
  const outName = state.name + (state.fresh ? '' : '-edit') + '.pdf';
  exporting = true;
  // simpan pertama: pilih lokasi (Chrome/Edge). Berikutnya menimpa file yang sama tanpa dialog.
  // Dipanggil sebelum await lain supaya masih dihitung sebagai aksi user.
  let fh = state.fh;
  if(!fh && window.showSaveFilePicker){
    try{ fh = await showSaveFilePicker({suggestedName: outName, types:[{description:'PDF', accept:{'application/pdf':['.pdf']}}]}); }
    catch(err){ if(err && err.name === 'AbortError'){ exporting = false; return; } fh = null; }
  }
  toast('Menyusun PDF…', 10000);
  try{
    const {out, substituted, nFlat} = await buildPdf();
    let msg = '';
    if(fh){
      try{
        const w = await fh.createWritable(); await w.write(out); await w.close();
        state.fh = fh; msg = 'Tersimpan: ' + fh.name;
      }catch(err){ console.error(err); state.fh = null; fh = null; }
    }
    if(!fh){
      const url = URL.createObjectURL(new Blob([out], {type:'application/pdf'}));
      const a = document.createElement('a');
      a.href = url; a.download = outName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      msg = 'PDF berhasil diunduh';
    }
    state.dirty = false; paintDirty();
    if(nFlat) msg += ' · ' + nFlat + ' halaman diratakan jadi gambar (teksnya hilang)';
    toast(substituted ? msg + '. Karakter di luar font bawaan diganti "?", pakai Font sendiri buat karakter khusus' : msg, (substituted || nFlat) ? 6500 : 2600);
  }catch(err){
    console.error(err);
    toast('Gagal export: ' + (err.message || err), 5000);
  }finally{ exporting = false; }
}
$('#btnDl').onclick = exportPdf;

/* ================= unduh sebagai gambar ================= */
function saveBlob(blob, name){
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
let imgBusy = false;
async function exportImages(type, zipped){
  if(!state.bytes || imgBusy) return;
  if(ct) commit();
  imgBusy = true; $('#btnDlMore').disabled = true;
  let pdf = null;
  try{
    toast('Menyiapkan gambar…', 60000);
    const built = hasChanges() ? await buildPdf() : null;
    pdf = await pdfjsLib.getDocument({data: (built ? built.out : state.bytes).slice()}).promise;
    const total = pdf.numPages, base = state.name, zip = zipped ? new JSZip() : null;
    const mime = type === 'jpg' ? 'image/jpeg' : 'image/png';
    for(let i = 1; i <= total; i++){
      toast('Membuat gambar ' + i + ' / ' + total + '…', 60000);
      const page = await pdf.getPage(i), v1 = page.getViewport({scale:1});
      const v = page.getViewport({scale: Math.min(2.5, 4096 / Math.max(v1.width, v1.height))});   // ±180 dpi
      const cv = document.createElement('canvas'); cv.width = Math.ceil(v.width); cv.height = Math.ceil(v.height);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({canvasContext: ctx, viewport: v}).promise;
      const blob = await new Promise(r => cv.toBlob(r, mime, 0.92));
      cv.width = cv.height = 0;
      if(!blob) throw new Error('halaman ' + i + ' gagal dijadikan gambar');
      const name = base + (total > 1 ? '-hal-' + String(i).padStart(String(total).length, '0') : '') + '.' + type;
      if(zip) zip.file(name, blob);
      else{ saveBlob(blob, name); await new Promise(r => setTimeout(r, 400)); }
    }
    if(zip) saveBlob(await zip.generateAsync({type:'blob'}), base + '-' + type + '.zip');
    let msg = zip ? 'ZIP berisi ' + total + ' gambar diunduh' : total + ' gambar diunduh';
    if(built && built.substituted) msg += '. Karakter di luar font bawaan diganti "?"';
    toast(msg, 4000);
  }catch(err){
    console.error(err);
    toast('Gagal membuat gambar: ' + (err.message || err), 5000);
  }finally{
    if(pdf) pdf.destroy();
    imgBusy = false; $('#btnDlMore').disabled = false;
  }
}
$('#btnDlMore').onclick = e => { e.stopPropagation(); $('#dlMenu').hidden = !$('#dlMenu').hidden; };
$('#dlMenu').onclick = e => {
  const x = e.target.closest('button'); if(!x) return;
  $('#dlMenu').hidden = true;
  if(x.dataset.out) (x.dataset.out === 'flat' ? openFlat : openCompress)();
  else if(x.dataset.split) splitZip(); else exportImages(x.dataset.img, !!x.dataset.zip);
};
document.addEventListener('mousedown', e => { if(!e.target.closest('.dl')) $('#dlMenu').hidden = true; }, true);
document.addEventListener('keydown', e => { if(e.key === 'Escape') $('#dlMenu').hidden = true; });
