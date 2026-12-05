/* Editor PDF: isi baris titik-titik (formulir tanpa kolom isian bawaan) */

// isian disimpan di state.form bareng isian formulir, jadi undo, tab, draf, dan riwayat ikut otomatis
const isDot = k => k.startsWith('~dot:');
const DOT_LIFT = .15, DOT_PAD = 1.5, DOT_MIN = 5;   // naik dari garis titik (x ukuran huruf), jarak kiri, huruf terkecil (pt)
const DOT_RUN = /(?:[…_]|\.{2,}|·{3,})(?:[…._·]| (?=[…._·]))*/g;
const dotWeight = s => [...s].reduce((n, c) => n + (c === '…' ? 3 : c === '_' ? 2 : c === ' ' ? 0 : 1), 0);
const dotCache = new WeakMap(), measurer = document.createElement('canvas').getContext('2d');

function dotFont(page, content, fontName){
  let name = '';
  try{ name = page.commonObjs.get(fontName).name || ''; }catch(e){}
  // font aslinya dipakai kalau ada yang utuh (dari komputer / upload); bawaan dokumen biasanya nggak lengkap hurufnya
  const real = matchFamily(name.replace(/^[A-Z]{6}\+/, '')), f = real && fams.get(real);
  if(f && (f.mac[0] || f.up[0])) return 'l:' + real;
  const gen = (content.styles[fontName] || {}).fontFamily || '';
  if(/calibri|carlito/i.test(name)) return 'Carlito';
  return (/times|serif|georgia|garamond|cambria|roman|bookman/i.test(name) && !/sans/i.test(name)) || gen === 'serif' ? 'Tinos' : 'Arimo';
}
// satukan potongan teks yang sebaris, lengkap dengan posisi tiap hurufnya
function textRows(content){
  const items = content.items.filter(it => {
    const t = it.transform; if(!it.str || !t) return false;
    const fs = Math.hypot(t[0], t[1]); return fs && t[0] > 0 && Math.abs(t[1]) <= fs * .1;
  }).sort((a, b) => Math.round(b.transform[5]) - Math.round(a.transform[5]) || a.transform[4] - b.transform[4]);
  const rows = []; let row = null;
  for(const it of items){
    const x = it.transform[4], y = it.transform[5], fs = Math.hypot(it.transform[0], it.transform[1]);
    if(!row || Math.abs(y - row.y) > 1.5 || x - row.end > fs * 1.2 || x < row.end - fs){ row = {y, end:x, text:'', xs:[], items:[]}; rows.push(row); }
    else if(x - row.end > fs * .25){ row.text += ' '; row.xs.push(row.end); row.items.push(it); }
    measurer.font = `100px "${it.fontName}", sans-serif`;
    const total = measurer.measureText(it.str).width || 1;
    for(let i = 0; i < it.str.length; i++){ row.text += it.str[i]; row.xs.push(x + it.width * measurer.measureText(it.str.slice(0, i)).width / total); row.items.push(it); }
    row.end = x + it.width;
  }
  return rows;
}
function findDots(page, content){
  const out = [], rows = textRows(content);
  const add = (r, it, x, w) => {
    const fs = Math.hypot(it.transform[0], it.transform[1]);
    out.push({x, y:r.y, w, fs, font: dotFont(page, content, it.fontName)});
  };
  for(const r of rows){
    for(const m of r.text.matchAll(DOT_RUN)){
      if(dotWeight(m[0]) < 8) continue;
      const a = m.index, b = a + m[0].length, x = r.xs[a], w = (b < r.text.length ? r.xs[b] : r.end) - x;
      if(w >= 24) add(r, r.items[a], x, w);
    }
  }
  // "NIP." di bawah nama penanda tangan nggak punya titik-titik: kolomnya mengikuti lebar baris nama di atasnya
  for(const r of rows){
    const m = r.text.match(/^\s*NIP\s*[.:]?\s*/);
    if(!m || m[0].length !== r.text.length) continue;
    const left = r.xs[r.text.indexOf('N')];
    const up = out.find(d => d.y > r.y && d.y - r.y < d.fs * 2.5 && d.x < left + 60 && d.x + d.w > r.end + 24);
    if(up) add(r, r.items[r.items.length - 1], r.end + 3, up.x + up.w - r.end - 3);
  }
  // baris yang sudah ada tulisan di atas titik-titiknya (misalnya hasil unduhan) nggak ditawari lagi
  const filled = d => content.items.some(it => {
    const s = (it.str || '').replace(/[…._· ]/g, ''); if(!s) return false;
    const x = it.transform[4], up = it.transform[5] - d.y;
    return up > .8 && up < d.fs * .45 && x < d.x + d.w - 2 && x + it.width > d.x + 2;
  });
  return out.filter(d => !filled(d)).sort((a, b) => b.y - a.y || a.x - b.x);
}
function dotsOf(page){
  let p = dotCache.get(page);
  if(!p) dotCache.set(page, p = Promise.all([page.getTextContent(), widgetsOf(page)]).then(([content, widgets]) =>
    findDots(page, content).filter(d => !widgets.some(a => a.rect[0] < d.x + d.w && a.rect[2] > d.x && a.rect[1] < d.y + d.fs && a.rect[3] > d.y))));
  return p;
}
async function hasDots(pdf){
  for(let i = 1; i <= Math.min(pdf.numPages, 10); i++){
    const c = await (await pdf.getPage(i)).getTextContent();
    if([...c.items.map(it => it.str || '').join('').matchAll(DOT_RUN)].some(m => dotWeight(m[0]) >= 12)) return true;
  }
  return false;
}

const dotKey = (n, d) => `~dot:${n}:${Math.round(d.x)}:${Math.round(d.y)}`;
const dotFits = (d, t) => { measurer.font = `100px ${cssFamily(d.font)}`; return measurer.measureText(t).width / 100 * DOT_MIN <= d.w - DOT_PAD * 2; };
function dotSize(d, t){
  measurer.font = `100px ${cssFamily(d.font)}`;
  const w = measurer.measureText(t).width / 100;
  return w ? Math.max(DOT_MIN, Math.min(d.fs, (d.w - DOT_PAD * 2) / w)) : d.fs;
}
function paintDot(el){
  const v = state.form[el.dataset.key], t = v ? v.t : '';
  el.classList.toggle('set', !!t);
  if(el.value !== t) el.value = t;
  el.style.fontSize = dotSize(el.dot, t) * el.scale + 'px';
}
function makeDot(n, d, dot){
  const vp = d.vp, s = vp.scale, sh = tableShift(plans[n], dot.y), el = document.createElement('input');
  const p = vp.convertToViewportPoint(dot.x, dot.y - sh + dot.fs * DOT_LIFT), h = dot.fs * 1.35 * s;
  el.type = 'text'; el.className = 'ff dot'; el.spellcheck = false; el.autocomplete = 'off';
  el.dataset.key = dotKey(n, dot); el.dot = dot; el.scale = s;
  el.title = 'Klik buat mengisi (Tab ke baris berikutnya)'; el.setAttribute('aria-label', 'Isian titik-titik');
  // garis dasar huruf = tengah kotak + 0,35 x ukuran huruf
  Object.assign(el.style, {left: p[0] + 'px', top: (p[1] - h / 2 - dot.fs * .35 * s) + 'px', width: dot.w * s + 'px', height: h + 'px',
    lineHeight: h + 'px', padding: `0 ${DOT_PAD * s}px`, fontFamily: cssFamily(dot.font)});
  el.addEventListener('mousedown', e => { e.stopPropagation(); if(state.selSet.length) clearSel(); });
  el.addEventListener('input', () => {
    // sudah sekecil-kecilnya tapi masih lewat garis: ketikan terakhir ditolak
    const before = (state.form[el.dataset.key] || {}).t || '';
    if(el.value.length > before.length && !dotFits(dot, el.value)){ el.value = before; toast('Barisnya sudah penuh'); return; }
    if(el.value) state.form[el.dataset.key] = {page:n, ...dot, t: el.value};
    else delete state.form[el.dataset.key];
    paintDot(el); markDirty();
  });
  el.addEventListener('keydown', e => {
    if(e.key === 'Escape'){ el.blur(); return; }
    if(e.key !== 'Enter' && e.key !== 'Tab') return;
    const all = [...document.querySelectorAll('#pages .ff.dot')], next = all[all.indexOf(el) + (e.shiftKey ? -1 : 1)];
    e.preventDefault();
    if(next){ next.focus(); next.scrollIntoView({block:'nearest'}); } else el.blur();
  });
  paintDot(el);
  return el;
}
async function mountDots(n){
  const d = state.dom[n], layer = d && d.layer, pdf = state.pdf; if(!layer) return;
  const list = await dotsOf(state.pageObjs[n]); if(!list.length) return;
  await ensureFonts([...new Set(list.map(x => x.font))].map(font => ({font, bold:false, italic:false})));
  if(state.pdf !== pdf || state.dom[n] !== d || d.layer !== layer) return;
  layer.querySelectorAll('.ff.dot').forEach(x => x.remove());
  const before = layer.querySelector('.sh,.cv,.tb');
  list.forEach(dot => layer.insertBefore(makeDot(n, d, dot), before));
}
