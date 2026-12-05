/* Editor PDF: menu bar (File, Edit, dst.). Isinya cuma jalan pintas ke fungsi yang sudah ada */

const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const kb = s => MAC ? s : s.replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+');
const onDoc = () => !!state.pdf && !atHome();
const picks = () => onDoc() ? state.selSet : [];
const textSel = () => !getSelection().isCollapsed;
const typingIn = () => { const a = document.activeElement; return a && a.isContentEditable ? a : null; };
const shapesPicked = () => picks().filter(o => o.kind && o.kind !== 'redact');
const press = id => () => $(id).click();
const pageAt = () => state.pages.findIndex(p => p.src === visiblePage());
function goPage(step){
  const p = state.pages[pageAt() + step];
  if(p) state.dom[p.src].div.scrollIntoView({block:'start'});
}
function zoomTo(scale){ if(scale) zoom(scale / state.scale); }
function fitWidth(){
  const v = state.pageObjs[state.pages[Math.max(0, pageAt())].src].getViewport({scale:1});
  zoomTo((stage.clientWidth - 48) / v.width);
}
function menuCopy(cut){
  if(textSel()){ document.execCommand(cut ? 'cut' : 'copy'); return; }
  if(cut) cutSel(); else copySel();
}
async function menuPaste(){
  if(typingIn()){
    try{ document.execCommand('insertText', false, (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n')); }
    catch(e){ toast('Browser nggak ngasih akses clipboard. Pakai ' + kb('⌘V'), 4000); }
    return;
  }
  if(clip) pasteClip(); else toast('Belum ada objek yang disalin');
}
const pageObjects = () => { const D = onDoc() && state.data[visiblePage()]; return D ? [...D.shapes, ...D.blocks.filter(b => b.isNew)] : []; };
function selectAll(){
  const list = pageObjects(); if(!list.length) return;
  if(state.tool === 'select') setTool('edit');
  clearSel(); list.forEach(addSel);
}
function stepTab(step){ const i = tabs.indexOf(cur); switchTab(tabs[(i + step + tabs.length) % tabs.length]); }
function showKeys(){
  const rows = [['Buka PDF','⌘O'],['Unduh PDF','⌘S'],['Unduh ke lokasi lain','⇧⌘S'],['Cetak','⌘P'],['Cari dan ganti','⌘F'],['Temuan berikutnya / sebelumnya','⌘G  ⇧⌘G'],['Perbesar, perkecil, 100%','⌘+  ⌘−  ⌘0'],['Urungkan','⌘Z'],['Ulangi','⇧⌘Z'],['Salin, potong, tempel','⌘C  ⌘X  ⌘V'],['Duplikat objek','⌘D'],['Hapus objek','Delete'],['Panel halaman: pilih semua, salin, potong, tempel','⌘A  ⌘C  ⌘X  ⌘V'],['Panel halaman: hapus yang dipilih','Delete'],['Geser objek (10x pakai Shift)','Tombol panah'],['Tebal, miring, garis bawah','⌘B  ⌘I  ⌘U'],['Mode Pilih','V'],['Mode Edit teks','E'],['Batal alat / lepas pilihan','Esc']];
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'helpModal';
  m.innerHTML = '<div class="sheet keys"><h3>Pintasan keyboard</h3>' + rows.map(([a, k]) => '<div><span>' + a + '</span><kbd>' + kb(k) + '</kbd></div>').join('') + '<button class="btn primary">Tutup</button></div>';
  m.onclick = e => { if(e.target === m || e.target.closest('button')) m.remove(); };
  document.body.appendChild(m);
}

// tiap butir: [nama, aksi, {k: pintasan, if: boleh dipakai, on: sedang aktif}], 0 = pemisah
const MENUS = {
  File: () => [
    ['Buka PDF…', press('#fileIn'), {k:'⌘O'}],
    ['Halaman A4 baru', createBlank],
    ['Gabung PDF dan foto…', () => { showHome(); setMode('multi'); $('#multiIn').click(); }],
    ['Buka dari Google Drive', () => { showHome(); setMode('drive'); refreshList(); }],
    ['Pulihkan draf…', () => offerDrafts(true)],
    0,
    ['Simpan ke Drive', saveDrive, {if: onDoc()}],
    ['Unduh PDF', exportPdf, {k:'⌘S', if: onDoc()}],
    ['Unduh ke lokasi lain…', () => { state.fh = null; exportPdf(); }, {k:'⇧⌘S', if: onDoc()}],
    ['Unduh PDF rata (jadi gambar)…', () => openFlat(), {if: onDoc()}],
    ['Kompres PDF…', () => openCompress(), {if: onDoc()}],
    ['Unduh PNG (ZIP)', () => exportImages('png', true), {if: onDoc()}],
    ['Unduh JPG (ZIP)', () => exportImages('jpg', true), {if: onDoc()}],
    ['Unduh PDF per halaman (ZIP)', splitZip, {if: onDoc()}],
    ['Cetak…', printPdf, {k:'⌘P', if: onDoc()}],
    0,
    ['Ganti nama…', () => renameTab(cur), {if: onDoc()}],
    ['Tutup tab', () => closeTab(cur), {if: onDoc()}],
    ['Keluar akun', press('#btnOut')]
  ],
  Edit: () => [
    ['Urungkan', undo, {k:'⌘Z', if: onDoc() && !$('#btnUndo').disabled}],
    ['Ulangi', redo, {k:'⇧⌘Z', if: onDoc() && !$('#btnRedo').disabled}],
    0,
    ['Potong', () => menuCopy(true), {k:'⌘X', if: typingIn() ? textSel() : picks().length > 0}],
    ['Salin', () => menuCopy(false), {k:'⌘C', if: picks().length > 0 || textSel()}],
    ['Tempel', menuPaste, {k:'⌘V', if: onDoc() && (!!clip || !!typingIn())}],
    ['Duplikat', duplicateSel, {k:'⌘D', if: picks().length > 0}],
    ['Hapus', deleteSelected, {k:'Delete', if: picks().length > 0}],
    0,
    ['Pilih semua objek di halaman ini', selectAll, {if: pageObjects().length > 0}],
    ['Cari dan ganti…', openFind, {k:'⌘F', if: onDoc()}],
    ['Kembalikan teks asli', press('#btnReset'), {if: picks().some(o => !o.kind && !o.isNew && o.edited)}]
  ],
  Sisipkan: () => [
    ['Teks', press('#btnAdd'), {if: onDoc()}],
    ['Kotak', press('#btnRect'), {if: onDoc()}],
    ['Garis', press('#btnLine'), {if: onDoc()}],
    ['Sorot', press('#btnHl'), {if: onDoc()}],
    ['Gambar…', press('#btnImg'), {if: onDoc()}],
    ['Tanda tangan', press('#btnSign'), {if: onDoc()}],
    ['Potong area jadi gambar', press('#btnCrop'), {if: onDoc()}],
    ['Redaksi', press('#btnRedact'), {if: onDoc()}],
    0,
    ['Upload font…', press('#fontIn')]
  ],
  Objek: () => {
    const sh = shapesPicked(), wash = sh.filter(o => o.kind === 'rect' || o.kind === 'img'), text = picks().filter(o => !o.kind), n = picks().length;
    const align = (name, how, min) => [name, () => alignSel(how), {if: n >= min}];
    return [
      ['Bawa ke depan', press('#btnFront'), {if: sh.length > 0}],
      ['Kirim ke belakang', press('#btnBack'), {if: sh.length > 0}],
      ['Di belakang teks', press('#btnUnder'), {if: wash.length > 0, on: wash.length > 0 && wash.every(o => o.under)}],
      0,
      align('Rata kiri', 'left', 2), align('Rata tengah horizontal', 'hc', 2), align('Rata kanan', 'right', 2),
      align('Rata atas', 'top', 2), align('Rata tengah vertikal', 'vc', 2), align('Rata bawah', 'bottom', 2),
      align('Sebar jarak horizontal', 'dh', 3), align('Sebar jarak vertikal', 'dv', 3),
      0,
      ['Putar 90° ke kanan', () => turnSel(90), {if: onDoc() && turnables().length > 0}],
      ['Putar 90° ke kiri', () => turnSel(-90), {if: onDoc() && turnables().length > 0}],
      ['Luruskan', () => turnSel(null), {if: onDoc() && turnables().some(o => o.ang)}],
      0,
      ['Tebal', () => toggle('bold'), {k:'⌘B', if: text.length > 0}],
      ['Miring', () => toggle('italic'), {k:'⌘I', if: text.length > 0}],
      ['Garis bawah', toggleUnderline, {k:'⌘U', if: text.length > 0, on: text.length > 0 && text.every(b => b.u)}],
      ['Pecah per baris', splitLines, {if: n > 0 && !$('#btnSplitLines').hidden}],
      ['Gabung jadi paragraf', joinLines, {if: n > 0 && !$('#btnJoinLines').hidden}],
      0,
      ['Tambah baris di atas', () => rowEdit('above'), {if: n > 0 && !!tableOfSel()}],
      ['Tambah baris di bawah', () => rowEdit('below'), {if: n > 0 && !!tableOfSel()}],
      ['Hapus baris', () => rowEdit('del'), {if: n > 0 && !!tableOfSel()}],
      ['Salin tabel', press('#btnTable'), {if: n > 0 && !!tableOfSel()}]
    ];
  },
  Halaman: () => {
    const i = onDoc() ? pageAt() : -1, ok = i >= 0;
    return [
      ['Tambah halaman kosong', press('#btnBlank'), {if: ok}],
      ['Sisipkan PDF lain…', press('#btnInsert'), {if: ok}],
      ['Pisahkan jadi file baru', press('#btnSplit'), {if: ok}],
      0,
      ['Putar halaman ini 90°', () => rotatePage(i), {if: ok}],
      ['Pindah ke atas', () => movePage(i, i - 1), {if: ok && i > 0}],
      ['Pindah ke bawah', () => movePage(i, i + 1), {if: ok && i < state.pages.length - 1}],
      ...pageItems(),
      0,
      ['Halaman sebelumnya', () => goPage(-1), {if: ok && i > 0}],
      ['Halaman berikutnya', () => goPage(1), {if: ok && i < state.pages.length - 1}]
    ];
  },
  Tampilan: () => [
    ['Mode Pilih', () => setTool('select'), {k:'V', if: onDoc(), on: onDoc() && state.tool === 'select'}],
    ['Mode Edit teks', () => setTool('edit'), {k:'E', if: onDoc(), on: onDoc() && !state.tool}],
    0,
    ['Perbesar', press('#zIn'), {k:'⌘+', if: onDoc()}],
    ['Perkecil', press('#zOut'), {k:'⌘−', if: onDoc()}],
    ['Ukuran 100%', () => zoomTo(1), {k:'⌘0', if: onDoc()}],
    ['Pas lebar layar', fitWidth, {if: onDoc()}],
    0,
    ['Panel halaman', press('#btnSide'), {if: onDoc(), on: onDoc() && !$('#side').hidden}],
    ['Layar penuh', () => { if(document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }, {on: !!document.fullscreenElement}]
  ],
  Jendela: () => [
    ['Beranda', () => showHome(), {on: !!state.pdf && atHome()}],
    ['Tab sebelumnya', () => stepTab(-1), {if: onDoc() && tabs.length > 1}],
    ['Tab berikutnya', () => stepTab(1), {if: onDoc() && tabs.length > 1}],
    ...(tabs.length ? [0] : []),
    ...tabs.map(t => [tabVal(t, 'name'), () => switchTab(t), {on: t === cur && !atHome()}])
  ],
  Bantuan: () => [['Pintasan keyboard', showKeys]]
};

let openMenu = null;
const bar = $('#menubar');
function closeMenu(){
  openMenu = null;
  const p = $('#menuPop'); if(p) p.remove();
  bar.querySelectorAll('button').forEach(b => b.classList.remove('on'));
}
function buildPop(items){
  const pop = document.createElement('div'); pop.id = 'menuPop'; pop.className = 'mpop'; pop.setAttribute('role', 'menu');
  for(const it of items){
    if(!it){ pop.appendChild(document.createElement('hr')); continue; }
    const [label, run, o = {}] = it, b = document.createElement('button');
    b.setAttribute('role', 'menuitem'); b.disabled = o.if === false;
    b.innerHTML = '<i></i><span></span><kbd></kbd>';
    if(o.on) b.querySelector('i').innerHTML = svg('<polyline points="20 6 9 17 4 12"/>', 13);
    b.querySelector('span').textContent = label;
    b.querySelector('kbd').textContent = o.k ? kb(o.k) : '';
    b.onclick = () => { closeMenu(); run(); };
    pop.appendChild(b);
  }
  pop.addEventListener('mousedown', e => e.preventDefault());   // pilihan teks / objek jangan hilang
  pop.addEventListener('contextmenu', e => e.preventDefault());
  document.body.appendChild(pop);
  return pop;
}
function place(pop, x, y){
  pop.style.left = Math.max(6, Math.min(x, innerWidth - pop.offsetWidth - 6)) + 'px';
  pop.style.top = Math.max(6, Math.min(y, innerHeight - pop.offsetHeight - 6)) + 'px';
}
function showMenu(name, btn){
  closeMenu(); openMenu = name; btn.classList.add('on');
  $('#signPop').hidden = true; $('#dlMenu').hidden = true;
  const pop = buildPop(MENUS[name]()), r = btn.getBoundingClientRect();
  pop.style.top = r.bottom + 4 + 'px';
  pop.style.left = Math.max(6, Math.min(r.left, innerWidth - pop.offsetWidth - 6)) + 'px';
}
function openContext(x, y, items){
  closeMenu(); openMenu = 'ctx';
  $('#signPop').hidden = true; $('#dlMenu').hidden = true;
  place(buildPop(items), x, y);
}
Object.keys(MENUS).forEach(name => {
  const b = document.createElement('button'); b.textContent = name;
  b.addEventListener('mousedown', e => e.preventDefault());
  b.onclick = () => { if(openMenu === name) closeMenu(); else showMenu(name, b); };
  b.onmouseenter = () => { if(openMenu && openMenu !== name) showMenu(name, b); };
  bar.appendChild(b);
});
addEventListener('pointerdown', e => { if(openMenu && !e.target.closest('#menubar,#menuPop')) closeMenu(); }, true);
addEventListener('resize', closeMenu);
addEventListener('blur', closeMenu);
addEventListener('keydown', e => {
  const help = $('#helpModal');
  if(e.key === 'Escape' && (openMenu || help)){ e.preventDefault(); e.stopPropagation(); closeMenu(); if(help) help.remove(); return; }
  if(openMenu) closeMenu();
}, true);
