/* Editor PDF: state, ikon, util, font, undo/redo */

/* ================= konstanta & state ================= */
const ASC = 0.905;   // posisi baseline dari atas kotak (x ukuran font)
const BOXH = 1.12;   // tinggi kotak (x ukuran font)
const ULINE = {y: .13, t: .055};   // garis bawah: jarak dari baseline dan tebalnya (x ukuran font)
const $ = s => document.querySelector(s);
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const state = {
  pdf:null, bytes:null, name:'dokumen',
  pageObjs:{},          // nomor halaman asli -> objek pdf.js
  pages:[],             // urutan tampil: [{src, rot}] (halaman yang dihapus nggak ada di sini)
  data:{},              // nomor asli -> {blocks:[], shapes:[]}
  dom:{}, scale:1.3, gen:0, stash:{},
  sel:null, selSet:[], tool:null, custom:[], observer:null,
  group:true, form:{}, fh:null, dirty:false, images:{}, thumbs:{}, fresh:false, altered:false, driveBytes:null,
  os: Math.min(window.devicePixelRatio || 1, 2)
};
let uidN = 0;

/* ================= ikon ================= */
const P = {
  dup:'<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.500V5a2 2 0 0 1 2-2h8.500A1.500 1.500 0 0 1 15 4.500V5"/><path d="M15 12.500v5M12.500 15h5"/>',
  agL:'<path d="M4 3v18"/><rect x="8" y="6" width="12" height="4" rx="1"/><rect x="8" y="14" width="7" height="4" rx="1"/>',
  agH:'<path d="M12 3v3M12 10v4M12 18v3"/><rect x="4" y="6" width="16" height="4" rx="1"/><rect x="7" y="14" width="10" height="4" rx="1"/>',
  agR:'<path d="M20 3v18"/><rect x="4" y="6" width="12" height="4" rx="1"/><rect x="9" y="14" width="7" height="4" rx="1"/>',
  agT:'<path d="M3 4h18"/><rect x="6" y="8" width="4" height="12" rx="1"/><rect x="14" y="8" width="4" height="7" rx="1"/>',
  agV:'<path d="M3 12h3M10 12h4M18 12h3"/><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="7" width="4" height="10" rx="1"/>',
  agB:'<path d="M3 20h18"/><rect x="6" y="4" width="4" height="12" rx="1"/><rect x="14" y="9" width="4" height="7" rx="1"/>',
  agDH:'<path d="M4 3v18M20 3v18"/><rect x="9.500" y="7" width="5" height="10" rx="1"/>',
  agDV:'<path d="M3 4h18M3 20h18"/><rect x="7" y="9.500" width="10" height="5" rx="1"/>',
  textedit:'<path d="M3 7V5h10v2"/><path d="M8 5v14"/><path d="M6 19h4"/><path d="M16 5h2a1 1 0 0 1 1 1 1 1 0 0 1 1-1h1"/><path d="M16 19h2a1 1 0 0 0 1-1 1 1 0 0 0 1 1h1"/><path d="M19 6v12"/>',
  textadd:'<path d="M3 7V5h11v2"/><path d="M8.5 5v14"/><path d="M6 19h5"/><path d="M18 13v7"/><path d="M14.5 16.5h7"/>',
  lines:'<line x1="4" y1="5" x2="20" y2="5"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="19" x2="14" y2="19"/><path d="M2 8.5h3M9 8.5h3M16 8.5h3M2 15.5h3M9 15.5h3M16 15.5h3" stroke-width="1"/>',
  cloudok:'<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/><polyline points="8.5 14 11 16.5 15.5 12"/>',
  edit:'<path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/>',
  cursor:'<path d="M5 3l14 7.5-6.2 1.6L10 18.5z"/><line x1="13" y1="12.5" x2="18" y2="19"/>',
  sign:'<path d="M3 17c3.5-1 6-9 8.5-9 2.2 0-1.8 9 .8 9 1.7 0 2.6-3.5 4.2-3.5 1.3 0 .8 2.5 4.5 2"/><line x1="3" y1="21" x2="21" y2="21"/>',
  fileplus:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/>',
  insert:'<path d="M14 2h4a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-3"/><path d="M6 7V4a2 2 0 0 1 2-2h6"/><line x1="2" y1="12" x2="13" y2="12"/><polyline points="9 8 13 12 9 16"/>',
  scissors:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
  cloud:'<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
  logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/>',
  panel:'<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="15" y1="3" x2="15" y2="21"/>',
  back:'<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
  chevron:'<polyline points="6 9 12 15 18 9"/>',
  upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  type:'<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
  bold:'<path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/>',
  under:'<path d="M7 4v7a5 5 0 0 0 10 0V4"/><line x1="5" y1="20" x2="19" y2="20"/>',
  rowUp:'<rect x="3" y="13" width="18" height="8" rx="1.5"/><path d="M12 2v7M8.5 5.5h7"/>',
  rowDown:'<rect x="3" y="3" width="18" height="8" rx="1.5"/><path d="M12 15v7M8.5 18.5h7"/>',
  rowDel:'<rect x="3" y="4" width="18" height="8" rx="1.5"/><path d="M9.5 16.5l5 5M14.5 16.5l-5 5"/>',
  layers:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  shrink:'<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  turn:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  up:'<polyline points="6 15 12 9 18 15"/>',
  close:'<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
  italic:'<line x1="19" y1="4" x2="10" y2="4"/><line x1="14" y1="20" x2="5" y2="20"/><line x1="15" y1="4" x2="9" y2="20"/>',
  minus:'<line x1="5" y1="12" x2="19" y2="12"/>',
  plus:'<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  reset:'<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
  file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 18v-6"/><path d="m9 15 3-3 3 3"/>',
  filebig:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  para:'<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="18" y2="18"/>',
  move:'<polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/>',
  undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  pages:'<rect x="3" y="3" width="7" height="18" rx="1.5"/><rect x="14" y="3" width="7" height="18" rx="1.5"/>',
  line:'<path d="M5 19L19 5"/>',
  crop:'<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M2 6h14a2 2 0 0 1 2 2v14"/>',
  zfront:'<rect x="8" y="8" width="12" height="12" rx="2" fill="currentColor"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>',
  zback:'<rect x="4" y="4" width="12" height="12" rx="2"/><path d="M20 9v9a2 2 0 0 1-2 2H9"/>',
  zunder:'<path d="M5 6V4h14v2M12 4v10M9 14h6"/><path d="M4 19h16" stroke-width="4" opacity=".45"/>',
  tablecopy:'<path d="M12 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"/><path d="M3 9.500h16M9 9.500V20"/><path d="M18 15v6M15 18h6"/>',
  square:'<rect x="4" y="5" width="16" height="14" rx="2"/>',
  pen:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  eyeoff:'<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
  rot:'<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  aL:'<line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/>',
  aC:'<line x1="18" y1="10" x2="6" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="18" y1="18" x2="6" y2="18"/>',
  aR:'<line x1="21" y1="10" x2="7" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="21" y1="18" x2="7" y2="18"/>',
  aJ:'<line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="10" x2="3" y2="10"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="21" y1="18" x2="3" y2="18"/>'
};
const svg = (p, s = 17) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
document.querySelectorAll('[data-i]').forEach(el => {
  const big = el.dataset.i === 'filebig';
  el.insertAdjacentHTML('afterbegin', svg(P[el.dataset.i], big ? 32 : (17)));
});

/* ================= util ================= */
let toastT;
function toast(msg, ms = 2600){
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
const hex = (r,g,b) => '#' + [r,g,b].map(v => v.toString(16).padStart(2,'0')).join('');
function hexRgb(h){ const n = parseInt(h.slice(1),16); return {r:(n>>16&255)/255, g:(n>>8&255)/255, b:(n&255)/255}; }
function rgba(h, a){ const c = hexRgb(h); return `rgba(${Math.round(c.r*255)},${Math.round(c.g*255)},${Math.round(c.b*255)},${a})`; }
// pengganti font Office (ukuran huruf setara), file-nya di fonts/ dan baru diambil kalau dipakai
const WEB = {Carlito:'sans-serif', Arimo:'Arial,sans-serif', Tinos:'"Times New Roman",serif'};
const VARIANT = ['Regular','Bold','Italic','BoldItalic'];
const fontData = {}, fontReady = {};
function fontBytes(file){
  return fontData[file] || (fontData[file] = fetch('fonts/' + file + '.ttf')
    .then(r => { if(!r.ok) throw new Error('font ' + file + ' gagal diambil'); return r.arrayBuffer(); })
    .then(b => new Uint8Array(b)).catch(e => { delete fontData[file]; throw e; }));
}

/* ---------- font asli: dari komputer (Chrome), upload sendiri, atau bawaan dokumen ---------- */
const fams = new Map();      // nama keluarga -> {mac, up, doc: [regular, bold, italic, bolditalic], cache, faces, pseudo}
let macFaces = [], macState = 0;   // 0 belum, 1 memuat, 2 siap
const norm = x => x.toLowerCase().replace(/[^a-z0-9]/g, '');
const isLocal = key => key.startsWith('l:');
function styleIdx(style){
  const t = norm(style || 'regular').replace(/oblique/g, 'italic').replace(/regular|book|roman|normal/g, '');
  return {'':0, bold:1, italic:2, bolditalic:3, italicbold:3}[t] ?? -1;
}
function famOf(name, pseudo){
  let f = fams.get(name);
  if(!f) fams.set(name, f = {mac:[], up:[], doc:[], cache:[], faces:[], pseudo: !!pseudo});
  return f;
}
const srcOf = (f, v) => f.mac[v] || f.up[v] || f.doc[v];
const pickStyle = (f, v) => [v, ...(v === 3 ? [1, 2] : []), 0, 1, 2, 3].find(i => srcOf(f, i));
function famBytes(name, v){
  const f = fams.get(name), i = pickStyle(f, v);
  return f.cache[i] || (f.cache[i] = Promise.resolve(srcOf(f, i)()).catch(e => { delete f.cache[i]; throw e; }));
}
function hasStyle(key, k){
  const f = fams.get(key.slice(2)); if(!f) return false;
  return !!(k === 'bold' ? srcOf(f, 1) || srcOf(f, 3) : srcOf(f, 2) || srcOf(f, 3));
}
function invalidate(name){
  const f = fams.get(name); if(!f) return;
  f.faces.forEach(x => document.fonts.delete(x)); f.faces = []; f.cache = []; delete fontReady['l:' + name];
}
const cssName = name => 'EP l ' + name.replace(/["\\]/g, '');
// macOS menyimpan sebagian font sebagai koleksi (.ttc); PDF butuh satu wajah huruf saja
function faceFromTTC(u8, ps){
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if(u8.length < 12 || dv.getUint32(0) !== 0x74746366) return u8;
  const list = fontkit.create(u8).fonts;
  const at = Math.max(0, list.findIndex(x => x.postscriptName === ps));
  const off = dv.getUint32(12 + 4 * at), n = dv.getUint16(off + 4), head = 12 + 16 * n;
  const recs = [...Array(n)].map((_, i) => off + 12 + 16 * i);
  const out = new Uint8Array(head + recs.reduce((t, r) => t + ((dv.getUint32(r + 12) + 3) & ~3), 0)), o = new DataView(out.buffer);
  out.set(u8.subarray(off, off + 12));
  let pos = head;
  recs.forEach((r, i) => {
    const from = dv.getUint32(r + 8), len = dv.getUint32(r + 12), w = 12 + 16 * i;
    out.set(u8.subarray(r, r + 8), w); o.setUint32(w + 8, pos); o.setUint32(w + 12, len);
    out.set(u8.subarray(from, from + len), pos); pos += (len + 3) & ~3;
  });
  return out;
}
async function loadMacFonts(){
  if(!window.queryLocalFonts || macState) return;
  macState = 1;
  try{
    const list = await window.queryLocalFonts();
    if(!list.length){ macState = 0; return; }
    for(const fd of list){
      if(!fd.family || fd.family[0] === '.') continue;
      let v = styleIdx(fd.style), name = fd.family;
      if(v < 0){ v = 0; name = fd.fullName; }     // Light, Medium, dll. berdiri sendiri
      famOf(name, name !== fd.family).mac[v] = async () => faceFromTTC(new Uint8Array(await (await fd.blob()).arrayBuffer()), fd.postscriptName);
      macFaces.push({ps: norm(fd.postscriptName), name});
    }
    macState = 2;
    [...fams.keys()].forEach(invalidate);
    fontsChanged();
  }catch(e){ console.warn(e); macState = 0; }
}
function matchFamily(src){
  if(!src) return null;
  src = src.replace(/-\d+$/, '');   // sebagian pembuat PDF menempel angka acak di belakang nama
  const n = norm(src), face = macFaces.find(f => f.ps === n);
  // Arial Unicode itu belasan MB sekali tanam; huruf latinnya sama dengan Arial
  if(n.startsWith('arialunicode') && fams.has('Arial')) return 'Arial';
  if(face) return face.name;
  const base = norm(src.split(/[,-]/)[0].replace(/(PSMT|PS|MT)$/, ''));
  for(const name of fams.keys()) if(norm(name) === base) return name;
  return null;
}
// teks yang belum disentuh selalu mengikuti font terbaik yang tersedia sekarang
function upgradeBlocks(blocks){
  let changed = false;
  for(const b of blocks){
    if(b.isNew || b.edited || !b.src) continue;
    const m = matchFamily(b.src), want = m ? 'l:' + m : (b.sub || b.font);
    if(b.font !== want){ b.font = want; if(b.def) b.def.font = want; changed = true; }
  }
  return changed;
}
const allBlocks = () => Object.values(state.data).flatMap(D => D.blocks);
async function fontsChanged(){
  refreshFontSelect();
  if(!state.pdf) return;
  upgradeBlocks(allBlocks());
  await ensureFonts(allBlocks());
  const typing = document.activeElement && document.activeElement.classList.contains('tb');
  if(!typing){ clearSel(); remountAll(); } else allBlocks().forEach(styleBlock);
  if(state.selSet.length) syncToolbar();
}
/* koleksi font upload, disimpan di browser ini */
function libTx(mode, fn){
  return new Promise((res, rej) => {
    const r = indexedDB.open('editorpdf-fonts', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('f', {keyPath:'id'});
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result, t = db.transaction('f', mode), q = fn(t.objectStore('f'));
      t.oncomplete = () => { db.close(); res(q.result); };
      t.onerror = () => { db.close(); rej(t.error); };
    };
  });
}
function addUpload(rec){ famOf(rec.family, rec.pseudo).up[rec.v] = () => rec.bytes; invalidate(rec.family); }

function ensureFont(key){
  if(isLocal(key)){
    const name = key.slice(2), f = fams.get(name);
    if(!f) return Promise.resolve();
    return fontReady[key] || (fontReady[key] = Promise.all(VARIANT.map(async (v, i) => {
      const ff = new FontFace(cssName(name), (await famBytes(name, i)).slice().buffer, {weight: i % 2 ? '700' : '400', style: i > 1 ? 'italic' : 'normal'});
      await ff.load(); document.fonts.add(ff); f.faces.push(ff);
    })).catch(e => { delete fontReady[key]; throw e; }));
  }
  if(!WEB[key]) return Promise.resolve();
  return fontReady[key] || (fontReady[key] = Promise.all(VARIANT.map(async (v, i) => {
    const ff = new FontFace('EP ' + key, (await fontBytes(key + '-' + v)).slice().buffer, {weight: i % 2 ? '700' : '400', style: i > 1 ? 'italic' : 'normal'});
    await ff.load(); document.fonts.add(ff);
  })).catch(e => { delete fontReady[key]; throw e; }));
}
const ensureFonts = blocks => Promise.all([...new Set(blocks.map(b => b.font))].map(ensureFont))
  .catch(e => { console.warn(e); toast('Ada font yang gagal dimuat', 4000); });

function cssFamily(key){
  if(isLocal(key)) return `"${cssName(key.slice(2))}",Arial,sans-serif`;
  if(WEB[key]) return `"EP ${key}",${WEB[key]}`;
  if(key === 'Times') return '"Times New Roman",Times,serif';
  if(key === 'Courier') return '"Courier New",Courier,monospace';
  if(key[0] === 'c' && state.custom[+key.slice(1)]) return `"${state.custom[+key.slice(1)].family}",sans-serif`;
  return 'Arial,Helvetica,sans-serif';
}

/* koordinat: layar -> lokal halaman (memperhitungkan putaran halaman) */
function toLocal(n, cx, cy){
  const d = state.dom[n], r = d.div.getBoundingClientRect(), ox = cx - r.left, oy = cy - r.top, w = d.vp.width, h = d.vp.height;
  switch(d.rot){ case 90: return [oy, h - ox]; case 180: return [w - ox, h - oy]; case 270: return [w - oy, ox]; default: return [ox, oy]; }
}
function localDelta(n, dx, dy){
  switch(state.dom[n].rot){ case 90: return [dy, -dx]; case 180: return [-dx, -dy]; case 270: return [-dy, dx]; default: return [dx, dy]; }
}
function pdfDelta(n, dx, dy){
  const vp = state.dom[n].vp, a = vp.convertToPdfPoint(0, 0), b = vp.convertToPdfPoint(dx, dy);
  return [b[0] - a[0], b[1] - a[1]];
}

/* ================= riwayat (undo / redo) ================= */
let history = [], hIdx = -1, ct = null;
const pickO = o => { const r = {}; for(const k in o) if(k !== 'el' && k !== 'cv' && k !== 'fl') r[k] = o[k]; return r; };
function snap(){
  const data = {};
  for(const n in state.data) data[n] = {blocks: state.data[n].blocks.map(pickO), shapes: state.data[n].shapes.map(pickO), tables: state.data[n].tables, gone: state.data[n].gone, tr: state.data[n].tr};
  return JSON.stringify({pages: state.pages, data, form: state.form});
}
function updateUndoBtns(){ $('#btnUndo').disabled = hIdx <= 0; $('#btnRedo').disabled = hIdx >= history.length - 1; }
function resetHistory(){ clearTimeout(ct); ct = null; history = [snap()]; hIdx = 0; updateUndoBtns(); }
function commit(){
  clearTimeout(ct); ct = null;
  if(!state.pdf) return;
  const s = snap(); if(s === history[hIdx]) return;
  history.splice(hIdx + 1); history.push(s);
  if(history.length > 100) history.shift();
  hIdx = history.length - 1; updateUndoBtns();
}
function commitSoon(){ clearTimeout(ct); ct = setTimeout(commit, 450); }
// halaman yang baru diekstrak itu belum pernah disentuh, jadi kondisi aslinya masuk ke semua snapshot lama
function registerExtracted(n){
  if(!history.length) return;
  const D = state.data[n], pr = {blocks: D.blocks.map(pickO), shapes: D.shapes.map(pickO), tables: D.tables};
  history = history.map(h => { const s = JSON.parse(h); if(!s.data[n]) s.data[n] = pr; return JSON.stringify(s); });
}
function markDirty(){ queueMicrotask(refreshTables); state.dirty = true; paintDirty(); markCloud(); commitSoon(); if(state.tool === 'select') refreshTextSoon(); }
function restore(str){
  const s = JSON.parse(str), prevSig = JSON.stringify(state.pages);
  state.pages = s.pages; state.data = {}; state.form = s.form || {};
  for(const n in s.data) state.data[n] = s.data[n];
  upgradeBlocks(allBlocks());
  clearSel();
  const ok = state.pages.every(p => { const d = state.dom[p.src]; return !d || !d.layer || state.data[p.src]; });
  if(prevSig !== JSON.stringify(state.pages) || !ok){ const st = stage.scrollTop; buildPages(); buildThumbs(); stage.scrollTop = st; }
  else remountAll();
  state.dirty = true; paintDirty(); markCloud();
}
function undo(){ if(ct) commit(); if(hIdx <= 0) return; hIdx--; restore(history[hIdx]); updateUndoBtns(); }
function redo(){ if(ct) commit(); if(hIdx >= history.length - 1) return; hIdx++; restore(history[hIdx]); updateUndoBtns(); }
$('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo;
