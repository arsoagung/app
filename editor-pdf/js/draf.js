/* Editor PDF: draf otomatis, disimpan di browser ini (IndexedDB) sampai dokumennya diunduh / disimpan / ditutup */

const DRAFT_DB = 'editorpdf-draf', DRAFT_EVERY = 2000;
const newDraftId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const saved_ = new Map();    // id -> {rev, bytes} yang sudah tertulis
const held = new Map();      // id -> pelepas kunci: penanda draf lagi dipakai jendela ini
let draftOff = false, draftWarned = false;

function draftTx(mode, fn){
  return new Promise((res, rej) => {
    const r = indexedDB.open(DRAFT_DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('d', {keyPath:'id'}); r.result.createObjectStore('p', {keyPath:'id'}); };
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result, t = db.transaction(['d','p'], mode);
      let q;
      try{ q = fn(t.objectStore('d'), t.objectStore('p')); }catch(e){ db.close(); rej(e); return; }
      t.oncomplete = () => { db.close(); res(q && q.result); };
      t.onerror = t.onabort = () => { db.close(); rej(t.error); };
    };
  });
}
function holdDraft(id){
  if(held.has(id) || !navigator.locks) return;
  let free; const wait = new Promise(r => free = r);
  held.set(id, free);
  navigator.locks.request('draf-' + id, () => wait);
}
function releaseDraft(id){ const f = held.get(id); if(f){ f(); held.delete(id); } }

// tulisan ke database diantre, supaya hapus nggak disalip simpan
let queue = Promise.resolve();
const later = fn => queue = queue.then(fn).catch(err => {
  console.warn(err);
  if(!draftWarned){ draftWarned = true; toast('Draf otomatis nggak bisa disimpan (ruang browser penuh atau diblokir). Rajin unduh atau simpan ke Drive ya', 6000); }
});
function dropDraft(id){
  if(!id) return queue;
  saved_.delete(id); releaseDraft(id);
  return later(() => draftTx('readwrite', (d, p) => { d.delete(id); p.delete(id); }));
}
function clearDrafts(){
  draftOff = true; saved_.clear(); [...held.keys()].forEach(releaseDraft);
  return later(() => draftTx('readwrite', (d, p) => { d.clear(); p.clear(); }));
}
// semua yang dibaca dari `state` diambil saat ini juga: habis ini tab bisa saja sudah berganti
function saveDraft(){
  if(draftOff || !state.pdf || !state.draftId) return queue;
  const id = state.draftId, was = saved_.get(id);
  if(!state.dirty) return was ? dropDraft(id) : queue;
  if(was && was.rev === state.rev && was.bytes === state.bytes) return queue;
  const s = JSON.parse(snap()), images = {}, stash = {};
  for(const n in state.stash) stash[n] = state.stash[n].map(pickO);
  const used = new Set([...Object.values(s.data).flatMap(D => D.shapes), ...Object.values(stash).flat()].map(x => x.imgId).filter(Boolean));
  used.forEach(i => { const im = state.images[i]; if(im) images[i] = {bytes: im.bytes, mime: im.mime, w: im.w, h: im.h}; });
  const fonts = [];
  Object.values(s.data).flatMap(D => D.blocks).forEach(b => {
    if(!b.edited || !isLocal(b.font) || !fams.has(b.font.slice(2))) return;
    const family = b.font.slice(2), f = fams.get(family);
    for(const want of [0, (b.bold ? 1 : 0) + (b.italic ? 2 : 0)]){ const v = pickStyle(f, want); if(!fonts.some(x => x.family === family && x.v === v)) fonts.push({family, v, pseudo: f.pseudo}); }
  });
  const rec = {id, name: state.name, at: Date.now(), pages: s.pages.length, driveId: state.driveId || null, driveSame: state.driveBytes === state.bytes,
    project: {pages: s.pages, data: s.data, form: s.form, stash, group: state.group, fresh: state.fresh, altered: state.altered, uid: uidN, images,
      custom: state.custom.map(c => ({name: c.name, bytes: c.bytes}))}};
  const bytes = state.bytes, newPdf = !was || was.bytes !== bytes;
  saved_.set(id, {rev: state.rev, bytes}); holdDraft(id);
  return later(async () => {
    try{
      rec.local = [];
      for(const f of fonts){ try{ rec.local.push({...f, bytes: await famBytes(f.family, f.v)}); }catch(e){ console.warn(e); } }
      await draftTx('readwrite', (d, p) => { d.put(rec); if(newPdf) p.put({id, bytes}); });
    }catch(e){ saved_.delete(id); throw e; }
  });
}
setInterval(saveDraft, DRAFT_EVERY);
addEventListener('pagehide', saveDraft);
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') saveDraft(); });

// draf yang nggak lagi terbuka di sini maupun di jendela lain
async function looseDrafts(){
  await queue;
  const list = await draftTx('readonly', d => d.getAll()) || [];
  const busy = new Set(navigator.locks ? (await navigator.locks.query()).held.map(l => l.name) : []);
  const mine = new Set(tabs.map(t => tabVal(t, 'draftId')));
  return list.filter(x => !mine.has(x.id) && !busy.has('draf-' + x.id)).sort((a, b) => b.at - a.at);
}
async function openDraft(id){
  const rec = await draftTx('readonly', d => d.get(id)), pdf = await draftTx('readonly', (d, p) => p.get(id));
  if(!rec || !pdf) throw new Error('draf sudah nggak ada');
  const p = rec.project;
  p.fonts = await loadFonts(p.custom);
  for(const f of rec.local || []) addUpload({family: f.family, v: f.v, pseudo: f.pseudo, bytes: f.bytes});
  if((rec.local || []).length) refreshFontSelect();
  holdDraft(id); saved_.set(id, {rev:-1, bytes:null});
  const ok = await loadFile(new File([pdf.bytes], rec.name + '.pdf', {type:'application/pdf'}), p, {draftId: id, dirty: true, driveId: rec.driveId});
  if(!ok){ releaseDraft(id); saved_.delete(id); throw new Error('file draf gagal dibuka'); }
  if(rec.driveId){ if(!rec.driveSame) state.driveBytes = null; markCloud(); }
  await ensureFonts(allBlocks());
}
const ago = t => new Date(t).toLocaleString('id-ID', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
async function offerDrafts(asked){
  let list;
  try{ list = await looseDrafts(); }catch(err){ console.warn(err); if(asked) toast('Draf nggak bisa dibaca di browser ini'); return; }
  const old = $('#draftModal'); if(old) old.remove();
  if(!list.length){ if(asked) toast('Nggak ada draf yang perlu dipulihkan'); return; }
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'draftModal';
  m.innerHTML = '<div class="sheet"><h3>Draf yang belum disimpan</h3><p class="note">Tersimpan di browser ini saja. Draf hilang sendiri setelah dokumennya diunduh, disimpan ke Drive, atau tabnya ditutup.</p><div class="drafts"></div><div class="row end"><button class="btn" data-a="later">Nanti</button></div></div>';
  const box = m.querySelector('.drafts');
  list.forEach(x => {
    const row = document.createElement('div'); row.className = 'd';
    row.innerHTML = '<div><b></b><small></small></div><button class="btn" data-a="drop">Buang</button><button class="btn primary" data-a="open">Pulihkan</button>';
    row.querySelector('b').textContent = x.name;
    row.querySelector('small').textContent = x.pages + ' halaman · ' + ago(x.at);
    const gone = () => { row.remove(); if(!box.children.length) m.remove(); };
    row.querySelector('[data-a=drop]').onclick = async () => { if(!confirm('Buang draf "' + x.name + '"? Nggak bisa dikembalikan.')) return; await dropDraft(x.id); gone(); };
    row.querySelector('[data-a=open]').onclick = async () => {
      if(isBusy()) return;
      row.querySelectorAll('button').forEach(b => b.disabled = true);
      try{ await openDraft(x.id); m.hidden = true; gone(); toast('Draf dipulihkan. Jangan lupa unduh atau simpan', 4000); if(box.children.length) offerDrafts(); }
      catch(err){ console.error(err); toast('Gagal memulihkan: ' + err.message, 5000); row.querySelectorAll('button').forEach(b => b.disabled = false); }
    };
    box.appendChild(row);
  });
  m.querySelector('[data-a=later]').onclick = () => m.remove();
  document.body.appendChild(m);
}
