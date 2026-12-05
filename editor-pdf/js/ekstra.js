/* Editor PDF: cetak, zoom pakai trackpad, putar gambar, menu klik kanan */

/* ================= cetak ================= */
let printing = false, printFrame = null;
async function printPdf(){
  if(!state.bytes || printing) return;
  if(navigator.pdfViewerEnabled === false){ toast('Chrome lo diset nggak nampilin PDF. Unduh dulu, lalu cetak dari file-nya', 5000); return; }
  if(ct) commit();
  printing = true;
  toast('Menyiapkan cetakan…', 20000);
  try{
    const built = hasChanges() ? await buildPdf() : null;
    const url = URL.createObjectURL(new Blob([built ? built.out : state.bytes], {type:'application/pdf'}));
    if(printFrame){ URL.revokeObjectURL(printFrame.src); printFrame.remove(); }
    const f = printFrame = document.createElement('iframe');
    f.id = 'printFrame'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('waktu habis')), 20000);
      f.onload = () => { clearTimeout(t); res(); };
      f.src = url; document.body.appendChild(f);
    });
    await new Promise(r => setTimeout(r, 300));   // penampil PDF butuh sebentar sebelum bisa dicetak
    f.contentWindow.focus(); f.contentWindow.print();
    toast(built && built.substituted ? 'Karakter di luar font bawaan diganti "?"' : 'Dialog cetak dibuka', 3000);
  }catch(err){ console.error(err); toast('Gagal menyiapkan cetakan. Coba Unduh, lalu cetak dari file-nya', 5000); }
  finally{ printing = false; }
}

/* ================= zoom: pinch trackpad / ⌘ + scroll ================= */
// zoom dengan titik (cx, cy) tetap di tempatnya
function zoomAt(f, cx, cy){
  const list = state.pages.map(p => state.dom[p.src]).filter(Boolean);
  const dist = d => { const r = d.div.getBoundingClientRect(); return cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0; };
  const at = list.reduce((a, d) => !a || dist(d) < dist(a) ? d : a, null); if(!at) return;
  const n = +at.div.dataset.n, r = at.div.getBoundingClientRect(), fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
  zoom(f);
  const r2 = state.dom[n].div.getBoundingClientRect();
  stage.scrollLeft += r2.left + fx * r2.width - cx;
  stage.scrollTop += r2.top + fy * r2.height - cy;
}
let pinch = null;
function pinchEnd(){
  const p = pinch; pinch = null; if(!p) return;
  const host = $('#pages'); host.style.transform = host.style.transformOrigin = '';
  if(Math.abs(p.k - 1) > .005) zoomAt(p.k, p.x, p.y); else $('#zoomLbl').textContent = Math.round(state.scale * 100) + '%';
}
addEventListener('wheel', e => {
  if(!(e.ctrlKey || e.metaKey) || !state.pdf || atHome()) return;
  e.preventDefault();
  const host = $('#pages');
  if(!pinch){
    const r = stage.getBoundingClientRect(), h = host.getBoundingClientRect();
    const x = Math.max(r.left, Math.min(r.right, e.clientX)), y = Math.max(r.top, Math.min(r.bottom, e.clientY));
    pinch = {k: 1, x, y};
    host.style.transformOrigin = (x - h.left) + 'px ' + (y - h.top) + 'px';
  }
  // selama dicubit cukup diperbesar tampilannya; halaman digambar ulang tajam begitu jari berhenti
  const step = Math.max(-40, Math.min(40, e.deltaY * (e.deltaMode ? 16 : 1)));
  pinch.k = Math.max(.5 / state.scale, Math.min(3 / state.scale, pinch.k * Math.exp(-step * .01)));
  host.style.transform = 'scale(' + pinch.k + ')';
  $('#zoomLbl').textContent = Math.round(state.scale * pinch.k * 100) + '%';
  clearTimeout(pinch.t); pinch.t = setTimeout(pinchEnd, 180);
}, {passive: false});

/* ================= putar gambar / tanda tangan ================= */
const normAng = a => { a = ((a % 360) + 540) % 360 - 180; return Math.round((a === -180 ? 180 : a) * 10) / 10; };
const turnables = () => state.selSet.filter(o => o.kind === 'img');
function setAngle(s, a){ a = normAng(a); if(a) s.ang = a; else delete s.ang; styleShape(s); }
function turnSel(d){   // d = null: luruskan
  const list = turnables(); if(!list.length) return;
  list.forEach(s => setAngle(s, d === null ? 0 : (s.ang || 0) + d));
  markDirty();
}
function startRotate(e, s){
  if(e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  const r = s.el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const at = ev => Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI, a0 = at(e), start = s.ang || 0;
  const mv = ev => {
    let a = start + at(ev) - a0;
    if(ev.shiftKey) a = Math.round(a / 15) * 15;
    else if(Math.abs(a - Math.round(a / 90) * 90) < 3) a = Math.round(a / 90) * 90;
    setAngle(s, a); s.el.dataset.ang = (s.ang || 0) + '°';
  };
  const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); delete s.el.dataset.ang; markDirty(); };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}

/* ================= klik kanan ================= */
function ctxItems(){
  const S = state.selSet, sh = shapesPicked(), wash = sh.filter(o => o.kind === 'rect' || o.kind === 'img'), text = S.filter(o => !o.kind), img = turnables();
  const items = [];
  if(S.length){
    items.push(['Potong', cutSel, {k:'⌘X'}], ['Salin', copySel, {k:'⌘C'}], ['Tempel', pasteClip, {k:'⌘V', if: !!clip}], ['Duplikat', duplicateSel, {k:'⌘D'}], ['Hapus', deleteSelected, {k:'Delete'}]);
    if(sh.length) items.push(0, ['Bawa ke depan', () => arrange(true)], ['Kirim ke belakang', () => arrange(false)]);
    if(wash.length) items.push(['Di belakang teks', press('#btnUnder'), {on: wash.every(o => o.under)}]);
    if(img.length) items.push(0, ['Putar 90° ke kanan', () => turnSel(90)], ['Putar 90° ke kiri', () => turnSel(-90)], ['Luruskan', () => turnSel(null), {if: img.some(o => o.ang)}]);
    if(text.length) items.push(0, ['Tebal', () => toggle('bold'), {k:'⌘B', on: text.every(b => b.bold)}], ['Miring', () => toggle('italic'), {k:'⌘I', on: text.every(b => b.italic)}], ['Garis bawah', toggleUnderline, {k:'⌘U', on: text.every(b => b.u)}]);
    if(tableOfSel() && !sh.length) items.push(0, ['Tambah baris di atas', () => rowEdit('above')], ['Tambah baris di bawah', () => rowEdit('below')], ['Hapus baris', () => rowEdit('del')], ['Salin tabel', press('#btnTable')]);
  }else{
    items.push(['Tempel', pasteClip, {k:'⌘V', if: !!clip}], ['Pilih semua objek di halaman ini', selectAll, {if: pageObjects().length > 0}], 0,
      ['Teks baru', press('#btnAdd')], ['Gambar…', press('#btnImg')], ['Tanda tangan', () => setTimeout(() => $('#btnSign').click())], 0,
      ['Cari dan ganti…', openFind, {k:'⌘F'}], ['Cetak…', printPdf, {k:'⌘P'}]);
  }
  return items;
}
const typingText = el => el && el === document.activeElement && el.isContentEditable;
// klik kanan jangan memindahkan fokus ke kotak teks yang belum diedit
stage.addEventListener('mousedown', e => {
  if(e.button !== 2 && !(MAC && e.ctrlKey)) return;
  const el = e.target.closest('.tb'); if(el && !typingText(el)) e.preventDefault();
}, true);
stage.addEventListener('contextmenu', e => {
  const page = e.target.closest('.page'); if(!page || !state.pdf) return;
  const n = +page.dataset.n, D = state.data[n]; if(!D) return;
  const el = e.target.closest('.tb,.sh');
  // lagi ngetik atau ada teks yang diblok: pakai menu bawaan Chrome
  if(!getSelection().isCollapsed || typingText(el)) return;
  e.preventDefault();
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const o = el && [...D.shapes, ...D.blocks].find(x => x.el === el);
  if(o){ if(!state.selSet.includes(o)) selectOnly(o); }
  else if(!e.target.closest('#mh,.wk')) clearSel();
  openContext(e.clientX, e.clientY, ctxItems());
});
stage.addEventListener('scroll', () => { if(openMenu === 'ctx') closeMenu(); }, {passive: true});
