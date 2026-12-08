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
  constructor({ x, z, yaw, kind = 'stand', phase = 0, tint = [1, 1, 1], look = 0 }) {
    this.kind = kind;
    this.phase = phase;
    this.look = look; // arah pandang (rad) relatif badan untuk 'chat'
    this.model = new HorseModel();
    this.model.mats.coat.color.setRGB(tint[0], tint[1], tint[2]);
    for (const id of LEG_IDS) {
      const b = this.model.legs[id].band;
      b.color.set(0x5d3a22);
      b.emissive.set(0x000000);
    }
    this.sim = {
      time: 0,
      body: { x, z, yaw, speed: 0, yawVel: 0 },
      stumble: { active: false, leg: null },
      pose: {
        bodyX: 0, bodyY: GEO.bodyY, roll: 0, pitch: 0, yawOff: 0,
        chestRoll: 0, chestYaw: 0, hipRoll: 0, hipYaw: 0,
        neckPitch: 0, neckYaw: 0, headPitch: 0, headYaw: 0,
        fold: 0, stumbleEnv: 0, wobble: 0, breath: 0,
      },
      legs: {},
    };
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    for (const id of LEG_IDS) {
      const info = LEG_INFO[id];
      const lx = info.side * GEO.footX;
      const lz = info.fore ? GEO.foreZ : GEO.hindZ;
      this.sim.legs[id] = {
        id,
        pos: { x: x + lx * cy + lz * sy, y: 0, z: z - lx * sy + lz * cy },
        rel: { x: 0, z: 0 },
        yaw,
        isGrounded: true,
        u: 0,
      };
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

// Posisi tersebar di kiri-kanan jalur, jangan terlalu ramai.
export function createNpcHorses(scene) {
  const defs = [
    { x: -8.5, z: 8, yaw: 0.9, kind: 'graze', phase: 0, tint: [0.5, 0.48, 0.5] },
    { x: 10.2, z: 14.6, yaw: -Math.PI / 2 + 0.12, kind: 'chat', phase: 3.1, tint: [1, 0.86, 0.74], look: 0.25 },
    { x: 6.8, z: 14.3, yaw: Math.PI / 2 - 0.1, kind: 'chat', phase: 1.7, tint: [0.78, 0.74, 0.7], look: -0.22 },
    { x: -12, z: 21, yaw: -0.5, kind: 'graze', phase: 6.5, tint: [1, 1, 1] },
    { x: 11.5, z: 29, yaw: -2.3, kind: 'stand', phase: 4.2, tint: [0.7, 0.66, 0.64] },
  ];
  const list = defs.map((d) => new NpcHorse(d));
  for (const h of list) scene.add(h.root);
  return list;
}
