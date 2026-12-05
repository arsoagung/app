/* Editor PDF: tab, buka dan buat file */

/* ================= tab dokumen ================= */
// kondisi dokumen yang aktif tinggal di `state`; tab lain menyimpan salinannya di tab.s
const DOC_KEYS = ['pdf','bytes','name','pageObjs','pages','data','stash','scale','group','images','thumbs','custom','fh','dirty','driveId','cloudDirty','rev','fresh','altered','driveBytes','form','draftId'];
const DOC_BTNS = ['#btnDl','#btnDlMore','#btnSelect','#btnEdit','#btnAdd','#btnRect','#btnLine','#btnHl','#btnImg','#btnCrop','#btnSign','#btnRedact','#btnSide','#btnSave','#btnBlank','#btnInsert','#btnSplit'];
let tabs = [], cur = null, tabN = 0;
const tabVal = (t, k) => t === cur ? state[k] : t.s[k];

// selama menyimpan / menyusun file, dokumen aktif nggak boleh diganti
function isBusy(){
  if(!(saving || imgBusy || exporting || altering)) return false;
  toast('Tunggu prosesnya selesai dulu'); return true;
}
function paintDirty(){
  $('#btnDl').classList.toggle('dirty', state.dirty);
  const el = cur && $(`#tabs .tab[data-id="${cur.id}"]`); if(el) el.classList.toggle('dirty', state.dirty);
}
function paintTabs(){
  const box = $('#tabs'); box.innerHTML = ''; box.hidden = !tabs.length;
  if(!tabs.length) return;
  for(const t of tabs){
    const name = tabVal(t, 'name'), el = document.createElement('div');
    el.className = 'tab' + (t === cur && !atHome() ? ' on' : '') + (tabVal(t, 'dirty') ? ' dirty' : ''); el.dataset.id = t.id;
    const tt = document.createElement('button'); tt.className = 'tt'; tt.title = name; tt.innerHTML = svg(P.file, 14) + '<span></span>';
    tt.querySelector('span').textContent = name; tt.title = name + ' (klik dua kali buat ganti nama)';
    tt.onclick = () => switchTab(t); tt.ondblclick = () => renameTab(t);
    const tx = document.createElement('button'); tx.className = 'tx'; tx.title = 'Tutup tab'; tx.innerHTML = svg('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>', 13);
    tx.onclick = () => closeTab(t);
    el.onauxclick = e => { if(e.button === 1) closeTab(t); };
    el.append(tt, tx); box.appendChild(el);
  }
  const add = document.createElement('button'); add.className = 'tabadd' + (atHome() ? ' on' : ''); add.title = 'Tab baru'; add.innerHTML = svg(P.plus, 16);
  add.onclick = () => showHome();
  box.appendChild(add);
  const on = box.querySelector('.on'); if(on) on.scrollIntoView({block:'nearest', inline:'nearest'});
}
function renameTab(t){
  if(t !== cur || atHome()) switchTab(t);
  const tt = t === cur && $(`#tabs .tab[data-id="${t.id}"] .tt`); if(!tt) return;
  const box = document.createElement('div'); box.className = 'tt';
  const inp = document.createElement('input'); inp.value = state.name; inp.maxLength = 120; box.appendChild(inp);
  tt.replaceWith(box);
  let done = false;
  const finish = ok => {
    if(done) return; done = true;
    const v = inp.value.trim().replace(/[\\\/:]/g, '-').replace(/\.pdf$/i, '');
    if(ok && v && v !== state.name){ state.name = v; state.fresh = true; state.fh = null; markDirty(); }
    // diganti di tempat (bukan digambar ulang) supaya klik ke tab lain tetap kena
    tt.querySelector('span').textContent = state.name; tt.title = state.name + ' (klik dua kali buat ganti nama)';
    box.replaceWith(tt);
  };
  inp.onkeydown = e => { e.stopPropagation(); if(e.key === 'Enter') finish(true); else if(e.key === 'Escape') finish(false); };
  inp.onblur = () => finish(true);
  inp.focus(); inp.select();
}
function leaveDoc(){
  $('#signPop').hidden = true; picked.clear(); lastPick = null;
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  setTool(null); clearSel();
}
function stashTab(){
  if(!cur) return;
  leaveDoc(); if(ct) commit();
  saveDraft();
  cur.s = {}; DOC_KEYS.forEach(k => cur.s[k] = state[k]);
  Object.assign(cur, {history, hIdx, scroll: atHome() ? homeScroll : stage.scrollTop, side: $('#side').hidden});
}
function docUI(sideHidden){
  document.body.classList.remove('home'); $('#empty').hidden = true;
  DOC_BTNS.forEach(s => $(s).disabled = false);
  $('#side').hidden = sideHidden; $('#btnSide').classList.toggle('on', !sideHidden);
  paintSave();
  refreshFontSelect(); paintTabs(); paintDirty();
}
function showDoc(t){
  cur = t; Object.assign(state, t.s); history = t.history; hIdx = t.hIdx;
  docUI(t.side); updateUndoBtns();
  buildPages(); buildThumbs();
  stage.scrollTop = t.scroll;
}
function switchTab(t){
  if(t === cur){ hideHome(); return; }
  if(isBusy()) return;
  stashTab(); showDoc(t);
}
function closeTab(t){
  if(isBusy()) return;
  if(t === cur && ct) commit();
  if(tabVal(t, 'dirty') && !confirm('"' + tabVal(t, 'name') + '" belum diunduh atau disimpan. Tutup tab?')) return;
  const wasCur = t === cur, wasHome = atHome();
  dropDraft(tabVal(t, 'draftId'));
  if(wasCur) leaveDoc();
  const pdf = tabVal(t, 'pdf'), images = tabVal(t, 'images'), i = tabs.indexOf(t);
  tabs.splice(i, 1);
  if(wasCur){
    cur = null;
    if(tabs.length){ showDoc(tabs[Math.min(i, tabs.length - 1)]); if(wasHome) showHome(); }
    else clearDoc();
  }else paintTabs();
  Object.values(images).forEach(im => URL.revokeObjectURL(im.url));
  pdf.destroy();
}
// semua tab ditutup: balik ke kondisi awal
function clearDoc(){
  clearTimeout(ct); ct = null; history = []; hIdx = -1; state.gen++;
  if(state.observer) state.observer.disconnect();
  if(thumbObs) thumbObs.disconnect();
  Object.assign(state, {pdf:null, bytes:null, name:'dokumen', pageObjs:{}, pages:[], data:{}, stash:{}, dom:{}, images:{}, thumbs:{}, fh:null, dirty:false, driveId:null, cloudDirty:false, rev:0, fresh:false, altered:false, driveBytes:null, form:{}, draftId:null});
  $('#pages').innerHTML = ''; $('#thumbs').innerHTML = ''; $('#side').hidden = true;
  DOC_BTNS.forEach(s => $(s).disabled = true);
  $('#btnDl').classList.remove('dirty'); paintSave();
  $('#btnSide').classList.remove('on'); updateUndoBtns();
  document.body.classList.add('home'); $('#empty').hidden = false; stage.scrollTop = 0;
  paintTabs(); refreshList();
}

/* ================= buka / buat file ================= */
const MODES = {
  single:['Buka satu PDF', 'Tarik file ke sini atau pilih dari komputer.', 'Pilih file PDF'],
  multi:['Gabung PDF dan foto', 'Pilih beberapa PDF atau foto (boleh campur), atur urutannya dulu, baru dijadikan satu PDF.', 'Pilih PDF atau foto'],
  blank:['Halaman kosong', 'Mulai dokumen baru dari satu halaman A4 polos.', 'Buat halaman A4']
};
let mode = 'single';
function setMode(m){
  mode = m;
  document.querySelectorAll('.modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('#empty .drop').hidden = m === 'drive'; $('#empty .hs').hidden = m !== 'drive';
  if(MODES[m]){
    const [title, desc, go] = MODES[m], btn = $('#btnGo');
    $('#mkTitle').textContent = title; $('#mkDesc').textContent = desc;
    btn.innerHTML = svg(P[m === 'blank' ? 'plus' : 'upload']); btn.append(go);
  }
  paintPile();
}
document.querySelectorAll('.modes button').forEach(b => b.onclick = () => { setMode(b.dataset.mode); if(b.dataset.mode === 'drive') refreshList(); });
$('#btnGo').onclick = () => { if(mode === 'blank') createBlank(); else $(mode === 'multi' ? '#multiIn' : '#fileIn').click(); };
$('#btnOpen').onclick = () => $('#fileIn').click();
$('#fileIn').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
$('#multiIn').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if(f.length) addToPile(f); };

const stage = $('#stage');
stage.addEventListener('dragover', e => { e.preventDefault(); $('#empty').classList.add('drag'); });
stage.addEventListener('dragleave', () => $('#empty').classList.remove('drag'));
stage.addEventListener('drop', async e => {
  e.preventDefault(); $('#empty').classList.remove('drag');
  if(!e.dataTransfer.files.length) return;
  const all = [...e.dataTransfer.files], files = all.filter(f => /pdf$/i.test(f.type || f.name)), home = $('#empty').hidden === false;
  // foto yang dijatuhkan di beranda masuk ke daftar susun
  if(home && all.some(isPicture)){ setMode('multi'); addToPile(all.filter(f => isPicture(f) || files.includes(f))); return; }
  if(!files.length){ toast('File harus berformat PDF'); return; }
  if(mode === 'multi' && home) addToPile(files);
  else for(const f of files) await loadFile(f);
});

function uniqueName(base){
  const used = new Set(tabs.map(t => tabVal(t, 'name')));
  let name = base; for(let i = 2; used.has(name); i++) name = base + ' ' + i;
  return name;
}
let making = false;
async function createBlank(){
  if(making || isBusy()) return;
  making = true;
  try{
    const doc = await PDFLib.PDFDocument.create(); doc.addPage([595.28, 841.89]);
    await loadFile(new File([await doc.save()], uniqueName('Tanpa judul') + '.pdf', {type:'application/pdf'}), null, {fresh:true});
  }catch(err){ console.error(err); toast('Gagal membuat halaman: ' + err.message, 5000); }
  finally{ making = false; }
}
// daftar file yang lagi disusun: [{name, lib | img, pages, cv}]
let pile = [], pileFrom = null, pileFit = 'a4';
const isPicture = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(f.name);
const canvasBlob = (cv, mime, q) => new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('gambar gagal diolah')), mime, q));
// foto dibaca browser (arah dari kamera ikut diterapkan), lalu disimpan ulang jadi JPG / PNG yang bisa masuk PDF
async function readPicture(f){
  const bmp = await createImageBitmap(f, {imageOrientation:'from-image'});
  const k = Math.min(1, 4000 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const jpg = /jpe?g|heic|heif|bmp/i.test(f.type || f.name), ctx = cv.getContext('2d');
  if(jpg){ ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(bmp, 0, 0, w, h); bmp.close();
  const mime = jpg ? 'image/jpeg' : 'image/png';
  const bytes = new Uint8Array(await (await canvasBlob(cv, mime, .92)).arrayBuffer());
  const t = Math.min(1, 300 / Math.max(w, h)), pv = document.createElement('canvas');
  pv.width = Math.max(1, Math.round(w * t)); pv.height = Math.max(1, Math.round(h * t));
  const p = pv.getContext('2d'); p.fillStyle = '#fff'; p.fillRect(0, 0, pv.width, pv.height); p.drawImage(cv, 0, 0, pv.width, pv.height);
  cv.width = cv.height = 0;
  return {img: {bytes, mime, w, h}, cv: pv};
}
async function addPicture(out, im){
  const pic = im.mime === 'image/png' ? await out.embedPng(im.bytes) : await out.embedJpg(im.bytes);
  const A4 = [595.28, 841.89];
  let pw, ph;
  if(pileFit === 'a4') [pw, ph] = im.w > im.h ? [A4[1], A4[0]] : A4;
  else{ const k = A4[1] / Math.max(im.w, im.h); pw = im.w * k; ph = im.h * k; }
  const k = Math.min(pw / im.w, ph / im.h), w = im.w * k, h = im.h * k;
  out.addPage([pw, ph]).drawImage(pic, {x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h});
}
async function addToPile(files){
  if(making || isBusy()) return;
  making = true;
  const bad = [];
  try{
    toast('Menyiapkan pratinjau…', 60000);
    for(const f of files.slice().sort((a, b) => a.name.localeCompare(b.name, 'id', {numeric:true}))){
      let pdf = null;
      try{
        if(isPicture(f)){ pile.push({name: f.name, pages: 1, ...await readPicture(f)}); continue; }
        const bytes = new Uint8Array(await f.arrayBuffer());
        const lib = await PDFLib.PDFDocument.load(bytes.slice());
        pdf = await pdfjsLib.getDocument({data: bytes.slice()}).promise;
        const page = await pdf.getPage(1), v0 = page.getViewport({scale:1});
        const v = page.getViewport({scale: 300 / Math.max(v0.width, v0.height)});
        const cv = document.createElement('canvas'); cv.width = Math.ceil(v.width); cv.height = Math.ceil(v.height);
        await page.render({canvasContext: cv.getContext('2d'), viewport: v}).promise;
        pile.push({name: f.name, lib, pages: pdf.numPages, cv});
      }catch(err){ console.warn(err); bad.push(f.name); }
      finally{ if(pdf) pdf.destroy(); }
    }
    if(bad.length) toast('Dilewati karena terkunci atau rusak: ' + bad.join(', ') + (bad.some(n => /\.hei[cf]$/i.test(n)) ? '. Foto HEIC dari iPhone ubah ke JPG dulu' : ''), 7000);
    else toast(pile.length + ' file siap disusun');
  }finally{ making = false; paintPile(); }
}
function movePile(from, to){ const [m] = pile.splice(from, 1); pile.splice(to, 0, m); paintPile(); }
function paintPile(){
  const box = $('#empty .arr'), on = mode === 'multi' && pile.length > 0;
  box.hidden = !on; $('#empty .mk').hidden = on; $('#empty').classList.toggle('arranging', on);
  box.innerHTML = '';
  if(!on) return;
  const total = pile.reduce((n, x) => n + x.pages, 0);
  box.innerHTML = '<h2>Susun urutan file</h2><p></p><div class="agrid"></div><div class="afoot"><button class="btn" data-a="cancel">Batal</button><button class="btn primary" data-a="go"></button></div>';
  box.querySelector('p').textContent = pile.length + ' file, ' + total + ' halaman. Geser kartunya buat mengubah urutan.';
  const grid = box.querySelector('.agrid');
  pile.forEach((x, i) => {
    const c = document.createElement('div'); c.className = 'ac'; c.draggable = true; c.title = x.name;
    c.innerHTML = '<div class="pv"></div><span class="no"></span><button class="rm" title="Keluarkan dari daftar"></button><b></b><small></small>';
    c.querySelector('.pv').appendChild(x.cv);
    c.querySelector('.no').textContent = i + 1;
    c.querySelector('b').textContent = x.name.replace(/\.(pdf|jpe?g|png|webp|gif|bmp|avif)$/i, '');
    c.querySelector('small').textContent = x.img ? 'Foto' : x.pages + ' halaman';
    const rm = c.querySelector('.rm'); rm.innerHTML = svg('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>', 14);
    rm.onclick = () => { pile.splice(i, 1); paintPile(); };
    c.ondragstart = e => { pileFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); c.classList.add('drag'); };
    c.ondragend = () => { pileFrom = null; grid.querySelectorAll('.ac').forEach(k => k.classList.remove('drag', 'over')); };
    c.ondragover = e => { if(pileFrom === null) return; e.preventDefault(); c.classList.add('over'); };
    c.ondragleave = () => c.classList.remove('over');
    c.ondrop = e => { if(pileFrom === null) return; e.preventDefault(); e.stopPropagation(); if(pileFrom !== i) movePile(pileFrom, i); };
    grid.appendChild(c);
  });
  const add = document.createElement('button'); add.className = 'aadd'; add.innerHTML = svg(P.plus, 22) + '<span>Tambah file</span>';
  add.onclick = () => $('#multiIn').click();
  grid.appendChild(add);
  box.querySelector('[data-a=cancel]').onclick = () => { pile = []; paintPile(); };
  const go = box.querySelector('[data-a=go]');
  const one = pile.length === 1 && !!pile[0].img;
  go.textContent = one ? 'Jadikan PDF' : pile.length < 2 ? 'Tambah minimal 2 file' : 'Gabungkan ' + pile.length + ' file';
  go.disabled = pile.length < 2 && !one; go.onclick = mergePile;
  if(pile.some(x => x.img)){
    const fit = document.createElement('div'); fit.className = 'fit';
    fit.innerHTML = '<span>Halaman foto</span><button class="btn" data-fit="a4">A4</button><button class="btn" data-fit="img">Ikut bentuk foto</button>';
    fit.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.fit === pileFit); b.onclick = () => { pileFit = b.dataset.fit; paintPile(); }; });
    box.querySelector('.afoot').prepend(fit);
  }
}
async function mergePile(){
  if(!pile.length || (pile.length < 2 && !pile[0].img) || making || isBusy()) return;
  making = true;
  try{
    toast('Menggabungkan ' + pile.length + ' file…', 60000);
    const out = await PDFLib.PDFDocument.create();
    for(const x of pile){
      if(x.img) await addPicture(out, x.img);
      else (await out.copyPages(x.lib, x.lib.getPageIndices())).forEach(p => out.addPage(p));
    }
    const base = pile.length === 1 ? pile[0].name.replace(/\.[^.]+$/, '') : 'Gabungan';
    const file = new File([await out.save()], uniqueName(base) + '.pdf', {type:'application/pdf'});
    if(await loadFile(file, null, {fresh:true, dirty:true})){ pile = []; setMode('single'); }
  }catch(err){ console.error(err); toast('Gagal menggabungkan: ' + err.message, 6000); }
  finally{ making = false; }
}

// tiap file dibuka di tab baru
async function loadFile(file, saved, opt = {}){
  if(!file || isBusy()) return;
  toast('Membuka PDF…', 8000);
  try{
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({data: new Uint8Array(buf.slice(0))}).promise;
    const pageObjs = {}, pages = [];
    for(let i = 1; i <= pdf.numPages; i++){ pageObjs[i] = await pdf.getPage(i); pages.push({src:i, rot:0}); }
    if(isBusy()){ pdf.destroy(); return; }
    const custom = state.custom.slice();
    stashTab();
    cur = {id: ++tabN}; tabs.push(cur);
    Object.assign(state, {pdf, bytes: new Uint8Array(buf.slice(0)), name: file.name.replace(/\.pdf$/i, ''), pageObjs, pages,
      data:{}, stash:{}, images:{}, thumbs:{}, custom, fh:null, dirty: !!opt.dirty, driveId: opt.driveId || null, cloudDirty:false, rev:0, fresh: !!opt.fresh, altered:false, driveBytes:null, form:{}, draftId: opt.draftId || newDraftId()});
    if(opt.driveId) state.driveBytes = state.bytes;
    if(saved) applyProject(saved);
    docUI(false);
    const v = pageObjs[1].getViewport({scale:1});
    state.scale = Math.max(.6, Math.min(1.6, (stage.clientWidth - 48) / v.width));
    resetHistory();
    buildPages(); buildThumbs();
    setTool('select');   // tiap file baru dibuka mulai dari mode pilih
    stage.scrollTop = 0;
    toast(state.pages.length + ' halaman dimuat. Mau ubah tulisan? Klik Edit teks (E)', 4500);
    hasFields(pdf).then(async yes => {
      const msg = yes ? 'PDF ini punya kolom isian. Tinggal klik kolomnya buat mengisi' : await hasDots(pdf) ? 'Baris titik-titiknya bisa langsung diklik buat diisi' : '';
      if(msg && state.pdf === pdf) toast(msg, 5000);
    }).catch(e => console.warn(e));
    return true;
  }catch(err){
    console.error(err);
    toast('Gagal membuka PDF: ' + (err.message || err), 5000);
  }
}
