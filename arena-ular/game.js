// Aturan main Arena Ular. Satu file dipakai dua tempat: Main Sendiri (di HP) dan server Main Bareng.
export const MAX_PLAYERS = 8;
export const WORLD = 2200;
const FOOD = 800;
const APPLES = 14;
export const SPEED = 165;
export const BOOST = 310;
export const GAP = 5;
const START = 60;
export const MODES = {
  klasik:  {label: 'Klasik',       snakes: 15},
  zona:    {label: 'Zona Maut',    snakes: 15, time: 180, lives: 3},
  mahkota: {label: 'Raja Mahkota', snakes: 15, time: 180, goal: 60},
  tim:     {label: 'Tim 4 vs 4',   snakes: 8,  time: 180}
};
export const TEAMS = [{name: 'Merah', hue: 8, color: '#e5483d'}, {name: 'Biru', hue: 214, color: '#2f7de1'}];
const NAMES = ['Kenzo','Aluna','Arsya','Kayla','Rafa','Nayla','Zayn','Keisha','Abian','Alisha','Gavin','Shanum','Rayyan','Naura','Azka','Ziva','Athar','Kirana'];
export const POWERS = {
  turbo:  {label: 'Turbo',   dur: 4},
  ghost:  {label: 'Hantu',   dur: 4},
  magnet: {label: 'Magnet',  dur: 6},
  tnt:    {label: 'TNT',     dur: 0},
  shield: {label: 'Perisai', dur: 10},
  ice:    {label: 'Beku',    dur: 0}
};
export const KEYS = Object.keys(POWERS);
const rnd = (a, b) => a + Math.random() * (b - a);
const randomHue = () => (190 + rnd(0, 230)) % 360;
export const radius = s => Math.min(38, 6 + Math.sqrt(s.mass) * .6);
export const turnRate = s => Math.max(2.2, 4.6 - radius(s) * .08);
const r1 = n => Math.round(n * 10) / 10;

export class Game {
  constructor(mode = 'klasik') {
    this.mode = MODES[mode] ? mode : 'klasik';
    this.cfg = MODES[this.mode];
    this.rounds = this.mode !== 'klasik';
    this.zone = WORLD; this.left = this.cfg.time || 0; this.over = null;
    this.snakes = []; this.bombs = []; this.booms = []; this.events = [];
    this.nextId = 1; this.foodId = 1; this.time = 0;
    this.fresh = [];                 // ular yang baru muncul, badannya perlu dikirim utuh
    this.food = Array.from({length: FOOD}, () => this.newFood());
    this.apples = Array.from({length: APPLES}, () => this.newApple());
    this.sent = new Map(this.food.map(f => [f.id, f.x + ',' + f.y]));
    while (this.snakes.length < this.cfg.snakes) if (!this.spawnBot()) break;
    // Raja Mahkota: mahkotanya barang rebutan, awalnya tergeletak di tengah
    this.crown = this.mode === 'mahkota' ? {holder: null, x: 0, y: 0} : null;
  }

  randomPoint(margin) {
    const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * Math.max(100, this.zone - margin);
    return {x: Math.cos(a) * r, y: Math.sin(a) * r};
  }
  newFood(x, y, v, h) {
    if (x === undefined) ({x, y} = this.randomPoint(20));
    return {id: this.foodId++, x, y, v: v || rnd(1, 3), h: h ?? randomHue()};
  }
  newApple() { return {...this.randomPoint(120), t: rnd(0, 6)}; }

  get(id) { return this.snakes.find(s => s.id === id); }
  humans() { return this.snakes.filter(s => !s.isBot && !s.dead); }

  newSnake(name, isBot, mass, team) {
    let p = this.randomPoint(300);
    // jangan spawn nempel pemain
    for (let i = 0; i < 20 && this.humans().some(h => Math.hypot(p.x - h.x, p.y - h.y) < 600); i++) p = this.randomPoint(300);
    const a = rnd(0, Math.PI * 2);
    const s = {id: this.nextId++, name, isBot, x: p.x, y: p.y, a, target: a, mass, hue: randomHue(), pts: [], walked: 0,
               item: null, roll: 0, next: null, hold: 0, fx: {turbo: 0, ghost: 0, magnet: 0, shield: 0, frozen: 0},
               boost: false, dead: false, think: 0, aggro: Math.random(), drop: 0, born: this.time,
               score: 0, lives: this.cfg.lives || 0, wait: 0, team: null};
    if (this.mode === 'tim') { s.team = team ?? this.weakTeam(); s.hue = TEAMS[s.team].hue; }
    for (let i = 0; i < mass / 2; i++) s.pts.push({x: p.x - Math.cos(a) * i * GAP, y: p.y - Math.sin(a) * i * GAP});
    return s;
  }

  // badan ular baru nggak boleh nimpa kepala orang, kepalanya nggak boleh nempel badan orang
  clearSpawn(s) {
    const near = (pts, h, d) => pts.some(p => Math.hypot(p.x - h.x, p.y - h.y) < d);
    return this.snakes.every(o => o.dead || (!near(s.pts, o, 90) && !near(o.pts, s, 140)));
  }
  // tim yang anggotanya lebih sedikit
  weakTeam(humansOnly) {
    const n = [0, 1].map(t => this.snakes.filter(s => s.team === t && (!humansOnly || !s.isBot)).length);
    return n[0] === n[1] ? (Math.random() < .5 ? 0 : 1) : n[0] < n[1] ? 0 : 1;
  }
  // yang nggak bisa saling melukai: satu tim, atau sesama pemburu selama ada raja
  friends(a, b) {
    if (this.mode === 'tim') return a.team === b.team;
    const king = this.crown?.holder;
    return !!king && a !== king && b !== king;
  }
  give(s) {
    this.crown.holder = s;
    s.fx.ghost = Math.max(s.fx.ghost, 3);      // raja baru kebal sebentar
    for (const o of this.snakes) {
      if (o === s) this.toast(o, 'ANDA RAJANYA', 'Kebal 3 detik');
      else if (!o.dead) this.toast(o, 'RAJA BARU', `${s.name} memegang mahkota`);
    }
  }
  drop(x, y) {
    const k = Math.min(1, (WORLD - 80) / (Math.hypot(x, y) || 1));
    Object.assign(this.crown, {holder: null, x: x * k, y: y * k});
    // tadinya saling tembus, kasih jeda biar nggak langsung mati barengan
    for (const o of this.snakes) if (!o.dead) { o.fx.ghost = Math.max(o.fx.ghost, 1); this.toast(o, 'MAHKOTA JATUH', 'Segera pungut'); }
  }
  place(name, isBot, mass, force, team) {
    let s;
    for (let i = 0; i < 30; i++) {
      s = this.newSnake(name, isBot, mass, team);
      if (this.clearSpawn(s)) break;
      if (i === 29 && !force) return null;
    }
    this.snakes.push(s); this.fresh.push(s);
    return s;
  }
  spawnBot() {
    const used = new Set(this.snakes.map(s => s.name));
    const free = NAMES.filter(n => !used.has(n));
    return this.place(free[Math.floor(Math.random() * free.length)] || 'Bot', true, rnd(40, 220));
  }

  addPlayer(raw) {
    let name = String(raw || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12) || 'Pemain';
    const old = this.snakes.filter(s => !s.dead).map(s => s.name);
    for (let i = 2; old.includes(name); i++) name = name.replace(/ \d+$/, '').slice(0, 10) + ' ' + i;
    // tim: pemain dibagi rata. Kasih tempat dengan mengeluarkan satu bot (yang paling kecil)
    const team = this.mode === 'tim' ? this.weakTeam(true) : undefined;
    if (this.snakes.length >= this.cfg.snakes) {
      const bot = this.snakes.filter(s => s.isBot && (team === undefined || s.team === team)).sort((a, b) => a.mass - b.mass)[0];
      if (bot) this.snakes.splice(this.snakes.indexOf(bot), 1);
    }
    return this.place(name, false, START, true, team);
  }
  removePlayer(id) {
    const s = this.get(id);
    if (s && !s.dead) this.kill(s, true);
    this.snakes = this.snakes.filter(o => o.id !== id);
  }
  input(id, a, boost) {
    const s = this.get(id);
    if (!s || s.dead) return;
    if (Number.isFinite(a)) s.input = a;
    s.wantBoost = boost;
  }
  use(id) { const s = this.get(id); if (s) this.useItem(s); }

  tell(s, msg) { if (!s.isBot) this.events.push({to: s.id, msg}); }
  toast(s, title, sub) { this.tell(s, {t: 'toast', title, sub}); }
  drain() { const e = this.events; this.events = []; return e; }

  // apakah titik (x,y) bahaya buat ular s
  blocked(s, x, y, pad){
    // di luar zona tetap boleh jalan (buat balik ke dalam), batas kerasnya cuma tepi arena
    const edge = Math.hypot(s.x, s.y) > this.zone - radius(s) - 20 ? WORLD : this.zone;
    if (Math.hypot(x, y) > edge - pad) return true;
    if (s.fx.ghost > 0) return false;
    if (this.bombs.some(b => b.owner !== s && !this.friends(b.owner, s) && Math.hypot(b.x - x, b.y - y) < pad + 14)) return true;
    for (const o of this.snakes) {
      if (o === s || o.dead || o.fx.ghost > 0 || this.friends(o, s)) continue;
      const d = radius(o) + pad;
      for (let i = 0; i < o.pts.length; i += 2) {
        const p = o.pts[i];
        if (Math.abs(p.x - x) < d && Math.abs(p.y - y) < d) return true;
      }
    }
    return false;
  }

  botThink(s){
    s.think = rnd(.08, .16);
    s.boost = false;
    let want = s.target, bestScore = 0;
    // makanan di dalam lingkaran belok nggak akan kesampaian (bot jadi muter terus), lewati
    const R = (s.fx.turbo > 0 ? BOOST : SPEED) / turnRate(s), min = Math.max(0, R - radius(s) - 12);
    const sx = -Math.sin(s.a) * R, sy = Math.cos(s.a) * R;
    for (const f of this.food) {
      const dx = f.x - s.x, dy = f.y - s.y, d = dx * dx + dy * dy;
      if (d > 350 * 350) continue;
      if (Math.hypot(dx - sx, dy - sy) < min || Math.hypot(dx + sx, dy + sy) < min) continue;
      const score = f.v / (d + 900);
      if (score > bestScore) { bestScore = score; want = Math.atan2(dy, dx); }
    }
    // kejar apel kalau slot kosong
    if (!s.item && !s.roll) {
      for (const a of this.apples) {
        const dx = a.x - s.x, dy = a.y - s.y;
        if (Math.hypot(dx, dy) < 450 && Math.hypot(dx - sx, dy - sy) >= min && Math.hypot(dx + sx, dy + sy) >= min) { want = Math.atan2(dy, dx); break; }
      }
    }
    if (s.item && this.botWantsUse(s)) this.useItem(s);
    // bot yang agresif nyoba motong jalan: pemain terdekat, atau si raja di mode Mahkota
    const king = this.mode === 'mahkota' ? this.leader() : null;
    const near = king && king !== s ? king : this.humans().filter(h => !this.friends(h, s)).sort((p, q) => Math.hypot(p.x - s.x, p.y - s.y) - Math.hypot(q.x - s.x, q.y - s.y))[0];
    if (s.aggro > (king ? .4 : .65) && near && s.mass > (king ? 40 : 80)) {
      const tx = near.x + Math.cos(near.a) * 140, ty = near.y + Math.sin(near.a) * 140;
      const d = Math.hypot(tx - s.x, ty - s.y);
      if (d > 110 && d < 380) { want = Math.atan2(ty - s.y, tx - s.x); s.boost = true; }
    }
    // mahkota tergeletak: sebagian bot ikut rebutan
    if (this.crown && !this.crown.holder && s.aggro > .3) {
      const dx = this.crown.x - s.x, dy = this.crown.y - s.y;
      if (Math.hypot(dx - sx, dy - sy) >= min && Math.hypot(dx + sx, dy + sy) >= min) want = Math.atan2(dy, dx);
    }
    // keburu di luar zona: pulang dulu
    if (Math.hypot(s.x, s.y) > this.zone - 140) want = Math.atan2(-s.y, -s.x);
    // cari arah aman paling dekat dengan yang dimau
    const r = radius(s);
    for (const off of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const a = want + off;
      const safe = [40, 80, 125].every(dist => !this.blocked(s, s.x + Math.cos(a) * dist, s.y + Math.sin(a) * dist, r + 6));
      if (safe) { s.target = a; if (off) s.boost = false; return; }
    }
    s.target = want + Math.PI;
  }

  useItem(s){
    const key = s.item;
    if (!key || s.dead) return;
    s.item = null;
    if (key === 'ice') {
      this.booms.push({x: s.x, y: s.y, t: 0, ice: true});
      for (const o of this.snakes) {
        if (o === s || o.dead || o.fx.shield > 0 || this.friends(o, s) || Math.hypot(o.x - s.x, o.y - s.y) > 420) continue;
        o.fx.frozen = 3;
        this.toast(o, 'MEMBEKU', `Terkena es dari ${s.name}`);
      }
    } else if (key === 'tnt') {
      const t = s.pts[s.pts.length - 1] || s;
      this.bombs.push({x: t.x, y: t.y, owner: s, age: 0});
      if (this.bombs.length > 20) this.bombs.shift();
    } else s.fx[key] = POWERS[key].dur;
  }

  botWantsUse(s){
    if (s.hold > 0) return false;
    if (s.item === 'ice') return this.snakes.some(o => o !== s && !o.dead && Math.hypot(o.x - s.x, o.y - s.y) < 380);
    if (s.item === 'turbo') return !this.blocked(s, s.x + Math.cos(s.a) * 220, s.y + Math.sin(s.a) * 220, radius(s));
    if (s.item === 'tnt') return s.hold < -5 || this.snakes.some(o => o !== s && !o.dead && Math.hypot(o.x - s.x, o.y - s.y) < 320);
    return true;
  }

  // peringkat bawah dapet peluang Hantu & Magnet lebih gede
  rollPower(s){
    const bigger = this.snakes.filter(o => !o.dead && o.mass > s.mass).length;
    const weight = bigger > this.snakes.length / 2 ? [2, 3, 3, 2, 2, 3] : [3, 1, 1, 3, 2, 1];
    let n = Math.random() * weight.reduce((a, b) => a + b);
    return KEYS.find((k, i) => (n -= weight[i]) < 0);
  }

  // kepala s nempel badan ular lain?
  touching(s){
    const r = radius(s);
    return this.snakes.find(o => {
      if (o === s || o.dead || o.fx.ghost > 0 || this.friends(o, s)) return false;
      const d = r * .55 + radius(o) * .85;
      return o.pts.some(p => (p.x - s.x) ** 2 + (p.y - s.y) ** 2 < d * d);
    });
  }

  // kena TNT: badan kepotong, potongannya jadi makanan
  explode(s, b){
    this.booms.push({x: b.x, y: b.y, t: 0});
    const lost = s.mass - Math.max(30, s.mass * .6);
    s.mass -= lost;
    const tail = s.pts.splice(Math.floor(s.mass / 2));
    const n = Math.ceil(tail.length / 3);
    for (let i = 0; i < tail.length; i += 3) this.food.push(this.newFood(tail[i].x + rnd(-10, 10), tail[i].y + rnd(-10, 10), lost * .7 / n, s.hue));
  }

  // perisai pecah: dikasih tembus sebentar biar bisa lolos
  breakShield(s){
    s.fx.shield = 0; s.fx.ghost = 1;
    this.toast(s, 'PERISAI PECAH', 'Anda selamat dari satu tabrakan');
  }

  kill(s, left) {
    if (this.crown?.holder === s) this.drop(s.x, s.y);
    const rank = 1 + this.snakes.filter(o => !o.dead && o.mass > s.mass).length;
    s.dead = true;
    const step = 3, value = s.mass * .7 / Math.max(1, Math.ceil(s.pts.length / step));
    for (let i = 0; i < s.pts.length; i += step) {
      const p = s.pts[i];
      this.food.push(this.newFood(p.x + rnd(-8, 8), p.y + rnd(-8, 8), value, s.hue));
    }
    if (left) return;
    if (!this.rounds) return this.tell(s, {t: 'dead', cause: s.cause || '', len: Math.floor(s.mass), rank, sec: Math.floor(this.time - s.born)});
    s.wait = 3;
    if (this.mode === 'zona') s.lives--;
    if (this.mode === 'zona' && s.lives <= 0) this.toast(s, 'NYAWA HABIS', s.cause || '');
    else this.toast(s, 'TERSINGKIR', this.mode === 'zona' ? `Sisa nyawa ${s.lives}` : s.cause || '');
  }

  revive(s) {
    let n;
    for (let i = 0; i < 30; i++) { n = this.newSnake(s.name, s.isBot, s.isBot ? rnd(60, 110) : START, s.team); if (this.clearSpawn(n)) break; }
    this.nextId--;
    const {id, score, lives, born, team, hue, aggro} = s;
    Object.assign(s, n, {id, score, lives, born, team, hue, aggro, input: n.a});
    s.fx.ghost = 1.5;           // kebal sebentar setelah muncul
    this.fresh.push(s);
  }

  // si nomor satu menurut aturan mode
  leader() {
    if (this.crown) return this.crown.holder;
    const by = this.mode === 'zona' ? s => s.score : s => s.mass;
    return this.snakes.reduce((top, s) => !s.dead && (!top || by(s) > by(top)) ? s : top, null);
  }

  finish() {
    if (this.mode === 'zona') {
      const alive = this.snakes.filter(s => s.lives > 0);
      alive.forEach(s => s.score += alive.length === 1 ? 200 : 100);
    }
    const value = s => Math.floor(this.mode === 'tim' ? (s.dead ? 0 : s.mass) : s.score);
    const rows = this.snakes.map(s => ({id: s.id, name: s.name, team: s.team, score: value(s)})).sort((a, b) => b.score - a.score);
    const teams = this.mode === 'tim' ? [0, 1].map(t => rows.filter(r => r.team === t).reduce((n, r) => n + r.score, 0)) : null;
    this.over = {mode: this.mode, rows, teams};
  }

  // aturan khusus mode yang pakai ronde
  round(dt) {
    this.left = Math.max(0, this.left - dt);
    if (this.mode === 'zona') {
      const gone = this.cfg.time - this.left;
      this.zone = WORLD - (WORLD - 500) * Math.max(0, Math.min(1, (gone - 20) / 150));
      for (const s of this.snakes) {
        if (s.dead || Math.hypot(s.x, s.y) <= this.zone) continue;
        s.mass -= 25 * dt;
        if (s.mass <= 15) { s.cause = 'Kehabisan tenaga di luar zona'; this.kill(s); }
      }
    }
    if (this.mode === 'mahkota') { const k = this.leader(); if (k) k.score += dt; }
    for (const s of this.snakes) {
      if (s.dead && (this.mode !== 'zona' || s.lives > 0) && (s.wait -= dt) <= 0) this.revive(s);
    }
    const humans = this.snakes.filter(s => !s.isBot);
    let done = this.left <= 0;
    if (this.mode === 'zona') done ||= this.snakes.filter(s => s.lives > 0).length <= 1 || (humans.length > 0 && humans.every(s => s.lives <= 0));
    if (this.mode === 'mahkota') done ||= this.snakes.some(s => s.score >= this.cfg.goal);
    if (done) this.finish();
  }

  step(dt) {
    if (this.over) return;
    this.time += dt;
    for (const s of this.snakes) {
      if (s.dead) continue;
      for (const k in s.fx) if (s.fx[k] > 0) s.fx[k] -= dt;
      // efek Hantu nggak boleh habis pas lagi di dalem badan orang
      if (s.fx.ghost <= 0 && s.fx.ghost > -dt * 1.5) { s.fx.ghost = 1; const stuck = this.touching(s); s.fx.ghost = stuck ? .15 : -1; }
      if (s.roll > 0 && (s.roll -= dt) <= 0) { s.roll = 0; s.item = s.next; s.hold = rnd(.5, 3); this.toast(s, POWERS[s.item].label.toUpperCase(), ''); }
      else if (s.item) s.hold -= dt;
      if (s.isBot) { s.think -= dt; if (s.think <= 0) this.botThink(s); }
      else { s.target = s.input ?? s.a; s.boost = !!s.wantBoost; }

      const diff = Math.atan2(Math.sin(s.target - s.a), Math.cos(s.target - s.a));
      const turn = turnRate(s) * dt;
      s.a += Math.max(-turn, Math.min(turn, diff));

      const frozen = s.fx.frozen > 0;
      const turbo = !frozen && s.fx.turbo > 0;
      const fast = !frozen && !turbo && s.boost && s.mass > 30;
      const v = (frozen ? SPEED * .45 : turbo || fast ? BOOST : SPEED) * dt;
      s.x += Math.cos(s.a) * v; s.y += Math.sin(s.a) * v;

      s.walked += v;
      while (s.walked >= GAP) {
        s.walked -= GAP;
        s.pts.unshift({x: s.x - Math.cos(s.a) * s.walked, y: s.y - Math.sin(s.a) * s.walked});
      }
      const max = Math.floor(s.mass / 2);
      while (s.pts.length > max) s.pts.pop();

      if (fast) {
        s.mass -= 14 * dt; s.drop += dt;
        if (s.drop > .12 && s.pts.length) { s.drop = 0; const t = s.pts[s.pts.length - 1]; this.food.push(this.newFood(t.x, t.y, 1.2, s.hue)); }
      }

      if (s.fx.magnet > 0) {
        for (const f of this.food) {
          const dx = s.x - f.x, dy = s.y - f.y, d = Math.hypot(dx, dy);
          if (d > 1 && d < radius(s) + 170) { const m = Math.min(d, 420 * dt); f.x += dx / d * m; f.y += dy / d * m; }
        }
      }

      if (!s.item && !s.roll) {
        const i = this.apples.findIndex(a => Math.hypot(a.x - s.x, a.y - s.y) < radius(s) + 18);
        if (i >= 0) { this.apples.splice(i, 1); s.next = this.rollPower(s); s.roll = 1.2; }
      }

      const reach = radius(s) + 12;
      for (let i = this.food.length - 1; i >= 0; i--) {
        const f = this.food[i], dx = f.x - s.x, dy = f.y - s.y;
        if (Math.abs(dx) < reach && Math.abs(dy) < reach && dx * dx + dy * dy < reach * reach) {
          s.mass += f.v;
          if (this.mode === 'zona') s.score += f.v;
          this.food[i] = this.food[this.food.length - 1]; this.food.pop();
        }
      }
    }

    if (this.crown && !this.crown.holder) {
      const s = this.snakes.find(o => !o.dead && Math.hypot(o.x - this.crown.x, o.y - this.crown.y) < radius(o) + 28);
      if (s) this.give(s);
    }

    // tabrakan
    const dying = [];
    for (const s of this.snakes) {
      if (s.dead) continue;
      const r = radius(s);
      if (Math.hypot(s.x, s.y) > WORLD - r) { s.cause = 'Menabrak batas arena'; dying.push(s); continue; }
      if (s.fx.ghost > 0) continue;
      const hit = this.touching(s);
      if (hit) {
        if (s.fx.shield > 0) this.breakShield(s);
        else { s.cause = `Menabrak tubuh ${hit.name}`; s.by = hit; dying.push(s); }
        continue;
      }
      const i = this.bombs.findIndex(b => b.owner !== s && !this.friends(b.owner, s) && b.age > .5 && Math.hypot(b.x - s.x, b.y - s.y) < r + 12);
      if (i >= 0) {
        const bomb = this.bombs.splice(i, 1)[0];
        if (s.fx.shield > 0) this.breakShield(s);
        else { this.explode(s, bomb); this.toast(s, 'TERKENA TNT', 'Sebagian tubuh Anda terpotong'); }
      }
    }
    // raja menabrak badan lawan: mahkota pindah ke pemilik badan itu
    const king = this.crown?.holder;
    if (king && dying.includes(king) && king.by && !king.by.dead && !dying.includes(king.by)) this.give(king.by);
    dying.forEach(s => {
      // bikin lawan nabrak badan sendiri dapat bonus
      if (this.mode === 'zona' && s.by && !s.by.dead) { s.by.score += 50; this.toast(s.by, 'LAWAN TUMBANG', `${s.name} menabrak Anda, +50 poin`); }
      s.by = null;
      this.kill(s);
    });
    this.bombs.forEach(b => b.age += dt); this.bombs = this.bombs.filter(b => b.age < 25);
    this.booms.forEach(b => b.t += dt); this.booms = this.booms.filter(b => b.t < .5);
    if (this.apples.length < APPLES && Math.random() < dt * 3) this.apples.push(this.newApple());

    if (!this.rounds) {
      this.snakes = this.snakes.filter(s => !s.dead);
    } else this.round(dt);
    if (this.snakes.length < this.cfg.snakes) this.spawnBot();   // satu per frame
    let want = FOOD;
    if (this.zone < WORLD) {
      // makanan dan apel ikut masuk ke dalam zona
      this.food = this.food.filter(f => Math.hypot(f.x, f.y) < this.zone + 60);
      this.apples = this.apples.filter(a => Math.hypot(a.x, a.y) < this.zone);
      want = Math.round(200 + 600 * (this.zone / WORLD) ** 2);
    }
    while (this.food.length < want) this.food.push(this.newFood());
    // room bisa hidup lama, jangan sampai makanan numpuk terus
    if (this.food.length > FOOD * 2) this.food.splice(0, this.food.length - FOOD * 2);
  }

  // ---- yang dikirim ke HP ----
  // [id raja (0 = tergeletak), x, y]
  crownState() { const c = this.crown; return c ? [c.holder?.id || 0, Math.round(c.x), Math.round(c.y)] : null; }
  body(s) { return {id: s.id, name: s.name, hue: Math.round(s.hue), bot: s.isBot, team: s.team, pts: s.pts.flatMap(p => [Math.round(p.x), Math.round(p.y)])}; }
  pack(f) { return [f.id, Math.round(f.x), Math.round(f.y), r1(f.v), Math.round(f.h)]; }
  state() {
    return {
      // id, x, y, arah, massa, ngebut, turbo, hantu, magnet, perisai, beku, item, lagi diacak, poin, nyawa, mati
      s: this.snakes.map(s => [s.id, r1(s.x), r1(s.y), Math.round(s.a * 100) / 100, r1(s.mass), s.boost ? 1 : 0,
          ...['turbo', 'ghost', 'magnet', 'shield', 'frozen'].map(k => r1(Math.max(0, s.fx[k]))), s.item, s.roll > 0 ? 1 : 0, Math.floor(s.score), s.lives, s.dead ? 1 : 0]),
      zone: Math.round(this.zone), left: Math.ceil(this.left), crown: this.crownState(),
      apples: this.apples.map(a => [Math.round(a.x), Math.round(a.y), r1(a.t)]),
      bombs: this.bombs.map(b => [Math.round(b.x), Math.round(b.y)]),
      booms: this.booms.map(b => [Math.round(b.x), Math.round(b.y), r1(b.t), b.ice ? 1 : 0])
    };
  }
  // paket pertama buat pemain baru: semuanya utuh
  welcome(id) {
    return {t: 'welcome', id, mode: this.mode, food: this.food.map(f => this.pack(f)), bodies: this.snakes.map(s => this.body(s)), ...this.state()};
  }
  // paket rutin: cuma perubahan makanan dan ular baru, biar hemat kuota internet
  snapshot() {
    const add = [], move = [], now = new Map();
    for (const f of this.food) {
      const pos = f.x + ',' + f.y, old = this.sent.get(f.id);
      if (old === undefined) add.push(this.pack(f));
      else if (old !== pos) move.push([f.id, Math.round(f.x), Math.round(f.y)]);
      now.set(f.id, pos);
    }
    const gone = [...this.sent.keys()].filter(k => !now.has(k));
    this.sent = now;
    const bodies = this.fresh.filter(s => !s.dead).map(s => this.body(s));
    this.fresh = [];
    return {t: 's', add, move, gone, bodies, ...this.state()};
  }
}
