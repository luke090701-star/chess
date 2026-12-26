/* 石像不许动：试玩版的流程、灯光与界面。规则在 rules.js，棋盘与石像沿用「石与金」的 scene.js */
{
const $ = id => document.getElementById(id), S = self.SX, { T, V3 } = S, g = self.GAZE(), KIND = '.pnbrqk';
const nm = q => 'abcdefgh'[q & 7] + (8 - (q >> 3)), idx = s => (8 - +s[1]) * 8 + s.charCodeAt(0) - 97, at = q => new V3((q & 7) - 3.5, 0, (q >> 3) - 3.5);
const col = w => w ? 'b' : 'w', reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LV = [{ d: 0, w: 90 }, { d: 2, w: 130, deep: true }, { d: 4, w: 4, ms: 2500, deep: true }];   // 入门、普通、高手

/* ---------- 后台线程里的电脑 ---------- */
let worker = null, asks = new Map(), ask = 0;
try {
  const src = 'const G=(' + self.GAZE.toString() + ')();onmessage=e=>{const{id,s,d,w,ms,seen,deep}=e.data;let a=null;try{a=deep?G.deep(s,{d,ms,noise:w,seen}):G.think(s,d,{wobble:w,ms,seen})}catch(x){console.warn(x)}postMessage({id,a})}';
  worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  worker.onmessage = e => { asks.get(e.data.id)?.(e.data.a); asks.delete(e.data.id); }; worker.onerror = () => { worker = null; for (const f of asks.values()) f(null); asks.clear(); };
} catch { worker = null; }
const think = (s, o) => new Promise(ok => {
  const here = () => ok(g.think(s, Math.min(o.d, 1), { wobble: o.w, seen: o.seen })); if (!worker) return setTimeout(here, 30);
  const id = ++ask; asks.set(id, a => a ? ok(a) : here()); worker.postMessage({ id, s, ...o });
});

/* ---------- 灯 ---------- */
const layer = new T.Group(); S.scene.add(layer);
const draw = (n, f) => { const c = document.createElement('canvas'); c.width = c.height = n; f(c.getContext('2d'), n); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const frameTx = draw(512, (x, n) => {                    // 三乘三的窗框：一圈细线，四角略重
  x.strokeStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 9; const a = 12, b = n - 12, l = 54; x.lineWidth = 2.5; x.globalAlpha = .7; x.strokeRect(a, a, b - a, b - a); x.globalAlpha = 1; x.lineWidth = 5;
  for (const [X, Y, i, j] of [[a, a, 1, 1], [b, a, -1, 1], [a, b, 1, -1], [b, b, -1, -1]]) { x.beginPath(); x.moveTo(X + i * l, Y); x.lineTo(X, Y); x.lineTo(X, Y + j * l); x.stroke(); }
});
const flat = (tx, size, color, y) => { const m = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, color, opacity: 0, toneMapped: false, blending: T.AdditiveBlending })); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 3; m.visible = false; layer.add(m); return m; };
class Lamp {
  constructor(w) { this.w = w; this.B = LIGHT.lamps[w]; this.c = w ? 0xa9cfff : 0xffc877; this.F = flat(frameTx, 3.04, this.c, .014); this.f = 0; this.ft = 0; this.on = -1; }
  /* lit：0 不亮，只显示窗框（午夜里预览不能漏出对方的位置）；0..1 是亮度。snap：正式照下去的一下 */
  set(i, lit, frame = true, snap = false) { if (i < 0) { this.ft = 0; this.B.aim(null); } else { const L = g.LAMPS()[i], c = at(L[4]); this.B.aim(c, +lit, snap); this.ft = frame ? 1 : 0; if (!this.f) this.F.position.set(c.x, .014, c.z); this.q = c; } this.on = i; self.Scene.wake(1.2); }
  step(dt) { this.f += (this.ft - this.f) * (1 - Math.exp(-dt * 12)); if (this.f < .004 && !this.ft) this.f = 0; this.F.visible = this.f > 0; this.F.material.opacity = this.f * (.85 - .5 * Math.min(1, this.B.k)); if (this.B.k > .02) { this.F.position.x = this.B.p.x; this.F.position.z = this.B.p.z; } else if (this.q) this.F.position.lerp(this.q.setY(.014), 1 - Math.exp(-dt * 13)); }
}
const lamps = [new Lamp(0), new Lamp(1)];

/* ---------- 石像身上的记号 ---------- */
const ringTx = draw(256, (x, n) => { x.strokeStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 10; x.lineWidth = 7; x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 18, 0, 7); x.stroke(); x.shadowBlur = 0; x.lineWidth = 2; x.globalAlpha = .7; x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 30, 0, 7); x.stroke(); });
const dashTx = draw(192, (x, n) => { x.strokeStyle = '#fff'; x.lineWidth = 9; x.setLineDash([26, 21]); x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 20, 0, 7); x.stroke(); });
const rubTx = draw(256, (x, n) => { x.strokeStyle = '#fff'; x.lineWidth = 6; let a = .3; for (const [g, l, d] of [[.20, .72, 0], [.16, .95, 5], [.24, .55, -4], [.15, .88, 3], [.22, .66, -3], [.18, .60, 4]]) { x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 20 + d, a, a + l); x.stroke(); a += l + g; } });      // 碎开的圈：刚挣脱，这次照不住
const pool = []; let used = 0;
const ring = (q, tx, color, o = .9, size = .98) => { let m = pool[used]; if (!m) m = pool[used] = flat(tx, 1, color, .012); used++; m.material.map = tx; m.material.color.set(color); m.material.opacity = o; m.scale.setScalar(size); m.position.copy(at(q)).setY(.012); m.visible = true; };

/* ---------- 心跳：你的王有危险 ----------
   午夜里最响；明灯里看得见危险在哪，所以轻一些，灯盖住它就停 */
let beatT = 0;
const heart = () => { const k = dark() ? 1 : .5, el = $('pulse'); el.style.setProperty('--k', dark() ? 1 : .38); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); self.Snd.heart?.(k); };
const beating = on => { if (!!beatT === on) return; clearInterval(beatT); beatT = 0; if (on) { heart(); beatT = setInterval(() => { if (!document.hidden) heart(); }, 1700); } };

/* ---------- 一局棋 ----------
   s 是上一盏灯照完后的局面；n 是走完子、还没照灯的局面 */
let G = null, sel = null, busy = false, token = 0;
const now = () => G.n || G.s, foe = () => 1 - G.me, dark = () => G.mode === 'dark', mine = () => !busy && G && !G.over && (G.pal || now().t === G.me) && (!G.net || (G.done === R.a.length && !R.end));
const cells = i => i < 0 ? [] : g.LAMPS()[i];
function fresh(o) { return { mode: 'lit', pal: false, lv: 1, me: 0, s: g.start(), n: null, over: null, caps: { w: '', b: '' }, back: [], seen: [[], []], lesson: null, sc: Array(64).fill(0), ...o }; }
const seenBy = w => g.sees(now().b, w, cells(now().lamp[w]));
/* 午夜：每一方只知道自己看得见的，看不见的地方记着最后一次见到的样子 */
function remember() { if (!dark()) return; const b = now().b; G.mem ??= [0, 1].map(w => Array.from(b, p => p && g.S(p) !== w ? p : 0)); for (const w of [0, 1]) g.look(G.mem[w], b, w, seenBy(w)); }
function lay() { const map = {}, b = now().b; for (let q = 0; q < 64; q++) if (b[q]) map[nm(q)] = col(g.S(b[q])) + KIND[g.T(b[q])]; Scene.setPosition(map, G.caps); DOVE.reset(); mood(); veil(); }
const COOL = [[.66, .90, 1.24], 1, [.8, 1, 1.15], 1.5, 1], mood = () => { S.lightset(...(G.over ? [[1, 1, 1], 1, [1, 1, 1], 1, 1] : COOL)); S.dim(G.over ? .8 : dark() ? .16 : .185); };
function veil() {                                       // 看不见的石像藏起来
  const v = dark() && !G.over ? seenBy(G.me) : null; for (const k in S.pieces()) { const p = S.pieces()[k], show = !v || p.color === col(G.me) || v.has(idx(k)); p.g.visible = show; p.blob.visible = show; } S.fog(v); Scene.wake(.6);
}
/* 石像对光的反应：照住的变成石头，这次照不住的抬手挡光，别的转头看着灯。live：灯正照下来，过程要演出来 */
let stirT = 2, mooded = '';
function stir(live) {
  const P = S.pieces(), want = new Map(), up = []; if (!G) { STONE.sync(want); STONE.awake([]); mooded = ''; self.LIFE?.calm(); return; } if (G.over) return;
  const s = now(), aiming = !!G.n && G.aimAt >= 0 && (G.pal || s.t === G.me), vis = dark() ? seenBy(G.me) : null, ok = q => !vis || vis.has(q), f = col(1 - s.t), lit = aiming ? cells(G.aimAt) : [], lp = LIGHT.lamps[s.t].p;
  for (const k in P) { const p = P[k], q = idx(k); if (s.held.includes(q)) want.set(p, 'stone'); else if (lit.includes(q) && p.color === f && ok(q)) want.set(p, s.awake.includes(q) ? 'smug' : 'tense'); if (s.awake.includes(q) && ok(q)) up.push(p); }
  STONE.scars(p => G.sc[idx(p.sq)]); STONE.sync(want, live, lit.length ? at(lit[4]) : live ? at(cells(s.lamp[1 - s.t])[4]) : null); STONE.awake(up);
  if (reduced || !self.LIFE) return; const key = s.b.join('') + (vis ? [...vis].join() : '') + s.held; if (key !== mooded) { mooded = key; LIFE.read(eyes(s, vis)); }
  for (const k in P) { const p = P[k], o = aiming && p.color === f && !want.has(p) && ok(idx(k)) ? lp : null; if (p.soul && p.soul.over !== o) { p.soul.over = o; p.soul.live = true; } else if (o && !p.soul) LIFE.soul(p).over = o; }
}
/* 谁盯着谁：给石像的神情用。午夜里只算看得见的 */
function eyes(s, vis) {
  const b = Array.from(s.b, (p, q) => p && vis && g.S(p) !== G.me && !vis.has(q) ? 0 : p), hit = Array.from({ length: 64 }, () => []), LN = { 3: [[1, 1], [1, -1], [-1, 1], [-1, -1]], 4: [[1, 0], [-1, 0], [0, 1], [0, -1]] }; LN[5] = LN[6] = [...LN[3], ...LN[4]];
  for (let q = 0; q < 64; q++) { const p = b[q]; if (!p || s.held.includes(q)) continue; const t = g.T(p), c = q & 7, r = q >> 3, add = (x, y) => { if (x >= 0 && x < 8 && y >= 0 && y < 8) { hit[y * 8 + x].push(q); return !b[y * 8 + x]; } return false; };
    if (t === 1) { const d = g.S(p) ? 1 : -1; add(c - 1, r + d); add(c + 1, r + d); } else if (t === 2) for (const [x, y] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) add(c + x, r + y); else for (const [x, y] of LN[t]) for (let i = 1; i < (t === 6 ? 2 : 8) && add(c + x * i, r + y * i); i++); }
  return { get: k => b[idx(k)] || null, attackers: (k, c) => hit[idx(k)].filter(q => col(g.S(b[q])) === c).map(nm) };
}
/* 每尊石像挣脱过几回：身上就有几道金缮，跟着它走 */
const carry = (m, a = G.sc) => { if (m.e != null) a[m.e] = 0; a[m.t] = a[m.f]; a[m.f] = 0; if (m.c) { a[m.c[1]] = a[m.c[0]]; a[m.c[0]] = 0; } }, mend = (L, a = G.sc) => { for (const q of L) a[q] = Math.min(3, a[q] + 1); };
LIGHT.onMove = () => { if (!G?.n || reduced || !self.LIFE) return; const l = LIGHT.lamps[G.n.t]; if (l.v.lengthSq() > .02) for (const p of Object.values(S.pieces())) if (p.soul?.over === l.p) p.soul.live = true; };
/* 轮到你想的时候，暗处的石像隔一会儿偷偷动一下；没开局时灯在棋盘上慢慢游走 */
const drift = dt => {
  if (document.hidden || reduced || (stirT -= dt) > 0) return; if (!G) { stirT = 4.2; const c = lamps[0].on; if (c >= 0) { const r = Math.min(5, Math.max(0, (c / 6 | 0) + [-1, 0, 1][Math.random() * 3 | 0])), k = Math.min(5, Math.max(0, c % 6 + [-2, -1, 1, 2][Math.random() * 4 | 0])); lamps[0].set(r * 6 + k, true, false); } return; }
  stirT = 2.6 + Math.random() * 3; if (G.over || busy || !S.calmNow()) return; const f = col(G.pal ? 1 - now().t : foe()), P = Object.values(S.pieces()).filter(p => p.color === f && !p.frozen && p.g.visible); if (P.length && self.LIFE) LIFE.twitch(P[Math.random() * P.length | 0]);
};
const plan = (s, dk) => {                               // 午夜里按“走的一方以为的棋盘”列出走法，不泄露看不见的石像
  if (!dk) return g.moves(s); const v = g.sees(s.b, s.t, cells(s.lamp[s.t])), b = Int8Array.from(s.b, (p, q) => p && g.S(p) !== s.t && !v.has(q) ? 0 : p); return g.moves({ ...s, b });
}, legal = f => plan(G.s, dark()).filter(m => f === undefined || m.f === f);
function marksNow(live) {
  used = 0; pool.forEach(m => { m.visible = false; }); if (!G) { Scene.marks({}); stir(); return; }
  const s = now(), o = { last: G.last && (!dark() || G.lastSeen) ? G.last : [] }, vis = dark() && !G.over ? seenBy(G.me) : null, ok = q => !vis || vis.has(q), me = G.pal ? s.t : G.me;
  if (!G.over) {
    if (sel !== null && !G.n) { const L = legal(sel); o.sel = nm(sel); o.legal = L.filter(m => !s.b[m.t] && m.e == null || (vis && !ok(m.t))).map(m => nm(m.t)); o.caps = L.filter(m => (s.b[m.t] || m.e != null) && ok(m.t)).map(m => nm(m.t)); }
    if (!G.n) for (const q of s.held) ring(q, ringTx, s.t ? 0xffc877 : 0xa9cfff);   // 轮到走的一方：被定住的石像
    if (s.t === me) {
      const T0 = g.threats(s, me).filter(ok), a = G.aimAt >= 0 && G.n ? g.catches(s, G.aimAt).filter(ok) : [];
      if (!live) for (const q of s.awake) if (s.b[q] && g.S(s.b[q]) !== me && ok(q)) ring(q, rubTx, 0xd9d2c2, .55, 1);   // 上回合照过、这次照不住的
      for (const q of a) ring(q, ringTx, me ? 0xa9cfff : 0xffc877); for (const q of T0) if (!a.includes(q)) ring(q, dashTx, 0xff4a4a, 1);
      if (!dark() && g.threats(s, me).some(q => !a.includes(q))) o.check = nm(s.b.indexOf(6 | me << 3));
    }
    if (vis) for (let q = 0; q < 64; q++) if (G.mem[G.me][q] && !vis.has(q)) ring(q, dashTx, 0x9aa79f, .34, .8);
  }
  if (cursor !== null) o.cursor = nm(cursor); Scene.marks(o); stir(live);
}

/* ---------- 走子的画面 ---------- */
async function show(m, before, w) {
  const b = before.b, f = nm(m.f), t = nm(m.t), P = S.pieces(), cap = m.e != null ? b[m.e] : b[m.t], capSq = m.e != null ? nm(m.e) : t, p = P[f]; if (!p) return lay();
  const hidden = dark() && w !== G.me, v = hidden ? g.sees(b, G.me, cells(before.lamp[G.me])) : null, v2 = hidden ? seenBy(G.me) : null; G.last = [f, t]; G.lastSeen = !hidden || !!cap || (v.has(m.f) && v2.has(m.t));
  if (hidden && !cap && !v.has(m.f) && !v2.has(m.t)) {   // 黑暗里的动静：只有石头拖过地面的声音
    Snd.place(p.type, .45); if (m.p || m.c) { lay(); } else { delete P[f]; P[t] = p; p.sq = t; } await Scene.wait(.5); return;
  }
  p.g.visible = p.blob.visible = true; if (cap && KIND[g.T(cap)] === 'k') G.fell = true;
  await Scene.playMove({ from: f, to: t, color: col(w), captured: cap ? KIND[g.T(cap)] : undefined, capSq, promo: m.p ? 'q' : undefined, art: '', castle: m.c ? { from: nm(m.c[0]), to: nm(m.c[1]) } : null });
  if (cap) G.caps[col(w)] += KIND[g.T(cap)]; if (self.LIFE && !reduced) { LIFE.moved(t, col(w), !!cap); LIFE.spectate(cap ? 'cap' : 'move', col(w)); if (cap && g.T(cap) >= 4) setTimeout(() => LIFE.cheer(col(w), g.T(cap) === 5), 700); }
}
async function move(m) {
  const w = G.s.t, k = token, before = G.s; if (dark()) m = g.bump(before.b, m, w); busy = true; sel = null; Scene.release(); lamps[w].set(-1); const n = g.step(before, m); G.n = n; carry(m); G.aimAt = -1; paint(); await show(m, before, w); if (k !== token) return false; remember(); mood(); veil(); busy = false;
  const e = g.ended(n); if (e && e.y === 'king') { finish(e); return false; } return true;
}
/* 摆到某个局面时，只有刚照过的那盏灯亮着 */
const relight = () => { const w = 1 - G.s.t, i = G.s.lamp[w]; if (i >= 0) lamps[w].set(i, true); };
async function shine(i) {
  const w = G.n.t, k = token, got = g.catches(G.n, i).length; mend(G.n.mine); const s0 = G.n; G.s = g.aim(G.n, i); G.n = null; G.aimAt = -1; busy = true; lamps[w].set(i, true, true, true); lamps[1 - w].set(-1); if (got) { const c = at(cells(i)[4]); c.y = .7; Scene.leanTo(c, Math.min(.36, (g.catches(s0, i).some(q => g.T(s0.b[q]) === 6) ? .30 : .20) + got * .015), 1.55); } Snd.lamp?.(w, { n: got, own: !G.pal && w !== G.me }); remember(); veil(); marksNow(true); paint(); save(); await Scene.wait(got && !G.net && !G.pal ? .95 : .5); if (k !== token) return; busy = false; marksNow();
  const e = g.ended(G.s); if (e) return finish(e); next();
}
/* 每回合开始 */
async function next() {
  if (G.lesson) return lessonTurn(); const k = token; paint(); marksNow(); if (G.net && (G.s.t !== G.me || R.end)) return pump(); if (!G.pal && G.s.t !== G.me) return robot();
  if (!legal().length) { note(G.s.held.length ? '你的石像全被照住了，这回合只能照灯' : '没有可走的石像，这回合只能照灯'); if (G.net) put(-1); G.n = g.copy(G.s); G.n.mine = G.s.held.slice(); G.aimAt = -1; await Scene.wait(.3); if (k !== token) return; paint(); marksNow(); }
}
async function robot(fixed) {
  const k = token, w = G.s.t, o = LV[G.lv], t0 = performance.now(); busy = true; let s = G.s; if (dark()) { const v = seenBy(w); s = { ...g.copy(s), b: g.belief(s.b, w, G.mem[w], v) }; }
  const a = fixed || await think(s, { deep: !!o.deep, d: o.d, w: G.s.ply < 6 ? Math.max(40, o.w) : o.w, ms: o.ms || 0, seen: G.seen[w] }); if (k !== token) return; await Scene.wait(Math.max(.05, .75 - (performance.now() - t0) / 1000)); if (k !== token) return;
  if (!a) { G.n = g.copy(G.s); G.n.mine = G.s.held.slice(); note('对方的石像全被你定住了'); await Scene.wait(.6); } else if (!await move(a.m)) return; if (k !== token) return;
  G.seen[w].push((dark() ? g.belief(G.n.b, w, G.mem[w], seenBy(w)) : G.n.b).join()); busy = true; await Scene.wait(.25); if (k !== token) return; shine(a ? a.L : 14);
}
async function finish(e) {
  G.over = e; busy = false; beating(false); lamps.forEach(l => l.set(-1)); marksNow(); paint(); save(); const k = token;
  if (G.fell && !G.lesson && !reduced) {                // 王倒下：全场先黑下来，只剩一束光落在拿下王的那尊石像上
    S.lightset(...COOL); S.dim(.03); for (const p of Object.values(S.pieces())) p.g.visible = p.blob.visible = true; S.fog(null); await Scene.wait(.65); if (k !== token) return; LIGHT.lamps[e.w].aim(at(idx(G.last[1])), 1, true); Snd.lamp?.(e.w); Scene.wake(2); await Scene.wait(1.25); if (k !== token) return;
  }
  mood(); veil(); doom(e.w); if (G.fell && !reduced && !G.lesson) LIGHT.lamps[e.w].to = .42; if (G.lesson) return lessonDone(e);
  if (e.w >= 0) Scene.glory(col(e.w)); await Scene.wait(1.3); if (k !== token) return; const n = Math.ceil((G.s.ply + (G.n ? 1 : 0)) / 2);
  const who = foeName(); $('endT').textContent = e.w < 0 ? '和棋' : G.pal ? (e.w ? '黑方胜' : '白方胜') : e.w === G.me ? '你赢了' : e.y === 'resign' ? '你认输了' : '你的王倒下了'; $('endS').textContent = e.y === 'resign' ? (e.w === G.me ? `${who}认输了，下到第 ${n} 回合。` : `下到第 ${n} 回合。`) : e.w < 0 ? '双方连续 40 回合没有吃子，也没有动兵。' : `第 ${n} 回合，${G.pal ? '输的一方没照住最后那尊石像。' : e.w === G.me ? (G.net ? '对方的灯没照住你最后那尊石像。' : '它的灯没照住你最后那尊石像。') : '有一尊石像在你的灯外动了。'}`; if (G.net) sync(); $('note').classList.remove('on'); $('end').hidden = false; $('coach').hidden = true; $('again').focus();
}

/* 收场：输的一方从倒下的王那里开始，一圈圈全变成石头；赢的一方抖落石壳，自己乐去 */
function doom(w) {
  for (const p of Object.values(S.pieces())) if (p.soul) p.soul.over = null; const P = Object.values(S.pieces()), lose = w < 0 ? [] : P.filter(p => p.color !== col(w)); STONE.sync(new Map(lose.filter(p => p.st?.mode === 'stone').map(p => [p, 'stone'])), { out: .1 }); STONE.awake([]); if (w < 0) return;
  const hit = G.fell && G.last ? at(idx(G.last[1])) : new V3(0, 0, w ? -3.5 : 3.5); STONE.sweep(lose, hit, 4.2, .15); const k = token; if (self.LIFE && !reduced) setTimeout(() => { if (k === token) LIFE.cheer(col(w), true); }, 1500);
}

/* ---------- 三步上手 ---------- */
const parse = t => { const s = g.start(); s.b.fill(0); s.cr = 0; for (const x of t.split(' ')) s.b[idx(x)] = KIND.indexOf(x[2]) | (x[3] === 'b' ? 8 : 0); return s; };
const LESSON = [
  { a: '黑车正盯着你的王', b: '王先别动。随便走一步兵或马，再把灯照在黑车上。', ok: '它变成石头了。被照住的石像，下一回合动不了。' },
  { a: '同一尊，不能连着照', b: '黑车刚挣开石壳，脚边一圈碎石，这次照不住它。让王躲开。', ok: '躲开了。灯只能拖住一回合，不能一直靠它。' },
  { a: '让对方顾此失彼', b: '走一步马，让马和后同时瞄准黑王，两处要隔得够远。灯照哪里都行。', ok: '一盏灯照不住两处。现在把王吃掉。' },
];
function lesson(i, s) { token++; busy = false; G = fresh({ lesson: { i, ok: false }, s: s || parse(i === 2 ? 'd8rb e8kb d7pb f7pb e4nw e3qw f1kw' : 'e1kw a2pw b1nw e8rb h8kb') }); begin(); if (s) return; if (i === 1) lesson1b(); }
function lesson1b() { const s = parse('e1kw a3pw b1nw e8rb g8kb'); s.held = [idx('a3'), idx('b1')]; s.awake = [idx('e8')]; s.lamp = [-1, g.LAMPS().findIndex(L => L[0] === idx('a3'))]; G.s = s; mend(s.awake); begin(); lamps[1].set(s.lamp[1], true); }
async function lessonTurn() {
  const L = G.lesson, k = token, s = G.s; paint(); marksNow(); if (s.t === 0) return; const hit = g.moves(s).find(m => s.b[m.t] === 6), i = L.i, again = async t => { note(t); await Scene.wait(1.6); if (k === token) lesson(i); };
  if (hit) { await robot({ m: hit, L: 0 }); return; }
  if (i === 0) { if (!s.held.includes(idx('e8'))) return again('这次先不动王，用灯照住黑车'); L.ok = true; paint(); return; }
  if (i === 1) { L.ok = true; paint(); return; }
  if (g.threats(s, 1).length < 2) return again('还差一处，要同时有两尊石像瞄准黑王'); L.ok = true; paint(); await Scene.wait(1.1); if (k !== token) return; robot();
}
function lessonDone(e) { const i = G.lesson.i; if (e.w === 0) { G.lesson.won = true; Scene.glory('w'); paint(); } else { note('黑车没被照住，吃掉了你的王。再来一次'); const k = token; Scene.wait(1.9).then(() => { if (k === token) lesson(i); }); } }

/* ---------- 和朋友联机 ----------
   R 是两边共同的对局：座位、第几局、棋谱。棋谱只会变长，轮到谁谁才能加，所以两份 R 合起来总是同一个结果。
   棋谱里一项是一个数：起点×64+终点是走子，-1 是没有石像可走，10000+i 是把灯照在第 i 个位置。 */
const PUB = self.SHARE_URL || 'https://luke090701-star.github.io/chess/shixiang/', ABC = 'abcdefghjkmnpqrstuvwxyz23456789', framed = self !== top || !!self.claude;
const rid = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => ABC[x % ABC.length]).join(''), store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} return null; };
const nameOf = s => String(s ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 10), linkOf = c => (/^https?:$/.test(location.protocol) && !framed ? location.href.split('#')[0] : PUB) + '#' + c;
let R = null, room = null, net = null, wired = false, via = '', sure = '', sureT = 0, view = '', lock = null; const peers = new Map(), held = new Set();
const foeId = () => R && room ? (R.w === room.u ? R.b : R.b === room.u ? R.w : null) : null, foeName = () => { const n = nameOf(R?.n?.[foeId()]); return n ? ' ' + n + ' ' : '对方'; }, here = () => { const p = peers.get(foeId()); return !!p && !p.bye && Date.now() - p.t < 11000; };
const seat = () => !R || !room ? -1 : R.w === room.u ? 0 : R.b === room.u ? 1 : -1;
/* 照棋谱从头走一遍；走不通就是坏数据 */
function walk(mode, a, each) {
  let s = g.start(), n = null; for (const x of a) { if (!Number.isInteger(x) || g.ended(n || s)) throw Error('棋谱不对'); const by = (n || s).t;
    if (n) { const i = x - 1e4; if (!(i >= 0 && i < g.LAMPS().length)) throw Error('灯的位置不对'); s = g.aim(n, i); n = null; each?.(s, n, null, by); }
    else { const L = plan(s, mode === 'dark'); let m = null; if (x === -1) { if (L.length) throw Error('还有石像能走'); n = g.copy(s); n.mine = s.held.slice(); } else { m = L.find(m => m.f === x >> 6 && m.t === (x & 63)); if (!m) throw Error('走不到那里'); if (mode === 'dark') m = g.bump(s.b, m, s.t); const cap = m.e != null ? s.b[m.e] : s.b[m.t]; n = g.step(s, m); m = { ...m, cap }; } each?.(s, n, m, by); } }
  return { s, n };
}
function clean(r) {
  if (!r || typeof r !== 'object') return null; const id = x => typeof x === 'string' && /^[a-z0-9]{6,20}$/.test(x) ? x : null, o = { no: r.no | 0, sv: r.sv | 0, w: id(r.w), b: id(r.b), mode: r.mode === 'dark' ? 'dark' : 'lit', n: {}, a: Array.isArray(r.a) ? r.a.slice(0, 1200) : [], end: null, re: [] };
  for (const k in r.n || {}) if (id(k)) o.n[k] = nameOf(r.n[k]); if (r.end && (r.end.w === 0 || r.end.w === 1)) o.end = { w: r.end.w }; if (Array.isArray(r.re)) o.re = r.re.map(id).filter(Boolean).slice(0, 2);
  const old = R && R.no === o.no && R.mode === o.mode && o.a.length <= R.a.length; if (!old) try { walk(o.mode, o.a); } catch (e) { console.warn(e.message); return null; } return o;
}
const merge = (x, y) => { if (x.no !== y.no) return x.no > y.no ? { ...x, n: { ...y.n, ...x.n } } : { ...y, n: { ...x.n, ...y.n } }; const s = x.sv >= y.sv ? x : y; return { no: x.no, sv: s.sv, w: s.w, b: s.b, mode: s.mode, a: x.a.length >= y.a.length ? x.a : y.a, end: x.end && y.end ? (x.end.w <= y.end.w ? x.end : y.end) : x.end || y.end, re: [...new Set([...x.re, ...y.re])].sort(), n: { ...y.n, ...x.n } }; };
/* 这一桌的记录：本窗口一份，本设备一份。同一浏览器里后开的窗口只写自己那份，不覆盖先开的 */
const tab = v => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem('gaze.room')); v === null ? sessionStorage.removeItem('gaze.room') : sessionStorage.setItem('gaze.room', JSON.stringify(v)); } catch {} return null; }, forget = () => { tab(null); if (!room?.second) store('gaze.room', null); }, saved = c => [tab(), store('gaze.room')].find(o => o && o.code && o.u && (c ? o.code === c : o.left)) || null;
const keep = () => { if (!room) return; const o = { ...room, R, at: Date.now() }; tab(o); if (!room.second) store('gaze.room', o); }, share = () => { keep(); net?.say(); };
const put = x => { R = { ...R, a: [...R.a, x] }; G.done = R.a.length; share(); };
/* 收到对方的广播 */
function got(m) {
  const u = typeof m.u === 'string' && /^[a-z0-9]{6,20}$/.test(m.u) ? m.u : null; if (!u || !room || u === room.u) return; peers.set(u, { t: Date.now(), nm: nameOf(m.nm), ok: !!m.ok, bye: !!m.bye });
  const r = clean(m.R); let was = JSON.stringify(R); if (r) R = R ? merge(R, r) : r; if (R && room.host) {   // 座位只由开桌的人来排
    const sit = k => { R = { ...R, [k]: u, sv: R.sv + 1 }; }; if (m.ok && !m.bye && R.w !== u && R.b !== u) { if (!R.w) sit('w'); else if (!R.b) sit('b'); else { const k = R.w === room.u ? 'b' : 'w', p = peers.get(R[k]); if (!p || p.bye || Date.now() - p.t > 12000) { R = { ...R, re: R.re.filter(x => x !== R[k]) }; sit(k); } } }
  }
  if (R && (R.w === u || R.b === u) && m.nm && R.n[u] !== nameOf(m.nm)) R = { ...R, n: { ...R.n, [u]: nameOf(m.nm) } };
  if (JSON.stringify(R) !== was) share(); sync();
}
function sync() {
  if (!room) return; if (R && R.w && R.b && R.re.includes(R.w) && R.re.includes(R.b)) { R = { ...R, no: R.no + 1, w: R.b, b: R.w, a: [], end: null, re: [] }; share(); }
  const me = seat(); if (me < 0 || !R.w || !R.b) { if (G?.net) { token++; G = null; beating(false); $('end').hidden = true; } lobby(); return; }
  if (!G?.net || G.no !== R.no || G.me !== me) return enter(me); if (view) lobby(); pump(); paint(); if (G.over && !$('end').hidden) { $('again').textContent = againText(); $('again').disabled = R.re.includes(room.u); }
}
/* 坐下，或者从断线、刷新里回来：直接摆到最新的局面 */
function enter(me) {
  const first = !G?.net || G.no !== R.no; token++; busy = false; view = ''; $('lobby').hidden = true; G = fresh({ net: true, no: R.no, mode: R.mode, me }); const t = G; let s = G.s;
  if (dark()) remember(); walk(R.mode, R.a, (s0, n, m, by) => { G.s = s0; G.n = n; if (m) { if (m.cap) G.caps[col(by)] += KIND[g.T(m.cap)]; carry(m); G.last = [nm(m.f), nm(m.t)]; G.lastSeen = !dark() || by === me; } else if (!n) mend(s0.awake); remember(); }); G.done = R.a.length; G.over = g.ended(now()) || (R.end ? { w: R.end.w, y: 'resign' } : null);
  begin(); relight(); awake(); if (first && !R.a.length) { Snd.gleam?.(.6); note(me ? '你走黑方，白方先走' : '你走白方，先走一步'); }
  if (G.over) { const e = G.over; G.over = null; finish(e); } else if (!G.n) next(); else pump(); keep();
}
/* 演对方的下一手 */
async function pump() {
  if (!G?.net || busy || G.over) return; if (G.done >= R.a.length) { if (R.end) finish({ w: R.end.w, y: 'resign' }); return; }
  const k = token, x = R.a[G.done]; if (now().t === G.me || R.a.length - G.done > 3) return enter(G.me);   // 落下太多，直接摆到最新
  if (G.n) { G.done++; busy = true; await Scene.wait(.2); if (k === token) shine(x - 1e4); return; }          // 照完会接着叫 next
  G.done++; if (x === -1) { G.n = g.copy(G.s); G.n.mine = G.s.held.slice(); note('对方的石像全被你定住了'); } else { const m = legal(x >> 6).find(m => m.t === (x & 63)); if (!m) return enter(G.me); if (!await move(m) || k !== token) return; } paint(); marksNow(); pump();
}
const ask2 = (what, f) => { if (sure === what) { clearTimeout(sureT); sure = ''; return f(); } sure = what; clearTimeout(sureT); sureT = setTimeout(() => { sure = ''; paint(); $('quit').textContent = '离开'; }, 2600); paint(); };
const resign = () => { if (G.over) return; ask2('resign', () => { R = { ...R, end: { w: 1 - G.me } }; share(); paint(); pump(); }); };
const againText = () => R.re.includes(room?.u) ? '等对方同意…' : R.re.length ? '同意，换边再来' : '换边再来';
function askAgain() { if (!R.re.includes(room.u)) R = { ...R, re: [...R.re, room.u].sort() }; share(); sync(); if (G?.over) paint(); }
async function awake() { try { if (!document.hidden && G?.net && !G.over) lock = await navigator.wakeLock?.request('screen'); } catch {} }   // 下棋时不让屏幕自动熄灭，免得断线
document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); });
/* 离开这一桌；对局没完要再点一次 */
function leaveRoom() {
  if (!room) return true; if (G?.net && !G.over && sure !== 'leave') { ask2('leave', () => {}); $('quit').textContent = '确定离开？'; return false; } clearTimeout(sureT); sure = ''; $('quit').textContent = '离开';
  const live = G?.net && !G.over; room.bye = true; net?.close(); if (live) { room.bye = false; room.left = true; keep(); } else forget(); net = null; room = null; R = null; peers.clear(); view = ''; $('lobby').hidden = true; try { lock?.release(); } catch {} history.replaceState(null, '', location.pathname + location.search); return true;
}
const hold = k => held.has(k) || !navigator.locks ? Promise.resolve(true) : new Promise(ok => { navigator.locks.request('shixiang-' + k, { ifAvailable: true }, l => { if (l) held.add(k); ok(!!l); return l ? new Promise(() => {}) : undefined; }).catch(() => ok(true)); });
/* 进一桌：code 是桌号，old 是这台设备上次留下的记录 */
async function openRoom(o, old) {
  if (old && navigator.locks) {                         // 同一个浏览器里开了两个窗口：后开的当作另一个人
    let free = false; const had = old; for (let i = 0; i < 4 && !free; i++) { if (i) await new Promise(ok => setTimeout(ok, 300)); free = await hold(old.code + old.u); } if (!free) { o = { code: had.code, second: true }; old = null; } }
  if (old) { room = { code: old.code, host: old.host, u: old.u, token: old.token, nm: old.nm, ok: old.ok, second: old.second }; R = null; R = old.R ? clean(old.R) : null; } else { room = { code: o.code, host: !!o.host, u: rid(10), token: rid(12), nm: o.nm || '', ok: !!o.host, second: !!o.second }; R = o.R ? o.R(room.u) : null; hold(room.code + room.u); }
  if (!old && !room.host) room.nm = store('gaze.name') || ''; history.replaceState(null, '', '#' + room.code); keep(); wired = false; via = '';
  net = NET.open({ code: room.code, host: room.host, token: room.token, get: () => ({ u: room?.u, nm: room?.nm, ok: room?.ok, bye: room?.bye, R }), got, state: (v, r) => { via = v; wired = r; if (!room) return; if (G?.net) paint(); else lobby(); } }); view = 'room'; sync();
}
const make = () => { const nm = nameOf($('nick').value), side = document.querySelector('input[name=side]:checked').value, mode = document.querySelector('input[name=nmode]:checked').value; store('gaze.name', nm || null); const w = side === 'r' ? Math.random() < .5 : side === 'w'; openRoom({ code: rid(6), host: true, nm, R: u => ({ no: 0, sv: 1, w: w ? u : null, b: w ? null : u, mode, n: { [u]: nm }, a: [], end: null, re: [] }) }); };
const join = c => { c = String(c).trim().toLowerCase().replace(/^.*#/, ''); if (!/^[a-z2-9]{6}$/.test(c)) { note('桌号是 6 位字母和数字'); return false; } openRoom({ code: c }, saved(c)); return true; };
/* 打开网页时：链接里带桌号就直接进那一桌 */
const offerBack = () => { const o = saved(); $('mBack').hidden = !(o && Date.now() - o.at < 864e5); $('mBack').textContent = '回到没下完的联机对局'; };
function rooms() { const c = location.hash.slice(1).toLowerCase(); offerBack(); return /^[a-z2-9]{6}$/.test(c) && !framed ? join(c) : false; }
addEventListener('hashchange', () => { const c = location.hash.slice(1).toLowerCase(); if (/^[a-z2-9]{6}$/.test(c) && c !== room?.code) location.reload(); });
/* 桌边的卡片：开桌、等人、入座。内容不变就不重画，免得打断输入 */
let drawn = '';
function lobby(v) {
  if (v !== undefined) view = v; const el = $('lobby'), show = !!view && !G?.net; el.hidden = !show; $('menu').hidden = !!G || show; if (!show) { drawn = ''; return; } let h = '', st = '';
  const pal = [...peers.values()].some(p => !p.bye && Date.now() - p.t < 11000), rules = '<ul><li>走法和国际象棋一样，吃掉对方的王就赢。</li><li>每回合走一尊石像，再把灯照向九格。被照住的石像，下一回合动不了。</li><li>同一尊石像，不能连着照两次。</li></ul>';
  if (view === 'new') h = framed ? `<h2>和朋友联机</h2><p>联机要在公开网页里玩。那里不用登录，手机也能打开。</p><a class="main btn" target="_blank" rel="noopener" href="${PUB}">打开公开网页</a><button id="bX">返回</button>`
    : `<h2>和朋友联机</h2><fieldset><legend>玩法</legend><div class="seg"><label><input type="radio" name="nmode" value="lit" checked><span>明灯</span></label><label><input type="radio" name="nmode" value="dark"><span>午夜</span></label></div></fieldset><fieldset><legend>你走</legend><div class="seg"><label><input type="radio" name="side" value="w" checked><span>白方</span></label><label><input type="radio" name="side" value="b"><span>黑方</span></label><label><input type="radio" name="side" value="r"><span>随机</span></label></div></fieldset><label class="f">你的名字，可以不填<input type="text" id="nick" maxlength="10" autocomplete="off"></label><button class="main" id="bMake">创建对战链接</button><p class="or">对方已经开好桌了？</p><div class="row"><input type="text" id="codeIn" aria-label="桌号" placeholder="6 位桌号" maxlength="80" autocapitalize="off" autocomplete="off"><button class="fit" id="bJoin">加入</button></div><button id="bX">返回</button>`;
  else if (room?.host) { h = `<h2>请对方进来</h2><canvas id="qr" width="8" height="8" role="img" aria-label="邀请链接的二维码"></canvas><p>让对方扫码，或者把链接发给对方。</p><p class="st" id="st"></p><input type="text" class="url" id="url" readonly aria-label="邀请链接"><div class="row">${navigator.share && matchMedia('(pointer:coarse)').matches ? '<button class="main" id="bShare">发给朋友</button><button id="bCopy">复制链接</button>' : '<button class="main" id="bCopy">复制链接</button>'}</div><p>桌号 <span class="code">${room.code.toUpperCase()}</span></p><button id="bX">取消</button>`; st = pal ? '对方已经打开链接，正在看规则。' : wired ? '可以发了。发完请回到这个页面等对方。' : '正在连接网络…'; }
  else if (room) { const hn = nameOf(R?.n?.[R.w || R.b]), full = R && R.w && R.b && seat() < 0; h = `<h2></h2>${rules}<label class="f">你的名字，可以不填<input type="text" id="nick" maxlength="10" autocomplete="off"></label><button class="main" id="bSit">坐下，开始</button><p class="st" id="st"></p><button id="bX">不玩了</button>`;
    st = full && pal ? '这一桌已经有两个人了。' : room.ok ? (pal ? '正在入座…' : '还没连上对方。请让对方打开着游戏页面。') : pal && R ? `已连上。${R.mode === 'dark' ? '这一局是午夜玩法，只看得见灯下和自己身边。' : ''}你走${R.w ? '黑' : '白'}方。` : wired ? '正在找对方…' : '正在连接网络…'; h = h.replace('<h2>', '<h2 id="hd">'); if (drawn === h) $('hd').textContent = hn ? hn + ' 请你下一局' : '朋友请你下一局'; }
  if (drawn !== h) { drawn = h; el.innerHTML = h; const on = (i, f) => { if ($(i)) $(i).onclick = f; }; if ($('nick')) $('nick').value = room ? room.nm : store('gaze.name') || ''; if ($('hd')) { const n = nameOf(R?.n?.[R.w || R.b]); $('hd').textContent = n ? n + ' 请你下一局' : '朋友请你下一局'; }
    on('bMake', make); on('bJoin', () => join($('codeIn').value)); on('bX', () => { if (room) home(); else { lobby(''); layout(); } }); on('bSit', () => { room.nm = nameOf($('nick').value); store('gaze.name', room.nm || null); room.ok = true; $('bSit').disabled = true; Snd.gleam?.(.3); share(); sync(); });
    if (room?.host) { const L = linkOf(room.code); $('url').value = L; $('url').onclick = () => $('url').select(); paintQR($('qr'), L); on('bCopy', async () => { try { await navigator.clipboard.writeText(L); note('链接已复制，发给对方吧'); } catch { $('url').focus(); $('url').select(); $('url').setSelectionRange(0, 999); let ok = false; try { ok = document.execCommand('copy'); } catch {} note(ok ? '链接已复制，发给对方吧' : '请长按上面的链接来复制'); } }); on('bShare', async () => { try { await navigator.share({ title: '石像不许动', text: '来下一局石像不许动，点开就能玩：', url: L }); } catch {} }); } }
  if ($('st')) $('st').textContent = st; if ($('bSit')) $('bSit').disabled = !!room?.ok; layout();
}
function paintQR(c, t) { const q = qrcode(0, 'M'); q.addData(t); q.make(); const n = q.getModuleCount(), k = 8, m = 4; c.width = c.height = (n + m * 2) * k; const x = c.getContext('2d'); x.fillStyle = '#f6f1e4'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#0b1a15'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + m) * k, (i + m) * k, k, k); }
setInterval(() => { if (!room) return; if (G?.net) paint(); else lobby(); }, 3000);
$('mNet').onclick = () => { lobby('new'); layout(); }; $('mBack').onclick = () => { const o = saved(); if (o) { delete o.left; openRoom({}, o); } };

/* ---------- 界面文字 ---------- */
function paint() {
  const on = !!G; document.body.dataset.mode = on ? 'play' : 'menu'; $('menu').hidden = on || !!room || !!view; $('topbar').hidden = !on; $('coach').hidden = !on || !$('end').hidden; if (!on) return layout();
  const s = now(), aiming = !!G.n && mine(), me = G.pal ? s.t : G.me, L = G.lesson; let a = '', b = '', btn = '';
  if (G.over) { a = G.over.w < 0 ? '和棋' : G.over.w === G.me || G.pal ? '王被拿下' : '你的王倒下了'; b = '一盏灯，照不住两个方向。'; btn = L ? '' : '换边再来'; if (G.over.y === 'resign') { a = G.over.w === G.me ? '对方认输了' : '你认输了'; b = '换边再来一局？'; } if (G.net) btn = againText(); }
  else if (!G.pal && s.t !== G.me) { a = dark() ? '它们在黑暗里移动' : '对方在走'; b = dark() ? '仔细听。' : '被你照住的石像动不了。'; if (G.net && !here()) { a = '对方暂时不在线'; b = '棋局留着，对方回来就接着下。'; } }
  else if (!G.n) { a = G.pal ? (s.t ? '黑方：走一尊石像' : '白方：走一尊石像') : '走一尊石像'; const h = s.held.length; b = h ? `有 ${h} 尊被对方的灯照住，这回合动不了。` : dark() ? '走进黑暗时，撞上谁就吃掉谁。' : '点石像，再点要去的格子。'; }
  else { a = G.pal ? (s.t ? '黑方：把灯照过去' : '白方：把灯照过去') : '把灯照向敌人'; const i = G.aimAt, v = dark() ? seenBy(G.me) : null, c = i < 0 ? [] : g.catches(s, i).filter(q => !v || v.has(q)), wk = i < 0 ? 0 : cells(i).filter(q => s.b[q] && g.S(s.b[q]) !== me && s.awake.includes(q)).length;
    b = i < 0 ? '点一块地方，灯会照亮周围九格。' : dark() ? '照亮之后才知道里面有谁。' : `能定住 ${c.length} 尊${wk ? `，另有 ${wk} 尊刚被照过，这次照不住` : ''}。`; btn = '就照这里'; }
  if (L && !G.over) { const q = LESSON[L.i]; if (L.ok && L.i < 2) { a = '第 ' + (L.i + 1) + ' 步完成'; b = q.ok; btn = '下一步'; } else if (L.ok) { a = s.t ? '黑方只能照住一处' : '吃掉黑王'; b = s.t ? '看它怎么选。' : '没被照住的那尊，去拿下它。'; if (G.n) { a = '照完灯再来'; } } else if (!G.n && mine()) { a = q.a; b = q.b; } }
  if (L?.won) { a = '学会了'; b = '定住对方，躲开醒着的，让它顾此失彼。'; btn = '开始一局'; }
  $('cA').textContent = a; $('cB').textContent = b; $('go').textContent = btn || '就照这里'; $('go').hidden = !btn; $('go').disabled = btn === '就照这里' && G.aimAt < 0;
  $('what').textContent = G.net ? (nameOf(R.n[foeId()]) || '对方') + (dark() ? '，午夜' : '') : L ? `三步上手，第 ${L.i + 1} 步` : dark() ? '午夜' : G.pal ? '明灯，两人同屏' : '明灯'; $('link').hidden = !G.net; $('link').dataset.on = G.net && here() ? 1 : 0; $('link').textContent = here() ? '在线' : '离线'; if (G.net) { $('undo').textContent = sure === 'resign' ? '确定认输？' : '认输'; $('undo').hidden = false; $('undo').disabled = !!G.over; } else $('undo').textContent = '悔棋';
  if (!G.net) $('undo').hidden = dark() || !!L; if (!G.net) $('undo').disabled = busy || (!G.back.length && !G.n) || !!G.over; $('coach').classList.toggle('mine', mine());
  { const m = G.pal ? s.t : G.me, c = !dark() && G.n && G.aimAt >= 0 ? g.catches(s, G.aimAt) : []; beating(!L && !G.over && s.t === m && !busy && g.threats(s, m).some(q => !c.includes(q))); } layout();
}
let nt = 0; function note(t) { const e = $('note'); e.textContent = t; e.classList.add('on'); clearTimeout(nt); nt = setTimeout(() => e.classList.remove('on'), 2600); }
function layout() { if (!G && $('menu').hidden) return Scene.insets({ t: 24, b: 24, l: 12, r: 12 }); if (!G) { const r = $('menu').getBoundingClientRect(); Scene.insets(innerWidth > 620 ? { t: 30, b: 30, l: r.right - 40, r: 12 } : { t: 24, b: r.height - 60, l: 12, r: 12 }); return; } const h = $('coach').offsetHeight || 90; Scene.insets({ t: 64, b: h + 24, l: 12, r: 12 }); }

/* ---------- 操作 ---------- */
const cv = $('gl'), pt = new Map(); let down = null, pinch = 0, mid = null, cursor = null;
const xy = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const lampAt = q => { const r = Math.min(5, Math.max(0, (q >> 3) - 1)), c = Math.min(5, Math.max(0, (q & 7) - 1)); return r * 6 + c; };
let aimed = 0;
function point(i) { if (!G?.n || i === G.aimAt) return; const v = dark() ? seenBy(G.me) : null, n = g.catches(G.n, i).filter(q => !v || v.has(q)).length; Snd.aim?.(n, G.aimAt < 0 ? 0 : aimed, G.n.t); aimed = n; G.aimAt = i; lamps[G.n.t].set(i, !dark()); marksNow(); paint(); }
function tap(q, touch) {
  if (!mine() || q === null || (G.lesson && (G.lesson.won || (G.lesson.ok && G.lesson.i < 2)))) return;
  if (G.n) { const i = lampAt(q); if (touch && i !== G.aimAt) { point(i); return; } point(i); confirm(); return; }
  const s = G.s, p = s.b[q]; if (sel !== null) { const m = legal(sel).find(m => m.t === q); if (m) return go(m); }
  if (p && g.S(p) === s.t) { if (s.held.includes(q)) { sel = null; note('这尊被灯照成石头了，这回合动不了'); const p = S.pieces()[nm(q)]; Snd.stone?.('tap', 1.4, 0); if (p) { S.nudge(p, .5 * (Math.random() - .5), .4 * (Math.random() - .5)); for (let i = 0; i < 5; i++) STONE.crumb(p, .2 + Math.random() * S.HT[p.type] * .7, .3, .1, .007 + Math.random() * .008, 1.2, .7); } } else sel = sel === q ? null : q; Scene.grab(sel === null ? null : nm(sel)); if (sel !== null && self.LIFE && !reduced) { const p = S.pieces()[nm(q)]; setTimeout(() => { if (p && S.hold?.p === p) LIFE.soul(p).act({ d: 1.7, k: { look: [[.28, .34, 0, 0], [.75, .30, .1, 0], [1.2, 0, 0, 0]], lid: [[.2, -.5, -.5], [1, -.2, -.2]], brow: [[.2, .011, .1], [1.1, .003, 0]], ears: [[.25, -.5, .2], [1, .2, 0]], jaw: [[.25, .4], [.8, 0]] } }); }, 70); } } else { sel = null; Scene.release(); } marksNow();
}
async function go(m) { if (G.net) { put(m.f * 64 + m.t); if (!await move(m)) return; paint(); marksNow(); pump(); return; } G.back.push(JSON.stringify({ s: plain(G.s), caps: { ...G.caps }, last: G.last || null, sc: G.sc.slice() })); if (G.back.length > 60) G.back.shift(); if (!await move(m)) return; save(); paint(); marksNow(); }
const confirm = () => { if (!G.n || G.aimAt < 0 || (G.net && !mine())) return; if (G.net) put(1e4 + G.aimAt); shine(G.aimAt); };
function spot(x, y) { const h = Scene.pick(x, y); if (G?.n) { const o = h.piece && S.pieces()[h.piece], hit = o && o.g.visible && o.color !== col(G.n.t) ? h.piece : h.square; return hit ? idx(hit) : null; } if (sel !== null) { const L = legal(sel).map(m => nm(m.t)); if (h.piece && L.includes(h.piece) && S.pieces()[h.piece]?.g.visible) return idx(h.piece); if (L.includes(h.square)) return idx(h.square); } const can = x => x && legal(idx(x)).length > 0, k = h.piece && S.pieces()[h.piece]?.g.visible ? h.piece : h.square; if (h.piece !== h.square && !can(h.piece) && can(h.square)) return idx(h.square);   // 前面高个子挡住时，选后面能走的那尊
  return k ? idx(k) : null; }
cv.addEventListener('pointerdown', e => { Scene.leanTo(null); const [x, y] = xy(e); cursor = null; pt.set(e.pointerId, [x, y]); try { cv.setPointerCapture(e.pointerId); } catch {} if (pt.size === 2) { const p = [...pt.values()]; pinch = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); down = null; return; } down = { x, y }; });
cv.addEventListener('pointermove', e => {
  const [x, y] = xy(e); if (pt.has(e.pointerId)) pt.set(e.pointerId, [x, y]); if (pt.size === 2) { const p = [...pt.values()], d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); if (pinch) Scene.zoom(pinch / d); pinch = d; return; }
  if (!down && e.pointerType === 'mouse' && G && !G.n && self.LIFE) { const h = Scene.pick(x, y); LIFE.watch(h.piece || h.square, col(G.pal ? 1 - now().t : foe())); }
  if (!down) { if (e.pointerType === 'mouse' && G && mine()) { const q = spot(x, y); if (G.n) { if (q !== null) point(lampAt(q)); } else { const own = q !== null && G.s.b[q] && g.S(G.s.b[q]) === G.s.t && !G.s.held.includes(q); Scene.hover(own && q !== sel ? nm(q) : null); cv.style.cursor = own || (sel !== null && legal(sel).some(m => m.t === q)) ? 'pointer' : 'grab'; } } return; }
  if (!down.moved && Math.hypot(x - down.x, y - down.y) > (e.pointerType === 'mouse' ? 5 : 10)) down.moved = true; if (down.moved && G) { Scene.orbit(x - (down.lx ?? down.x), y - (down.ly ?? down.y)); down.lx = x; down.ly = y; }
});
const up = e => { pt.delete(e.pointerId); pinch = 0; const d = down; down = null; if (!d || d.moved || e.type === 'pointercancel' || !G) return; tap(spot(...xy(e)), e.pointerType !== 'mouse'); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', e => { e.preventDefault(); Scene.zoom(Math.exp(e.deltaY * .001)); }, { passive: false }); cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('keydown', e => {
  if (!G) return; const D = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]; if (D) { e.preventDefault(); const f = G.me && !G.pal ? -1 : 1, c = cursor ?? (f > 0 ? 52 : 11); cursor = Math.min(7, Math.max(0, (c >> 3) + D[0] * f)) * 8 + Math.min(7, Math.max(0, (c & 7) + D[1] * f)); if (mine() && G.n) point(lampAt(cursor)); marksNow(); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (cursor !== null) tap(cursor, false); } else if (e.key === 'Escape') { sel = null; Scene.release(); marksNow(); }
});
$('go').onclick = () => { const L = G.lesson; if (G.over && !L) return G.net ? askAgain() : again(); if (L?.won) return play({ mode: 'lit' }); if (L?.ok && L.i < 2) return lesson(L.i + 1); confirm(); };

/* ---------- 开局、悔棋、存盘 ---------- */
const plain = s => ({ ...s, b: [...s.b] }), full = s => ({ ...s, b: Int8Array.from(s.b) });
function begin() { sel = null; LIGHT.view.me = G.pal ? 0 : G.me; cursor = null; $('end').hidden = true; Scene.menu(false); Scene.view(col(G.pal ? 0 : G.me)); Scene.setView(0, innerWidth > 620 ? .52 : null); lamps.forEach(l => l.set(-1)); remember(); lay(); paint(); marksNow(); }
const pickv = n => document.querySelector(`input[name=${n}]:checked`).value;
function play(o) { token++; busy = false; G = fresh({ lv: +pickv('lv'), ...o }); begin(); save(); if (dark()) note('只有灯下和自己身边看得见'); next(); }
function undo() { if (G?.net) return resign(); if (busy || !G || G.over) return; const u = G.back.pop(); if (!u) return; const o = JSON.parse(u); token++; G.s = full(o.s); G.n = null; G.caps = o.caps; G.last = o.last; G.sc = o.sc || Array(64).fill(0); G.aimAt = -1; begin(); relight(); save(); }
function home() { if (!leaveRoom()) return; token++; busy = false; G = null; beating(false); $('end').hidden = true; lamps.forEach(l => l.set(-1)); S.dim(1); marksNow(); Scene.setPosition(OPEN, { w: '', b: '' }); S.fog(null); S.lightset(...COOL); S.dim(.30); stir(); Scene.menu(true); Scene.view('w'); lamps[0].set(27, true, false); offerBack(); paint(); save(); }
const OPEN = {}; g.start().b.forEach((p, q) => { if (p) OPEN[nm(q)] = col(g.S(p)) + KIND[g.T(p)]; });
const pack = () => G && !G.lesson && !G.over && !G.net ? { ...G, s: plain(G.s), n: G.n && plain(G.n), back: G.back.slice(-10), seen: [[], []] } : null;
const save = () => { if (G?.net) return; try { const p = pack(); p ? localStorage.setItem('gaze', JSON.stringify(p)) : localStorage.removeItem('gaze'); } catch {} };
function resume(p) { try { token++; busy = false; G = { ...p, s: full(p.s), n: p.n && full(p.n) }; G.sc ??= Array(64).fill(0); if (G.n && !G.pal && G.n.t !== G.me) G.n = null; begin(); relight(); if (!G.n) next(); return true; } catch (e) { console.warn(e); return false; } }
$('mLit').onclick = () => play({ mode: 'lit' }); $('mDark').onclick = () => play({ mode: 'dark' }); $('mPal').onclick = () => play({ mode: 'lit', pal: true }); $('mLearn').onclick = () => lesson(0); $('undo').onclick = undo; $('quit').onclick = $('home').onclick = home;
$('again').onclick = () => G.net ? askAgain() : again(); $('look').onclick = () => { $('end').hidden = true; paint(); };
const again = () => play({ mode: G.mode, pal: G.pal, lv: G.lv, me: G.pal ? 0 : 1 - G.me });
$('snd').onclick = () => { Snd.toggle(); $('snd').textContent = Snd.on ? '声音开' : '声音关'; }; $('snd').textContent = Snd.on ? '声音开' : '声音关'; addEventListener('resize', layout);
S.steppers.push((dt, real) => { for (const l of lamps) l.step(real); drift(real); });

const start = data => { Scene.fx = false; Scene.cinema = false; let p = data?.G; if (!p) try { p = JSON.parse(localStorage.getItem('gaze')); } catch {} home(); if (!rooms() && p) resume(p); document.body.classList.add('ready'); self.READY = true; };
self.GAME = { get R() { return R; }, get room() { return room; }, get net() { return net; }, put, mine, plan, get G() { return G; }, g, get busy() { return busy; }, tap, point, confirm, go, legal, lamps, think, play, lesson, idx, nm };
Scene.ready().then(() => { const hot = self.claude?.hot; hot?.snapshot?.(() => ({ G: pack() })); hot?.ready ? hot.ready(start) : start(hot?.data ?? {}); });
}
