import { GEO, LEG_IDS, LEG_INFO } from './config.js';
import { HorseModel } from './horseModel.js';

// Kuda-kuda lain di padang rumput: berdiri santai, merumput, dan berbincang.
// Memakai rig yang sama dengan kuda pemain; pose-nya diatur manual (tanpa simulasi).
const ease = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
// kurva naik-turun halus: 0 saat atas, 1 saat bawah, dengan siklus [up, down] detik
function cycle(t, up, down, trans = 1.4) {
  const p = t % (up + down);
  if (p < up) return 0;
  const q = p - up;
  if (q < trans) return ease(q / trans);
  if (q > down - trans) return ease(clamp01((down - q) / trans));
  return 1;
}
const wob = (t, f, ph = 0) => Math.sin(t * f + ph) * 0.6 + Math.sin(t * f * 2.3 + ph * 1.7) * 0.4;

export class NpcHorse {
  constructor() {
    this.model = new HorseModel();
    for (const id of LEG_IDS) {
      const b = this.model.legs[id].band;
      b.color.set(0x5d3a22);
      b.emissive.set(0x000000);
    }
    this.sim = {
      time: 0,
      body: { x: 0, z: 0, yaw: 0, speed: 0, yawVel: 0 },
      stumble: { active: false, leg: null },
      pose: {
        bodyX: 0, bodyY: GEO.bodyY, roll: 0, pitch: 0, yawOff: 0,
        chestRoll: 0, chestYaw: 0, hipRoll: 0, hipYaw: 0,
        neckPitch: 0, neckYaw: 0, headPitch: 0, headYaw: 0,
        fold: 0, stumbleEnv: 0, wobble: 0, breath: 0,
      },
      legs: {},
    };
    for (const id of LEG_IDS) this.sim.legs[id] = { id, pos: { x: 0, y: 0, z: 0 }, rel: { x: 0, z: 0 }, yaw: 0, isGrounded: true, u: 0 };
  }

  // (Re)tempatkan kuda ini: dipakai tiap sesi baru supaya posisinya acak.
  setup({ x, z, yaw, kind = 'stand', phase = 0, tint = [1, 1, 1], look = 0 }) {
    this.kind = kind;
    this.phase = phase;
    this.look = look; // arah pandang (rad) relatif badan untuk 'chat'
    this.model.mats.coat.color.setRGB(tint[0], tint[1], tint[2]);
    Object.assign(this.sim.body, { x, z, yaw });
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    for (const id of LEG_IDS) {
      const info = LEG_INFO[id];
      const lx = info.side * GEO.footX;
      const lz = info.fore ? GEO.foreZ : GEO.hindZ;
      const L = this.sim.legs[id];
      L.pos.x = x + lx * cy + lz * sy;
      L.pos.z = z - lx * sy + lz * cy;
      L.yaw = yaw;
    }
    this.model.update(this.sim, 0.016);
  }

  get root() {
    return this.model.root;
  }

  update(now, dt) {
    const t = now + this.phase;
    const s = this.sim;
    const P = s.pose;
    s.time = t;
    P.breath = Math.sin(t * 1.3);
    P.bodyY = GEO.bodyY + P.breath * 0.004;
    P.bodyX = wob(t, 0.35, 1) * 0.012; // geser beban pelan
    P.roll = wob(t, 0.3, 2) * 0.012;
    P.wobble = 0;

    let nodDown = 0;
    if (this.kind === 'graze') {
      const g = cycle(t, 3 + 2 * (Math.sin(this.phase) * 0.5 + 0.5), 8.5);
      const chew = g > 0.9 ? Math.sin(t * 6.5) * 0.04 : 0;
      nodDown = g;
      P.neckPitch = g * 1.85 + wob(t, 0.5, 3) * 0.03 * (1 - g);
      P.headPitch = g * 0.7 + chew + wob(t, 0.7, 4) * 0.05 * (1 - g);
      P.neckYaw = wob(t, 0.23, 5) * 0.25 * (1 - g) + g * Math.sin(t * 0.18) * 0.06;
      P.headYaw = wob(t, 0.31, 6) * 0.2 * (1 - g);
      P.pitch = g * 0.05;
    } else if (this.kind === 'chat') {
      // saling menghadap: kepala menoleh ke lawan, sesekali mengangguk atau menunduk
      const nod = Math.max(0, Math.sin(t * 0.9)) ** 6;
      P.neckYaw = this.look + wob(t, 0.27, 7) * 0.06;
      P.headYaw = wob(t, 0.4, 8) * 0.08;
      P.neckPitch = -0.12 + nod * 0.14 + wob(t, 0.33, 9) * 0.04;
      P.headPitch = -0.08 + nod * 0.18;
    } else {
      // berdiri santai: sesekali menoleh ke arah lain
      const gl = Math.max(0, Math.sin(t * 0.17 + 1)) ** 3;
      P.neckYaw = gl * Math.sin(t * 0.11 + 2) * 0.9 + wob(t, 0.2, 10) * 0.04;
      P.headYaw = gl * 0.2;
      P.neckPitch = -0.05 + wob(t, 0.4, 11) * 0.05;
      P.headPitch = wob(t, 0.5, 12) * 0.05;
    }
    this.nodDown = nodDown;
    this.model.update(s, dt);

    // kibasan telinga & ekor kecil sesekali
    const m = this.model;
    if (m.ears) {
      const fl = Math.max(0, Math.sin(t * 0.8 + 3)) ** 12;
      m.ears[0].rotation.z = 0.22 + Math.sin(t * 0.9) * 0.03 + fl * 0.35 * Math.sin(t * 22);
      m.ears[1].rotation.z = -0.22 + Math.sin(t * 1.1 + 1) * 0.03 - fl * 0.3 * Math.sin(t * 19);
    }
    const swish = Math.max(0, Math.sin(t * 0.55 + 1.3)) ** 6;
    m.tail.sway = Math.sin(t * 5.5) * 0.35 * swish + wob(t, 0.4, 13) * 0.06;
  }
}

const TINTS = [
  [0.5, 0.48, 0.5], [1, 0.86, 0.74], [0.78, 0.74, 0.7], [1, 1, 1], [0.7, 0.66, 0.64], [0.9, 0.78, 0.7],
];
const rr = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Susunan acak tiap sesi: 4-5 kuda tersebar di kiri-kanan jalur (jangan terlalu ramai).
function randomLayout() {
  const count = Math.random() < 0.5 ? 4 : 5;
  const withPair = Math.random() < 0.85;
  const groups = []; // tiap grup butuh satu "slot" z
  if (withPair) groups.push('pair');
  while (groups.length + (withPair ? 1 : 0) < count) groups.push('single');
  // slot z berjarak min 5 m (coba acak; kalau gagal, turunkan syarat)
  const slots = [];
  for (let tries = 0; slots.length < groups.length && tries < 200; tries++) {
    const z = rr(5, 31);
    if (slots.every((q) => Math.abs(q.z - z) > (tries < 150 ? 5 : 3))) slots.push({ z, side: Math.random() < 0.5 ? -1 : 1 });
  }
  while (slots.length < groups.length) slots.push({ z: rr(5, 31), side: pick([-1, 1]) });
  const tints = [...TINTS].sort(() => Math.random() - 0.5);
  const defs = [];
  groups.forEach((g, i) => {
    const { z, side } = slots[i];
    const ax = side * rr(6.5, 12.5);
    if (g === 'pair') {
      const gap = rr(3.1, 3.7);
      defs.push({ x: ax + gap / 2, z: z + rr(-0.3, 0.3), yaw: -Math.PI / 2 + rr(-0.15, 0.25), kind: 'chat', look: 0.25, phase: rr(0, 20), tint: tints.pop() });
      defs.push({ x: ax - gap / 2, z: z + rr(-0.3, 0.3), yaw: Math.PI / 2 + rr(-0.25, 0.15), kind: 'chat', look: -0.22, phase: rr(0, 20), tint: tints.pop() });
    } else {
      defs.push({ x: ax, z, yaw: rr(-Math.PI, Math.PI), kind: Math.random() < 0.65 ? 'graze' : 'stand', phase: rr(0, 20), tint: tints.pop() });
    }
  });
  return defs;
}

export function createNpcHorses(scene) {
  const list = [0, 1, 2, 3, 4].map(() => new NpcHorse());
  for (const h of list) scene.add(h.root);
  // dipanggil tiap sesi baru
  list.shuffle = () => {
    const defs = randomLayout();
    list.forEach((h, i) => {
      h.root.visible = i < defs.length;
      if (i < defs.length) h.setup(defs[i]);
    });
  };
  list.shuffle();
  return list;
}
