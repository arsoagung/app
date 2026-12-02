/**
 * Belanja Superindo API (Google Apps Script web app)
 * Tampilan ada di GitHub Pages (belanja-superindo/index.html). Script ini cuma API.
 *
 * Semua request = POST, body JSON (Content-Type: text/plain biar tanpa preflight CORS):
 *   { token, action: 'read' }
 *   { token, action: 'setBudget', value: 1500000 }
 * `token` = access_token sesi Supabase (Google login). Dicek ke Supabase lewat rpc is_allowed(),
 * jadi whitelist-nya sama dengan app personal lain (tabel app_whitelist).
 *
 * Script property (Project Settings > Script properties):
 *   SHEET_ID   id spreadsheet "Rekap Belanja Superindo"
 *
 * Deploy: Execute as "Me", Who has access "Anyone". Aksesnya dijaga oleh pengecekan token.
 * PENTING: semua fungsi data berakhiran "_" dan tidak boleh ada file HTML yang disajikan.
 */
// URL & anon key Supabase memang publik (sama dengan shared/auth.js)
var SUPABASE_URL = 'https://kkrphmvdxxpzdglljoqa.supabase.co';
var SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtrcnBobXZkeHhwemRnbGxqb3FhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0NDExODIsImV4cCI6MjEwNzAxNzE4Mn0.eN7KzESeMbd2y-ZGq16G9WvFsYuvFOeHSAC72WPyGR0';

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    verify_(req.token);
    var out;
    switch (req.action) {
      case 'read':      out = readAll_(); break;
      case 'setBudget': out = setBudget_(req.value); break;
      default: throw new ApiError('Aksi tidak dikenal', 400);
    }
    return json_({ ok: true, data: out });
  } catch (err) {
    var known = err instanceof ApiError;
    if (!known) console.error((err && err.stack) || err);
    return json_({ ok: false, status: known ? err.status : 500,
      error: known ? err.message : 'Server error',
      // detail cuma muncul untuk request yang sudah lolos verifikasi atau gagal sebelum baca data
      detail: known ? undefined : String((err && err.message) || err).slice(0, 200) });
  }
}

// Buka URL di browser tidak menampilkan data apa pun
function doGet() { return json_({ ok: true, service: 'belanja-superindo' }); }

// Jalankan SEKALI dari editor untuk memberi izin (akses sheet + cek login ke Supabase)
function izin() {
  SpreadsheetApp.openById(prop_('SHEET_ID')).getName();
  UrlFetchApp.fetch(SUPABASE_URL + '/auth/v1/health', { headers: { apikey: SUPABASE_KEY }, muteHttpExceptions: true });
  console.log('Izin beres');
}

/* ---------------- auth ---------------- */
function ApiError(msg, status) { this.message = msg; this.status = status || 400; }
ApiError.prototype = Object.create(Error.prototype);

function verify_(token) {
  if (!token || typeof token !== 'string') throw new ApiError('Belum login', 401);
  var cache = CacheService.getScriptCache();
  var key = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  if (cache.get(key) === 'ok') return;

  var res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/is_allowed', {
    method: 'post', contentType: 'application/json', payload: '{}', muteHttpExceptions: true,
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token }
  });
  var code = res.getResponseCode();
  if (code === 401) throw new ApiError('Sesi habis, login lagi', 401);
  if (code !== 200) throw new ApiError('Gagal memeriksa akses (' + code + ')', 502);
  if (res.getContentText().trim() !== 'true') throw new ApiError('Akun ini tidak diizinkan', 403);
  cache.put(key, 'ok', 300); // cache 5 menit
}

function prop_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v) throw new Error('Script property belum diisi: ' + k);
  return v;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- data ---------------- */
function readAll_() {
  var ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  SpreadsheetApp.flush();
  var tz = ss.getSpreadsheetTimeZone(); // tanggal diformat pakai zona sheet supaya tidak geser hari

  var receipts = rows_(ss, 'Transaksi', ['No Struk', 'Tanggal', 'Jam', 'Cabang', 'Cara Bayar', 'Total Dibayar', 'Hemat'])
    .filter(function (r) { return r.v['No Struk'] !== '' && r.v['Tanggal'] !== ''; })
    .map(function (r) {
      return {
        no: String(r.v['No Struk']), date: iso_(r.v['Tanggal'], tz), time: r.d['Jam'],
        branch: r.d['Cabang'], pay: r.d['Cara Bayar'],
        store: String(r.v['Toko'] || 'Superindo'),
        ship: num_(r.v['Biaya Kirim']), service: num_(r.v['Biaya Layanan']), voucher: Math.abs(num_(r.v['Diskon Voucher'])),
        paid: num_(r.v['Total Dibayar']), saved: Math.abs(num_(r.v['Hemat']))
      };
    });

  var items = rows_(ss, 'Detail Item', ['No Struk', 'Tanggal', 'Nama di Struk', 'Kategori', 'Qty', 'Satuan',
      'Harga (per pcs atau kg)', 'Diskon', 'Catatan', 'Total'])
    .filter(function (r) { return r.v['Nama di Struk'] !== '' && r.v['Tanggal'] !== ''; })
    .map(function (r) {
      return {
        no: String(r.v['No Struk']), date: iso_(r.v['Tanggal'], tz), name: String(r.v['Nama di Struk']),
        std: String(r.v['Produk Standar'] || r.v['Nama di Struk']),
        cat: String(r.v['Kategori'] || 'Lainnya'), qty: num_(r.v['Qty']), unit: String(r.v['Satuan']),
        price: num_(r.v['Harga (per pcs atau kg)']), disc: Math.abs(num_(r.v['Diskon'])),
        check: String(r.v['Catatan']).trim().toLowerCase() === 'cek', total: num_(r.v['Total'])
      };
    });

  return {
    today: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd'),
    budget: getBudget_(),
    sheetUrl: ss.getUrl(),
    receipts: receipts,
    items: items
  };
}

function setBudget_(value) {
  var n = Math.round(Number(value));
  if (!isFinite(n) || n < 0 || n > 1e9) throw new ApiError('Angka jatah tidak valid');
  var props = PropertiesService.getScriptProperties();
  if (n === 0) props.deleteProperty('BUDGET'); else props.setProperty('BUDGET', String(n));
  return n;
}

function getBudget_() {
  return Number(PropertiesService.getScriptProperties().getProperty('BUDGET')) || 0;
}

// Baca tab berdasarkan NAMA header, jadi urutan kolom boleh berubah
function rows_(ss, name, need) {
  var sh = ss.getSheetByName(name);
  if (!sh) throw new Error('Tab tidak ditemukan: ' + name);
  var range = sh.getDataRange();
  var values = range.getValues(), shown = range.getDisplayValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  need.forEach(function (h) {
    if (head.indexOf(h) < 0) throw new Error('Kolom "' + h + '" tidak ada di tab ' + name);
  });
  return values.slice(1).map(function (row, i) {
    var v = {}, d = {};
    head.forEach(function (h, c) { v[h] = row[c]; d[h] = shown[i + 1][c]; });
    return { v: v, d: d };
  });
}

function num_(x) { var n = Number(x); return isFinite(n) ? n : 0; }

function iso_(x, tz) {
  if (x instanceof Date) return Utilities.formatDate(x, tz, 'yyyy-MM-dd');
  var m = String(x).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  throw new Error('Tanggal tidak terbaca: ' + x);
}
