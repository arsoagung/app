// Pintu masuk server: tiap kode room = satu Durable Object (ruang tunggu sekaligus wasit).
import { Game, MODES, MAX_PLAYERS } from '../../arena-ular/game.js';

const TICK = 1000 / 30;      // wasit ngitung 30x per detik
const SEND_EVERY = 2;        // kirim keadaan arena 15x per detik

// cuma game dari alamat ini yang boleh nyambung, biar jatah gratis nggak dipake situs lain
const allowed = origin => !origin || origin === 'https://arsoagung.github.io' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/room\/([A-Za-z0-9]{4})$/);
    if (!m) return new Response('Server Arena Ular aktif.', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Butuh WebSocket', { status: 426 });
    if (!allowed(request.headers.get('Origin'))) return new Response('Ditolak', { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(m[1].toUpperCase())).fetch(request);
  }
};

export class Room {
  constructor() {
    this.sockets = new Map();   // socket -> {name, id, count, since}; urutan masuk = urutan jadi pembuat room
    this.mode = 'klasik';
    this.game = null;           // null = lagi di ruang tunggu
    this.timer = null;
    this.frame = 0;
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    this.sockets.set(server, { name: null, id: null, count: 0, since: Date.now() });
    server.addEventListener('message', e => this.message(server, e.data));
    server.addEventListener('close', () => this.leave(server));
    server.addEventListener('error', () => this.leave(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  members() { return [...this.sockets].filter(([, c]) => c.name !== null); }
  isHost(ws) { return this.members()[0]?.[0] === ws; }

  message(ws, data) {
    const c = this.sockets.get(ws);
    if (!c || typeof data !== 'string' || data.length > 200) return;
    // batasin spam: maksimal 40 pesan per detik per pemain
    const now = Date.now();
    if (now - c.since > 1000) { c.since = now; c.count = 0; }
    if (++c.count > 40) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!msg) return;

    if (msg.t === 'join') {
      if (c.name === null) {
        if (this.members().length >= MAX_PLAYERS) return this.send(ws, { t: 'full' });
        c.name = String(msg.name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12) || 'Pemain';
      }
      // Klasik yang lagi jalan boleh langsung nimbrung; mode ronde nunggu ronde berikutnya
      if (this.game && !this.game.rounds) return this.enter(ws, c);
      this.lobby();
    } else if (c.name === null) {
      return;
    } else if (msg.t === 'mode') {
      if (!this.game && this.isHost(ws) && Object.hasOwn(MODES, msg.mode)) { this.mode = msg.mode; this.lobby(); }
    } else if (msg.t === 'start') {
      if (!this.game && this.isHost(ws)) this.start();
    } else if (msg.t === 'end') {
      // pembuat room balikin semua ke ruang tunggu (buat ganti mode)
      if (this.game && this.isHost(ws)) this.stop();
    } else if (!this.game || !c.id) {
      return;
    } else if (msg.t === 'in') {
      this.game.input(c.id, +msg.a, !!msg.b);
    } else if (msg.t === 'use') {
      this.game.use(c.id);
    }
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch { this.leave(ws); }
  }

  lobby() {
    const list = this.members(), players = list.map(([, c]) => c.name);
    list.forEach(([ws, c], i) => {
      if (!c.id) this.send(ws, { t: 'lobby', mode: this.mode, players, you: i, running: !!this.game });
    });
  }

  enter(ws, c) {
    const me = c.id && this.game.get(c.id);
    if (me && !me.dead) return;
    c.id = this.game.addPlayer(c.name).id;
    this.send(ws, this.game.welcome(c.id));
  }

  start() {
    this.game = new Game(this.mode);
    this.frame = 0;
    const list = this.members();
    const ids = list.map(([, c]) => c.id = this.game.addPlayer(c.name).id);
    list.forEach(([ws], i) => this.send(ws, this.game.welcome(ids[i])));
    this.timer = setInterval(() => this.tick(), TICK);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.game = null;
    for (const c of this.sockets.values()) c.id = null;
    this.lobby();
  }

  tick() {
    const game = this.game;
    game.step(TICK / 1000);
    for (const ev of game.drain()) {
      for (const [ws, c] of this.sockets) if (c.id === ev.to) this.send(ws, ev.msg);
    }
    if (game.over) {
      for (const [ws, c] of this.sockets) if (c.id) this.send(ws, { t: 'over', you: c.id, ...game.over });
      return this.stop();
    }
    if (++this.frame % SEND_EVERY) return;
    const snap = JSON.stringify(game.snapshot());
    for (const [ws, c] of this.sockets) {
      if (!c.id) continue;
      try { ws.send(snap); } catch { this.leave(ws); }
    }
  }

  leave(ws) {
    const c = this.sockets.get(ws);
    if (!c) return;
    this.sockets.delete(ws);
    if (this.game && c.id) this.game.removePlayer(c.id);
    // nggak ada lagi yang main: matiin, biar nggak makan jatah
    if (this.game && !this.members().some(([, x]) => x.id)) return this.stop();
    if (c.name !== null) this.lobby();
  }
}
