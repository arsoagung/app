/**
 * Editor PDF API (Google Apps Script web app)
 * Tampilan ada di GitHub Pages (editor-pdf/index.html). Script ini cuma API penyimpanan ke Drive.
 *
 * Semua request = POST, body JSON (Content-Type: text/plain biar tanpa preflight CORS):
 *   { token, action: 'list' }
 *   { token, action: 'load',   id }
 *   { token, action: 'save',   id?, name, pages, edit, thumb, pdf? }   // pdf cuma dikirim waktu dokumen baru
 *   { token, action: 'remove', id }
 * `token` = access_token sesi Supabase (Google login). Yang diterima CUMA email pemilik script.
 *
 * Isi Drive:  Editor PDF/<nama dokumen>/ asli.pdf, edit.json, thumb.jpg
 *
 * Script property (opsional):
 *   OWNER_EMAIL  isi kalau email login di aplikasi beda dengan akun yang men-deploy script
 *
 * Deploy: Execute as "Me", Who has access "Anyone". Aksesnya dijaga oleh pengecekan token.
 * PENTING: semua fungsi data berakhiran "_" dan tidak boleh ada file HTML yang disajikan.
 */
// URL & anon key Supabase memang publik (sama dengan shared/auth.js)
var SUPABASE_URL = 'https://kkrphmvdxxpzdglljoqa.supabase.co';
var SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtrcnBobXZkeHhwemRnbGxqb3FhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0NDExODIsImV4cCI6MjEwNzAxNzE4Mn0.eN7KzESeMbd2y-ZGq16G9WvFsYuvFOeHSAC72WPyGR0';
var ROOT_NAME = 'Editor PDF';

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    verify_(req.token);
    var out;
    switch (req.action) {
      case 'list':   out = list_(); break;
      case 'load':   out = load_(req.id); break;
      case 'save':   out = locked_(function () { return save_(req); }); break;
      case 'remove': out = locked_(function () { doc_(req.id).setTrashed(true); return true; }); break;
      default: throw new ApiError('Aksi tidak dikenal', 400);
    }
    return json_({ ok: true, data: out });
  } catch (err) {
    var known = err instanceof ApiError;
    if (!known) console.error((err && err.stack) || err);
    return json_({ ok: false, status: known ? err.status : 500,
      error: known ? err.message : 'Server error',
      detail: known ? undefined : String((err && err.message) || err).slice(0, 200) });
  }
}

// Buka URL di browser tidak menampilkan data apa pun
function doGet() { return json_({ ok: true, service: 'editor-pdf' }); }

// Jalankan SEKALI dari editor untuk memberi izin (Drive + cek login ke Supabase)
function izin() {
  console.log('Folder: ' + root_().getUrl());
  console.log('Pemilik: ' + owner_());
  UrlFetchApp.fetch(SUPABASE_URL + '/auth/v1/health', { headers: { apikey: SUPABASE_KEY }, muteHttpExceptions: true });
  console.log('Izin beres');
}

/* ---------------- auth ---------------- */
function ApiError(msg, status) { this.message = msg; this.status = status || 400; }
ApiError.prototype = Object.create(Error.prototype);

function owner_() {
  var v = PropertiesService.getScriptProperties().getProperty('OWNER_EMAIL') || Session.getEffectiveUser().getEmail();
  return String(v || '').trim().toLowerCase();
}

function verify_(token) {
  if (!token || typeof token !== 'string') throw new ApiError('Belum login', 401);
  var cache = CacheService.getScriptCache();
  var key = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  if (cache.get(key) === 'ok') return;

  var res = UrlFetchApp.fetch(SUPABASE_URL + '/auth/v1/user', {
    muteHttpExceptions: true, headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token }
  });
  var code = res.getResponseCode();
  if (code === 401 || code === 403) throw new ApiError('Sesi habis, login lagi', 401);
  if (code !== 200) throw new ApiError('Gagal memeriksa akses (' + code + ')', 502);
  var email = String(JSON.parse(res.getContentText()).email || '').toLowerCase();
  if (!email || email !== owner_()) throw new ApiError('Akun ini tidak boleh akses Drive', 403);
  cache.put(key, 'ok', 300); // cache 5 menit
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- data ---------------- */
function root_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('FOLDER_ID');
  if (id) {
    try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {}
  }
  var folder = DriveApp.createFolder(ROOT_NAME);
  props.setProperty('FOLDER_ID', folder.getId());
  return folder;
}

// folder dokumen HARUS anak langsung folder "Editor PDF", supaya API ini gak bisa nyentuh isi Drive lain
function doc_(id) {
  var folder = null;
  try { folder = DriveApp.getFolderById(String(id)); } catch (e) {}
  if (folder && !folder.isTrashed()) {
    var rootId = root_().getId(), parents = folder.getParents();
    while (parents.hasNext()) if (parents.next().getId() === rootId) return folder;
  }
  throw new ApiError('Dokumen tidak ditemukan', 404);
}

function file_(folder, name) {
  var it = folder.getFilesByName(name);
  return it.hasNext() ? it.next() : null;
}

function meta_(folder) {
  try { return JSON.parse(folder.getDescription() || '{}'); } catch (e) { return {}; }
}

function locked_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function list_() {
  var it = root_().getFolders(), out = [], cache = CacheService.getScriptCache();
  while (it.hasNext()) {
    var f = it.next(), m = meta_(f);
    if (f.isTrashed() || !m.updated) continue;
    var key = 'th_' + f.getId() + '_' + m.updated, thumb = cache.get(key);
    if (thumb === null) {
      var t = file_(f, 'thumb.jpg');
      thumb = t ? Utilities.base64Encode(t.getBlob().getBytes()) : '';
      if (thumb.length < 90000) cache.put(key, thumb, 21600);
    }
    out.push({ id: f.getId(), name: m.name || f.getName(), pages: m.pages || 0, updated: m.updated, thumb: thumb });
  }
  return out.sort(function (a, b) { return b.updated - a.updated; });
}

function load_(id) {
  var f = doc_(id), pdf = file_(f, 'asli.pdf'), edit = file_(f, 'edit.json');
  if (!pdf || !edit) throw new ApiError('File dokumen tidak lengkap', 404);
  return {
    name: meta_(f).name || f.getName(),
    pdf: Utilities.base64Encode(pdf.getBlob().getBytes()),
    edit: edit.getBlob().getDataAsString('UTF-8')
  };
}

function save_(req) {
  var name = String(req.name || 'dokumen').replace(/[\\\/]/g, '-').trim().slice(0, 120) || 'dokumen';
  if (typeof req.edit !== 'string' || !req.edit) throw new ApiError('Data edit kosong');
  var folder, isNew = !req.id;
  if (isNew) {
    if (!req.pdf) throw new ApiError('PDF asli tidak terkirim');
    folder = root_().createFolder(name);
  } else {
    folder = doc_(req.id);
    if (folder.getName() !== name) folder.setName(name);   // nama folder di Drive ikut ganti nama dokumen
  }

  try {
    if (isNew) folder.createFile(Utilities.newBlob(Utilities.base64Decode(req.pdf), 'application/pdf', 'asli.pdf'));
    var edit = file_(folder, 'edit.json');
    if (edit) edit.setContent(req.edit);
    else folder.createFile(Utilities.newBlob(req.edit, 'application/json', 'edit.json'));
    if (req.thumb) {
      var old = file_(folder, 'thumb.jpg');
      folder.createFile(Utilities.newBlob(Utilities.base64Decode(req.thumb), 'image/jpeg', 'thumb.jpg'));
      if (old) old.setTrashed(true);
    }
    var m = { name: name, pages: Number(req.pages) || 0, updated: Date.now() };
    folder.setDescription(JSON.stringify(m));
    return { id: folder.getId(), updated: m.updated };
  } catch (err) {
    if (isNew) folder.setTrashed(true);   // jangan tinggalkan dokumen setengah jadi
    throw err;
  }
}
