/* 联机层。同一套接口两种通道：
   在 Claude 页面里用 room（打开页面的人彼此可见）；自己部署时用 PeerJS 点对点直连。
   每一端只广播“自己当前的完整状态”，掉线重连后自然对齐，不依赖逐条消息。 */
(() => {
const PRE = 'shijin-chess-';
self.makeNet = async (onPeers, onStatus) => {
  let mine = {};
  if (self.claude && self.claude.use) {
    let room = null; try { room = await self.claude.use('room'); } catch {}
    if (!room) return { kind: 'none', set() {}, open() {}, close() {} };
    const push = () => onPeers(room.peers().filter(p => !p.sameTab && p.kind === 'viewer').map(p => p.presence && p.presence.sj).filter(x => x && typeof x === 'object'));
    room.onPeers(push, () => onStatus(false)); room.onConnection(c => onStatus(c), () => onStatus(false));
    return { kind: 'room', lobby: true, set(s) { mine = s; room.presence({ sj: s }).catch(() => {}); }, open() { push(); }, close() {} };
  }
  // —— 独立部署 ——
  try { await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'peerjs.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); }); } catch { return { kind: 'none', set() {}, open() {}, close() {} }; }
  let peer = null, conns = new Set(), seen = new Map(), host = false, id = null, timer = 0, gen = 0;
  const emit = () => { const t = Date.now(); for (const [k, v] of seen) if (t - v.t > 14000) seen.delete(k); onPeers([...seen.values()].map(v => v.s)); };
  const send = () => { const msg = { from: mine, rest: host ? [...seen.values()].map(v => v.s) : [] }; for (const c of conns) if (c.open) try { c.send(msg); } catch {} };
  const wire = (c, g) => {
    c.on('open', () => { if (g !== gen) return c.close(); conns.add(c); onStatus(true); send(); });
    c.on('data', d => { if (g !== gen || !d || typeof d !== 'object') return; const t = Date.now(); for (const s of [d.from, ...(Array.isArray(d.rest) ? d.rest : [])]) if (s && typeof s.u === 'string' && s.u !== mine.u) seen.set(s.u, { s, t: s === d.from ? t : Math.max(t - 6000, seen.get(s.u)?.t || 0) }); emit(); if (host) send(); });
    const off = () => { conns.delete(c); if (!host && g === gen) { onStatus(false); setTimeout(() => g === gen && link(g), 2500); } }; c.on('close', off); c.on('error', off);
  };
  const link = g => { if (g !== gen || !peer || peer.destroyed) return; if (peer.disconnected) try { peer.reconnect(); } catch {} wire(peer.connect(PRE + id, { reliable: true }), g); };
  const start = g => {
    if (g !== gen) return; peer = host ? new Peer(PRE + id, self.PEER_OPTS) : new Peer(self.PEER_OPTS);
    peer.on('open', () => { if (g !== gen) return; if (host) onStatus(true); else link(g); }); peer.on('connection', c => wire(c, g));
    peer.on('disconnected', () => { if (g === gen) setTimeout(() => { try { if (g === gen && !peer.destroyed) peer.reconnect(); } catch {} }, 2000); });
    peer.on('error', e => { if (g !== gen) return; if (e.type === 'peer-unavailable') setTimeout(() => link(g), 2500); else if (e.type === 'unavailable-id' || e.type === 'network' || e.type === 'server-error') { onStatus(false); try { peer.destroy(); } catch {} setTimeout(() => start(g), 3000); } });
  };
  const close = () => { gen++; clearInterval(timer); conns.forEach(c => { try { c.close(); } catch {} }); conns = new Set(); seen.clear(); try { peer && peer.destroy(); } catch {} peer = null; };
  return { kind: 'p2p', lobby: false, set(s) { mine = s; send(); }, close, open(t, h) { close(); id = t; host = h; timer = setInterval(() => { send(); emit(); }, 3000); start(gen); } };
};
})();
