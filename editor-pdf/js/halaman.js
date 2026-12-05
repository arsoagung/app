/* Editor PDF: zoom, panel halaman, tambah, sisipkan, pisahkan */

/* ================= zoom ================= */
function zoom(f){
  if(!state.pdf) return;
  const ratio = stage.scrollTop / Math.max(1, stage.scrollHeight);
  clearSel();
  state.scale = Math.max(.5, Math.min(3, state.scale * f));
  buildPages();
  stage.scrollTop = ratio * stage.scrollHeight;
}
$('#zIn').onclick = () => zoom(1.15);
$('#zOut').onclick = () => zoom(1 / 1.15);

/* ================= panel halaman ================= */
$('#btnSide').onclick = () => { const h = $('#side').hidden = !$('#side').hidden; $('#btnSide').classList.toggle('on', !h); };

const SIDE_KEY = 'editorpdf.side', SIDE_DEF = 184;
let sideW = SIDE_DEF;
const clampSide = w => Math.round(Math.max(120, Math.min(w, 480, innerWidth * .5)));
function setSide(w){ sideW = clampSide(w); document.documentElement.style.setProperty('--side', sideW + 'px'); }
try{ const w = +localStorage.getItem(SIDE_KEY); if(w) setSide(w); }catch(e){}
function sideDone(){
  try{ localStorage.setItem(SIDE_KEY, sideW); }catch(e){}
  if(state.pdf) buildThumbs();
  placeFmt();
}
$('#grip').onpointerdown = e => {
  e.preventDefault();
  const g = $('#grip'); g.setPointerCapture(e.pointerId); g.classList.add('act');
  const x0 = e.clientX, w0 = sideW;
  g.onpointermove = ev => setSide(w0 + x0 - ev.clientX);
  g.onpointerup = g.onpointercancel = () => { g.onpointermove = g.onpointerup = g.onpointercancel = null; g.classList.remove('act'); if(sideW !== w0) sideDone(); };
};
$('#grip').ondblclick = () => { setSide(SIDE_DEF); sideDone(); };

function getThumb(src){
  const cw = sideW - 44;   // gambar mini ikut lebar panel
  if(state.thumbs[src] && state.thumbs[src].cw === cw) return state.thumbs[src];
  const page = state.pageObjs[src], v0 = page.getViewport({scale:1}), ch = cw * v0.height / v0.width;
  const v = page.getViewport({scale: cw / v0.width * 2});
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(v.width); cv.height = Math.ceil(v.height); cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  return state.thumbs[src] = {cv, cw, ch, v, done:false};
}
function renderThumb(src){
  const t = state.thumbs[src]; if(!t || t.done) return; t.done = true;
  state.pageObjs[src].render({canvasContext: t.cv.getContext('2d'), viewport: t.v}).promise.catch(() => {});
}
let thumbObs = null;
const picked = new Set();   // halaman yang dipilih di panel (nomor asli)
let lastPick = null;
function paintPicked(){ document.querySelectorAll('#thumbs .th').forEach(x => x.classList.toggle('pick', picked.has(+x.dataset.src))); }
function buildThumbs(){
  const box = $('#thumbs'); box.innerHTML = '';
  if(thumbObs) thumbObs.disconnect();
  thumbObs = new IntersectionObserver(es => es.forEach(en => {
    if(en.isIntersecting){ thumbObs.unobserve(en.target); renderThumb(+en.target.dataset.src); }
  }), {root: $('#side'), rootMargin: '300px 0px'});
  let dragFrom = null;
  state.pages.forEach((e, i) => {
    const t = getThumb(e.src), rot = e.rot || 0, swap = rot % 180 !== 0;
    const th = document.createElement('div'); th.className = 'th'; th.draggable = true;
    const tw = document.createElement('div'); tw.className = 'tw'; tw.dataset.src = e.src;
    const k = swap ? Math.min(1, t.cw / t.ch) : 1;   // halaman yang diputar diperkecil supaya muat di panel
    const W = (swap ? t.ch : t.cw) * k, H = (swap ? t.cw : t.ch) * k;
    tw.style.width = W + 'px'; tw.style.height = H + 'px';
    Object.assign(t.cv.style, {left: (W - t.cw) / 2 + 'px', top: (H - t.ch) / 2 + 'px', transform: rot ? `rotate(${rot}deg) scale(${k})` : ''});
    tw.appendChild(t.cv);
    const tn = document.createElement('div'); tn.className = 'tn'; tn.textContent = i + 1;
    const act = document.createElement('div'); act.className = 'tact';
    act.innerHTML = `<button data-a="rot" title="Putar 90°">${svg(P.rot, 15)}</button><button data-a="del" title="Hapus halaman">${svg(P.trash, 15)}</button>`;
    act.addEventListener('click', ev => {
      const a = ev.target.closest('button'); if(!a) return; ev.stopPropagation();
      if(a.dataset.a === 'rot') rotatePage(i); else if(picked.size > 1 && picked.has(e.src)) deletePicked(); else deletePage(i);
    });
    th.append(tw, tn, act);
    th.dataset.src = e.src; if(picked.has(e.src)) th.classList.add('pick');
    th.addEventListener('click', ev => {
      if(ev.metaKey || ev.ctrlKey){ if(!picked.delete(e.src)) picked.add(e.src); lastPick = e.src; paintPicked(); return; }
      if(ev.shiftKey && lastPick !== null){
        const a = state.pages.findIndex(p => p.src === lastPick);
        if(a >= 0){ picked.clear(); state.pages.slice(Math.min(a, i), Math.max(a, i) + 1).forEach(p => picked.add(p.src)); paintPicked(); return; }
      }
      picked.clear(); picked.add(e.src); lastPick = e.src; paintPicked();
      const d = state.dom[e.src]; if(d) d.div.scrollIntoView({block:'start', behavior:'smooth'});
    });
    th.addEventListener('dragstart', ev => { dragFrom = i; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(i));
      const many = picked.size > 1 && picked.has(e.src);
      box.querySelectorAll('.th').forEach(x => x.classList.toggle('drag', x === th || (many && picked.has(+x.dataset.src))));
    });
    th.addEventListener('dragend', () => { dragFrom = null; box.querySelectorAll('.th').forEach(x => x.classList.remove('drag', 'over')); });
    th.addEventListener('dragover', ev => { ev.preventDefault(); th.classList.add('over'); });
    th.addEventListener('dragleave', () => th.classList.remove('over'));
    th.addEventListener('drop', ev => { ev.preventDefault(); ev.stopPropagation(); th.classList.remove('over'); if(dragFrom !== null && dragFrom !== i) dragPages(dragFrom, i); });
    th.addEventListener('contextmenu', ev => {
      ev.preventDefault();
      if(!picked.has(e.src)){ picked.clear(); picked.add(e.src); lastPick = e.src; paintPicked(); }
      openContext(ev.clientX, ev.clientY, pageItems());
    });
    box.appendChild(th);
    thumbObs.observe(tw);
  });
}
function refreshPages(){
  const st = stage.scrollTop; clearSel(); buildPages(); buildThumbs(); stage.scrollTop = st; markDirty();
}
function rotatePage(i){ state.pages[i].rot = ((state.pages[i].rot || 0) + 90) % 360; refreshPages(); }
function deletePage(i){
  if(state.pages.length <= 1){ toast('Minimal harus ada satu halaman'); return; }
  state.pages.splice(i, 1); refreshPages();
  toast('Halaman dihapus. ⌘Z buat membatalkan');
}
function movePage(from, to){ const [m] = state.pages.splice(from, 1); state.pages.splice(to, 0, m); refreshPages(); }

// yang diseret salah satu dari beberapa halaman terpilih: semuanya ikut, urutannya tetap
function dragPages(from, to){
  const src = state.pages[from].src, target = state.pages[to];
  if(!(picked.size > 1 && picked.has(src))){ movePage(from, to); return; }
  if(picked.has(target.src)) return;
  const moving = state.pages.filter(p => picked.has(p.src)), rest = state.pages.filter(p => !picked.has(p.src));
  rest.splice(rest.indexOf(target) + (from < to ? 1 : 0), 0, ...moving);
  state.pages = rest; refreshPages();
}

/* ---------- aksi untuk halaman terpilih: hapus, salin, potong, tempel ---------- */
let pageFocus = false, pageClip = null;   // pageFocus: klik terakhir di panel halaman, jadi pintasan berlaku buat halaman
const pickedIdx = () => state.pages.map((p, i) => picked.has(p.src) ? i : -1).filter(i => i >= 0);
const targetIdx = () => { const l = pickedIdx(); if(l.length) return l; const i = state.pages.findIndex(p => p.src === visiblePage()); return i < 0 ? [] : [i]; };
function dropPages(idxs){
  const gone = new Set(idxs);
  state.pages = state.pages.filter((p, i) => !gone.has(i)); picked.clear(); lastPick = null; refreshPages();
}
function deletePicked(){
  const idxs = targetIdx(); if(!idxs.length || isBusy()) return;
  if(idxs.length >= state.pages.length){ toast('Minimal harus ada satu halaman'); return; }
  dropPages(idxs);
  toast(idxs.length + ' halaman dihapus. ⌘Z buat membatalkan');
}
function pickAll(){ state.pages.forEach(p => picked.add(p.src)); paintPicked(); pageFocus = true; }
// salinan diambil dari hasil edit, jadi isian dan editannya ikut, termasuk kalau ditempel di tab lain
function copyPages(cut){
  const idxs = targetIdx(); if(!idxs.length || isBusy()) return;
  if(cut && idxs.length >= state.pages.length){ toast('Minimal harus ada satu halaman'); return; }
  const prev = pageClip, tab = cur, list = state.pages;
  altering = true;
  if(ct) commit();
  toast(cut ? 'Memotong halaman…' : 'Menyalin halaman…', 30000);
  pageClip = (async () => {
    try{
      const bytes = await pickPages(await builtPdf(), idxs);
      altering = false;
      if(cut && cur === tab && state.pages === list) dropPages(idxs);
      toast(idxs.length + ' halaman ' + (cut ? 'dipotong' : 'disalin') + '. ⌘V buat menempel, bisa di tab lain', 4000);
      return bytes;
    }catch(err){ console.error(err); toast('Gagal menyalin halaman: ' + err.message, 6000); pageClip = prev; return null; }
    finally{ altering = false; }
  })();
}
async function pastePages(){
  if(!pageClip){ toast('Belum ada halaman yang disalin'); return; }
  const bytes = await pageClip; if(!bytes || !state.pdf) return;
  const idxs = pickedIdx(), at = idxs.length ? idxs[idxs.length - 1] + 1 : insertPos(), before = new Set(state.pages);
  await addPages(at, async lib => {
    const src = await PDFLib.PDFDocument.load(bytes);
    (await lib.copyPages(src, src.getPageIndices())).forEach(p => lib.addPage(p));
  });
  const added = state.pages.filter(p => !before.has(p));
  if(added.length){ picked.clear(); added.forEach(p => picked.add(p.src)); lastPick = added[0].src; paintPicked(); }
}
function pageItems(){
  const ok = !!state.pdf && !atHome(), n = ok ? targetIdx().length : 0, many = n > 1 ? n + ' halaman' : 'halaman';
  return [
    ['Pilih semua halaman', pickAll, {if: ok}],
    ['Salin ' + many, () => copyPages(false), {k:'⌘C', if: ok}],
    ['Potong ' + many, () => copyPages(true), {k:'⌘X', if: ok && n < state.pages.length}],
    ['Tempel halaman', pastePages, {k:'⌘V', if: ok && !!pageClip}],
    ['Hapus ' + many, deletePicked, {k:'Delete', if: ok && n < state.pages.length}]
  ];
}
addEventListener('pointerdown', e => {
  if(e.target.closest('#menubar,#menuPop')) return;
  pageFocus = !!e.target.closest('#side');
  // balik kerja di halaman: pilihan satu halaman dilepas, pilihan banyak dibiarkan
  if(e.target.closest('#stage') && picked.size === 1){ picked.clear(); paintPicked(); }
  if(pageFocus && e.target.closest('.th')) clearSel();
}, true);
addEventListener('keydown', e => {
  if(!pageFocus || !state.pdf || atHome() || $('#side').hidden || document.querySelector('.modal:not([hidden]),#outModal:not([hidden])')) return;
  const a = document.activeElement;
  if(a && (a.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))) return;
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  let run = null;
  if(mod && !e.altKey && !e.shiftKey){
    if(k === 'a') run = pickAll;
    else if(k === 'c' && picked.size) run = () => copyPages(false);
    else if(k === 'x' && picked.size) run = () => copyPages(true);
    else if(k === 'v' && pageClip) run = pastePages;
  }else if(!mod && (e.key === 'Delete' || e.key === 'Backspace') && picked.size) run = deletePicked;
  if(!run) return;
  e.preventDefault(); e.stopImmediatePropagation(); run();
}, true);

/* ================= tambah, sisipkan, pisahkan halaman ================= */
let altering = false;
// posisi sisip = setelah halaman yang lagi dilihat
function insertPos(){ const n = visiblePage(), i = state.pages.findIndex(p => p.src === n); return i < 0 ? state.pages.length : i + 1; }

// halaman baru ditempel di ujung PDF sumber (nomor lama nggak berubah), urutan tampilnya diatur di state.pages
async function addPages(at, append){
  if(!state.pdf || isBusy()) return;
  altering = true;
  try{
    if(ct) commit();
    let lib;
    try{ lib = await PDFLib.PDFDocument.load(state.bytes.slice()); }
    catch(e){ throw new Error('dokumen ini terkunci'); }
    const base = lib.getPageCount();
    await append(lib);
    const bytes = await lib.save(), pdf = await pdfjsLib.getDocument({data: bytes.slice()}).promise, pageObjs = {};
    for(let i = 1; i <= pdf.numPages; i++) pageObjs[i] = await pdf.getPage(i);
    const added = []; for(let i = base + 1; i <= pdf.numPages; i++) added.push({src:i, rot:0});
    const old = state.pdf;
    clearSel(); setTool(null);
    Object.assign(state, {pdf, bytes, pageObjs, thumbs:{}, altered:true});
    state.pages.splice(at, 0, ...added);
    const st = stage.scrollTop;
    buildPages(); buildThumbs(); stage.scrollTop = st;
    markDirty(); commit();
    state.dom[added[0].src].div.scrollIntoView({block:'start'});
    old.destroy();
    toast(added.length + ' halaman ditambahkan. ⌘Z buat membatalkan');
  }catch(err){ console.error(err); toast('Gagal menambah halaman: ' + err.message, 6000); }
  finally{ altering = false; }
}
$('#btnBlank').onclick = () => {
  const at = insertPos(), ref = state.pages[Math.max(0, at - 1)];
  const v = state.pageObjs[ref.src].getViewport({scale:1}), side = (ref.rot || 0) % 180 !== 0;
  addPages(at, lib => { lib.addPage(side ? [v.height, v.width] : [v.width, v.height]); });
};
let insAt = 0;
$('#btnInsert').onclick = () => { insAt = insertPos(); $('#insIn').click(); };
$('#insIn').onchange = e => {
  const files = [...e.target.files].sort((a, b) => a.name.localeCompare(b.name, 'id', {numeric:true})); e.target.value = '';
  if(!files.length) return;
  toast('Menyisipkan…', 30000);
  addPages(insAt, async lib => {
    for(const f of files){
      try{
        const src = await PDFLib.PDFDocument.load(await f.arrayBuffer());
        (await lib.copyPages(src, src.getPageIndices())).forEach(p => lib.addPage(p));
      }catch(err){ console.error(err); throw new Error('"' + f.name + '" terkunci atau rusak'); }
    }
  });
};

// PDF hasil edit, siap dipecah per halaman
async function builtPdf(){
  const {out} = await buildPdf();
  try{ return {bytes: out, count: (await PDFLib.PDFDocument.load(out)).getPageCount()}; }
  catch(e){ throw new Error('dokumen ini terkunci'); }
}
async function pickPages(built, idxs){
  const lib = await PDFLib.PDFDocument.load(built.bytes);
  scrub(lib, new Set(lib.getPageIndices().filter(i => !idxs.includes(i))));
  const out = await PDFLib.PDFDocument.create();
  (await out.copyPages(lib, idxs)).forEach(p => out.addPage(p));
  return await out.save();
}
$('#btnSplit').onclick = async () => {
  if(!state.pdf || isBusy()) return;
  const want = picked.size ? new Set(picked) : new Set([visiblePage()]);
  const idxs = []; state.pages.forEach((p, i) => { if(want.has(p.src)) idxs.push(i); });
  if(!idxs.length){ toast('Pilih dulu halamannya'); return; }
  altering = true;
  let file = null;
  try{
    if(ct) commit();
    toast('Memisahkan halaman…', 30000);
    const bytes = await pickPages(await builtPdf(), idxs);
    const label = idxs.length === 1 ? 'hal ' + (idxs[0] + 1) : idxs.length + ' hal';
    file = new File([bytes], uniqueName(state.name + ' - ' + label) + '.pdf', {type:'application/pdf'});
  }catch(err){ console.error(err); toast('Gagal memisahkan: ' + err.message, 6000); }
  finally{ altering = false; }
  if(file) await loadFile(file, null, {fresh:true, dirty:true});
};
async function splitZip(){
  if(!state.pdf || isBusy()) return;
  altering = true;
  try{
    if(ct) commit();
    toast('Memecah PDF…', 60000);
    const built = await builtPdf(), total = built.count, base = state.name, zip = new JSZip();
    for(let i = 0; i < total; i++) zip.file(base + '-hal-' + String(i + 1).padStart(String(total).length, '0') + '.pdf', await pickPages(built, [i]));
    saveBlob(await zip.generateAsync({type:'blob'}), base + '-per-halaman.zip');
    toast('ZIP berisi ' + total + ' PDF diunduh', 4000);
  }catch(err){ console.error(err); toast('Gagal memecah: ' + err.message, 6000); }
  finally{ altering = false; }
}
