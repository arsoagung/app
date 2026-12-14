// Pintu masuk server: tiap kode room = satu Durable Object (wasitnya).
import { Game, MAX_PLAYERS } from './game.js';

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
    this.game = null;
    this.sockets = new Map();   // socket -> {id, count, since}
    this.timer = null;
    this.frame = 0;
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    this.sockets.set(server, { id: null, count: 0, since: Date.now() });
    server.addEventListener('message', e => this.message(server, e.data));
    server.addEventListener('close', () => this.leave(server));
    server.addEventListener('error', () => this.leave(server));
    return new Response(null, { status: 101, webSocket: client });
  }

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
      this.start();
      const me = c.id && this.game.get(c.id);
      if (me && !me.dead) return;
      if (!me && this.game.humans().length >= MAX_PLAYERS) return this.send(ws, { t: 'full' });
      c.id = this.game.addPlayer(msg.name).id;
      this.send(ws, this.game.welcome(c.id));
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

  start() {
    if (this.timer) return;
    this.game = new Game();
    this.frame = 0;
    this.timer = setInterval(() => this.tick(), TICK);
  }

  tick() {
    this.game.step(TICK / 1000);
    for (const ev of this.game.drain()) {
      for (const [ws, c] of this.sockets) if (c.id === ev.to) this.send(ws, ev.msg);
    }
    if (++this.frame % SEND_EVERY) return;
    const snap = JSON.stringify(this.game.snapshot());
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
    // room kosong: matiin, biar nggak makan jatah
    if (![...this.sockets.values()].some(x => x.id)) {
      clearInterval(this.timer);
      this.timer = null;
      this.game = null;
    }
  }
}
