const express = require('express'), http = require('http');
const { WebSocketServer } = require('ws');
const app = express(); app.use(express.static('public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const rooms = {};
const next = r => { let i = r.turn; do { i = (i + 1) % 4; } while (!r.seats[i]); return i; };
const legal = (r, c) => [0,1,2,3].filter(t => { const p = r.tokens[c][t]; return p === -1 ? r.roll === 6 : p + r.roll <= 56; });
const safe = a => a % 13 === 0 || a % 13 === 8;
const abs = (c, p) => (c * 13 + p) % 52;

function send(r) {
  r.seats.forEach((s, i) => {
    if (s && s.ws && s.ws.readyState === 1)
      s.ws.send(JSON.stringify({
        you: i, started: r.started, turn: r.turn, roll: r.roll, tokens: r.tokens,
        winner: r.winner, msg: r.msg, names: r.seats.map(x => x && x.name),
        legal: (r.started && r.roll && i === r.turn) ? legal(r, i) : []
      }));
  });
}

wss.on('connection', ws => {
  let r = null, me = -1;
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    if (m.type === 'join') {
      r = rooms[m.room] = rooms[m.room] || { seats: [null,null,null,null], tokens: [0,1,2,3].map(() => [-1,-1,-1,-1]), turn: 0, roll: null, started: false, winner: null, msg: '' };
      me = r.seats.findIndex(s => s && s.name === m.name);
      if (me < 0) { if (r.started) return; me = r.seats.findIndex(s => !s); }
      if (me < 0) return ws.send(JSON.stringify({ error: 'Room full' }));
      r.seats[me] = { name: m.name, ws };
      return send(r);
    }
    if (!r || me < 0) return;
    if (m.type === 'start' && !r.started && r.seats.filter(Boolean).length >= 2) {
      r.started = true; r.turn = r.seats.findIndex(Boolean); r.msg = 'Game start!';
    }
    if (!r.started || r.winner !== null || r.turn !== me) return send(r);
    if (m.type === 'roll' && r.roll === null) {
      r.roll = 1 + Math.floor(Math.random() * 6);
      r.msg = r.seats[me].name + ' rolled ' + r.roll;
      if (!legal(r, me).length) {
        send(r);
        setTimeout(() => { r.roll = null; r.turn = next(r); send(r); }, 1200);
        return;
      }
    }
    if (m.type === 'move' && r.roll !== null && legal(r, me).includes(m.t)) {
      const T = r.tokens[me]; let p = T[m.t]; let cap = false;
      p = p === -1 ? 0 : p + r.roll; T[m.t] = p;
      if (p <= 50 && !safe(abs(me, p)))
        r.tokens.forEach((arr, c) => { if (c !== me) arr.forEach((q, k) => { if (q >= 0 && q <= 50 && abs(c, q) === abs(me, p)) { arr[k] = -1; cap = true; } }); });
      if (T.every(x => x === 56)) r.winner = me;
      const extra = r.roll === 6 || cap || p === 56;
      r.roll = null; if (!extra) r.turn = next(r);
    }
    send(r);
  });
  ws.on('close', () => { if (r && me >= 0) { if (!r.started) r.seats[me] = null; else r.seats[me].ws = null; send(r); } });
});
server.listen(process.env.PORT || 3000, () => console.log('Running on 3000'));
