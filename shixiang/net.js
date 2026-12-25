/* 联机通道。先试两台设备直连（WebRTC，PeerJS 牵线）；几秒内没通，或者中途断了，就同时走公共中转（MQTT）。
   每一端只反复广播自己知道的完整棋局，合并在 play.js 里做，所以重复、乱序、断线重连都不会乱。
   中转服务器谁都能连，所以内容用桌号算出的钥匙加密，别人只看得到一串乱码。 */
self.NET = (() => {
const PRE = 'shixiang-', BEAT = 2500, QUIET = 9000;
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const RELAY = self.RELAY_URLS || ['wss://mqtt.eclipseprojects.io:443/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const utf = new TextEncoder(), txt = new TextDecoder(), rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
const library = () => self.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'peerjs.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });

/* 最小的 MQTT 3.1.1 客户端：只要连上、订阅一个频道、收发短消息 */
function mqtt(url, topic, onData, onUp) {
  let ws, buf = new Uint8Array(0), up = false, dead = false, ping = 0, retry = 0, wait = 2000;
  const str = s => { const b = utf.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const pack = (head, body) => { const o = [head]; let n = body.length; do { let d = n & 127; n >>= 7; if (n) d |= 128; o.push(d); } while (n); const u = new Uint8Array(o.length + body.length); u.set(o); u.set(body, o.length); return u; };
  const down = () => { clearInterval(ping); if (up) { up = false; onUp(); } if (!dead) { clearTimeout(retry); retry = setTimeout(dial, wait); wait = Math.min(30000, wait * 1.7); } };
  const read = () => { for (;;) { if (buf.length < 2) return; let n = 0, k = 1, m = 1, d; do { if (k >= buf.length) return; d = buf[k++]; n += (d & 127) * m; m *= 128; } while (d & 128 && k < 5); if (buf.length < k + n) return; const p = buf.slice(k, k + n), t = buf[0] >> 4; buf = buf.slice(k + n);
    if (t === 2) { if (p[1]) { ws.close(); return; } ws.send(pack(0x82, [0, 1, ...str(topic), 0])); } else if (t === 9) { up = true; wait = 2000; onUp(); } else if (t === 3) { const q = buf0(p); onData(p.slice(q)); } } };
  const buf0 = p => 2 + (p[0] << 8 | p[1]);
  function dial() { if (dead) return; try { ws = new WebSocket(url, ['mqtt']); } catch { return down(); } const me = ws; ws.binaryType = 'arraybuffer'; buf = new Uint8Array(0);
    const late = setTimeout(() => { if (me === ws && !up) try { me.close(); } catch {} }, 9000);
    ws.onopen = () => { ws.send(pack(0x10, [...str('MQTT'), 4, 2, 0, 45, ...str('sx' + rnd(8))])); ping = setInterval(() => { try { ws.send(new Uint8Array([0xc0, 0])); } catch {} }, 30000); };
    ws.onmessage = e => { const a = new Uint8Array(e.data), b = new Uint8Array(buf.length + a.length); b.set(buf); b.set(a, buf.length); buf = b; try { read(); } catch (x) { console.warn(x); } };
    ws.onclose = () => { clearTimeout(late); if (me === ws) down(); }; ws.onerror = () => {}; }
  dial();
  return { get up() { return up; }, send(b) { if (up && ws.readyState === 1) try { ws.send(pack(0x30, [...str(topic), ...b])); } catch {} }, kick() { if (!up) { clearTimeout(retry); wait = 2000; try { ws.close(); } catch {} dial(); } }, close() { dead = true; clearTimeout(retry); clearInterval(ping); try { ws.close(); } catch {} } };
}

/* 开一条通道。o = { code, host, token, get: 现在要广播的内容, got: 收到内容, state: 状态变了 } */
return { rnd, open(o) {
  let shut = false, peer = null, conn = new Set(), heard = 0, tried = 0, tries = 0, born = Date.now(), lost = born, peerAt = 0, relay = null, key = null, topic = '', met = 0, last = '', sent = 0, hid = 0, woke = 0;
  const id = PRE + o.code, me = rnd(6), direct = () => heard && Date.now() - heard < QUIET, viaRelay = () => met && Date.now() - met < QUIET + 4000 && relay?.some(r => r.up);
  const status = () => { const s = direct() ? 'direct' : viaRelay() ? 'relay' : ''; const r = peer && peer.open && !peer.disconnected ? 1 : relay?.some(x => x.up) ? 1 : 0; const k = s + r; if (k !== last) { last = k; o.state(s, !!r); } };
  const hear = (d, far) => { if (shut || !d || typeof d !== 'object') return; if (far) met = Date.now(); else heard = Date.now(); status(); o.got(d); };
  const wire = c => {
    c.on('open', () => { if (shut) return c.close(); conn.add(c); c.at = Date.now(); say(); });
    c.on('data', d => { c.at = Date.now(); hear(d, false); }); const off = () => { conn.delete(c); if (c === mineC) mineC = null; }; c.on('close', off); c.on('error', off);
  };
  let mineC = null;
  const link = () => { tried = Date.now(); tries++; if (mineC) { conn.delete(mineC); try { mineC.close(); } catch {} } try { mineC = peer.connect(id, { reliable: true }); if (mineC) wire(mineC); } catch { mineC = null; } };
  const make = () => {
    if (!self.Peer || shut) return; drop(); peerAt = Date.now(); const P = peer = o.host ? new self.Peer(id, { config: ICE, token: o.token, ...self.PEER_OPTS }) : new self.Peer({ config: ICE, ...self.PEER_OPTS });
    P.on('open', () => { if (P !== peer) return; status(); if (!o.host) link(); }); P.on('connection', c => { if (P === peer) wire(c); }); P.on('disconnected', () => { if (P === peer) status(); });
    P.on('error', e => { if (P !== peer) return; if (e.type === 'peer-unavailable') { mineC = null; tried = Date.now() - 5500; } else if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { peerAt = Date.now(); try { P.destroy(); } catch {} } status(); });
  };
  const drop = () => { conn.clear(); mineC = null; const p = peer; peer = null; try { p?.destroy(); } catch {} };
  /* 中转 */
  const ready = (async () => { if (!crypto.subtle) return false; const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', utf.encode(s + o.code))); topic = 'shixiang/' + [...(await h('table:'))].slice(0, 14).map(x => x.toString(16).padStart(2, '0')).join(''); key = await crypto.subtle.importKey('raw', await h('key:'), 'AES-GCM', false, ['encrypt', 'decrypt']); return true; })().catch(() => false);
  const openRelay = async () => { if (relay || shut) return; relay = []; if (!await ready || shut) return; relay = RELAY.map(u => mqtt(u, topic, async b => { try { const d = JSON.parse(txt.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)))); if (d.from !== me) { const first = !viaRelay(); hear(d.m, true); if (first) say(true); } } catch {} }, () => { status(); if (relay?.some(r => r.up)) say(true); })); };
  const closeRelay = () => { relay?.forEach(r => r.close()); relay = null; met = 0; };
  const far = async m => { if (!relay?.length || !key) return; sent = Date.now(); const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf.encode(JSON.stringify({ from: me, m })))), b = new Uint8Array(12 + c.length); b.set(iv); b.set(c, 12); relay?.forEach(r => r.send(b)); };
  /* 广播一次；changed 表示内容有变化，要马上送到 */
  const say = changed => { if (shut) return; const m = o.get(); for (const c of conn) if (c.open) try { c.send(m); } catch {} if (relay && !direct() && (changed || !o.host || viaRelay()) && (changed || Date.now() - sent > 3800)) far(m); };
  const beat = () => {
    if (shut) return; const t = Date.now();
    for (const c of [...conn]) if (t - c.at > QUIET + 3000) { conn.delete(c); if (c === mineC) mineC = null; try { c.close(); } catch {} }
    if (self.Peer) { if (!peer || peer.destroyed) { if (t - peerAt > 3000) make(); } else if (peer.disconnected) { if (t - peerAt > 3000) { peerAt = t; try { peer.reconnect(); } catch { make(); } } } else if (!peer.open) { if (t - peerAt > 12000) make(); } else if (!o.host && !direct() && t - tried > (tries > 5 ? 25000 : 9000)) link(); }
    if (woke && !direct() && t - woke > 3500) { woke = 0; if (self.Peer) make(); }
    if (direct()) { lost = t; if (relay && t - born > 5000) closeRelay(); } else if (!relay && t - lost > 4500) openRelay();
    say(); status();
  };
  const back = () => { if (document.hidden) { hid = Date.now(); return; } if (shut || !hid) return; const away = Date.now() - hid; hid = 0; if (away < 1500) return; woke = Date.now() - (away > 20000 ? 2500 : 0); relay?.forEach(r => r.kick()); beat(); };
  const online = () => { if (!shut) { woke = Date.now(); relay?.forEach(r => r.kick()); beat(); } };
  document.addEventListener('visibilitychange', back); addEventListener('online', online); addEventListener('pageshow', back); const timer = setInterval(beat, BEAT);
  library().then(() => { if (!shut) make(); }, () => { lost = 0; beat(); });
  return { say: () => say(true), get via() { return direct() ? 'direct' : viaRelay() ? 'relay' : ''; }, close() { say(true); shut = true; clearInterval(timer); document.removeEventListener('visibilitychange', back); removeEventListener('online', online); removeEventListener('pageshow', back); setTimeout(() => { drop(); closeRelay(); }, 400); } };
} };
})();
