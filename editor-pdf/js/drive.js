/* Editor PDF: beranda, simpan ke Drive, riwayat */

/* ================= beranda ================= */
let homeScroll = 0;
const atHome = () => document.body.classList.contains('home');
function showHome(){
  if(state.pdf && !atHome()){
    homeScroll = stage.scrollTop;
    leaveDoc();
    document.body.classList.add('home');
    $('#empty').hidden = false; stage.scrollTop = 0;
    setMode(mode === 'drive' ? 'drive' : pile.length ? 'multi' : 'single'); paintTabs();
  }
  refreshList();
}
function hideHome(){
  if(!atHome() || !state.pdf) return;
  document.body.classList.remove('home');
  $('#empty').hidden = true; stage.scrollTop = homeScroll;
  paintTabs();
}

/* ================= simpan ke Drive & riwayat ================= */
const GAS_URL = 'https://script.google.com/macros/s/AKfycbzsRI1ytPKG7l7OO_8v2_FUL1xiM_NmFTv-LOfpJ0kRPNEQASZQxHtZW1xOWYHAuvXp6A/exec';   // deploy editor-pdf/Code.gs
const MAX_SAVE = 25 * 1024 * 1024;        // batas PDF + gambar + font per dokumen

function markCloud(){ state.rev = (state.rev || 0) + 1; state.cloudDirty = true; paintSave(); }

// ikon simpan: ring selama diunggah, awan centang kalau sudah sama dengan yang di Drive, titik kalau belum
let saveP = null, saveTimer = null;
function paintSave(){
  const b = $('#btnSave'), busy = saveP !== null;
  const synced = !busy && !!state.pdf && !!state.driveId && !state.cloudDirty;
  b.classList.toggle('busy', busy); b.classList.toggle('synced', synced);
  b.classList.toggle('dirtyc', !busy && !!state.pdf && !!state.cloudDirty);
  const kind = busy ? 'ring' : synced ? 'cloudok' : 'cloud';
  if(b.dataset.kind !== kind){
    b.dataset.kind = kind;
    b.innerHTML = busy ? '<svg class="ring" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle class="val" cx="12" cy="12" r="9"/></svg>' : svg(P[kind]);
  }
  if(busy) b.querySelector('.val').style.strokeDashoffset = 56.55 * (1 - saveP);
  b.title = busy ? 'Lagi mengunggah ke Drive…' : synced ? 'Sudah tersimpan di Drive' : 'Simpan ke Drive';
}
// Apps Script nggak melaporkan persentase unggah, jadi ring maju per tahap dan merayap selama menunggu
function saveStep(v, upTo){
  clearInterval(saveTimer); saveP = v; paintSave();
  if(upTo) saveTimer = setInterval(() => { saveP += (upTo - saveP) * .04; paintSave(); }, 250);
}
function saveEnd(){ clearInterval(saveTimer); saveP = null; paintSave(); }

const toB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
function fromB64(s){ const bin = atob(s), u = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

async function api(action, payload){
  if(!GAS_URL) throw new Error('GAS belum disambung');
  const {data:{session}} = await Auth.client.auth.getSession();
  if(!session) throw new Error('Belum login');
  let j;
  try{
    const r = await fetch(GAS_URL, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'},
      body: JSON.stringify(Object.assign({}, payload, {token: session.access_token, action}))});
    j = await r.json();
  }catch(e){ throw new Error('GAS nggak bisa dihubungi. Cek koneksi dan setting deploy'); }
  if(!j.ok) throw new Error(j.error + (j.detail ? ': ' + j.detail : ''));
  return j.data;
}

// kondisi editan jadi JSON, termasuk gambar yang disisipkan dan font sendiri
async function serializeProject(){
  if(ct) commit();
  const state_ = JSON.parse(snap());
  const used = new Set();
  Object.values(state_.data).forEach(D => D.shapes.forEach(s => s.imgId && used.add(s.imgId)));
  Object.values(state.stash).forEach(a => a.forEach(s => s.imgId && used.add(s.imgId)));
  let size = state.bytes.length;
  const images = {}, custom = [];
  for(const id of used){ const im = state.images[id]; size += im.bytes.length; images[id] = {mime: im.mime, w: im.w, h: im.h, b64: await toB64(new Blob([im.bytes]))}; }
  for(const c of state.custom){ size += c.bytes.length; custom.push({name: c.name, b64: await toB64(new Blob([c.bytes]))}); }
  // font asli yang dipakai ikut disimpan, supaya tampil sama di perangkat lain
  const need = new Map(), local = [];
  for(const b of allBlocks()){
    if(!b.edited || !isLocal(b.font) || !fams.has(b.font.slice(2))) continue;
    const family = b.font.slice(2), f = fams.get(family);
    for(const want of [0, (b.bold ? 1 : 0) + (b.italic ? 2 : 0)]){ const v = pickStyle(f, want); need.set(family + '|' + v, {family, v, pseudo: f.pseudo}); }
  }
  for(const r of need.values()){ const bytes = await famBytes(r.family, r.v); size += bytes.length; local.push({...r, b64: await toB64(new Blob([bytes]))}); }
  const stash = {};
  for(const n in state.stash) stash[n] = state.stash[n].map(pickO);
  return {size, json: JSON.stringify({v:1, pages: state_.pages, data: state_.data, form: state_.form, stash, group: state.group, fresh: state.fresh, altered: state.altered, uid: uidN, images, custom, local})};
}

// font harus terdaftar dulu sebelum halaman digambar
async function loadFonts(list){
  const out = [];
  for(let i = 0; i < list.length; i++){
    const bytes = list[i].bytes || fromB64(list[i].b64), family = 'CF' + i + '_' + Date.now();
    const ff = new FontFace(family, bytes.slice().buffer); await ff.load(); document.fonts.add(ff);
    out.push({name: list[i].name, bytes, family});
  }
  return out;
}

// dipanggil dari loadFile, sebelum halaman dibangun
function applyProject(p){
  state.pages = p.pages; state.data = p.data; state.stash = p.stash || {}; state.form = p.form || {};
  state.group = p.group; state.fresh = !!p.fresh; state.altered = !!p.altered;
  uidN = Math.max(uidN, p.uid || 0);
  state.custom = p.fonts;
  for(const id in p.images){
    const im = p.images[id], bytes = im.bytes || fromB64(im.b64);
    state.images[id] = {bytes, mime: im.mime, w: im.w, h: im.h, url: URL.createObjectURL(new Blob([bytes], {type: im.mime}))};
  }
}

async function makeThumb(){
  let pdf = null;
  try{
    let bytes = null;
    if(hasChanges()){ try{ bytes = (await buildPdf()).out; }catch(e){ console.warn(e); } }
    pdf = await pdfjsLib.getDocument({data: (bytes || state.bytes).slice()}).promise;
    const page = await pdf.getPage(bytes ? 1 : state.pages[0].src), v1 = page.getViewport({scale:1});
    const v = page.getViewport({scale: 300 / v1.width});
    const cv = document.createElement('canvas'); cv.width = Math.ceil(v.width); cv.height = Math.min(Math.ceil(v.height), 400);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({canvasContext: ctx, viewport: v}).promise;
    return cv.toDataURL('image/jpeg', .7).split(',')[1];
  }catch(e){ console.warn(e); return ''; }
  finally{ if(pdf) pdf.destroy(); }
}

let saving = false;
async function saveDrive(){
  if(!state.pdf || saving) return;
  if(!GAS_URL){ toast('GAS belum disambung'); return; }
  saving = true; $('#btnSave').disabled = true;
  const doc = state.pdf, rev = state.rev, bytes = state.bytes, name = state.name, pages = state.pages.length;
  // backend cuma menerima PDF untuk dokumen baru: kalau isi PDF berubah, simpan sebagai baru lalu buang yang lama
  const oldId = state.driveId, id = oldId && state.driveBytes === bytes ? oldId : null;
  try{
    toast('Menyimpan ke Drive…', 60000);
    saveStep(.08, .2);
    const pr = await serializeProject();
    if(pr.size > MAX_SAVE){ toast('Kegedean buat disimpan ke Drive (maks 25 MB). Unduh PDF tetap bisa', 5000); return; }
    const pdfB64 = id ? undefined : await toB64(new Blob([bytes]));
    saveStep(.22, .38);
    const thumb = await makeThumb();
    if(state.pdf !== doc){ toast('Simpan dibatalkan karena dokumen diganti'); return; }
    saveStep(.4, .94);
    const res = await api('save', {id: id || undefined, name, pages, edit: pr.json, thumb, pdf: pdfB64});
    saveStep(1);
    await new Promise(r => setTimeout(r, 350));
    if(state.pdf === doc){
      state.driveId = res.id; state.driveBytes = bytes;
      if(state.rev === rev){ state.cloudDirty = false; state.dirty = false; paintDirty(); }
      saveEnd();
    }
    if(oldId && oldId !== res.id){
      try{ await api('remove', {id: oldId}); }catch(e){ console.warn(e); toast('Tersimpan, tapi versi lama masih ada di Drive', 5000); return refreshList(); }
    }
    toast('Tersimpan di Drive');
    refreshList();
  }catch(err){ console.error(err); toast('Gagal menyimpan: ' + err.message, 6000); }
  finally{ saving = false; saveEnd(); $('#btnSave').disabled = !state.pdf; }
}

let opening = false;
async function openDoc(item){
  const open = tabs.find(t => tabVal(t, 'driveId') === item.id);
  if(open){ switchTab(open); return; }
  if(opening || isBusy()) return;
  opening = true;
  try{
    toast('Mengambil dari Drive…', 60000);
    const d = await api('load', {id: item.id}), p = JSON.parse(d.edit);
    p.fonts = await loadFonts(p.custom || []);
    for(const r of p.local || []){
      const f = famOf(r.family, r.pseudo), bytes = fromB64(r.b64);
      if(!srcOf(f, r.v)){ f.doc[r.v] = () => bytes; invalidate(r.family); }
    }
    await loadFile(new File([fromB64(d.pdf)], d.name + '.pdf', {type:'application/pdf'}), p, {driveId: item.id});
  }catch(err){ console.error(err); toast('Gagal membuka: ' + err.message, 6000); }
  finally{ opening = false; }
}

async function removeDoc(item){
  if(!confirm('Pindahkan "' + item.name + '" ke Sampah Drive?')) return;
  try{
    toast('Menghapus…', 30000);
    await api('remove', {id: item.id});
    for(const t of tabs){
      if(tabVal(t, 'driveId') !== item.id) continue;
      if(t === cur){ state.driveId = null; markCloud(); }
      else Object.assign(t.s, {driveId: null, cloudDirty: true});
    }
    if(listCache) listCache = listCache.filter(x => x.id !== item.id);
    toast('Dipindahkan ke Sampah Drive');
    refreshList();
  }catch(err){ toast('Gagal menghapus: ' + err.message, 6000); }
}

// ganti nama dokumen di Drive tanpa membukanya
function renameCard(item, label){
  const inp = document.createElement('input'); inp.value = item.name; inp.maxLength = 120;
  label.replaceWith(inp);
  let done = false;
  const finish = ok => {
    if(done) return; done = true;
    const v = inp.value.trim().replace(/[\\\/:]/g, '-').replace(/\.pdf$/i, '');
    inp.replaceWith(label);
    if(ok && v && v !== item.name) renameDoc(item, v);
  };
  inp.onclick = e => e.stopPropagation();
  inp.onkeydown = e => { e.stopPropagation(); if(e.key === 'Enter') finish(true); else if(e.key === 'Escape') finish(false); };
  inp.onblur = () => finish(true);
  inp.focus(); inp.select();
}
let renaming = false;
async function renameDoc(item, name){
  if(renaming || saving) { toast('Tunggu proses sebelumnya selesai'); return; }
  renaming = true;
  const old = item.name;
  item.name = name; paintItems();
  try{
    toast('Mengganti nama…', 30000);
    const d = await api('load', {id: item.id});
    await api('save', {id: item.id, name, pages: item.pages, edit: d.edit});
    for(const t of tabs){
      if(tabVal(t, 'driveId') !== item.id) continue;
      if(t === cur) state.name = name; else t.s.name = name;
    }
    paintTabs();
    toast('Nama diganti');
    refreshList();
  }catch(err){ console.error(err); item.name = old; paintItems(); toast('Gagal ganti nama: ' + err.message, 6000); }
  finally{ renaming = false; }
}

let listGen = 0;
function paintList(items, note){
  document.querySelectorAll('.hs').forEach(box => {
    box.innerHTML = '<h3>Tersimpan di Drive</h3>';
    if(note){ const p = document.createElement('div'); p.className = 'note'; p.textContent = note; box.appendChild(p); return; }
    const grid = document.createElement('div'); grid.className = 'cards';
    items.forEach(it => {
      const c = document.createElement('div'); c.className = 'card'; c.tabIndex = 0; c.title = it.name;
      const pv = document.createElement('div'); pv.className = 'pv';
      if(it.thumb){ const im = document.createElement('img'); im.src = 'data:image/jpeg;base64,' + it.thumb; im.alt = ''; pv.appendChild(im); }
      const t = document.createElement('b'); t.textContent = it.name;
      const m = document.createElement('small'); m.textContent = it.pages + ' hal · ' + new Date(it.updated).toLocaleString('id-ID', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
      const rm = document.createElement('button'); rm.className = 'rm'; rm.title = 'Hapus'; rm.innerHTML = svg(P.trash, 15);
      rm.onclick = e => { e.stopPropagation(); removeDoc(it); };
      const rn = document.createElement('button'); rn.className = 'rm rn'; rn.title = 'Ganti nama'; rn.innerHTML = svg(P.edit, 15);
      rn.onclick = e => { e.stopPropagation(); renameCard(it, t); };
      c.append(pv, t, m, rm, rn);
      c.onclick = () => openDoc(it);
      c.onkeydown = e => { if(e.key === 'Enter' && e.target === c) openDoc(it); };
      grid.appendChild(c);
    });
    box.appendChild(grid);
  });
}
// daftar disimpan di memori: diambil dari awal buka, lalu diperbarui diam-diam
let listCache = null;
const paintItems = () => paintList(listCache, listCache.length ? '' : 'Belum ada dokumen tersimpan');
async function refreshList(){
  const g = ++listGen;
  if(!GAS_URL){ paintList([], 'GAS belum disambung'); return; }
  if(listCache) paintItems(); else paintList([], 'Memuat riwayat…');
  try{
    const items = await api('list');
    if(g !== listGen) return;
    listCache = items; paintItems();
  }catch(err){
    console.error(err); if(g !== listGen) return;
    if(!listCache) paintList([], 'Riwayat gagal dimuat: ' + err.message);
    else if(mode === 'drive' && atHome()) toast('Daftar Drive belum bisa diperbarui: ' + err.message, 5000);
  }
}

$('#btnSave').onclick = saveDrive;
$('#brand').onclick = () => showHome();
$('#btnOut').onclick = async () => { if(!tabs.some(t => tabVal(t, 'cloudDirty')) || confirm('Ada perubahan yang belum disimpan ke Drive. Draf di browser ini juga dihapus. Tetap keluar?')){ await clearDrafts(); Auth.signOut(); } };
setMode('single');

Auth.init({
  name:'Editor PDF', tagline:'Edit PDF, simpan ke Drive', accent:'#D30910', icon: '<img src="icon-192.png" alt="" style="width:100%;height:100%">',
  onSignIn: () => { refreshList(); offerDrafts(); },
  onSignOut: () => { leaving = true; location.reload(); }
});
