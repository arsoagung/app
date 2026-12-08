import { LEG_IDS, COURSE } from './config.js';

const svg = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const ICON = {
  play: svg('<path d="M8 5.5l10.5 6.5L8 18.5z"/>'),
  restart: svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.6-5.7"/><path d="M4 4.5V9h4.5"/>'),
  sound: svg('<path d="M4 9.5v5h3.5l5 3.8V5.7l-5 3.8z"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.6 6.5a7.5 7.5 0 0 1 0 11"/>'),
  hint: svg('<path d="M9.5 18h5M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
  mute: svg('<path d="M4 9.5v5h3.5l5 3.8V5.7l-5 3.8z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>'),
};

const KEYS = { q: 'LF', w: 'RF', a: 'LH', s: 'RH' };
const FILL = [
  [80, '#7bdc6a'],
  [60, '#c9e04f'],
  [40, '#ffc044'],
  [20, '#ff8a3d'],
  [0, '#ff4d4d'],
];

// Peringkat dari jarak sebelum jatuh
export function rankOf(distance, finished = false) {
  if (finished) return 'Kamu siap jadi Kuda!';
  if (distance >= 10) return 'Kamu hampir siap jadi Kuda!';
  if (distance >= 5) return 'Kamu mulai terbiasa jadi kuda!';
  return 'Kamu belum siap jadi kuda!';
}

import { cleanName, prettyName, preloadCertificate, renderCertificate } from './certificate.js';
import { submitScore, fetchTop, previewMessage } from './leaderboard.js';

export const fmtTime = (t = 0) => {
  const s = Math.floor(t);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const GREET = {
  pagi: ['Selamat Pagi, Calon Kuda!', 'Pagi, Kuda Pemula!', 'Pagi-pagi sudah mau jadi kuda?'],
  siang: ['Selamat Siang, Calon Kuda!', 'Siang Bolong, Siap Meringkik?', 'Siang, Kuda Baru!'],
  sore: ['Selamat Sore, Calon Kuda!', 'Sore-sore Enaknya Jadi Kuda', 'Sore, Kuda Pemula!'],
  malam: ['Selamat Malam, Calon Kuda!', 'Malam-malam Kok Jadi Kuda?', 'Kuda Insomnia, Selamat Datang!'],
};
const FALLS = ['Keserimpet!', 'Nyusruk!', 'Gdeblug!', 'Tersungkur!', 'Kesandung!', 'Kejungkel!', 'Nggedeblak!', 'Nyungsep!'];
// ikon "aha": bohlam menyala dengan percikan, solid tanpa outline
const FYI_ICON =
  '<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><path d="M16 5a8.5 8.5 0 0 0-4.6 15.7c.7.5 1.1 1.2 1.1 2V24h7v-1.3c0-.8.4-1.5 1.1-2A8.5 8.5 0 0 0 16 5z" fill="#ffb703"/><rect x="12.5" y="25" width="7" height="2.6" rx="1.3" fill="#b27f00"/><path d="M16 9.2a5.3 5.3 0 0 0-3.4 9.3" fill="none" stroke="#fff3c4" stroke-width="1.8" stroke-linecap="round" opacity=".9"/><path d="M26.5 6.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8zM5 8l.6 1.4 1.4.6-1.4.6L5 12l-.6-1.4L3 10l1.4-.6z" fill="#e8a000"/></svg>';
const FACTS = [
  'Kuda berjalan dengan pola empat ketukan: belakang kiri, depan kiri, belakang kanan, depan kanan. Persis urutan yang baru kamu mainkan.',
  'Saat berjalan, kuda selalu punya minimal dua kaki di tanah. Makanya jalan santai jauh lebih stabil daripada lari.',
  'Kuda mengangguk-angguk saat berjalan. Gerakan kepala dan leher itu membantunya menjaga keseimbangan.',
  'Kecepatan jalan kuda sekitar 6 km/jam. Ritmenya tetap, itulah sebabnya timing langkahmu tadi penting.',
  'Kuda punya empat gaya jalan utama: walk, trot, canter, dan gallop. Kamu baru menaklukkan yang paling pelan.',
];
function pickFact() {
  return FACTS[Math.floor(Math.random() * FACTS.length)];
}
function greeting() {
  const h = new Date().getHours();
  const k = h >= 4 && h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam';
  const a = GREET[k];
  return a[Math.floor(Math.random() * a.length)];
}

export class UI {
  constructor(h) {
    const gr = document.getElementById('greet');
    if (gr) gr.textContent = greeting();
    this.h = h;
    const $ = (id) => document.getElementById(id);
    this.el = {
      dist: $('v-dist'),
      time: $('v-time'),
      dFill: $('d-fill'),
      steps: $('v-steps'),
      score: $('v-score'),
      gait: $('v-gait'),
      stab: $('v-stab'),
      level: $('v-level'),
      fill: $('v-fill'),
      toast: $('toast'),
      toastT: $('toast-t'),
      toastS: $('toast-s'),
      restart: $('b-restart'),
      mute: $('b-mute'),
      intro: $('intro'),
      over: $('over'),
    };
    this.legBtn = {};
    document.querySelectorAll('.leg').forEach((b) => (this.legBtn[b.dataset.leg] = b));
    this.prev = {};
    this.keysDown = new Set();

    const track = document.getElementById('d-track');
    for (const m of COURSE.milestones) {
      const t = document.createElement('i');
      t.className = 'tick';
      t.style.left = `${(m / COURSE.finish) * 100}%`;
      track.appendChild(t);
    }

    this.setIcons();
    this.bind();
  }

  // ---------- Setup ----------
  setIcons() {
    document.getElementById('b-hint').innerHTML = ICON.hint;
    document.getElementById('h-badge').innerHTML = ICON.hint;
    this.el.restart.innerHTML = ICON.restart;
    this.setMuteIcon(this.h.isMuted());
  }

  setMuteIcon(m) {
    this.el.mute.innerHTML = m ? ICON.mute : ICON.sound;
  }

  bind() {
    const h = this.h;

    // --- tombol kaki: pointer events (mouse + touch + pen), tanpa delay 300ms ---
    for (const id of LEG_IDS) {
      const b = this.legBtn[id];
      const release = () => b.classList.remove('pressed');
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.classList.add('pressed');
        h.tap(id);
      });
      b.addEventListener('pointerup', release);
      b.addEventListener('pointercancel', release);
      b.addEventListener('pointerleave', release);
      b.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // --- anti-zoom iOS: double-tap, pinch, gesture ---
    let lastEnd = 0;
    document.addEventListener(
      'touchend',
      (e) => {
        const now = Date.now();
        if (now - lastEnd < 350) e.preventDefault();
        lastEnd = now;
      },
      { passive: false },
    );
    document.addEventListener('touchmove', (e) => e.touches.length > 1 && e.preventDefault(), { passive: false });
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu']) {
      document.addEventListener(ev, (e) => e.preventDefault());
    }

    // --- keyboard ---
    window.addEventListener('keydown', (e) => {
      if (this.certOpen) {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          this.certKey(e);
        }
        return;
      }
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (KEYS[k]) {
        e.preventDefault();
        this.keysDown.add(k);
        this.legBtn[KEYS[k]].classList.add('pressed');
        h.tap(KEYS[k]);
      } else if (k === 'escape') h.closeHint();
      else if (k === 'r') h.restart();
      else if (k === 'm') h.toggleMute();
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (KEYS[k]) {
        this.keysDown.delete(k);
        this.legBtn[KEYS[k]].classList.remove('pressed');
      }
    });
    window.addEventListener('blur', () => {
      for (const id of LEG_IDS) this.legBtn[id].classList.remove('pressed');
      this.keysDown.clear();
    });

    // --- tombol UI ---
    const click = (el, fn) => el.addEventListener('click', fn);
    click(document.getElementById('b-hint'), () => h.showHint());
    click(document.getElementById('b-hint-ok'), () => h.closeHint());
    click(this.el.restart, () => h.restart());
    click(this.el.mute, () => h.toggleMute());
    click(document.getElementById('b-start'), () => h.start());
    click(document.getElementById('b-retry'), () => h.restart());
    // ---- sertifikat: popup nama + keyboard layar (tidak memakai keyboard bawaan HP) ----
    const pop = document.getElementById('cert-pop');
    const kb = document.getElementById('kb');
    const text = document.getElementById('kb-text');
    const make = document.getElementById('b-make');
    this.certName = '';
    this.certOpen = false;
    const refresh = () => {
      text.textContent = prettyName(this.certName);
      make.disabled = !this.certName;
    };
    const press = (ch) => {
      if (ch === '<') this.certName = this.certName.slice(0, -1);
      else this.certName = cleanName(this.certName + ch);
      refresh();
    };
    for (const row of ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM<']) {
      const d = document.createElement('div');
      for (const ch of row) {
        const b = document.createElement('button');
        b.type = 'button';
        if (ch === '<') {
          b.className = 'wide';
          b.setAttribute('aria-label', 'Hapus');
          b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zm3.3 3.3L10 10.6l-2.3-2.3-1.4 1.4L8.6 12l-2.3 2.3 1.4 1.4L10 13.4l2.3 2.3 1.4-1.4L11.4 12l2.3-2.3z" fill="currentColor"/></svg>';
        } else b.textContent = ch;
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          press(ch);
        });
        d.appendChild(b);
      }
      kb.appendChild(d);
    }
    const view = document.getElementById('cert-view');
    click(document.getElementById('b-cert-close'), () => {
      view.classList.add('hidden');
      this.h.restart();
    });
    setTimeout(() => preloadCertificate().catch(() => {}), 2500);
    const setOpen = (o) => {
      this.certOpen = o;
      pop.classList.toggle('hidden', !o);
    };
    click(document.getElementById('b-cert'), () => {
      this.certName = '';
      refresh();
      setOpen(true);
      this.showRankHint();
    });
    click(document.getElementById('b-cert-cancel'), () => setOpen(false));
    click(make, async () => {
      if (!this.certName) return;
      make.disabled = true;
      try {
        await renderCertificate(this.certName, document.getElementById('cert-img'));
        setOpen(false);
        view.classList.remove('hidden');
        this.sendScore(this.certName);
      } finally {
        refresh();
      }
    });
    // ---- leaderboard ----
    const lb = document.getElementById('lb');
    const lbList = document.getElementById('lb-list');
    const lbNote = document.getElementById('lb-note');
    this.myKey = '';
    click(document.getElementById('b-lb'), async () => {
      lb.classList.remove('hidden');
      lbList.textContent = '';
      lbNote.textContent = 'Memuat…';
      try {
        const rows = await fetchTop();
        lbList.textContent = '';
        rows.forEach((r) => {
          const li = document.createElement('li');
          if (r.key === this.myKey) li.className = 'me';
          const rk = document.createElement('i');
          rk.textContent = r.rank;
          const nm = document.createElement('span');
          nm.textContent = r.name;
          const sc = document.createElement('b');
          sc.textContent = Number(r.score).toLocaleString('id-ID');
          li.append(rk, nm, sc);
          lbList.appendChild(li);
        });
        lbNote.textContent = rows.length ? '' : 'Belum ada yang tercatat. Jadilah yang pertama!';
      } catch {
        lbNote.textContent = 'Leaderboard belum bisa dimuat. Cek koneksimu lalu coba lagi.';
      }
    });
    click(document.getElementById('b-lb-close'), () => lb.classList.add('hidden'));

    this.certKey = (e) => {
      if (e.key === 'Escape') return setOpen(false);
      if (e.key === 'Enter') return make.click();
      if (e.key === 'Backspace') return press('<');
      if (/^\p{L}$/u.test(e.key)) press(e.key);
    };
  }

  // Di popup nama: gantikan "Satu kata saja..." dengan perkiraan peringkat skor ini.
  async showRankHint() {
    const hint = document.getElementById('kb-hint');
    const base = 'Satu kata saja, tanpa spasi.';
    hint.textContent = base;
    const r = this.lastResult;
    if (!r || !r.finished) return;
    try {
      const rows = await fetchTop();
      if (document.getElementById('cert-pop').classList.contains('hidden')) return;
      hint.textContent = previewMessage(rows, r.score, r.time);
    } catch {
      hint.textContent = base;
    }
  }

  // Kirim skor ke leaderboard (hanya yang finish, setelah sertifikat dibuat). Diam-diam; hanya gagal yang diberi tahu.
  async sendScore(name) {
    const r = this.lastResult;
    if (!r || !r.finished) return;
    const key = `${name.toLowerCase()}|${r.score}|${r.time}`;
    this.myKey = name.toLowerCase();
    if (this.sentKey === key) return;
    try {
      await submitScore({ name, score: r.score, time: r.time, distance: r.distance });
      this.sentKey = key;
    } catch {
      this.sentKey = '';
      this.toast('BAD', 'Skor belum tercatat', 'Koneksi bermasalah. Buat sertifikat lagi untuk mencoba ulang.', true);
    }
  }

  // ---------- Feedback ----------
  toast(kind, title, sub = '', long = false) {
    const t = this.el.toast;
    this.el.toastT.textContent = title;
    this.el.toastS.textContent = sub;
    t.className = `k-${kind}`;
    void t.offsetWidth; // restart animasi
    t.classList.add('show');
    t.classList.toggle('long', long);
  }

  reject(id) {
    const b = this.legBtn[id];
    b.classList.remove('reject');
    void b.offsetWidth;
    b.classList.add('reject');
  }

  flash(id) {
    const b = this.legBtn[id];
    b.classList.remove('flash');
    void b.offsetWidth;
    b.classList.add('flash');
  }

  setHint(o) {
    document.getElementById('hint').classList.toggle('hidden', !o);
  }

  hideIntro() {
    this.el.intro.classList.add('hidden');
  }

  hideResult() {
    this.el.over.classList.remove('show');
  }

  showResult(r) {
    const $ = (id) => document.getElementById(id);
    $('o-rank').textContent = rankOf(r.distance, r.finished);
    $('o-eyebrow').textContent = r.finished ? 'SELAMAT' : FALLS[Math.floor(Math.random() * FALLS.length)];
    $('o-cause').textContent = r.cause;
    $('o-score').textContent = r.score.toLocaleString('id-ID');
    $('o-dist').textContent = `${r.distance.toFixed(1)} m`;
    $('o-time').textContent = fmtTime(r.time);
    $('o-steps').textContent = r.steps;
    const fyi = $('o-fyi');
    fyi.hidden = !r.finished;
    if (r.finished) fyi.innerHTML = `${FYI_ICON}<span>${pickFact()}</span>`;
    this.lastResult = r;
    document.getElementById('b-cert').hidden = !r.finished;
    this.el.over.classList.toggle('win', !!r.finished);
    this.el.over.classList.add('show');
  }

  // ---------- Per-frame ----------
  set(key, el, value, prop = 'textContent') {
    if (this.prev[key] !== value) {
      this.prev[key] = value;
      el[prop] = value;
    }
  }

  update(sim) {
    const st = sim.stats;
    const e = this.el;
    this.set('dist', e.dist, Math.min(st.distance, COURSE.finish).toFixed(1).replace('.', ','));
    this.set('time', e.time, fmtTime(st.time));
    const dp = Math.min(1, st.distance / COURSE.finish);
    if (this.prev.dp !== Math.round(dp * 500)) {
      this.prev.dp = Math.round(dp * 500);
      e.dFill.style.transform = `scaleX(${dp.toFixed(3)})`;
    }
    this.set('steps', e.steps, String(st.okSteps));
    this.set('score', e.score, Math.round(st.score).toLocaleString('id-ID'));

    const S = Math.max(0, sim.balance.S);
    const lvl = sim.level;
    this.set('stab', e.stab, String(Math.round(S)));
    this.set('level', e.level, sim.fall ? 'JATUH' : lvl.label);
    this.set('gait', e.gait, sim.gaitLabel);
    if (this.prev.S !== Math.round(S * 2)) {
      this.prev.S = Math.round(S * 2);
      e.fill.style.transform = `scaleX(${(S / 100).toFixed(3)})`;
      e.fill.style.backgroundColor = (FILL.find((f) => S >= f[0]) || FILL[4])[1];
    }

    const dead = sim.mode === 'falling' || sim.mode === 'fallen';
    for (const id of LEG_IDS) {
      const leg = sim.legs[id];
      const busy = dead || !leg.isGrounded;
      if (this.prev['b' + id] !== busy) {
        this.prev['b' + id] = busy;
        this.legBtn[id].classList.toggle('busy', busy);
      }
    }
  }
}
