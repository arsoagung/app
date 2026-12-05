/* Editor PDF: cari dan ganti teks di semua halaman */

let find = null;   // {doc, hits, at, toolBefore, busy}
const fq = () => $('#findQ'), fr = () => $('#findR');

function findPattern(){
  const q = fq().value.trim(); if(!q) return null;
  // satu spasi di kotak cari cocok dengan spasi / ganti baris sepanjang apa pun
  const src = q.split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  return new RegExp(src, $('#findCase').classList.contains('on') ? 'g' : 'gi');
}
function findHits(){
  const re = findPattern(), hits = []; if(!re) return hits;
  for(const p of state.pages){
    const D = state.data[p.src]; if(!D) continue;
    // urut dari atas ke bawah, kiri ke kanan
    D.blocks.slice().sort((a, b) => Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x)
      .forEach(b => { for(const m of b.text.matchAll(re)) hits.push({n: p.src, id: b.id, i: m.index, len: m[0].length}); });
  }
  return hits;
}
const blockOf = h => h && state.data[h.n] && state.data[h.n].blocks.find(b => b.id === h.id);

// halaman yang belum pernah tampil belum dibaca teksnya
async function scanPages(){
  const todo = state.pages.filter(p => !state.data[p.src]), doc = cur.id;
  for(let k = 0; k < todo.length; k++){
    if(!find || cur.id !== doc) return false;
    if(todo.length > 2) toast('Membaca teks halaman ' + (k + 1) + ' / ' + todo.length + '…', 8000);
    await ensureData(todo[k].src);
  }
  if(todo.length > 2) toast('Semua halaman sudah dibaca', 1500);
  return !!find && cur.id === doc;
}

function clearMarks(){ document.querySelectorAll('.fhit').forEach(x => x.remove()); }
// kotak sorotan di atas potongan teks yang cocok
function paintHit(scroll){
  clearMarks();
  const h = find && find.hits[find.at], b = blockOf(h); if(!b) return;
  const d = state.dom[h.n]; if(!d) return;
  if(!d.layer || !b.el || !b.el.isConnected){ if(scroll) d.div.scrollIntoView({block:'center'}); return; }   // begitu halamannya tergambar, mountPage manggil lagi
  const walk = document.createTreeWalker(b.el, NodeFilter.SHOW_TEXT), rg = document.createRange();
  let node, pos = 0, started = false;
  while((node = walk.nextNode())){
    const end = pos + node.length;
    if(!started && h.i < end){ rg.setStart(node, h.i - pos); started = true; }
    if(started && h.i + h.len <= end){ rg.setEnd(node, h.i + h.len - pos); break; }
    pos = end;
  }
  const rects = started ? [...rg.getClientRects()] : [];
  let first = null;
  (rects.length ? rects : [b.el.getBoundingClientRect()]).forEach(r => {
    const a = toLocal(h.n, r.left, r.top), z = toLocal(h.n, r.right, r.bottom), m = document.createElement('div');
    m.className = 'fhit';
    Object.assign(m.style, {left: Math.min(a[0], z[0]) + 'px', top: Math.min(a[1], z[1]) + 'px', width: Math.abs(z[0] - a[0]) + 'px', height: Math.abs(z[1] - a[1]) + 'px'});
    d.layer.appendChild(m); first = first || m;
  });
  if(scroll && first) first.scrollIntoView({block:'center', inline:'nearest'});
}
function findCount(){
  const q = fq().value.trim(), n = find.hits.length;
  $('#findN').textContent = !q ? '' : n ? (find.at + 1) + ' / ' + n : 'Nggak ketemu';
  ['#findPrev','#findNext','#findOne','#findAll'].forEach(i => $(i).disabled = !n);
}
// hitung ulang (teks bisa sudah berubah), tetap di temuan yang sama kalau masih ada
function refind(){
  const old = find.hits[find.at];
  find.hits = findHits();
  let at = old ? find.hits.findIndex(h => h.id === old.id && h.i === old.i) : -1;
  if(at < 0){
    const order = state.pages.map(p => p.src), from = order.indexOf(old ? old.n : visiblePage());
    at = find.hits.findIndex(h => order.indexOf(h.n) > from || (order.indexOf(h.n) === from && (!old || blockOf(h).y < (blockOf(old) || {y: Infinity}).y)));
    if(at < 0) at = 0;
  }
  find.at = at;
}
async function runFind(){
  if(!find) return;
  const doc = cur.id;
  if(!await scanPages() || doc !== cur.id) return;
  find.hits = []; find.at = 0;
  find.hits = findHits();
  const order = state.pages.map(p => p.src), from = order.indexOf(visiblePage());
  const at = find.hits.findIndex(h => order.indexOf(h.n) >= from); find.at = at < 0 ? 0 : at;
  findCount(); paintHit(true);
}
function findStep(step){
  if(!find) return;
  const old = find.hits[find.at];
  refind();
  const same = old && find.hits[find.at] && find.hits[find.at].id === old.id && find.hits[find.at].i === old.i;
  if(find.hits.length && same) find.at = (find.at + step + find.hits.length) % find.hits.length;
  findCount(); paintHit(true);
}
function setText(b, text){
  b.text = text; b.edited = true;
  if(b.el){ b.el.textContent = text; styleBlock(b); }
}
async function replaceOne(){
  if(!find) return;
  refind();
  const h = find.hits[find.at], b = blockOf(h); if(!b) return;
  if(document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
  if(ct) commit();
  const rep = fr().value;
  setText(b, b.text.slice(0, h.i) + rep + b.text.slice(h.i + h.len));
  await ensureFonts([b]);
  markDirty(); commit();
  // lanjut ke temuan sesudah teks pengganti (kalau penggantinya mengandung kata yang dicari, nggak muter di situ)
  find.hits = findHits();
  const order = state.pages.map(p => p.src), here = order.indexOf(h.n), skip = new Set();
  find.hits.forEach((x, k) => { if(x.id === h.id && x.i < h.i + rep.length) skip.add(k); });
  let at = find.hits.findIndex((x, k) => !skip.has(k) && (x.id === h.id || order.indexOf(x.n) > here || (x.n === h.n && blockOf(x).y <= b.y)));
  find.at = at < 0 ? 0 : at;
  findCount(); requestAnimationFrame(() => paintHit(true));
}
async function replaceAll(){
  if(!find || find.busy) return;
  const re = findPattern(); if(!re) return;
  find.busy = true;
  try{
    if(!await scanPages()) return;
    if(document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
    if(ct) commit();
    const rep = fr().value, done = []; let n = 0;
    for(const p of state.pages) for(const b of state.data[p.src].blocks){
      const next = b.text.replace(re, () => { n++; return rep; });
      if(next !== b.text){ setText(b, next); done.push(b); }
    }
    if(!done.length){ toast('Nggak ada yang diganti'); return; }
    await ensureFonts(done);
    done.forEach(b => b.el && styleBlock(b));
    markDirty(); commit();   // satu kali ⌘Z membatalkan semuanya
    find.hits = findHits(); find.at = 0; findCount(); clearMarks();
    toast(n + ' teks diganti. ⌘Z buat batalin semuanya', 3500);
  }finally{ if(find) find.busy = false; }
}

function openFind(){
  if(!state.pdf || atHome()) return;
  const picked = getSelection().toString().trim();
  if(!find){
    find = {doc: cur.id, hits: [], at: 0, toolBefore: state.tool === 'select' ? 'select' : 'edit', busy: false};
    if(state.tool) setTool('edit');   // kotak teks harus tampil supaya bisa disorot dan diganti
  }
  $('#find').hidden = false;
  if(picked && !picked.includes('\n') && picked.length < 80) fq().value = picked;
  fq().focus(); fq().select();
  if(fq().value) runFind(); else findCount();
}
function closeFind(){
  if(!find) return;
  const back = find.toolBefore; find = null;
  $('#find').hidden = true; clearMarks();
  if(state.pdf && back === 'select' && !state.tool) setTool('select');
}
// dipanggil setiap halaman digambar ulang (zoom, ganti tab, urungkan)
function findRepaint(){
  if(!find) return;
  if(find.doc !== cur.id){ closeFind(); return; }
  requestAnimationFrame(() => paintHit(false));
}

let findT;
fq().oninput = () => { clearTimeout(findT); findT = setTimeout(runFind, 200); };
$('#findCase').onclick = () => { $('#findCase').classList.toggle('on'); runFind(); };
$('#findPrev').onclick = () => findStep(-1);
$('#findNext').onclick = () => findStep(1);
$('#findOne').onclick = replaceOne;
$('#findAll').onclick = replaceAll;
$('#findX').onclick = closeFind;
$('#find').addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if(mod && ['s','p','f','g','o'].includes(k)) return;   // tetap ditangani pintasan umum
  e.stopPropagation();
  if(e.key === 'Escape'){ e.preventDefault(); closeFind(); }
  else if(e.key === 'Enter' && e.target === fq()){ e.preventDefault(); clearTimeout(findT); if(find.hits.length && findPattern()) findStep(e.shiftKey ? -1 : 1); else runFind(); }
  else if(e.key === 'Enter' && e.target === fr()){ e.preventDefault(); replaceOne(); }
});
