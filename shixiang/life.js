/* ---------- 棋子的性格 ----------
   王：风趣，爱逗后，也护着全盘的人。后：冷傲优雅，嘴硬心软。象：沉静的老主教，祷告、打瞌睡。
   车：城楼上尽忠职守、有点紧张的卫兵。马：骄傲爱表现的战马。兵：一群新兵，各有脾气，爱东张西望、交头接耳。
   只改变姿态和表情，不移动棋子、不发声、不影响规则；别的画面静止时才演，一次一两枚。
   三层叠加：神情（随局势变、变完就静止）+ 视线（先眼、再头、后肩）+ 小动作（一条条时间轨道，全程用平滑曲线连起来） */
(() => {
const S = self.SX, { T, V3, clamp, rnd, reduced, steppers } = S, FS = { k: .735, q: .745, b: .7, p: .455, r: .56, n: .39 }, VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const pick = a => a[Math.floor(Math.random() * a.length)], sqd = (a, b) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(a[1] - b[1]));

/* ---------- 姿态的写法 → 骨骼上的数 ----------
   长度按真人米数写，这里换算成棋子大小。look 头颈，chest 上身，brow [抬, 愁]，lid [左, 右]（1 闭上，负数睁大），smile [左, 右]，jaw 张嘴，HL/HR 手的位移，FL/FR 松开兵器 */
const MIX = { look: [['neck', .4], ['head', .6]], chest: [['sp1', .3], ['sp2', .35], ['sp3', .35]] }, MIXN = { look: [['n1', .2], ['n2', .25], ['n3', .25], ['head', .3]], chest: [['back', .3], ['t1', .2], ['t2', .25], ['t3', .25]] };
function spread(type, id, n, c, v, out) {              // 一个通道 → [序号, 值]…
  const f = FS[type], [a = 0, b = 0, d = 0] = v, bone = (k, x, y, z) => { const i = id[k]; if (i !== undefined) out.push([i * 3, x], [i * 3 + 1, y], [i * 3 + 2, z]); }, mv = (k, x, y, z) => { const i = id[k]; if (i !== undefined) out.push([(n + i) * 3, x * f], [(n + i) * 3 + 1, y * f], [(n + i) * 3 + 2, z * f]); };
  const M = (type === 'n' ? MIXN : MIX)[c]; if (M) { for (const [k, w] of M) bone(k, a * w, b * w, d * w); return; }
  switch (c) {
    case 'brow': mv('browL', 0, a, 0); mv('browR', 0, a, 0); bone('browL', 0, 0, -b); bone('browR', 0, 0, b); return;
    case 'lid': bone('lidUL', a * .52, 0, 0); bone('lidUR', b * .52, 0, 0); bone('lidDL', -Math.max(0, a) * .1, 0, 0); bone('lidDR', -Math.max(0, b) * .1, 0, 0); return;
    case 'smile': mv('smL', .0035 * a, .008 * a, -.002 * a); mv('smR', -.0035 * b, .008 * b, -.002 * b); return;
    case 'jaw': bone('jaw', a * .2, 0, 0); return;
    case 'HL': out.push([n * 6, a * f], [n * 6 + 1, b * f], [n * 6 + 2, d * f]); return; case 'HR': out.push([n * 6 + 3, a * f], [n * 6 + 4, b * f], [n * 6 + 5, d * f]); return;
    case 'FL': out.push([n * 6 + 6, a]); return; case 'FR': out.push([n * 6 + 7, a]); return;
    case 'ears': bone('earL', a, 0, -b); bone('earR', a, 0, b); return;
    default: if (c[0] === '@') mv(c.slice(1), a, b, d); else bone(c, a, b, d);
  }
}
const dense = (A, pose) => { const o = new Float32Array(A.N), L = []; for (const c in pose) spread(A.p.type, A.r.B.id, A.n, c, pose[c], L); for (const [i, v] of L) o[i] += v; return o; };
/* 时间轨道：首尾自动归零，中间用保形的三次曲线连接，速度处处连续 */
function track(A, k, d) {
  const out = []; for (const c in k) {
    const K = k[c].slice(); if (K[0][0] > 0) K.unshift([0]); if (K[K.length - 1][0] < d) K.push([d]); const cols = K.map(q => { const L = []; spread(A.p.type, A.r.B.id, A.n, c, q.slice(1), L); return L; }); if (!cols[0].length) continue; const ts = K.map(q => q[0]), m = ts.length;
    cols[0].forEach(([i], j) => { const v = cols.map(q => q[j][1]); if (v.every(x => x === 0)) return; const s = [], g = new Array(m).fill(0); for (let a = 0; a < m - 1; a++) s.push((v[a + 1] - v[a]) / Math.max(1e-4, ts[a + 1] - ts[a])); for (let a = 1; a < m - 1; a++) if (s[a - 1] * s[a] > 0) { const h0 = ts[a] - ts[a - 1], h1 = ts[a + 1] - ts[a], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; g[a] = (w1 + w2) / (w1 / s[a - 1] + w2 / s[a]); } out.push({ i, ts, v, g }); });
  } return out;
}
const sample = (q, t) => { const { ts, v, g } = q, m = ts.length; if (t <= ts[0]) return v[0]; if (t >= ts[m - 1]) return v[m - 1]; let a = 0; while (t > ts[a + 1]) a++; const h = ts[a + 1] - ts[a], u = (t - ts[a]) / h, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * v[a] + (u3 - 2 * u2 + u) * h * g[a] + (3 * u2 - 2 * u3) * v[a + 1] + (u3 - u2) * h * g[a + 1]; };

/* ---------- 每枚棋子的演员 ---------- */
const O = new V3(), F = new V3(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
class Soul {
  constructor(p) {
    this.p = p; const r = this.r = p.rig, n = this.n = r.n, N = this.N = n * 6 + 8; this.out = new Float32Array(N); this.m = new Float32Array(N); this.mv = new Float32Array(N); this.mt = new Float32Array(N); this.acts = []; this.g = { y: 0, p: 0, vy: 0, vp: 0, b: 0, vb: 0, ey: 0, ep: 0, ty: 0, tp: 0 }; this.eye = null; this.wait = 0; this.live = true; this.mood = '';
    F.set(0, 0, 1).applyQuaternion(r.B.hr); this.y0 = Math.atan2(F.x, F.z); this.p0 = -Math.asin(F.y); this.hd = r.B.J[r.B.id.head];
  }
  /* 世界里的一点，在这枚棋子看来是哪个方向 */
  dir(w) { const a = this.p.body.rotation.y + this.p.yaw, o = this.p.g.position, c = Math.cos(a), s = Math.sin(a), x = w.x - o.x, z = w.z - o.z; return O.set(x * c - z * s, w.y - o.y, x * s + z * c); }
  aim(q) { if (!q) return null; if (q === 'cam') return S.cam.position; if (q.isVector3) return q; if (q.p) q = q.p; return q.g?.parent ? F.copy(q.g.position).setY(q.g.position.y + (q.rig ? q.rig.B.J[q.rig.hd][1] ?? q.rig.B.J[q.rig.hd].y : .8)) : null; }
  feel(name, pose, eye = null, w = 1) { if (this.mood === name && this.eye === eye) return; this.mood = name; this.eye = eye; this.ew = w; this.mt = dense(this, pose); this.wait = rnd(0, .4); this.live = true; }
  act(a) { const o = { t: 0, d: a.d, k: track(this, a.k || {}, a.d), eye: a.eye || null, name: a.name }; this.acts.push(o); this.live = true; return o; }
  step(dt) {
    const p = this.p, { out, m, mv, mt, n, g, r } = this, calm = p.vivid || (!p.lock && !p.trophy && !p.fallen && !p.free), k = calm ? 1 : 0; out.fill(0); let mv0 = 0;
    // 神情：临界阻尼弹簧
    if (this.wait > 0) { this.wait -= dt; mv0 = 1; } { const w = calm ? 5.2 : 14, go = this.wait <= 0; for (let i = 0; i < this.N; i++) { const q = (go ? mt[i] : m[i]) * k; if (m[i] === q && !mv[i]) { out[i] = m[i]; continue; } const e = Math.exp(-w * dt), d = m[i] - q, c = mv[i] + w * d; m[i] = q + (d + c * dt) * e; mv[i] = (mv[i] - w * c * dt) * e; if (Math.abs(m[i] - q) < 1e-4 && Math.abs(mv[i]) < 1e-3) { m[i] = q; mv[i] = 0; } else mv0 = 1; out[i] = m[i]; } }
    // 小动作
    let eye = this.eye, ew = this.ew ?? 1, quick = 1; for (let j = this.acts.length - 1; j >= 0; j--) { const a = this.acts[j]; a.t += dt; if (!calm) a.fade = (a.fade ?? 1) - dt * 5; if (a.t >= a.d || a.fade <= 0) { this.acts.splice(j, 1); mv0 = 1; continue; } mv0 = 1; const f = a.fade ?? 1; for (const q of a.k) out[q.i] += sample(q, a.t) * f; if (a.eye) { let c = null; for (const e of a.eye) if (a.t >= e[0]) c = e; if (c) { eye = c[1]; ew = c[2] ?? 1; } } }
    // 视线：眼睛先到，头跟上，肩膀最后
    const q = calm ? this.aim(eye) : null; let ty = 0, tp = 0; if (q) { const d = this.dir(q); const y = wrap(Math.atan2(d.x, d.z) - this.y0), L = Math.hypot(d.x, d.z); ty = clamp(y, -1.2, 1.2) * ew; tp = clamp(-Math.atan2(d.y - this.hd.y, L) - this.p0, -.5, .5) * ew; if (Math.abs(y) > 2.3) ty *= .75; }
    if (p.type === 'n') { ty = clamp(ty, -.95, .95); tp *= .35; } if (Math.abs(ty - g.ty) > .35) { if (p.type !== 'r' && p.type !== 'n') this.act({ d: .34, k: { lid: [[.12, .9, .9], [.18, .9, .9]] } }); g.ty = ty; }
    const sp = (a, v, to, w) => { const e = Math.exp(-w * dt), d = g[a] - to, c = g[v] + w * d; g[a] = to + (d + c * dt) * e; g[v] = (g[v] - w * c * dt) * e; if (Math.abs(g[a] - to) < 6e-4 && Math.abs(g[v]) < 4e-3) { g[a] = to; g[v] = 0; } else mv0 = 1; };
    sp('b', 'vb', ty * .24, 3.6); sp('y', 'vy', ty * .70, 6.2); sp('p', 'vp', tp * .8, 6.2); const ek = 1 - Math.exp(-dt * 24), eY = clamp(ty - g.y - g.b, -.5, .5), eP = clamp(tp - g.p, -.3, .3); g.ey += (eY - g.ey) * ek; g.ep += (eP - g.ep) * ek;
    if (g.y || g.p || g.b || Math.abs(g.ey) + Math.abs(g.ep) > .002) { const L = [], Y = g.y + this.y0, id = r.B.id; spread(p.type, id, n, 'look', [g.p * Math.cos(Y), g.y, -g.p * Math.sin(Y)], L); spread(p.type, id, n, 'chest', [0, p.type === 'n' ? g.b * .5 : g.b, 0], L); if (id.eyeL) for (const e of ['eyeL', 'eyeR']) L.push([id[e] * 3, g.ep], [id[e] * 3 + 1, g.ey]); for (const [i, v] of L) out[i] += v; }
    r.x.set(out.subarray(0, n * 3)); r.t.set(out.subarray(n * 3, n * 6)); r.h[0].set(out[n * 6], out[n * 6 + 1], out[n * 6 + 2]); r.h[1].set(out[n * 6 + 3], out[n * 6 + 4], out[n * 6 + 5]); r.fr[0] = out[n * 6 + 6]; r.fr[1] = out[n * 6 + 7]; r.put(); this.live = !!mv0;
  }
}
const soul = p => p.soul ??= new Soul(p), at = s => S.pieces()[s];

/* ---------- 神情：局势落在脸上和身上 ---------- */
const toward = (A, w, a) => { const d = A.dir(w), L = Math.hypot(d.x, d.z) || 1; return [d.z / L * a, 0, -d.x / L * a]; };       // 上身朝那边倾
const FEAR = {
  p: (A, w) => ({ chest: toward(A, w, -.10), look: [.10, 0, 0], brow: [.006, .28], lid: [-.3, -.3], jaw: [.25], HL: [-.03, .10, .05], handL: [0, 0, 0], '@hips': [0, -.03, -.01] }),
  n: () => ({ ears: [-.7, .1], look: [-.24, 0, 0], chest: [-.05, 0, 0], jaw: [1.2], tl1: [.35, 0, 0], tl2: [.2, 0, 0], fupL: [-.18, 0, 0], fupR: [-.10, 0, 0] }),
  b: (A, w) => ({ chest: toward(A, w, -.05), HL: [.0, .10, .05], brow: [-.004, -.14], lid: [.12, .12], look: [-.03, 0, 0] }),
  r: () => ({ '@hips': [0, -.27, .0], chest: [.16, 0, 0], look: [-.12, 0, 0], HR: [0, .12, -.02], HL: [0, .16, -.02] }),
  q: (A, w) => ({ look: [-.10, 0, .04], chest: [-.04, 0, 0], brow: [.004, -.20], lid: [.30, .30], smile: [-.3, -.3], HR: [.02, .08, .07] }),
  k: (A, w) => ({ chest: toward(A, w, .05), look: [.05, 0, 0], brow: [-.007, -.30], lid: [.05, .05], smile: [-.5, -.5], jaw: [.12] }),
};
const HUNT = {                                         // 正盯着一枚吃得到的子
  p: (A, w) => ({ chest: toward(A, w, .07), brow: [-.004, -.22], smile: [.5, .5] }), n: () => ({ ears: [.35, 0], look: [.16, 0, 0], tl1: [.25, 0, 0] }), b: () => ({ brow: [.003, 0], lid: [.35, .35], smile: [.6, .6], look: [.03, 0, 0] }),
  r: () => ({ chest: [.14, 0, 0], '@hips': [0, .02, 0] }), q: () => ({ look: [-.05, 0, .07], lid: [.22, .22], brow: [.006, -.1], smile: [1, .5] }), k: () => ({ brow: [.004, -.1], smile: [.8, .8] }),
};
const STARE = (A, w) => ({ chest: toward(A, w, .10), look: [.05, 0, 0], brow: [-.006, -.30], lid: [.12, .12], HL: [0, .03, .03] });
const GUARD = A => ({ brow: [-.004, -.18], chest: [.02, 0, 0] });

let G = null; const nearBy = (s, r) => Object.values(S.pieces()).filter(p => p.sq && p.sq !== s && sqd(p.sq, s) <= r);
/* 每走完一步读一次局面 */
function read(g) {
  G = g; if (off()) return calmAll(); const P = S.pieces(), foe = { w: 'b', b: 'w' }, M = new Map(), board = {}; for (const s in P) if (g.get(s)) board[s] = P[s];
  for (const s in board) {
    const p = board[s], A = g.attackers(s, foe[p.color]).filter(x => board[x]); if (!A.length) continue; const own = g.attackers(s, p.color).length, a = A.map(x => board[x]).sort((x, y) => VAL[x.type] - VAL[y.type])[0], v = VAL[a.type];
    if (p.type === 'k') { M.set(p, ['check', FEAR.k, a]); if (!M.has(a)) M.set(a, ['hunt', HUNT[a.type], p]); for (const f of nearBy(s, 2)) if (f.color === p.color && !M.has(f)) M.set(f, ['guard', GUARD, a]); continue; }
    if (!(v < VAL[p.type] || !own)) continue; M.set(p, ['fear', FEAR[p.type], a]); const h = M.get(a); if (!h || (h[0] === 'hunt' && h[2].type !== 'k' && VAL[h[2].type] < VAL[p.type]) || h[0] === 'guard') M.set(a, ['hunt', HUNT[a.type], p]);
  }
  for (const s in board) { const p = board[s], f = s[0] + (+s[1] + 1), o = board[f]; if (p.type === 'p' && p.color === 'w' && o?.type === 'p' && o.color === 'b') { if (!M.has(p)) M.set(p, ['stare', STARE, o]); if (!M.has(o)) M.set(o, ['stare', STARE, p]); } }
  for (const s in P) { const p = P[s], m = M.get(p), A = soul(p); if (m) A.feel(m[0] + m[2].sq, m[1](A, m[2].g.position), m[2], p.type === 'r' && m[0] === 'fear' ? .8 : 1); else A.feel('', {}); }
}
const calmAll = () => { for (const p of Object.values(S.pieces())) if (p.soul) { p.soul.feel('', {}); p.soul.acts.length = 0; } };

/* ---------- 各自的小动作 ---------- */
const murmur = (a, b, k = .35) => { const o = []; for (let t = a, i = 0; t < b; t += .17, i++) o.push([t, i % 2 ? 0 : k * rnd(.6, 1.2)]); return o; };
const SOLO = {
  k: {
    beard: () => ({ d: 5, k: { FL: [[.45, 1], [4.1, 1], [4.8, 0]], HL: [[.55, .05, .20, .12], [1.15, -.02, .44, .05], [1.8, -.03, .34, .09], [2.4, -.02, .45, .05], [3.1, -.03, .33, .09], [3.7, .04, .20, .13], [4.5, 0, .02, .01]], look: [[.9, .08, .06, .06], [2.4, .02, .10, .08], [3.6, .06, .04, .03]], lid: [[1, .4, .4], [3.4, .35, .35]], brow: [[1.2, .004, 0], [2.6, .007, .05], [3.6, .002, 0]] } }),
    survey: A => ({ d: 5.4, k: { chest: [[1.2, -.02, .06, 0], [3, -.02, -.07, 0], [4.4, 0, 0, 0]], look: [[1.0, -.05, .38, 0], [2.0, -.05, .42, 0], [3.2, -.05, -.40, 0], [4.2, .04, -.36, 0], [4.7, .10, -.1, 0]], brow: [[1, .003, -.1], [4, .003, -.1]], smile: [[3.4, 0, 0], [4.3, .8, .8]] } }),
    chuckle: () => ({ d: 3, eye: [[0, 'cam']], k: { smile: [[.5, 1.1, 1.1], [2.3, .9, .9]], chest: [[.6, -.02, 0, 0], [.8, .025, 0, 0], [1, -.015, 0, 0], [1.2, .025, 0, 0], [1.4, -.01, 0, 0], [1.6, .015, 0, 0]], jaw: [[.6, .5], [.8, .2], [1, .5], [1.2, .2], [1.4, .4], [1.8, 0]], lid: [[.6, .45, .45], [1.8, .3, .3]], brow: [[.6, .005, .05], [2, .003, 0]] } }),
  },
  q: {
    aside: () => { const s = pick([1, -1]); return { d: 4.6, k: { look: [[.9, -.06, .42 * s, .02], [2.2, -.10, .46 * s, .06 * s], [3.4, -.04, .1 * s, 0]], chest: [[1.2, -.02, .08 * s, 0], [2.6, -.03, .09 * s, 0]], lid: [[1, .25, .25], [2.4, .5, .5], [3, .2, .2]], brow: [[1.4, .005, -.1], [2.8, .003, 0]] } }; },
    scepter: () => ({ d: 4.8, k: { HR: [[.9, .05, .14, .10], [2.6, .06, .16, .11], [3.8, .01, .03, .02]], handR: [[.9, 0, .5, 0], [1.8, 0, -.5, 0], [2.7, 0, .4, 0], [3.6, 0, 0, 0]], look: [[.8, .02, -.22, -.05], [2.6, .02, -.26, -.07], [3.8, 0, -.05, 0]], lid: [[1, .2, .2], [2.6, .3, .3]], smile: [[1.6, .5, .2], [2.8, .6, .3]] } }),
    sigh: () => ({ d: 4, k: { chest: [[.9, -.05, 0, 0], [1.9, .04, 0, 0], [3, .01, 0, 0]], clavL: [[.9, 0, 0, .08], [1.9, 0, 0, -.03]], clavR: [[.9, 0, 0, -.08], [1.9, 0, 0, .03]], look: [[.9, -.08, 0, 0], [2, .10, -.08, .08], [3.1, .03, -.03, .03]], lid: [[.8, .1, .1], [1.7, 1, 1], [2.3, .7, .7], [3, .2, .2]], jaw: [[1.2, .25], [1.9, .1]] } }),
  },
  b: {
    bless: () => ({ d: 5, k: { HL: [[.8, -.06, .16, .06], [1.4, -.06, .06, .10], [2.0, -.02, .13, .08], [2.6, -.13, .13, .08], [3.3, -.05, .14, .06], [4.2, 0, .02, 0]], handL: [[1, -.25, 0, 0], [3.4, -.2, 0, 0]], look: [[.8, .12, 0, 0], [3.4, .16, 0, 0], [4.2, .02, 0, 0]], lid: [[.8, 1, 1], [3.6, 1, 1], [4.2, 0, 0]], jaw: murmur(1, 3.5, .3) } }),
    doze: () => ({ d: 7.4, k: { look: [[1.4, .10, 0, .02], [2.2, .06, 0, .02], [4.4, .42, 0, .10], [5.1, .46, 0, .11], [5.35, -.12, 0, 0], [5.8, -.04, .22, 0], [6.4, 0, -.18, 0], [6.9, .02, 0, 0]], chest: [[2.4, .03, 0, 0], [4.9, .09, 0, 0], [5.4, -.04, 0, 0], [6.2, 0, 0, 0]], lid: [[.8, .5, .5], [1.4, .85, .85], [2.0, .45, .45], [3, 1, 1], [5.1, 1, 1], [5.3, -.5, -.5], [6, -.2, -.2]], brow: [[5.1, 0, 0], [5.35, .011, .1], [6.2, .004, .05]], jaw: [[3.2, .1], [4.8, .4], [5.3, .2], [5.7, 0]], smile: [[5.8, 0, 0], [6.4, .9, .9]] } }),
    ponder: () => ({ d: 4.4, k: { look: [[1, .06, -.18, -.08], [2.8, .04, .14, .07], [3.7, .10, 0, 0]], lid: [[1, .5, .5], [3, .4, .4]], brow: [[1.2, -.003, -.12], [3, .004, 0]], chest: [[1.4, .03, -.03, 0], [3, .02, .03, 0]] } }),
  },
  r: {
    scan: () => ({ d: 5.2, k: { chest: [[.8, .14, .22, 0], [2, .15, .26, 0], [3.2, .15, -.26, 0], [4.3, .06, -.12, 0]], look: [[.7, .08, .42, 0], [1.9, .06, .5, 0], [3.1, .08, -.5, 0], [4.2, .02, -.3, 0]], '@hips': [[1, 0, .015, .03], [4, 0, .015, .03]] } }),
    thump: () => ({ d: 2.6, k: { HR: [[.35, 0, .10, .01], [.5, 0, -.01, 0], [.65, 0, 0, 0], [1.0, 0, .10, .01], [1.15, 0, -.01, 0], [1.3, 0, 0, 0]], chest: [[.35, -.03, 0, 0], [.52, .02, 0, 0], [1.0, -.03, 0, 0], [1.17, .02, 0, 0]], look: [[.5, -.05, 0, 0], [1.9, -.05, 0, 0]] } }),
    lean: () => ({ d: 4.6, k: { chest: [[1, .30, .10, 0], [2.6, .32, -.06, 0], [3.7, .06, 0, 0]], '@hips': [[1, 0, .05, .06], [2.8, 0, .05, .06], [3.8, 0, 0, 0]], look: [[1.1, .28, .10, 0], [2.7, .26, -.14, 0], [3.7, -.04, 0, 0]] } }),
  },
  n: {
    toss: () => ({ d: 3.2, k: { look: [[.35, .16, 0, 0], [.75, -.42, .10, .10], [1.1, -.20, -.10, -.08], [1.45, -.36, .06, .05], [2.0, .08, 0, 0], [2.6, -.02, 0, 0]], ears: [[.4, -.4, 0], [1.2, .2, .1], [2, 0, 0]], jaw: [[.7, 1], [1.4, .4]], chest: [[.5, .03, 0, 0], [.9, -.05, 0, 0], [1.9, .01, 0, 0]], tl1: [[.6, .3, 0, .3], [1.1, .25, 0, -.35], [1.7, .1, 0, .2]], tl3: [[.75, 0, 0, .35], [1.25, 0, 0, -.4], [1.85, 0, 0, .2]] } }),
    paw: () => ({ d: 3.4, k: { fupL: [[.5, -.30, 0, 0], [.9, .12, 0, 0], [1.3, -.32, 0, 0], [1.7, .10, 0, 0], [2.4, -.05, 0, 0]], floL: [[.55, .45, 0, 0], [.95, -.25, 0, 0], [1.35, .45, 0, 0], [1.75, -.2, 0, 0]], fupR: [[.7, .10, 0, 0], [1.1, -.28, 0, 0], [1.5, .10, 0, 0], [1.9, -.2, 0, 0], [2.5, 0, 0, 0]], floR: [[.75, -.2, 0, 0], [1.15, .4, 0, 0], [1.55, -.2, 0, 0], [1.95, .2, 0, 0]], look: [[.6, .12, 0, 0], [1.6, .15, 0, 0], [2.4, -.10, 0, 0]], ears: [[.4, .3, 0], [2, .2, 0]], chest: [[.6, -.03, 0, 0], [1.6, -.03, 0, 0]] } }),
    swish: () => ({ d: 3, k: { tl1: [[.4, .2, 0, .4], [1, .2, 0, -.45], [1.7, .1, 0, .25]], tl2: [[.5, 0, 0, .25], [1.1, 0, 0, -.3], [1.8, 0, 0, .15]], tl4: [[.65, 0, 0, .35], [1.25, 0, 0, -.4], [1.95, 0, 0, .2]], ears: [[.8, -.3, .15], [1, .1, 0], [1.2, -.3, .1], [1.5, 0, 0]], look: [[.9, .03, -.22, -.05], [1.8, .02, -.2, -.04]] } }),
  },
  p: {
    peek: () => { const s = pick([1, -1]); return { d: 3.8, k: { look: [[.6, 0, .7 * s, .05 * s], [1.6, -.04, .75 * s, .05 * s], [2.4, 0, -.45 * s, 0], [3, 0, -.4 * s, 0]], chest: [[.8, 0, .14 * s, 0], [2.6, 0, -.08 * s, 0]], brow: [[.7, .008, .1], [2.8, .005, 0]], lid: [[.7, -.3, -.3], [2.8, -.1, -.1]] } }; },
    yawn: () => ({ d: 4.4, k: { look: [[.9, -.20, .08, .08], [2.0, -.26, .10, .10], [2.9, .06, 0, 0]], jaw: [[.7, .4], [1.3, 1.9], [2.1, 1.8], [2.7, .1]], lid: [[.8, .7, .7], [1.3, 1, 1], [2.4, 1, 1], [3, .4, .4]], chest: [[1.3, -.09, 0, 0], [2.2, -.08, 0, 0], [3, .03, 0, 0]], brow: [[1.3, .008, .2], [2.3, .006, .15]], HL: [[1.2, -.03, .05, 0], [2.4, -.02, .04, 0]] } }),
    shift: () => { const s = pick([1, -1]); return { d: 3.6, k: { '@hips': [[.8, .025 * s, -.004, 0], [2.4, .025 * s, -.004, 0]], chest: [[.9, 0, 0, .06 * s], [2.5, 0, 0, .05 * s]], look: [[1, 0, .1 * s, -.08 * s], [2.6, 0, .1 * s, -.06 * s]], HL: [[.9, 0, .02, 0], [2.4, 0, .015, 0]] } }; },
    ready: () => ({ d: 3.2, k: { chest: [[.5, .10, 0, 0], [1.8, .10, 0, 0]], HL: [[.45, -.03, .10, .06], [1.8, -.03, .09, .06], [2.5, 0, 0, 0]], look: [[.5, .10, 0, 0], [1.8, .08, 0, 0]], brow: [[.5, -.006, -.3], [2, -.005, -.25]], '@hips': [[.5, 0, -.03, .02], [1.8, 0, -.03, .02]] } }),
  },
};
/* 害怕时偶尔多一个小动作 */
const NERVE = {
  p: () => ({ d: 1.5, k: { HL: [[.2, 0, .02, .01], [.4, 0, -.01, 0], [.6, 0, .02, .01], [.8, 0, -.005, 0], [1, 0, .01, 0]], look: [[.3, .05, 0, .03], [.6, .05, 0, -.03], [.9, .03, 0, .02]], lid: [[.4, 1, 1], [.5, 0, 0], [.7, 1, 1], [.85, 0, 0]] } }),
  r: () => ({ d: 4, k: { '@hips': [[.9, 0, .22, .02], [2.0, 0, .23, .02], [2.45, 0, -.03, 0]], look: [[.9, .10, 0, 0], [1.9, .12, .1, 0], [2.4, 0, 0, 0]] } }),
  n: SOLO.n.toss, b: () => ({ d: 3.2, k: { lid: [[.5, 1, 1], [2.2, 1, 1]], jaw: murmur(.6, 2.2, .3), look: [[.6, .08, 0, 0], [2.2, .10, 0, 0]] } }),
  q: () => ({ d: 3.4, k: { look: [[.8, -.05, 0, .10], [2.2, -.05, 0, .09]], brow: [[.7, .009, -.05], [2.2, .007, 0]], lid: [[.9, .15, .15], [2.2, .2, .2]], HR: [[.8, .03, .05, .04], [2.2, .03, .04, .04]] } }),
  k: () => ({ d: 2.6, k: { chest: [[.5, .04, .05, 0], [1.4, .04, -.05, 0]], brow: [[.5, -.004, -.15], [1.6, -.003, -.1]], look: [[.5, 0, .1, 0], [1.4, 0, -.1, 0]] } }),
};

/* ---------- 两枚棋子之间 ----------
   每段返回 [[棋子, 动作, 晚几秒]…]。side：对方在自己的左手边是 1，右手边是 -1 */
const side = (a, b) => Math.sign(soul(a).dir(b.g.position).x) || 1, lean = (a, b, k) => toward(soul(a), b.g.position, k), away = (a, b, r = 3, y = 1.2) => { const o = a.g.position, d = o.clone().sub(b.g.position).setY(0).normalize().multiplyScalar(r); const f = new V3(Math.sin(a.body.rotation.y), 0, Math.cos(a.body.rotation.y)); return o.clone().add(d.multiplyScalar(.75)).addScaledVector(f, r * .8).setY(y + o.y); };
const L3 = (a, b, k, t) => { const v = lean(a, b, k); return [t, ...v]; }, wink = s => s > 0 ? [1, .1] : [.1, 1];
const PAIR = {
  /* 王凑过去挑眉眨眼；后斜他一眼，扬起下巴别过脸去，嘴角却翘了 */
  tease: (k, q) => { const s = side(k, q); return [
    [k, { d: 7, eye: [[0, q], [5.2, null], [5.9, q, .5]], k: { chest: [L3(k, q, .13, 1.1), L3(k, q, .15, 2.4), L3(k, q, .03, 3.6)], look: [[1.2, .02, 0, -.10 * s], [2.4, .02, 0, -.12 * s], [3.4, 0, 0, 0], [5.4, -.06, 0, 0], [6.2, -.03, 0, 0]], brow: [[1, .010, 0], [2.6, .009, 0], [3.2, .003, 0], [5.6, .006, 0]], lid: [[1.55, .1, .1], [1.72, ...wink(s)], [1.95, ...wink(s)], [2.15, .1, .1], [5.2, .1, .1]], smile: [[1, .7, .7], [1.8, 1.4, 1.4], [3, .8, .8], [5, 1.3, 1.3], [6.2, .8, .8]] } }, 0],
    [q, { d: 6.6, eye: [[1.7, k, .85], [3.3, away(q, k)], [5.4, k, .28], [6.1, null]], k: { look: [[2.6, .03, 0, 0], [3.7, -.14, 0, .05 * side(q, k)], [5, -.13, 0, .04 * side(q, k)], [6, 0, 0, 0]], lid: [[1.9, .2, .2], [2.8, .5, .5], [3.3, .55, .55], [4.6, .6, .6], [5.4, .3, .3]], brow: [[2.2, .008, -.15], [3, .006, -.1], [4.4, .003, 0]], smile: [[3.6, -.3, -.3], [4.4, .6, .9], [5.8, .8, 1.1]], chest: [[2.6, 0, 0, 0], [3.8, -.05, 0, 0], [5.2, -.04, 0, 0]] } }, 0] ]; },
  /* 王按胸欠身致意；后微微颔首，用权杖轻点他一下 */
  bow: (k, q) => { const s = side(q, k), T1 = soul(q).dir(k.g.position), L = Math.hypot(T1.x, T1.z), tx = T1.x / L, tz = T1.z / L; return [
    [k, { d: 6, eye: [[0, q], [1.4, null], [2.7, q]], k: { FL: [[.5, 1], [4.6, 1], [5.4, 0]], HL: [[.6, .07, .14, .02], [1.1, .0, .24, -.02], [3.8, .0, .24, -.02], [4.9, .04, .08, .02]], chest: [L3(k, q, .06, .8), [1.9, .24, 0, 0], [2.6, .22, 0, 0], [3.6, .02, 0, 0]], look: [[1, 0, 0, 0], [1.9, .20, 0, 0], [2.6, .08, 0, 0], [3.4, 0, 0, 0]], lid: [[1.6, .8, .8], [2.4, .5, .5], [3, 0, 0]], smile: [[3, .9, .9], [5, .8, .8]] } }, 0],
    [q, { d: 6.4, eye: [[.6, k], [5.2, null]], k: { HR: [[2.2, .05 + tx * .02, .10, .10 + tz * .02], [2.9, tx * .16 + .03, .14, tz * .16 + .07], [3.15, tx * .19 + .03, .08, tz * .19 + .07], [3.5, tx * .15 + .03, .14, tz * .15 + .07], [4.4, .01, .04, .03]], handR: [[2.2, 0, 0, 0], [2.9, tz * .35, 0, -tx * .35], [3.15, tz * .6, 0, -tx * .6], [3.5, tz * .3, 0, -tx * .3], [4.4, 0, 0, 0]], chest: [L3(q, k, .05, 2.8), L3(q, k, .05, 3.5)], look: [[1.2, .02, 0, 0], [4.2, .02, 0, 0], [4.7, .15, 0, 0], [5.2, .02, 0, 0]], lid: [[1.4, .3, .3], [4.5, .4, .4], [4.7, .9, .9], [5.1, .2, .2]], smile: [[2.6, .4, .4], [3.6, .9, .9], [5.4, .5, .5]] } }, 0] ]; },
  /* 后偷偷看王，被他逮个正着 */
  caught: (k, q) => [
    [q, { d: 6.4, eye: [[0, k, .55], [2.15, away(q, k, 3)], [4.4, k, .22], [5.5, null]], k: { lid: [[.8, .2, .2], [2.0, -.3, -.3], [2.5, .3, .3], [4, .45, .45]], brow: [[2.1, .010, .05], [2.8, .004, -.1]], smile: [[.9, .5, .5], [2, .5, .5], [2.4, -.2, -.2], [4.6, .8, .5]], look: [[2.4, -.08, 0, 0], [4.2, -.10, 0, 0]] } }, 0],
    [k, { d: 6, eye: [[1.5, q], [4.6, null]], k: { brow: [[2.2, .010, 0], [3.4, .007, 0]], smile: [[2.4, 1.3, 1.3], [4.4, 1.1, 1.1]], chest: [L3(k, q, .06, 2.4), L3(k, q, .06, 3.6), [4.4, .02, 0, 0], [4.55, -.01, 0, 0], [4.7, .02, 0, 0], [4.85, -.01, 0, 0]], look: [[4.5, -.04, 0, 0]] } }, 0] ],
  /* 象凑到王或后耳边进言，对方点头 */
  counsel: (b, k) => [
    [b, { d: 5.6, eye: [[0, k]], k: { chest: [L3(b, k, .14, 1), L3(b, k, .15, 3.6)], look: [L3(b, k, .10, 1.1), L3(b, k, .10, 3.6)], jaw: murmur(1.2, 3.6, .5), HL: [[1.1, -.02, .10, .02], [3.6, -.02, .10, .02]], brow: [[1.2, .004, -.1], [3.4, .003, 0]] } }, 0],
    [k, { d: 5.8, eye: [[.7, b, .3], [3.9, b], [5, null]], k: { chest: [L3(k, b, .06, 1.4), L3(k, b, .06, 3.4)], look: [L3(k, b, .08, 1.4), L3(k, b, .08, 3.2), [3.8, 0, 0, 0], [4.15, .16, 0, 0], [4.45, 0, 0, 0], [4.8, .13, 0, 0]], lid: [[1.4, .45, .45], [3.4, .4, .4], [3.9, 0, 0]], brow: [[1.6, -.003, -.1], [3.6, .004, 0]] } }, 0] ],
  /* 马低头蹭蹭身边的兵 */
  nuzzle: (n, p) => [
    [n, { d: 5, eye: [[0, p, 1]], k: { look: [[1.1, .34, 0, 0], [1.6, .40, .04, .05], [2.1, .34, -.04, -.05], [2.7, .40, .03, .04], [3.6, .04, 0, 0]], ears: [[.8, .35, .1], [3, .35, .1]], chest: [L3(n, p, .05, 1.2), L3(n, p, .05, 2.8)], jaw: [[1.5, .6], [2, .1], [2.6, .6], [3, 0]], tl1: [[1.2, .2, 0, .3], [1.9, .2, 0, -.3], [2.6, .1, 0, .25]] } }, 0],
    [p, { d: 4.8, eye: [[.9, n], [4, null]], k: { chest: [[1.2, 0, 0, 0], L3(p, n, -.09, 1.7), L3(p, n, -.05, 2.8)], brow: [[1.4, .010, .15], [2.4, .006, .05], [3.4, .004, 0]], lid: [[1.4, -.4, -.4], [2.4, .3, .3], [3.4, .4, .4]], smile: [[2, 0, 0], [2.8, 1.2, 1.2], [4, .9, .9]], look: [[2.4, -.06, 0, .06], [3.4, -.04, 0, .06]] } }, 0] ],
  /* 两个兵交头接耳，另一个憋不住笑 */
  gossip: (a, b) => [
    [a, { d: 5, eye: [[0, b]], k: { chest: [L3(a, b, .15, .9), L3(a, b, .16, 3)], look: [L3(a, b, .08, 1), L3(a, b, .08, 3)], jaw: murmur(1, 2.9, .7), brow: [[1, .007, 0], [2.6, .009, 0]], smile: [[2.6, .4, .4], [3.4, 1.2, 1.2], [4.4, .8, .8]] } }, 0],
    [b, { d: 5.4, eye: [[.6, a, .45], [2.9, a], [4.6, null]], k: { chest: [L3(b, a, .07, 1.2), L3(b, a, .06, 2.7), [3.2, .05, 0, 0], [3.4, -.02, 0, 0], [3.6, .05, 0, 0], [3.8, -.02, 0, 0], [4, .03, 0, 0]], look: [L3(b, a, .10, 1.2), L3(b, a, .08, 2.6), [3.2, .10, 0, 0], [4, .08, 0, 0]], jaw: [[3, .1], [3.2, .8], [3.4, .4], [3.6, .8], [3.8, .4], [4.1, .1]], smile: [[2.8, .3, .3], [3.3, 1.5, 1.5], [4.6, 1, 1]], lid: [[3.1, .1, .1], [3.4, .7, .7], [4.2, .5, .5]] } }, 0] ],
  /* 卫兵向身边的王、后立正 */
  salute: (r, k) => [
    [r, { d: 4.6, eye: [[0, k], [3.8, null]], k: { chest: [[.6, -.06, 0, 0], [3, -.06, 0, 0]], '@hips': [[.6, 0, .05, 0], [3, 0, .05, 0]], HL: [[.45, .06, .28, .02], [.85, -.13, .60, -.02], [2.6, -.13, .60, -.02], [3.1, .05, .26, .03], [3.8, 0, 0, 0]], FL: [[.4, 1], [2.8, 1], [3.6, 0]], look: [[.7, -.06, 0, 0], [3, -.06, 0, 0]] } }, 0],
    [k, { d: 4.4, eye: [[1, r, .9], [3.6, null]], k: { look: [[1.8, 0, 0, 0], [2.2, .16, 0, 0], [2.7, 0, 0, 0]], smile: [[1.6, .5, .5], [3, .7, .7]], lid: [[2, .4, .4], [2.6, .1, .1]] } }, 0] ],
};
const KQ = ['tease', 'bow', 'caught']; let kq = Math.floor(rnd(3));
function play(L) { for (const [p, a, d = 0] of L) if (p.sq && !p.frozen && S.idleP(p)) { const A = soul(p); A.acts.length = 0; A.act(d ? { ...a, d: a.d + d, k: Object.fromEntries(Object.entries(a.k).map(([c, K]) => [c, K.map(([t, ...v]) => [t + d, ...v])])), eye: a.eye?.map(([t, ...v]) => [t + d, ...v]) } : a); } }
const clear = p => !p.frozen && S.idleP(p) && !(p.soul?.acts.length) && !/^(fear|check)/.test(p.soul?.mood || '');

/* ---------- 什么时候演 ---------- */
let gap = 3, gone = 0, last = [], cool = {}, was = null;
const off = () => reduced || L.off, still = () => S.calmNow() && !S.active() && !S.hold && !S.rat;
function pairs() {
  const P = Object.values(S.pieces()).filter(p => p.sq && clear(p)), o = []; for (const a of P) for (const b of P) { if (a === b || a.color !== b.color || sqd(a.sq, b.sq) > 1) continue; const t = a.type + b.type;
    if (t === 'kq') o.push(['kq', a, b, 9]); else if (t === 'bk' || t === 'bq') o.push(['counsel', a, b, 2]); else if (t === 'np') o.push(['nuzzle', a, b, 1]); else if (t === 'rk' || t === 'rq') o.push(['salute', a, b, 2.5]); else if (t === 'pp' && a.sq[1] === b.sq[1]) o.push(['gossip', a, b, .5]); }
  return o.filter(x => !(cool[x[0]] > gone));
}
function direct() {                                    // 挑一段来演
  const R2 = pairs(), wt = R2.reduce((s, x) => s + x[3], 0); if (wt && Math.random() < Math.min(.62, .25 + wt * .05)) { let u = Math.random() * wt, c = R2[0]; for (const x of R2) { if ((u -= x[3]) <= 0) { c = x; break; } } let [n, a, b] = c; cool[n] = gone + (n === 'kq' ? 26 : 34); if (n === 'kq') n = KQ[kq++ % 3]; play(PAIR[n](a, b)); return n; }
  const P = Object.values(S.pieces()).filter(p => p.sq && !p.frozen && S.idleP(p) && !p.soul?.acts.length && !last.includes(p)); if (!P.length) return; const p = pick(P.concat(P.filter(x => x.type !== 'p'), P.filter(x => /[kq]/.test(x.type)))); last.push(p); if (last.length > 6) last.shift();
  const m = p.soul?.mood || '', fear = /^(fear|check)/.test(m); const a = fear ? NERVE[p.type] : pick(Object.values(SOLO[p.type])); play([[p, a()]]); return p.type;
}
/* 一步走完：附近的棋子看一眼落点；有子被吃，旁边的同伴低头，吃子的一方点头 */
function moved(to, color, took) {
  if (off()) return; const at0 = S.sq(to).clone().setY(.7), who = at(to); for (const p of nearBy(to, took ? 2 : 1)) { if (!clear(p)) continue; const d = rnd(0, .35), mate = p.color === color; if (!took) { if (Math.random() < .6) play([[p, { d: 1.9, eye: [[0, who || at0, .8], [1.3, null]], k: {} }, d]]); continue; }
    play([[p, mate ? { d: 2.4, eye: [[0, who || at0], [1.7, null]], k: { look: [[.9, 0, 0, 0], [1.15, .16, 0, 0], [1.4, 0, 0, 0]], smile: [[.8, .8, .8], [1.8, .6, .6]] } } : { d: 3.2, eye: [[0, at0], [2.2, null]], k: { look: [[.8, .10, 0, 0], [2, .16, 0, 0]], brow: [[.6, .006, .3], [2.2, .005, .25]], lid: [[1.1, .3, .3], [1.7, 1, 1], [2.2, .6, .6]], chest: [[1, .04, 0, 0], [2.2, .05, 0, 0]] } }, d]]); }
}
steppers.push((dt, real) => {
  L.n = 0; const on = !S.active(); for (const p of Object.values(S.pieces())) {
    if (S.hold?.p === p && was !== p) { was = p; soul(p).acts.length = 0; } const A = p.soul; if (!A || (p.frozen && !p.lock)) continue; if (A.live || (!S.idleP(p) && (A.acts.length || A.g.y || A.m.some(x => x)))) { A.step(Math.min(.05, on ? real : dt)); if (A.live) L.n++; }
  } if (!S.hold) was = null;
});
/* 灯没照到的时候偷偷动一下：石头一顿一顿地换个姿势，马上又停住，装作没动过 */
const twitch = p => { if (off() || p.frozen || !S.idleP(p) || p.soul?.acts.length) return; const s = pick([1, -1]), u = rnd(.7, 1.15), t = rnd(1.1, 2), T1 = t + .11, two = Math.random() < .45;
  const look = [[0, 0, 0, 0], [.10, .04 * u, .34 * s * u, .16 * s * u], [t, .04 * u, .34 * s * u, .16 * s * u], two ? [T1, .10 * u, -.18 * s * u, -.10 * s * u] : [T1, 0, 0, 0]], chest = [[0, 0, 0, 0], [.13, .10 * u, .12 * s * u, 0], [t, .10 * u, .12 * s * u, 0], two ? [T1, .13 * u, -.06 * s * u, 0] : [T1, 0, 0, 0]], d = two ? t + 1.3 : T1 + .02; if (two) { look.push([d - .12, ...look[3].slice(1)]); chest.push([d - .12, ...chest[3].slice(1)]); }
  play([[p, { d, k: { look, chest, ...(p.type === 'n' ? { ears: [[0, 0, 0], [.08, -.5, .1], [t, -.5, .1], [T1, 0, 0]] } : p.type === 'p' || p.type === 'r' ? { '@hips': [[0, 0, 0, 0], [.12, .03 * s, -.03, .03], [t, .03 * s, -.03, .03], [T1, 0, 0, 0]] } : { HL: [[0, 0, 0, 0], [.12, 0, .05, .05], [t, 0, .05, .05], [T1, 0, 0, 0]] }) } }]]); };
/* 指针停在哪枚棋子上，它就抬眼看你一眼 */
let hov = null; const greet = () => { const h = S.hover; if (h === hov) return; hov = h; const p = h && at(h); if (p && clear(p) && !off()) play([[p, { d: 2.6, eye: [[0, 'cam'], [1.9, null]], k: { brow: [[.5, .006, 0], [1.5, .004, 0]], smile: [[.6, .7, .7], [1.8, .5, .5]], look: [[.7, 0, 0, 0], [1, .10, 0, 0], [1.3, 0, 0, 0]], ears: [[.3, .35, 0], [1.6, .3, 0]] } }]]); };
const L = self.LIFE = { off: false, twitch, n: 0, get busy() { return this.n > 0; }, read, moved, play, PAIR, SOLO, NERVE, soul, direct, calm: calmAll, tick(dt) { gone += dt; greet(); if (off() || !G || !still()) { gap = Math.max(gap, 1.6); return; } if (L.n > 0) return; if ((gap -= dt) <= 0) { gap = rnd(4.5, 10); direct(); } } };
let t0 = performance.now(); setInterval(() => { const t = performance.now(), d = Math.min(1, (t - t0) / 1000); t0 = t; if (!self.__manual && !document.hidden) L.tick(d); }, 220);
})();
