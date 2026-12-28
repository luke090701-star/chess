/* 开场、选对手、收场：五块凿字填金的石碑立在棋盘那头，黑方的石像从碑前往你这边走。
   灯跟着手走，照到谁谁就定住；照不到的，趁黑挪一格。走到你面前，灯就灭一下，再亮时它们都回了原位，装作没动过。
   只管画面，不碰规则。界面上的字由 play.js 管。 */
(() => {
const S = self.SX, { T, V3, clamp, rnd, reduced, HT } = S, L0 = self.LIGHT.lamps[0], smooth = x => x * x * (3 - 2 * x), sq = q => 'abcdefgh'[q & 7] + (8 - (q >> 3));
const G = self.GLYPH, img = new Image(), tx = new T.Texture(img); tx.generateMipmaps = false; tx.minFilter = tx.magFilter = T.LinearFilter; tx.anisotropy = 4;
const ready = new Promise(ok => { img.onload = () => { tx.needsUpdate = true; ok(); }; img.onerror = ok; img.src = G.png; });

/* ---------- 石碑 ----------
   一块方石：棱角磨圆，随机敲掉几个角，表面有一点起伏 */
const rng = s => () => (s = (s * 16807 + 11) % 2147483647) / 2147483647;
function slabGeo(w, h, d, seed) {
  const b = new T.BoxGeometry(w, h, d, 22, 30, 7), P = b.attributes.position, m = new Map(), pos = [], id = []; for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map(v => Math.round(v * 1e4)).join(); if (!m.has(k)) { m.set(k, pos.length / 3); pos.push(P.getX(i), P.getY(i), P.getZ(i)); } id.push(m.get(k)); }
  const f = rng(seed * 7919 + 13), R = .055, H = [w / 2 - R, h / 2 - R, d / 2 - R], cut = [], p = new V3(), q = new V3(), n = new V3(); for (let i = 0; i < 40; i++) f();
  for (let i = 0; i < 9; i++) { const top = i < 3 ? 1 : f() < .6 ? 1 : -1, sx = f() < .5 ? -1 : 1, sz = f() < .5 ? -1 : 1, big = i < 2; n.set(sx * (.5 + f()), top * (.4 + f()), sz * (.25 + .7 * f())).normalize(); if (i > 4) n.y *= .12 * (f() - .5); n.normalize(); const o = Math.abs(n.x) * w / 2 + Math.abs(n.y) * h / 2 + Math.abs(n.z) * d / 2; cut.push([n.clone(), o - (big ? .10 + .13 * f() : .035 + .05 * f())]); }
  for (let i = 0; i < pos.length; i += 3) {
    p.fromArray(pos, i); q.set(clamp(p.x, -H[0], H[0]), clamp(p.y, -H[1], H[1]), clamp(p.z, -H[2], H[2])); n.copy(p).sub(q); if (n.lengthSq() > 1e-9) { n.normalize(); p.copy(q).addScaledVector(n, R); }
    for (const [N, o] of cut) { const e = p.dot(N) - o; if (e > 0) p.addScaledVector(N, -e * (.93 + .12 * Math.sin(p.x * 31 + p.y * 23 + p.z * 41))); }
    const a = .009 * (Math.sin(p.x * 9 + seed) * Math.sin(p.y * 7 + 2 * seed) + .6 * Math.sin(p.x * 23 + p.y * 19 + p.z * 17)); p.x += a; p.y += a * .7; p.z += a * (p.z > 0 ? .35 : 1); p.y += h / 2; p.toArray(pos, i);
  }
  const ix = b.index.array; b.dispose(); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(Array.from(ix, i => id[i])); g.computeVertexNormals(); return g;
}
const layer = new T.Group(); S.root.add(layer); layer.visible = false;
class Slab {
  constructor(c, w, h, d, size, seed, glow = .10, mid = .515) { this.c = c; this.w = w; this.h = h; this.u = { uGl: { value: tx }, uGi: { value: new T.Vector4(G.s.indexOf(c), G.s.length, h * mid, size) }, uGh: { value: glow } }; this.glow = glow; this.m = new T.Mesh(slabGeo(w, h, d, seed), S.stoneMat('w', 'slab', { value: new T.Vector4(99, 0, 0, seed * .137 % 1) }, this.u)); this.m.castShadow = this.m.receiveShadow = true; this.m.visible = false; layer.add(this.m); this.p = new V3(); this.y = 0; this.yT = 0; this.a = { x: 0, z: 0, t: 0, l: 0 }; this.b = { x: 0, z: 0, t: 0, l: 0 }; this.k = 1; this.w8 = rnd(1, 4); }
}
const TITLE = '石像不许动', slabs = [...TITLE].map((c, i) => new Slab(c, 1.52, [2.08, 1.98, 2.12, 2.02, 2.06][i], .44, 1.46, i + 3)); let big = null;
/* 石碑在暗处才动：歪一歪、挪一挪；灯照过来就僵在那个样子 */
const lit = (x, z, m = .1) => L0.k > .25 && Math.abs(x - L0.p.x) < 1.5 + m && Math.abs(z - L0.p.z) < 1.5 + m;
function stepSlab(s, dt, i) {
  const on = lit(s.p.x, s.p.z, .55), a = s.a, b = s.b; if (!on && !reduced) { if ((s.w8 -= dt) < 0) { s.w8 = i === 4 ? rnd(1.6, 3.4) : rnd(5, 12); const n = i === 4 ? 1 : .45, home = Math.random() < .3; b.x = home ? 0 : rnd(-.10, .10) * n; b.t = home ? 0 : rnd(-.13, .13) * n; b.l = home ? 0 : rnd(-.045, .045) * n; s.hop = 1; } const k = 1 - Math.exp(-dt * 11); a.x += (b.x - a.x) * k; a.t += (b.t - a.t) * k; a.l += (b.l - a.l) * k; if (s.hop > 0) s.hop = Math.max(0, s.hop - dt * 4.2); }
  const w = Math.abs(a.l) * s.w / 2; s.m.position.set(s.p.x + a.x, s.p.y + w + .10 * Math.sin(Math.PI * (s.hop || 0)) * (i === 4 ? 1 : .4), s.p.z); s.m.rotation.set(0, a.t, a.l);
}

/* ---------- 机位 ---------- */
const row = () => S.aspect >= 1, deg = 180 / Math.PI, fit = (tan, min) => Math.max(min, 2 * Math.atan(tan / S.aspect) * deg), par = { x: 0, y: 0, tx: 0, ty: 0 };
const EYE = {
  title: () => row() ? [0, 4.25, 10.7, 0, .56, -1.05, fit(.375, 29)] : [0, 5.3, 11.6, 0, 1.0, -1.3, fit(.198, 34)],
  pick: () => row() ? [0, 2.0, 9.4, 0, .80, .2, fit(.445, 27)] : [0, 6.6, 10.2, 0, .45, -.35, fit(.215, 34)],
  room: () => [0, 2.5, 7.6, 0, 1.0, -3.4, fit(.40, 30)],
  end: () => row() ? [0, 5.2, 11.8, 0, 1.55, -1.9, fit(.40, 31)] : [0, 6.4, 13.4, 0, 1.35, -1.7, fit(.315, 34)],
};
const cam = () => { const e = EYE[A.mode] || EYE.title, [x, y, z, a, b, c, fov] = e(), s = A.side ? -1 : 1; return { p: new V3((x + par.x * .5) * s, y - par.y * .22, z * s), l: new V3(a * s, b, c * s), fov }; };

/* ---------- 开场：一二三，不许动 ----------
   每尊：种类、哪一列、从第几排出发、最多走到第几排。中间留空给“开始” */
const CAST = [['q', 0, 3, 6], ['n', 1, 4, 6], ['p', 2, 3, 7], ['p', 3, 2, 3], ['p', 4, 2, 3], ['p', 5, 3, 7], ['b', 6, 4, 6], ['k', 7, 3, 6]], CAST2 = [['b', 1, 3, 3], ['p', 2, 3, 7], ['k', 3, 4, 5], ['p', 4, 3, 5], ['n', 5, 4, 7], ['p', 6, 3, 4]];
let men = [], gag = 0, auto = { t: 0, i: 0, on: true, q: new V3() }, last = -9, clock = 0, solo = 3;
const at = (f, r) => r * 8 + f, V = (x, z) => new V3(x, 0, z);
function deal() { const L = row() ? CAST : CAST2, m = {}; men = L.map(([t, f, r, e]) => ({ t, f, r0: r, r, e, w: rnd(1.2, 4), on: 0, off: 9, hold: 0 })); for (const o of men) m[sq(at(o.f, o.r))] = 'b' + o.t; self.Scene.setPosition(m, { w: '', b: '' }); self.DOVE?.reset(); for (const o of men) o.p = S.pieces()[sq(at(o.f, o.r))]; S.fog(null); S.dim(.30); }
const dash = o => { const P = S.pieces(), a = sq(at(o.f, o.r)), b = sq(at(o.f, o.r + 1)); if (P[b] || P[a] !== o.p) return; delete P[a]; P[b] = o.p; o.p.sq = b; o.r++; S.nudge(o.p, rnd(.35, .6), rnd(-.25, .25), .35, rnd(-.6, .6)); if (loud()) self.Snd.rock?.(HT[o.t], .5 + HT[o.t] * .5, clamp((o.f - 3.5) / 5, -1, 1)); S.wake(.5); };
const glow = () => .72 + .28 * clamp((auto.q.z + 2.6) / 1.5);      // 石碑离灯近，压低一点才看得清石纹
let gesture = false; const loud = () => gesture; for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { gesture = true; }, { passive: true, once: true });
/* 照到就定住，离开半拍才放。各处共用 */
function freeze(dt, near = .02) { const want = new Map(); let ch = false; for (const o of men) { const g = o.p.g.position, hit = lit(g.x, g.z, near); if (hit) { o.on += dt; o.off = 0; } else { o.off += dt; o.on = 0; } const s = o.stone; if (!s && o.on > .05) { o.stone = true; ch = true; } else if (s && o.off > .22) { o.stone = false; ch = true; o.w = rnd(.9, 2.2); } if (o.stone) want.set(o.p, 'stone'); } if (ch) self.STONE.sync(want, true, L0.p); }
function stepTitle(dt) {
  if (gag > 0) { gag -= dt; if (gag < .75 && !A.back) { A.back = true; deal(); S.dim(.02); men.forEach(o => S.nudge(o.p, rnd(-.3, .3), rnd(-.3, .3))); } if (gag <= 0) { A.back = false; S.dim(.30); L0.k = 0; L0.aim(auto.q, glow(), true); if (loud()) self.Snd.gleam?.(.25); } return; }
  freeze(dt); let most = null; for (const o of men) { if (!most || o.r - o.r0 + (o.r === o.e ? -9 : 0) > most.r - most.r0) most = o; if (o.stone || reduced) continue; if (o.r < o.e) { if ((o.w -= dt) < 0) { if (o.p.st?.seq) o.w = .3; else { dash(o); o.w = rnd(1.8, 4.4); } } } else if (o.r === 7 && (o.hold += dt) > 2.2) { gag = 1.45; L0.aim(null); S.dim(0); self.STONE.sync(new Map(men.filter(x => x.stone).map(x => [x.p, 'stone']))); return; } }
  if ((solo -= dt) < 0) { solo = rnd(1.4, 3); const L = men.filter(o => !o.stone && !o.p.soul?.acts.length); if (L.length && !reduced && self.LIFE) { const o = L[Math.random() * L.length | 0], B = self.LIFE.SOLO[o.t], k = Object.keys(B); self.LIFE.play([[o.p, B[k[Math.random() * k.length | 0]](self.LIFE.soul(o.p))]]); } }
  wander(dt, most);
}
/* 没人动灯的时候，灯自己玩：先把五块碑一块块照亮，再去逮走得最近的那尊 */
function wander(dt, most) {
  if (clock - last < 3.2) { auto.t = .8; return; } auto.t -= dt; if (auto.i < 1) { const u = clamp((clock - A.t0 - .5) / 2.6), w = row() ? 3.4 : 1.6; auto.q.set(lerpS(-w, w, u), 0, -2.6); L0.aim(auto.q, glow()); if (u >= 1) { auto.i = 1; auto.t = .5; } return; }
  if (auto.t > 0) return; auto.t = rnd(1.5, 2.5); auto.i++; if (auto.i % 5 === 0 || !most) { const s = slabs[Math.random() * 5 | 0]; auto.q.set(s.p.x, 0, -2.6); } else { const g = most.p.g.position; auto.q.set(clamp(g.x + rnd(-.5, .5), -3, 3), 0, clamp(g.z + rnd(-.3, .5), -2.6, 2.9)); } L0.aim(auto.q, glow());
}
const lerpS = (a, b, u) => a + (b - a) * smooth(u);

/* ---------- 选对手：照住谁，就和谁下 ---------- */
const FOE = [['p'], ['n'], ['k'], ['p', 'p']], spot = i => row() ? V([-2.9, -1.05, .85, 2.98][i], .4) : [V(-1.12, 1.6), V(-1.30, -2.0), V(1.30, -2.0), V(1.12, 1.6)][i];
function line() {
  const m = {}; self.Scene.setPosition({ a8: 'bp', b8: 'bn', c8: 'bk', d8: 'bp', e8: 'wp' }, { w: '', b: '' }); self.DOVE?.reset(); const P = S.pieces(); S.fog(null); men = ['a8', 'b8', 'c8', 'd8', 'e8'].map((k, j) => { const p = P[k], i = Math.min(3, j); p.lock = true; p.vivid = true; return { p, t: p.type, i, on: 0, off: 9, dx: j < 3 ? 0 : j === 3 ? .39 : -.37, yaw: j < 3 ? 0 : j === 3 ? -.95 : -Math.PI + .95 + 0 }; }); put();
}
const put = () => { for (const o of men) if (o.i !== undefined) { const s = spot(o.i); o.p.g.position.set(s.x + o.dx, 0, s.z); o.p.yaw = o.yaw; } };
function stepPick(dt) { put(); const s = spot(A.i); L0.aim(V(s.x, s.z), 1); freeze(dt, -.45); if ((solo -= dt) < 0) { solo = rnd(1.1, 2.4); const L = men.filter(o => !o.stone && !o.p.soul?.acts.length); if (L.length && !reduced && self.LIFE) { const o = L[Math.random() * L.length | 0], B = self.LIFE.SOLO[o.t], k = Object.keys(B); self.LIFE.soul(o.p).act(B[k[Math.random() * k.length | 0]](self.LIFE.soul(o.p))); } } S.dim(A.night ? .03 : .26); for (const o of men) if (o.i === 3) o.p.g.visible = o.p.blob.visible = !A.night; A.onLay?.(); }

/* ---------- 收场：胜负碑从天上砸下来，立在棋盘那头 ---------- */
function verdict(c, side) {
  if (big) { layer.remove(big.m); big.m.geometry.dispose(); } big = new Slab(c, 3.0, 4.3, .72, 2.75, 11, .06, .645); big.m.visible = true; const s = side ? -1 : 1; big.p.set(0, 0, -4.62 * s); big.m.rotation.y = side ? Math.PI : 0; big.v = 0; big.y = reduced ? 0 : 9; big.wait = .55; big.m.position.copy(big.p).setY(big.y); layer.visible = true; slabs.forEach(o => { o.m.visible = false; }); go('end', { side }); S.wake(3);
}
function stepBig(dt) { const s = big; if (!s || s.rest) return; if (s.wait > 0) { s.wait -= dt; S.wake(.2); return; } s.v -= 30 * dt; s.y += s.v * dt; if (s.y <= 0) { const v = -s.v; s.y = 0; if (v > 3) { s.v = v * .10; S.quake(.16); S.rumble(0, s.p.z, 1.1, 9, 1); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; self.STONE.puff(s.p.x + Math.cos(a) * 1.5, .06, s.p.z + Math.sin(a) * .35, [Math.cos(a) * 2.2, .25, Math.sin(a) * 1.6], { s: rnd(.4, .8), a: rnd(.4, .7), d: rnd(1.2, 2.2), g: .02 }); } self.Snd.place?.('k', 1.5); self.Snd.stone?.('lock', 1.9, 0, 1, 0, true, 'k'); S.wake(2); } else { s.v = 0; s.rest = true; } } s.m.position.set(s.p.x, s.y, s.p.z); S.wake(.2); }

/* ---------- 换场 ---------- */
function go(mode, o = {}) {
  const from = A.mode; A.mode = mode; self.Snd.soft = { title: .55, pick: .75 }[mode] || 1; Object.assign(A, { side: 0 }, o); A.t0 = clock; if (mode !== 'end' && big) { layer.remove(big.m); big.m.geometry.dispose(); big = null; }
  if (mode === 'title') { slabs.forEach((s, i) => { s.p.copy(row() ? V((i - 2) * 1.72, -3.0) : i < 2 ? new V3((i - .5) * 1.72, 2.13, -3.0) : V((i - 3) * 1.72, -3.0)); s.m.visible = true; Object.assign(s.a, { x: 0, t: 0, l: 0 }); Object.assign(s.b, { x: 0, t: 0, l: 0 }); }); layer.visible = true; deal(); gag = 0; A.back = false; auto = { t: 0, i: from === 'title' ? 1 : 0, on: true, q: auto.q }; last = -9; auto.q.set(row() ? -3.4 : -1.6, 0, -2.6); L0.k = 0; L0.aim(auto.q, glow(), true); }
  else if (mode !== 'end') slabs.forEach(s => { s.m.visible = false; });
  if (mode === 'pick') { line(); solo = .6; } if (mode === 'room') { L0.aim(V(.5, -2.8), .9, true); S.dim(.2); }
  if (mode) { if (from !== mode || !A.held) { S.cine.on = true; S.shot(cam, mode === 'end' ? 1.5 : .001, { force: true }); A.held = true; } } else { layer.visible = !!big; if (A.held) { S.shot(null, o.ms ?? 1.5, { force: true }); A.held = false; } S.cine.on = false; men = []; } S.wake(2);
}
/* 收场时来回看：true 看碑，false 看棋盘 */
function look(v) { if (A.mode !== 'end' || v === A.held) return; S.cine.on = true; S.shot(v ? cam : null, 1.2, { force: true }); S.cine.on = false; A.held = v; S.wake(2); }
/* 手在哪儿，灯就在哪儿：指着石碑就照石碑，指着地面就照地面 */
const ray = new T.Raycaster(), nd = new T.Vector2(), hp = new V3(), wall = new T.Plane(new V3(0, 0, 1), 2.75), floor = new T.Plane(new V3(0, 1, 0), 0);
function point(x, y) {
  par.tx = x / innerWidth * 2 - 1; par.ty = y / innerHeight * 2 - 1; if (A.mode === 'title') { last = clock; if (gag > 0) return; nd.set(par.tx, -par.ty); ray.setFromCamera(nd, S.cam); const h = ray.ray.intersectPlane(floor, hp); let X, Z; if (h && h.z > -2.4) { X = h.x; Z = h.z; } else { const w = ray.ray.intersectPlane(wall, hp); if (!w) return; X = w.x; Z = -2.6; } auto.q.set(clamp(X, -3.9, 3.9), 0, clamp(Z, -2.6, 3.4)); L0.aim(auto.q, glow()); auto.i = Math.max(1, auto.i); }
}
/* 选对手时，指头离哪一尊最近 */
function near(x, y) { let b = 0, bd = 1e9; for (let i = 0; i < 4; i++) { hp.copy(spot(i)).setY(.7).project(S.cam); const d = Math.hypot((hp.x + 1) / 2 * innerWidth - x, ((1 - hp.y) / 2 * innerHeight - y) * .6); if (d < bd) { bd = d; b = i; } } return b; }
const foot = i => { const s = spot(i), X = hp.copy(s).project(S.cam).x; hp.copy(s); hp.z += row() ? 1.72 : i % 3 ? 1.12 : .72; return [(X + 1) / 2 * innerWidth, (1 - hp.project(S.cam).y) / 2 * innerHeight]; };
let wasRow = null;
S.steppers.push((dt, real) => { const h = Math.min(real, .05); clock += h; if (big) stepBig(h); if (!A.mode) return; const k = 1 - Math.exp(-h * 3); par.x += (par.tx - par.x) * k; par.y += (par.ty - par.y) * k; if (A.mode === 'title') { if (wasRow !== null && wasRow !== row()) go('title'); wasRow = row(); stepTitle(h); slabs.forEach((s, i) => stepSlab(s, h, i)); } else if (A.mode === 'pick') stepPick(h); });
const A = { mode: null, side: 0, i: 1, night: false, held: false, t0: 0 };
self.STAGE = { ready, A, go, look, verdict, point, near, foot, line, layer, slabs, Slab, get men() { return men; }, get big() { return big; } };
})();
