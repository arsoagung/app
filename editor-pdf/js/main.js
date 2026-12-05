/* Editor PDF: keyboard dan inisialisasi (harus dimuat paling akhir) */

$('#btnTable').onclick = () => { const q = tableOfSel(); if(q) copyTable(q, true); };

/* ================= keyboard ================= */
document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if(!$('#signModal').hidden){ if(e.key === 'Escape') $('#signModal').hidden = true; if(mod && k === 's') e.preventDefault(); return; }
  if(mod && k === 's'){
    e.preventDefault();
    if(e.shiftKey) state.fh = null;   // ⇧⌘S = simpan sebagai (pilih lokasi lagi)
    exportPdf();
    return;
  }
  if(mod && k === 'o'){ e.preventDefault(); $('#fileIn').click(); return; }
  if(!state.pdf || atHome()) return;
  if(mod && !e.altKey){
    if(k === 'p'){ e.preventDefault(); printPdf(); return; }
    if(k === 'f' && !e.shiftKey){ e.preventDefault(); openFind(); return; }
    if(k === 'g'){ e.preventDefault(); if(find) findStep(e.shiftKey ? -1 : 1); else openFind(); return; }
    if(k === '=' || k === '+'){ e.preventDefault(); zoom(1.15); return; }
    if(k === '-' || k === '_'){ e.preventDefault(); zoom(1 / 1.15); return; }
    if(k === '0'){ e.preventDefault(); zoomTo(1); return; }
    if(k === 'u' && state.selSet.some(o => !o.kind)){ if(!e.defaultPrevented){ e.preventDefault(); toggleUnderline(); } return; }
  }
  if(mod && k === 'z'){ e.preventDefault(); if(e.shiftKey) redo(); else undo(); return; }
  if(mod && k === 'y'){ e.preventDefault(); redo(); return; }
  const a = document.activeElement;
  if(a && (a.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))) return;
  if(k === 'v' && !mod && !e.altKey){ setTool('select'); return; }
  if(k === 'e' && !mod && !e.altKey){ e.preventDefault(); setTool('edit'); return; }
  if(e.key === 'Escape' && find){ closeFind(); return; }
  if(e.key === 'Escape'){ if(state.tool && state.tool !== 'select') setTool(null); else { clearSel(); getSelection().removeAllRanges(); } return; }
  if(mod && !e.altKey){
    const textPicked = !getSelection().isCollapsed;
    if(k === 'd' && state.selSet.length){ e.preventDefault(); duplicateSel(); return; }
    if((k === 'c' || k === 'x') && state.selSet.length && !textPicked){
      if(k === 'x' ? cutSel() : copySel()) e.preventDefault();
      return;
    }
    if(k === 'v' && clip){ e.preventDefault(); pasteClip(); return; }
  }
  if(!state.selSet.length || mod) return;
  if(e.key === 'Delete' || e.key === 'Backspace'){ e.preventDefault(); deleteSelected(); return; }
  const dir = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,1], ArrowDown:[0,-1]}[e.key];
  if(dir){
    e.preventDefault();
    const st = e.shiftKey ? 10 : 1;
    state.selSet.forEach(o => {
      o.x += dir[0] * st; o.y += dir[1] * st;
      if(o.kind) styleShape(o); else { o.edited = true; styleBlock(o); }
    });
    markDirty();
  }
});

/* font: koleksi upload, plus font komputer kalau izinnya sudah pernah diberikan */
libTx('readonly', st => st.getAll()).then(rs => { rs.forEach(addUpload); if(rs.length) fontsChanged(); }).catch(e => console.warn(e));
if(navigator.permissions) navigator.permissions.query({name:'local-fonts'}).then(p => {
  if(p.state !== 'granted') return;
  loadMacFonts();
  addEventListener('pointerdown', () => loadMacFonts(), {once:true, capture:true});
}).catch(() => {});
