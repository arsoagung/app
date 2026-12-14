import * as THREE from 'three';
import { HorseSim } from './sim/horseSim.js';
import { HorseModel } from './horseModel.js';
import { createNpcHorses } from './npcHorses.js';
import { World } from './world.js';
import { Sfx } from './audio.js';
import { UI } from './ui.js';
import { Confetti } from './confetti.js';
import { CFG, COURSE, LEG_INFO } from './config.js';

const LEG_NAME = { LF: 'Depan Kiri', RF: 'Depan Kanan', LH: 'Belakang Kiri', RH: 'Belakang Kanan' };

const STEP = 1 / 120; // fixed timestep simulasi (tidak tergantung frame rate)

const canvas = document.getElementById('gl');
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const world = new World(renderer);
const sim = new HorseSim();
const horse = new HorseModel();
world.scene.add(horse.root);
const npcs = createNpcHorses(world.scene);
const sfx = new Sfx();
const confetti = new Confetti(stage);

// iOS hanya membuka audio dari touchend/click (pointerdown tidak cukup): pasang di seluruh halaman
for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, () => sfx.unlock(), { passive: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) sfx.unlock();
});

const game = { started: false, paused: false, acc: 0, lastLevel: 'stable', wasLow: false };

// ---------- Handlers dari UI ----------
const handlers = {
  isMuted: () => sfx.muted,
  start() {
    sfx.unlock();
    game.started = true;
    sfx.loadAmbient();
    game.nextAmb = performance.now() / 1000 + 6 + Math.random() * 8;
    ui.hideIntro();
    sfx.snort();
  },
  tap(id) {
    sfx.unlock();
    if (!game.started || game.paused) return;
    const res = sim.tap(id, sim.time + game.acc);
    if (!res.accepted) {
      if (res.reason === 'busy') {
        ui.reject(id);
        ui.toast('INFO', 'Masih bergerak', `${LEG_NAME[id]} belum mendarat`);
      }
      return;
    }
    ui.flash(id);
    navigator.vibrate?.(res.kind === 'BAD' ? 25 : 8);
    ui.toast(res.kind, res.free && sim.stats.steps === 1 ? 'MULAI' : res.label, '');
  },
  showHint() {
    if (!game.started || game.paused || sim.mode !== 'playing' && sim.mode !== 'ready') return;
    game.paused = true;
    game.hint = true;
    ui.setHint(true);
  },
  closeHint() {
    if (!game.hint) return;
    game.hint = false;
    game.paused = false;
    ui.setHint(false);
  },
  restart() {
    sim.reset();
    npcs.shuffle();
    game.paused = false;
    game.hint = false;
    ui.setHint(false);
    game.acc = 0;
    game.lastLevel = 'stable';
    game.wasLow = false;
    ui.hideResult();
    confetti.clear();
    if (!game.started) return;
    sfx.unlock();
    world.snapCamera(sim.body);
  },
  toggleMute() {
    sfx.setMuted(!sfx.muted);
    sfx.unlock();
    ui.setMuteIcon(sfx.muted);
  },
};
const ui = new UI(handlers);

// ---------- Event dari simulasi -> audio, efek, UI ----------
function processEvents() {
  for (const ev of sim.events) {
    switch (ev.type) {
      case 'landing': {
        sfx.hoof(ev.leg, ev.power);
        const p = sim.legs[ev.leg].pos;
        world.puff(p.x, p.z, ev.power);
        break;
      }
      case 'lift':
        sfx.lift(ev.leg);
        break;
      case 'step':
        sfx.step(ev.kind);
        if (ev.kind === 'PERFECT' && sim.stats.streak > 0 && sim.stats.streak % 12 === 0) sfx.snort();
        break;
      case 'reject':
        sfx.reject();
        break;
      case 'stumble':
        sfx.stumble();
        world.shake(0.5);
        navigator.vibrate?.(40);
        ui.toast('STUMBLE', 'TERSANDUNG', `${LEG_NAME[ev.leg]} kehilangan pijakan`);
        break;
      case 'stretch':
        sfx.stumble();
        navigator.vibrate?.(30);
        ui.toast('STUMBLE', 'KAKI KETINGGALAN', `${LEG_NAME[ev.leg]} jauh di belakang`);
        break;
      case 'fall':
        world.viewFall(ev.rs);
        sfx.fall();
        world.shake(0.6);
        navigator.vibrate?.([60, 40, 90]);
        ui.toast('FALLEN', 'KAMU JATUH', 'Kakimu terbentang terlalu lebar');
        break;
      case 'milestone':
        sfx.cheer(false);
        confetti.burst(false);
        navigator.vibrate?.([20, 30, 20]);
        ui.toast('MILESTONE', `SUDAH ${ev.meters} METER!`, '', true);
        break;
      case 'pairMiss':
        sfx.reject();
        ui.toast('BAD', 'BAD STEP', '');
        break;
      case 'finish':
        sfx.cheer(true);
        sfx.snort();
        confetti.burst(true);
        setTimeout(() => confetti.burst(true), 650);
        navigator.vibrate?.([30, 40, 30, 40, 80]);
        ui.toast('MILESTONE', `SUDAH ${COURSE.finish} METER!`, 'Kamu siap jadi Kuda!', true);
        break;
      case 'impact':
        sfx.impact(ev.power);
        world.shake(ev.power);
        break;
      case 'gameover':
        ui.showResult(ev.result);
        break;
    }
  }
  sim.events.length = 0;

  // berhasil memulihkan keseimbangan setelah sempat goyah
  if (sim.mode === 'playing') {
    const S = sim.balance.S;
    if (S < 55) game.wasLow = true;
    if (game.wasLow && S >= 80) {
      game.wasLow = false;
      sfx.recover();
      ui.toast('GOOD', 'SEIMBANG LAGI', 'Keseimbangan pulih');
    }
  }
}

// ---------- Kamera: drag untuk orbit terbatas, pinch / wheel untuk zoom ----------
const pointers = new Map();
let pinchDist = 0;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 1) world.orbit(-dx * 0.005, dy * 0.003);
  else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0) world.zoom(pinchDist / d);
    pinchDist = d;
  }
});
const endPointer = (e) => {
  pointers.delete(e.pointerId);
  pinchDist = 0;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    world.zoom(e.deltaY > 0 ? 1.07 : 1 / 1.07);
  },
  { passive: false },
);

// ---------- Resize ----------
function resize() {
  const w = Math.max(1, stage.clientWidth);
  const h = Math.max(1, stage.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  // kanvas penuh layar; geser pusat pandang ke area kosong antara HUD dan tombol
  const hudB = document.getElementById('hud').getBoundingClientRect().bottom - stage.getBoundingClientRect().top;
  const padT = document.getElementById('panel').getBoundingClientRect().top - stage.getBoundingClientRect().top;
  world.resize(w, h, h / 2 - (hudB + padT) / 2);
}
const ro = new ResizeObserver(resize);
ro.observe(stage);
ro.observe(document.getElementById('panel'));
ro.observe(document.getElementById('hud'));
resize();

// Tab disembunyikan: browser menghentikan frame, dt dibatasi 0.1 s, jadi game & timer ikut berhenti sendiri.

// ---------- Loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (!game.paused) {
    game.acc += dt;
    while (game.acc >= STEP) {
      sim.update(STEP);
      game.acc -= STEP;
    }
  }

  processEvents();
  horse.update(sim, dt);
  for (const n of npcs) n.update(now / 1000, dt);
  if (game.started && !game.paused && now / 1000 > (game.nextAmb || Infinity)) {
    game.nextAmb = now / 1000 + 12 + Math.random() * 18;
    const vis = npcs.filter((n) => n.root?.visible !== false);
    const n = vis[Math.floor(Math.random() * vis.length)];
    if (n) {
      const b = n.sim.body;
      const dx = b.x - sim.body.x;
      const dz = b.z - sim.body.z;
      sfx.ambient(Math.max(-1, Math.min(1, dx / 12)), Math.min(1, Math.hypot(dx, dz) / 30));
    }
  }
  world.update(dt, sim.body, now / 1000);
  ui.update(sim);
  renderer.render(world.scene, world.camera);
}

world.snapCamera(sim.body);
requestAnimationFrame(frame);

// Untuk debugging / tes otomatis di browser: buka dengan ?debug
if (CFG.debug) window.__game = { sim, world, horse, npcs, ui, CFG, LEG_INFO, handlers };
