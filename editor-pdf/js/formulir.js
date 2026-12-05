/* Editor PDF: isi formulir PDF (kolom isian bawaan / AcroForm) */

const fieldCache = new WeakMap(), annotCache = new WeakMap();
// hanya kolom yang terdaftar di formulir dokumen: halaman hasil gabung kehilangan daftarnya, jadi nggak bisa disimpan
function fieldNames(pdf){
  let p = fieldCache.get(pdf);
  if(!p) fieldCache.set(pdf, p = pdf.getFieldObjects().then(o => new Set(Object.keys(o || {}).filter(k => o[k].some(f => f.type !== 'signature' && f.type !== 'button')))).catch(() => new Set()));
  return p;
}
const hasFields = pdf => fieldNames(pdf).then(s => s.size > 0);
const hasForm = () => !!state.form && Object.keys(state.form).length > 0;

function widgetsOf(page){
  let p = annotCache.get(page);
  if(!p) annotCache.set(page, p = page.getAnnotations().then(list => list.filter(a => a.subtype === 'Widget' && a.fieldName && !a.readOnly && !a.hidden && !a.pushButton && ['Tx','Btn','Ch'].includes(a.fieldType))));
  return p;
}
const asText = v => Array.isArray(v) ? v[0] || '' : v || '';
const fieldValue = a => a.fieldName in state.form ? state.form[a.fieldName] : a.checkBox || a.radioButton ? asText(a.fieldValue) || 'Off' : asText(a.fieldValue);
const onValue = a => a.radioButton ? a.buttonValue : a.exportValue || 'Yes';

function paintField(el){
  const a = el.ann, v = fieldValue(a);
  el.classList.toggle('set', a.fieldName in state.form);
  if(el.tagName === 'BUTTON'){ const on = v === onValue(a); el.classList.toggle('on', on); el.setAttribute('aria-checked', on); }
  else if(el.value !== v) el.value = v;
}
function setField(a, v){
  state.form[a.fieldName] = v;
  document.querySelectorAll('.ff:not(.dot)').forEach(el => { if(el.ann.fieldName === a.fieldName) paintField(el); });
  markDirty();
}
function makeField(d, a){
  let el;
  if(a.fieldType === 'Btn'){
    el = document.createElement('button'); el.type = 'button';
    el.setAttribute('role', a.radioButton ? 'radio' : 'checkbox'); if(a.radioButton) el.classList.add('radio');
    el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
    el.onclick = () => setField(a, fieldValue(a) === onValue(a) ? 'Off' : onValue(a));
  }else if(a.fieldType === 'Ch'){
    el = document.createElement('select');
    [{exportValue:'', displayValue:''}, ...(a.options || [])].forEach(o => el.add(new Option(o.displayValue, o.exportValue)));
    el.onchange = () => setField(a, el.value);
  }else{
    el = document.createElement(a.multiLine ? 'textarea' : 'input');
    if(!a.multiLine) el.type = 'text';
    if(a.maxLen > 0) el.maxLength = a.maxLen;
    el.spellcheck = false; el.autocomplete = 'off';
    el.style.textAlign = ['left','center','right'][a.textAlignment || 0];
    el.oninput = () => setField(a, el.value);
  }
  el.className = (el.className ? el.className + ' ' : '') + 'ff'; el.ann = a; el.title = a.alternativeText || a.fieldName; el.setAttribute('aria-label', el.title);
  const r = d.vp.convertToViewportRectangle(a.rect), w = Math.abs(r[2] - r[0]), h = Math.abs(r[3] - r[1]);
  const set = a.defaultAppearanceData && a.defaultAppearanceData.fontSize;
  Object.assign(el.style, {left: Math.min(r[0], r[2]) + 'px', top: Math.min(r[1], r[3]) + 'px', width: w + 'px', height: h + 'px',
    fontSize: (set ? set * d.vp.scale : Math.min(12 * d.vp.scale, h * (a.multiLine ? .4 : .66))) + 'px'});
  el.addEventListener('mousedown', e => { e.stopPropagation(); if(state.selSet.length) clearSel(); });
  paintField(el);
  return el;
}
async function mountForm(n){
  const d = state.dom[n], layer = d && d.layer, pdf = state.pdf; if(!layer) return;
  const names = await fieldNames(pdf); if(!names.size) return;
  const list = await widgetsOf(state.pageObjs[n]);
  if(state.pdf !== pdf || state.dom[n] !== d || d.layer !== layer) return;
  layer.querySelectorAll('.ff:not(.dot)').forEach(x => x.remove());
  // di bawah objek dan teks yang ditambahkan, jadi tanda tangan tetap bisa ditaruh di atas kolom
  const before = layer.querySelector('.sh,.cv,.tb');
  list.filter(a => names.has(a.fieldName)).forEach(a => layer.insertBefore(makeField(d, a), before));
}

/* ---------- tulis isian ke PDF hasil ---------- */
// ukuran huruf isian: ikut ukuran bawaan kolom; kalau otomatis dibatasi 12 pt (pdf-lib bakal membesarkannya sepenuh kotak). Dikecilkan kalau nggak muat
function fitSize(f, font, text){
  const da = [f.acroField, ...f.acroField.getWidgets()].map(x => x.getDefaultAppearance() || '').join(' ');
  const sizes = [...da.matchAll(/([\d.]+)\s+Tf/g)].map(m => +m[1]);
  const set = sizes.filter(s => s > 0).pop();
  const r = f.acroField.getWidgets()[0].getRectangle(), multi = !!f.isMultiline && f.isMultiline();
  const lines = s => text.split(/\r?\n/).reduce((n, line) => {
    let rows = 1, x = 0;
    for(const word of line.split(/(\s+)/)){ const w = font.widthOfTextAtSize(word, s); if(x && x + w > r.width - 6){ rows++; x = word.trim() ? w : 0; } else x += w; }
    return n + rows;
  }, 0);
  const fits = s => multi ? lines(s) * s * 1.4 <= r.height - 4 : font.widthOfTextAtSize(text, s) <= r.width - 6;
  let s = set || (multi ? 12 : Math.min(12, Math.max(5, r.height * .66)));
  if(set && fits(set)) return;
  while(s > 5 && !fits(s)) s -= .5;
  s = Math.max(5, s);
  f.setFontSize(s);
  // kotak yang punya pengaturan huruf sendiri mengalahkan pengaturan kolom
  f.acroField.getWidgets().forEach(w => { const d = w.getDefaultAppearance(); if(d) w.setDefaultAppearance(d.replace(/[\d.]+(\s+Tf)/g, s + '$1')); });
}
// flatten: halaman bakal disalin ke dokumen baru (daftar kolom nggak ikut), jadi isian dijadikan bagian halaman
async function fillForm(doc, flatten){
  const {PDFName, PDFHexString, PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown, PDFOptionList} = PDFLib;
  const form = doc.getForm(), failed = [];
  let font = null;
  const textFont = async () => font || (font = await doc.embedFont(await fontBytes('Arimo-Regular'), EMBED));
  for(const [name, v] of Object.entries(state.form).filter(x => !isDot(x[0]))){
    try{
      const f = form.getField(name);
      if(f instanceof PDFTextField){
        const max = f.getMaxLength();
        const text = max ? v.slice(0, max) : v, fnt = await textFont();
        f.setText(text); fitSize(f, fnt, text);
        f.updateAppearances(fnt);
      }else if(f instanceof PDFCheckBox || f instanceof PDFRadioGroup){
        f.acroField.dict.set(PDFName.of('V'), PDFName.of(v));
        f.acroField.getWidgets().forEach(w => { const on = w.getOnValue(); w.setAppearanceState(on && on.decodeText() === v ? on : PDFName.of('Off')); });
      }else if(f instanceof PDFDropdown || f instanceof PDFOptionList){
        f.acroField.dict.set(PDFName.of('V'), PDFHexString.fromText(v)); f.acroField.dict.delete(PDFName.of('I'));
        const fnt = await textFont();
        fitSize(f, fnt, v); f.updateAppearances(fnt);
      }
    }catch(err){ console.warn(name, err); failed.push(name); }
  }
  if(flatten){
    try{
      form.flatten({updateFieldAppearances: false});
      // buang rujukan kolom yang tertinggal, biar PDF hasilnya bersih
      doc.getPages().forEach(p => {
        const a = p.node.Annots(); if(!a) return;
        for(let i = a.size() - 1; i >= 0; i--) if(!doc.context.lookup(a.get(i))) a.remove(i);
      });
    }
    catch(err){ console.warn(err); throw new Error('formulir ini nggak bisa dikunci. Unduh dulu tanpa mengubah urutan halaman atau redaksi'); }
  }
  if(failed.length) throw new Error('kolom "' + failed[0] + '" nggak bisa diisi');
}
