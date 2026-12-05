/* Editor PDF: unduh versi rata (tiap halaman jadi gambar) dan kompres PDF */

const fmtSize = n => n >= 1048576 ? (n / 1048576).toFixed(n >= 10485760 ? 0 : 1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
// PDF hasil edit seperti unduhan biasa
async function currentPdf(){
  if(ct) commit();
  if(!hasChanges()) return {out: state.bytes, substituted: false};
  return await buildPdf();
}
// dipanggil langsung dari klik, supaya dialog simpan Chrome masih diizinkan
async function pickTarget(name){
  if(!window.showSaveFilePicker) return {name};
  try{ return {name, fh: await showSaveFilePicker({suggestedName: name, types:[{description:'PDF', accept:{'application/pdf':['.pdf']}}]})}; }
  catch(err){ return err && err.name === 'AbortError' ? null : {name}; }
}
async function writeTarget(t, bytes){
  if(t.fh){
    try{ const w = await t.fh.createWritable(); await w.write(bytes); await w.close(); return 'Tersimpan: ' + t.fh.name; }
    catch(err){ console.error(err); }
  }
  saveBlob(new Blob([bytes], {type:'application/pdf'}), t.name);
  return 'PDF berhasil diunduh';
}

let outBox = null;
function closeOut(){
  if(!outBox) return;
  const b = outBox; outBox = null; b.m.remove();
  b.done.forEach(f => f());
}
function openOut(html){
  closeOut();
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'outModal';
  m.innerHTML = '<div class="sheet out">' + html + '<div class="row end"><button class="btn" data-a="close">Tutup</button><button class="btn primary" data-a="save" disabled>Unduh</button></div></div>';
  document.body.appendChild(m);
  const box = outBox = {m, done: [], q: s => m.querySelector(s)};
  m.onmousedown = e => { if(e.target === m) closeOut(); };
  box.q('[data-a=close]').onclick = closeOut;
  return box;
}
document.addEventListener('keydown', e => { if(outBox && e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closeOut(); } }, true);

/* ---------- PDF rata ---------- */
const FLAT_KEY = 'editorpdf.flat';
const flatDpi = q => Math.round(30 + (q - 5) / 95 * 270);
const flatJpg = q => .45 + .47 * q / 100;
async function shootPage(pdf, i, q){
  const page = await pdf.getPage(i), v1 = page.getViewport({scale:1});
  const v = page.getViewport({scale: Math.min(flatDpi(q) / 72, 6000 / Math.max(v1.width, v1.height))});
  const cv = document.createElement('canvas'); cv.width = Math.ceil(v.width); cv.height = Math.ceil(v.height);
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  await page.render({canvasContext: ctx, viewport: v}).promise;
  const blob = await canvasBlob(cv, 'image/jpeg', flatJpg(q));
  cv.width = cv.height = 0;
  return {blob, w: v1.width, h: v1.height};
}
async function makeFlat(pdf, q, step){
  const out = await PDFLib.PDFDocument.create();
  for(let i = 1; i <= pdf.numPages; i++){
    if(step && step(i) === false) return null;
    const s = await shootPage(pdf, i, q), pic = await out.embedJpg(new Uint8Array(await s.blob.arrayBuffer()));
    out.addPage([s.w, s.h]).drawImage(pic, {x:0, y:0, width: s.w, height: s.h});
  }
  return await out.save();
}
// bagian halaman pertama yang ada tulisannya, buat contoh ketajaman
async function previewSpot(pdf){
  const page = await pdf.getPage(1), v = page.getViewport({scale:1}), w = Math.min(260, v.width), h = w * .4;
  const items = (await page.getTextContent()).items.filter(i => i.str.trim().length > 3);
  let x = (v.width - w) / 2, y = v.height * .18;
  if(items.length){
    const it = items[Math.floor(items.length / 4)], p = v.convertToViewportPoint(it.transform[4], it.transform[5]);
    x = p[0] - 12; y = p[1] - h / 2;
  }
  return {x: Math.max(0, Math.min(x, v.width - w)), y: Math.max(0, Math.min(y, v.height - h)), w, h, pw: v.width};
}
async function openFlat(){
  if(!state.bytes || isBusy()) return;
  let q = 65;
  try{ const s = +localStorage.getItem(FLAT_KEY); if(s >= 5 && s <= 100) q = s; }catch(e){}
  const base = state.name;
  const box = openOut('<h3>PDF rata (jadi gambar)</h3><p class="note">Tiap halaman dijadikan gambar lalu disusun jadi PDF. Teksnya nggak bisa diblok atau diedit lagi, dan teks lama yang ketimpa nggak ikut. Dokumen yang lagi dibuka tetap bisa diedit.</p>'
    + '<canvas class="prev" width="1000" height="400"></canvas>'
    + '<div class="q"><input type="range" min="5" max="100" step="1" aria-label="Kualitas"><b></b></div>'
    + '<div class="row"><button class="btn" data-q="100">Cetak</button><button class="btn" data-q="65">Standar</button><button class="btn" data-q="30">Kecil</button></div>'
    + '<div class="size_" aria-live="polite">Menyiapkan…</div>');
  const range = box.q('input'), label = box.q('.q b'), info = box.q('.size_'), save = box.q('[data-a=save]'), prev = box.q('.prev');
  let pdf = null, spot = null, built = null, run = 0, timer = 0, working = false;
  box.done.push(() => { clearTimeout(timer); run++; if(pdf && !working) pdf.destroy(); });
  const paint = () => {
    label.textContent = q + '%';
    box.m.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('on', +b.dataset.q === q));
  };
  async function estimate(){
    if(!pdf || working) return;
    const mine = ++run, n = pdf.numPages, picks = [...new Set([1, Math.ceil(n / 2), n])];
    try{
      let total = 0, first = null;
      for(const i of picks){ const s = await shootPage(pdf, i, q); if(mine !== run) return; total += s.blob.size + 700; if(i === 1) first = s; }
      const bmp = await createImageBitmap(first.blob);
      if(mine !== run) return;
      const k = bmp.width / spot.pw;
      prev.getContext('2d').drawImage(bmp, spot.x * k, spot.y * k, spot.w * k, spot.h * k, 0, 0, prev.width, prev.height);
      bmp.close();
      info.innerHTML = '<b></b><small></small>';
      info.querySelector('b').textContent = 'Kira-kira ' + fmtSize(total / picks.length * n);
      info.querySelector('small').textContent = n + ' halaman · ' + flatDpi(q) + ' dpi · PDF biasa ' + fmtSize(built.out.length);
      save.disabled = false;
    }catch(err){ console.error(err); if(mine === run) info.textContent = 'Gagal membuat pratinjau: ' + err.message; }
  }
  const set = v => { q = v; range.value = v; paint(); run++; clearTimeout(timer); timer = setTimeout(estimate, 250); try{ localStorage.setItem(FLAT_KEY, v); }catch(e){} };
  range.value = q; paint();
  range.oninput = () => set(+range.value);
  box.m.querySelectorAll('[data-q]').forEach(b => b.onclick = () => set(+b.dataset.q));
  save.onclick = async () => {
    if(working) return;
    const target = await pickTarget(base + '-rata.pdf');
    if(!target || outBox !== box) return;
    working = true; run++; save.disabled = true; range.disabled = true;
    try{
      const out = await makeFlat(pdf, q, i => { if(outBox !== box) return false; info.textContent = 'Membuat halaman ' + i + ' / ' + pdf.numPages + '…'; });
      if(!out) return;
      const msg = await writeTarget(target, out) + ' · ' + fmtSize(out.length);
      closeOut(); toast(built.substituted ? msg + '. Karakter di luar font bawaan diganti "?"' : msg, 4500);
    }catch(err){ console.error(err); info.textContent = 'Gagal: ' + err.message; save.disabled = false; range.disabled = false; }
    finally{ working = false; if(outBox !== box) pdf.destroy(); }
  };
  try{
    built = await currentPdf();
    const doc = await pdfjsLib.getDocument({data: built.out.slice()}).promise;
    if(outBox !== box){ doc.destroy(); return; }
    pdf = doc; spot = await previewSpot(pdf);
    estimate();
  }catch(err){ console.error(err); info.textContent = 'Gagal menyiapkan PDF: ' + err.message; }
}

/* ---------- kompres: gambar di dalam PDF dikecilkan, teks tetap teks ---------- */
const LEVELS = {light:{dpi:200, q:.82}, mid:{dpi:150, q:.68}, hard:{dpi:96, q:.5}};
// pdf-lib membuka Flate tanpa "predictor", jadi baris-baris PNG dibalikkan sendiri
function unpredict(data, colors, columns){
  const row = colors * columns, rows = Math.floor(data.length / (row + 1)), out = new Uint8Array(rows * row);
  for(let y = 0; y < rows; y++){
    const type = data[y * (row + 1)], src = y * (row + 1) + 1, at = y * row;
    for(let x = 0; x < row; x++){
      const a = x >= colors ? out[at + x - colors] : 0, b = y ? out[at - row + x] : 0, c = y && x >= colors ? out[at - row + x - colors] : 0;
      let add = 0;
      if(type === 1) add = a;
      else if(type === 2) add = b;
      else if(type === 3) add = (a + b) >> 1;
      else if(type === 4){ const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[at + x] = data[src + x] + add;
    }
  }
  return out;
}
// 1 = abu-abu, 3 = RGB, 0 = jenis lain (CMYK, palet, dll.) yang dibiarkan
function channels(dict){
  const {PDFName, PDFArray} = PDFLib, cs = dict.lookup(PDFName.of('ColorSpace'));
  const one = n => n === '/DeviceRGB' ? 3 : n === '/DeviceGray' ? 1 : 0;
  if(cs instanceof PDFName) return one(cs.asString());
  if(cs instanceof PDFArray){
    const kind = cs.lookup(0).asString();
    if(kind === '/CalRGB') return 3;
    if(kind === '/CalGray') return 1;
    if(kind === '/ICCBased'){ const n = cs.lookup(1).dict.lookup(PDFName.of('N')).asNumber(); return n === 1 || n === 3 ? n : 0; }
  }
  return 0;
}
async function shrinkImage(stream, maxSide, quality){
  const {PDFName, PDFArray, PDFDict, PDFNumber, PDFBool, decodePDFRawStream} = PDFLib, N = k => PDFName.of(k), d = stream.dict;
  const num = k => { const v = d.lookup(N(k)); return v instanceof PDFNumber ? v.asNumber() : 0; };
  const w = num('Width'), h = num('Height'), n = channels(d);
  if(!n || num('BitsPerComponent') !== 8 || w * h < 40000 || w * h > 6e7 || stream.contents.length < 8192) return null;
  if(d.lookup(N('ImageMask')) === PDFBool.True || d.get(N('Mask')) || d.get(N('Decode'))) return null;
  const soft = d.lookup(N('SMask'));
  if(soft && soft.dict && soft.dict.get(N('Matte'))) return null;
  let filter = d.lookup(N('Filter')), parms = d.lookup(N('DecodeParms'));
  if(filter instanceof PDFArray){ if(filter.size() !== 1) return null; filter = filter.lookup(0); if(parms instanceof PDFArray) parms = parms.lookup(0); }
  if(!filter) return null;
  const kind = filter.asString();
  let src;
  if(kind === '/DCTDecode'){
    src = await createImageBitmap(new Blob([stream.contents], {type:'image/jpeg'}), {imageOrientation:'none'});
    if(src.width !== w || src.height !== h) return null;
  }else if(kind === '/FlateDecode'){
    let raw = decodePDFRawStream(stream).decode();
    const pred = parms instanceof PDFDict && parms.lookup(N('Predictor'));
    if(pred && pred.asNumber() > 1){ if(pred.asNumber() < 10) return null; raw = unpredict(raw, n, w); }
    if(raw.length < w * h * n) return null;
    const px = new ImageData(w, h);
    for(let i = 0, j = 0; i < w * h; i++, j += n){ const k = i * 4; px.data[k] = raw[j]; px.data[k+1] = raw[j + (n > 1 ? 1 : 0)]; px.data[k+2] = raw[j + (n > 1 ? 2 : 0)]; px.data[k+3] = 255; }
    src = await createImageBitmap(px);
  }else return null;
  const k = Math.min(1, maxSide / Math.max(w, h)), nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k));
  const cv = document.createElement('canvas'); cv.width = nw; cv.height = nh;
  const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, nw, nh); src.close();
  const bytes = new Uint8Array(await (await canvasBlob(cv, 'image/jpeg', quality)).arrayBuffer());
  cv.width = cv.height = 0;
  if(bytes.length > stream.contents.length * .9) return null;
  return {bytes, w: nw, h: nh};
}
// objek yang nggak dirujuk dari mana pun (sisa revisi lama, gambar yang dibuang) nggak ikut ditulis
function sweep(lib){
  const {PDFRef, PDFDict, PDFArray, PDFStream} = PDFLib, ctx = lib.context, seen = new Set(), todo = Object.values(ctx.trailerInfo).filter(Boolean);
  while(todo.length){
    const o = todo.pop();
    if(o instanceof PDFRef){ if(!seen.has(o)){ seen.add(o); const v = ctx.lookup(o); if(v) todo.push(v); } }
    else if(o instanceof PDFDict) o.values().forEach(v => todo.push(v));
    else if(o instanceof PDFArray) o.asArray().forEach(v => todo.push(v));
    else if(o instanceof PDFStream) todo.push(o.dict);
  }
  ctx.enumerateIndirectObjects().forEach(([ref]) => { if(!seen.has(ref)) ctx.delete(ref); });
}
async function compressPdf(bytes, level, step){
  const {PDFDocument, PDFName, PDFRawStream} = PDFLib, N = k => PDFName.of(k), {dpi, q} = LEVELS[level];
  const lib = await PDFDocument.load(bytes.slice(), {ignoreEncryption:true, updateMetadata:false});
  if(lib.isEncrypted) throw new Error('PDF ini terkunci, jadi nggak bisa dikompres');
  const long = Math.max(842, ...lib.getPages().map(p => Math.max(p.getWidth(), p.getHeight())));
  const maxSide = Math.round(Math.min(long, 1684) / 72 * dpi);
  sweep(lib);
  const images = lib.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(N('Subtype')) === N('Image'));
  const masks = new Set(images.map(([, o]) => o.dict.get(N('SMask'))).filter(Boolean));
  let done = 0, changed = 0;
  for(const [ref, o] of images){
    if(step && step(++done, images.length) === false) return null;
    if(masks.has(ref)) continue;
    try{
      const r = await shrinkImage(o, maxSide, q);
      if(!r) continue;
      const dict = o.dict.clone(lib.context);
      ['DecodeParms','Decode'].forEach(k => dict.delete(N(k)));
      dict.set(N('Filter'), N('DCTDecode')); dict.set(N('ColorSpace'), N('DeviceRGB'));
      dict.set(N('Width'), lib.context.obj(r.w)); dict.set(N('Height'), lib.context.obj(r.h)); dict.set(N('Length'), lib.context.obj(r.bytes.length));
      lib.context.assign(ref, PDFRawStream.of(dict, r.bytes)); changed++;
    }catch(err){ console.warn(err); }
  }
  return {out: await lib.save({updateFieldAppearances:false}), images: images.length - masks.size, changed};
}
async function openCompress(){
  if(!state.bytes || isBusy()) return;
  const base = state.name;
  const box = openOut('<h3>Kompres PDF</h3><p class="note">Gambar dan scan di dalam PDF dikecilkan. Teks tetap bisa diblok. Dokumen yang lagi dibuka nggak berubah.</p>'
    + '<div class="row"><button class="btn" data-l="light">Ringan</button><button class="btn" data-l="mid">Sedang</button><button class="btn" data-l="hard">Kuat</button></div>'
    + '<div class="size_" aria-live="polite">Menyiapkan…</div>');
  const info = box.q('.size_'), save = box.q('[data-a=save]'), buttons = [...box.m.querySelectorAll('[data-l]')];
  let built = null, result = null, run = 0;
  box.done.push(() => run++);
  async function go(level){
    const mine = ++run;
    result = null; save.disabled = true;
    buttons.forEach(b => b.classList.toggle('on', b.dataset.l === level));
    info.textContent = 'Mengompres…';
    try{
      if(!built) built = await currentPdf();
      const r = await compressPdf(built.out, level, (i, n) => { if(mine !== run) return false; info.textContent = 'Mengompres gambar ' + i + ' / ' + n + '…'; });
      if(!r || mine !== run) return;
      const before = built.out.length, cut = Math.round((1 - r.out.length / before) * 100);
      info.innerHTML = '<b></b><small></small>';
      if(cut < 2){
        info.querySelector('b').textContent = 'Nggak bisa lebih kecil';
        info.querySelector('small').textContent = fmtSize(before) + (r.images ? ' · gambarnya sudah ringkas. Coba level yang lebih kuat' : ' · isinya teks dan font, nggak ada gambar yang bisa dikecilkan');
        return;
      }
      result = r.out; save.disabled = false;
      info.querySelector('b').textContent = fmtSize(before) + ' → ' + fmtSize(r.out.length);
      info.querySelector('small').textContent = 'Lebih kecil ' + cut + '% · ' + r.changed + ' dari ' + r.images + ' gambar dikecilkan';
    }catch(err){ console.error(err); if(mine === run) info.textContent = 'Gagal: ' + err.message; }
  }
  buttons.forEach(b => b.onclick = () => go(b.dataset.l));
  save.onclick = async () => {
    const out = result; if(!out) return;
    const target = await pickTarget(base + '-kecil.pdf');
    if(!target) return;
    const msg = await writeTarget(target, out) + ' · ' + fmtSize(out.length);
    closeOut(); toast(built.substituted ? msg + '. Karakter di luar font bawaan diganti "?"' : msg, 4500);
  };
  go('mid');
}
