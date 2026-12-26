/* 金鸽：平时在棋盘边框上踱步。谁被照成石头，它就飞过去落在谁头上，石像一挣脱它就吓跑。只管画面，不碰规则 */
(() => {
const S = self.SX, { T, V3, clamp, rnd, reduced, HT } = S, smooth = x => x * x * (3 - 2 * x), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const bin = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer, geo = k => { const [p, n, i] = self.DOVE_GEO[k], g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(new Int16Array(bin(p)), v => v / 20000), 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(bin(n)), 3, true)); g.setIndex(new T.BufferAttribute(new Uint16Array(bin(i)), 1)); return g; };
const gold = new T.MeshStandardMaterial({ color: 0xe6b25a, metalness: 1, roughness: .36, emissive: 0xff9a35, emissiveIntensity: .02, side: T.DoubleSide, envMapIntensity: 1.25 });
gold.onBeforeCompile = s => { S.lampU?.(s); s.uniforms.uN3 = { value: S.noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; uniform highp sampler3D uN3;').replace('#include <roughnessmap_fragment>', 'vec4 dn=texture(uN3,vO*1.9),dm=texture(uN3,vec3(vO.x*2.,vO.y*2.,vO.z*7.)); float roughnessFactor=clamp(.26+.34*dn.x*dm.y+.10*dm.x,.16,.8); diffuseColor.rgb*=mix(vec3(.62,.50,.36),vec3(1.05),smoothstep(.25,.65,dn.y*.6+dm.x*.4));'); };   // 旧金：磨亮的地方亮，凹处发暗
gold.customProgramCacheKey = () => 'dove';
const G = {}; for (const k in self.DOVE_GEO) G[k] = geo(k); delete self.DOVE_GEO; const K = .235, mk = (g, par, flip) => { const m = new T.Mesh(g, gold); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (flip) m.scale.x = -1; par.add(m); return m; };
const root = new T.Group(), tilt = new T.Group(), neck = new T.Group(); root.scale.setScalar(K); root.add(tilt); S.root.add(root); mk(G.body, tilt); neck.position.set(0, .50, .18); tilt.add(neck); const hd = mk(G.head, neck); hd.position.set(0, -.50, -.18);
const fold = [mk(G.fold, tilt), mk(G.fold, tilt, 1)], wing = [0, 1].map(i => { const a = new T.Group(), b = new T.Group(), c = new T.Group(); a.position.set(i ? -.10 : .10, .40, .04); a.scale.x = i ? -1 : 1; mk(G.inn, a); b.position.set(.37, 0, 0); mk(G.out, b); a.add(b); tilt.add(a); return { a, b }; }), fan = mk(G.tail, tilt); fan.position.set(0, .255, -.20);
root.visible = false;

/* ---------- 站在谁头上 ---------- */
const TOP = {}, topOf = t => TOP[t] ??= (() => { const g = S.GEOS[t], P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight, h = S.pieces() && Object.values(S.pieces()).find(p => p.type === t)?.rig.B.id.head; let m = -9; const ok = i => { let w = 0; for (let k = 0; k < 3; k++) if (I.getComponent(i, k) === h) w += W.getComponent(i, k); return w > .5; }; for (let i = 0; i < P.count; i++) if (P.getY(i) > m && ok(i)) m = P.getY(i); let x = 0, z = 0, n = 0; for (let i = 0; i < P.count; i++) if (P.getY(i) > m - .02 && ok(i)) { x += P.getX(i); z += P.getZ(i); n++; } return { h, v: new V3(x / n, m - (t === 'n' ? .012 : .004), z / n - (t === 'n' ? .02 : 0)) }; })();
const spotOn = (p, o) => { const { h, v } = topOf(p.type), M = p.rig.M, a = h * 16; o.set(M[a] * v.x + M[a + 4] * v.y + M[a + 8] * v.z + M[a + 12], M[a + 1] * v.x + M[a + 5] * v.y + M[a + 9] * v.z + M[a + 13], M[a + 2] * v.x + M[a + 6] * v.y + M[a + 10] * v.z + M[a + 14]); p.g.updateMatrixWorld(true); return p.body.localToWorld(o); };
const HOME = [[-4.62, -1.8], [-4.62, 1.2], [4.62, -.6], [4.62, 2.2]], home = () => { const L = HOME.slice().sort((a, b) => Math.hypot(a[0] - A.p.x, a[1] - A.p.z) - Math.hypot(b[0] - A.p.x, b[1] - A.p.z)), c = L[Math.random() * 2 | 0]; return new V3(c[0], .0, c[1] + rnd(-.5, .5)); };

/* ---------- 状态 ---------- */
const A = { mode: 'edge', p: new V3(-4.62, 0, .4), yaw: 1.4, on: null, t: 0, f: 0, pit: 0, hy: 0, hp: 0, hr: 0, ty: 0, tp: 0, tr: 0, hn: 0, act: null, q: null, walk: 0, open: 0, roost: 0, sq: 1, seen: 0, off: true }, X = new V3(), Y = new V3();
const alive = p => p && S.pieces()[p.sq] === p && p.g.visible && p.st?.mode === 'stone';
function fly(to, on, hurry) {                          // to：落点；on：落在哪尊石像头上
  const d = A.p.distanceTo(to), top = Math.max(A.p.y, to.y) + .75 + d * .10, a = A.p.clone(), dir = to.clone().sub(a); A.q = { a, b: to.clone(), c1: a.clone().addScaledVector(dir, .18).setY(top + .15), c2: a.clone().addScaledVector(dir, .74).setY(top + .22), t: 0, d: (hurry ? .55 : .75) + d * .115, y0: A.yaw, n: 0 }; const s = new V3(-dir.z, 0, dir.x).normalize().multiplyScalar(rnd(-.5, .5) * Math.min(2, d * .3)); A.q.c1.add(s); A.q.c2.add(s); A.mode = 'fly'; A.on = on; A.act = null; A.f = 0; self.Snd.dove?.('off', clamp(A.p.x / 5, -1, 1), hurry ? 1 : .6); if (hurry && self.STONE) for (let i = 0; i < 4; i++) STONE.puff(A.p.x, A.p.y + .03, A.p.z, [rnd(-.4, .4), rnd(0, .2), rnd(-.4, .4)], { s: rnd(.07, .13), a: .25, d: .8 }); S.wake(.3);
}
const VAL = { k: 5, q: 6, r: 3, b: 4, n: 3.5, p: 2 }; let plan = null;
/* 有人成了石头：挑最体面的那个脑袋 */
function call(p, sure) { if (A.off || reduced || A.on || (plan && VAL[plan.p.type] >= VAL[p.type])) return; if (!plan && !sure && A.seen > 1 && Math.random() < .38) return; plan = { p, t: plan ? plan.t : rnd(.7, 1.3) }; }
const spook = () => { if (A.mode === 'fly' && !A.on) return; const L = Object.values(S.pieces()).filter(p => alive(p) && p !== A.on && !p.st.seq); if (L.length && Math.random() < .5) { const p = L[Math.random() * L.length | 0]; fly(spotOn(p, X), p, 1); } else fly(home(), null, 1); };
const ACT = {                                            // 小动作：[时长, 每帧]
  peck: () => ({ d: 1.5, f: (u, t) => { const k = Math.max(0, Math.sin(clamp((t - .15) / 1.05) * Math.PI * 3)) ** 2; A.tp = .95 * k; A.pit = .42 * k; if (t > .15 && t < 1.2 && k > .93 && !A.hit) { A.hit = 1; self.Snd.stone?.(A.on ? 'tap' : 'peck', A.on ? 1.5 : 1, clamp(A.p.x / 5, -1, 1), .35); if (A.on && Math.random() < .6) STONE.crumb(A.on, HT[A.on.type] * .96, .25, .4, .007, 1.2, .7); } if (k < .5) A.hit = 0; } }),
  preen: () => ({ d: 2.6, s: Math.random() < .5 ? 1 : -1, f(u, t) { const k = smooth(clamp(t / .4)) * smooth(clamp((2.6 - t) / .4)); A.ty = 2.15 * this.s * k; A.tp = (.55 + .22 * Math.sin(t * 17)) * k; A.tr = .3 * this.s * k; } }),
  coo: () => ({ d: 1.9, f: (u, t) => { const k = Math.max(0, Math.sin(t * 7.2)) * smooth(clamp(t / .2)) * smooth(clamp((1.7 - t) / .3)); A.sq = 1 + .07 * k; A.tp = .35 * k; if (!A.hit) { A.hit = 1; self.Snd.dove?.('coo', clamp(A.p.x / 5, -1, 1)); } } }),
  ruffle: () => ({ d: 1.1, f: (u, t) => { const k = Math.sin(clamp(t / 1.05) * Math.PI); A.sq = 1 + .10 * k; A.roll = .16 * Math.sin(t * 44) * k; A.open = Math.max(A.open, .0); } }),
  turn: () => { const y0 = A.yaw, dy = rnd(.8, 2.2) * (Math.random() < .5 ? 1 : -1); return { d: .34, f: u => { A.yaw = y0 + dy * smooth(u); A.hop = .16 * Math.sin(u * Math.PI); } }; },
  look: () => ({ d: 1.4, f: (u, t) => { const c = S.cam.position, w = wrap(Math.atan2(c.x - A.p.x, c.z - A.p.z) - A.yaw), k = smooth(clamp(t / .12)) * smooth(clamp((1.4 - t) / .15)); A.ty = clamp(w, -1.9, 1.9) * k; A.tr = .45 * smooth(clamp((t - .5) / .1)) * k; } }),
  walk: () => ({ d: rnd(1.2, 2.4), v: Math.random() < .5 ? 1 : -1, f(u, t) { const z = A.p.z + this.v * .30 * S_dt; if (Math.abs(z) < 3.2) A.p.z = z; else this.v *= -1; A.yaw += wrap((this.v > 0 ? 0 : Math.PI) - A.yaw) * .18; const b = (t * 3.1) % 1; A.nod = b < .28 ? .055 * smooth(b / .28) : .055 * (1 - (b - .28) / .72); A.pit = .03 * Math.sin(t * 19); A.roll = .05 * Math.sin(t * 9.7); } }),
};
let S_dt = .016;
function step(real) {
  const dt = Math.min(real, .05); S_dt = dt; if (A.off) { if (S.pieces() && Object.keys(S.pieces()).length) { A.off = false; root.visible = true; } else return; } let mv = 0;
  if (plan && (plan.t -= dt) <= 0) { const { p } = plan; plan = null; if (alive(p) && !A.on && !p.st.seq) { fly(spotOn(p, X), p); A.seen++; } else if (alive(p) && p.st.seq) plan = { p, t: .2 }; }
  if (A.on && !alive(A.on)) { const was = A.on; A.on = null; if (A.mode !== 'fly' || was) spook(); }
  A.ty = A.tp = A.tr = 0; A.sq = 1; A.roll = 0; A.hop = 0; A.nod = 0; let pit = 0, flap = 0, amp = 0, op = 0, sweep = 0, spread = 0;
  if (A.mode === 'fly') {
    const q = A.q; q.t += dt; mv = 1; if (A.on) spotOn(A.on, q.b); const u = clamp(q.t / q.d), e = u < .5 ? 2 * u * u * (1.0) : 1 - (2 - 2 * u) ** 2 / 2, i = 1 - e; X.copy(A.p); A.p.set(0, 0, 0).addScaledVector(q.a, i * i * i).addScaledVector(q.c1, 3 * i * i * e).addScaledVector(q.c2, 3 * i * e * e).addScaledVector(q.b, e * e * e); Y.copy(A.p).sub(X); const L = Math.hypot(Y.x, Y.z); if (L > 1e-4 && u < .93) { const w = wrap(Math.atan2(Y.x, Y.z) - A.yaw); A.yaw += w * Math.min(1, dt * 9); A.bank = (A.bank || 0) + (clamp(-w * .9, -.6, .6) - (A.bank || 0)) * Math.min(1, dt * 8); } else A.bank = (A.bank || 0) * .85; A.roll = A.bank || 0;
    const brake = smooth(clamp((u - .74) / .2)) * (1 - smooth(clamp((u - .97) / .03))); op = smooth(clamp(q.t / .10)) * (1 - smooth(clamp((q.t - q.d + .10) / .12))); pit = -.35 * (1 - u * 1.4) * op - .75 * brake; const hz = u < .3 ? 10.5 : brake > .3 ? 11.5 : 7.5; A.f += dt * hz * 6.283; const glide = smooth(clamp((u - .42) / .1)) * (1 - smooth(clamp((u - .70) / .08))); amp = (1 - .85 * glide) * .95; flap = Math.sin(A.f) * amp + .18 + .15 * glide; sweep = Math.cos(A.f) * .35 * amp; spread = Math.max(brake, .35 * (1 - glide)); if (Math.sin(A.f) * Math.sin(A.f - dt * hz * 6.283) < 0 && Math.cos(A.f) < 0 && amp > .4) self.Snd.dove?.('flap', clamp(A.p.x / 5, -1, 1), .4 + .6 * brake);
    if (u >= 1) { A.mode = A.on ? 'head' : 'edge'; A.p.copy(q.b); A.act = null; A.hn = rnd(.3, .7); A.next = rnd(.7, 1.6); A.land = .35; self.Snd.dove?.('land', clamp(A.p.x / 5, -1, 1)); if (A.on) { const o = A.p; for (let i = 0; i < 3; i++) STONE.puff(o.x, o.y, o.z, [rnd(-.3, .3), .1, rnd(-.3, .3)], { s: rnd(.07, .12), a: .28, d: .8 }); self.DOVE.onPerch?.(A.on); } }
  } else {
    if (A.on) { spotOn(A.on, X); if (X.distanceToSquared(A.p) > 1e-7) mv = 1; A.p.copy(X); } if (A.land > 0) { A.land -= dt; mv = 1; const k = Math.max(0, A.land / .35); A.hop = -.05 * Math.sin(k * Math.PI); }
    if (A.act) { const a = A.act; a.t = (a.t || 0) + dt; mv = 1; if (a.t >= a.d) { A.act = null; A.next = A.mode === 'head' ? rnd(.6, 2.2) : rnd(1.4, 5); A.hit = 0; } else { a.f(a.t / a.d, a.t); pit = A.pit; A.pit = 0; } }
    else if ((A.next = (A.next ?? 1) - dt) <= 0 && !reduced) { const L = A.mode === 'head' ? ['peck', 'peck', 'preen', 'coo', 'ruffle', 'turn', 'turn', 'look'] : ['walk', 'walk', 'walk', 'peck', 'preen', 'coo', 'look', 'turn', 'ruffle']; A.act = ACT[L[Math.random() * L.length | 0]](); A.hit = 0; }
  }
  // 头：鸟是一顿一顿地看，不是慢慢转
  if (!A.act && A.mode !== 'fly') { if ((A.hn -= dt) <= 0) { A.hn = rnd(.35, 1.5); A.by = rnd(-1, 1); A.bp = rnd(-.18, .22); A.br = Math.random() < .3 ? rnd(-.35, .35) : 0; } A.ty = A.by || 0; A.tp = A.bp || 0; A.tr = A.br || 0; } else if (A.mode === 'fly') { A.tp = -pit * .8; }
  const kh = 1 - Math.exp(-dt * 26); for (const [a, b] of [['hy', 'ty'], ['hp', 'tp'], ['hr', 'tr']]) { const d = A[b] - A[a]; if (Math.abs(d) > .002) { A[a] += d * kh; mv = 1; } }
  A.open += (op - A.open) * Math.min(1, dt * 30); A.vp = (A.vp || 0) + (pit - (A.vp || 0)) * Math.min(1, dt * 16);
  root.position.set(A.p.x, A.p.y + Math.max(-.02, A.hop) * K, A.p.z); root.rotation.y = A.yaw; tilt.rotation.set(A.vp, 0, A.roll); tilt.position.y = 0; tilt.scale.set(A.sq, 1 + (A.sq - 1) * .5, A.sq); neck.rotation.set(A.hp, A.hy, A.hr, 'YXZ'); neck.position.z = .18 + A.nod; 
  const o = A.open; for (const [i, w] of wing.entries()) { w.a.visible = o > .02; if (!w.a.visible) continue; const s = Math.max(o, .05); w.a.scale.set((i ? -1 : 1) * s, s, s); w.a.rotation.set(-.15 - sweep * .4, (i ? -1 : 1) * (.25 * (1 - o) + sweep * .3), (i ? -1 : 1) * flap, 'ZYX'); w.b.rotation.set(0, (i ? 1 : 1) * (1.1 * (1 - o)), flap * .55 - .25 * Math.cos(A.f) * amp); } for (const f of fold) f.visible = o < .6; fan.visible = o > .05; if (fan.visible) { fan.scale.set(.35 + .75 * spread, 1, .9 * Math.max(.2, o)); fan.rotation.x = .1 + .5 * spread * (A.vp < -.2 ? 1 : 0); }
  if (mv) { S.xk = ((S.xk || 0) + 1) % 1000; if (A.mode === 'fly' || S.alive()) S.wake(.06); }
}
S.steppers.push((dt, real) => step(real));
/* 一盏灯照完：谁最后被定住，就从这一批里挑 */
STONE.onLock = (p, q) => { if (!q.wave || VAL[p.type] >= 5) call(p, q.wave); }; STONE.onFree = p => { if (A.on === p) { A.on = null; spook(); } };
self.DOVE = { A, root, fly, call, ACT, spook, spotOn, reset() { plan = null; if (A.on || A.mode === 'fly') { A.on = null; A.mode = 'edge'; A.p.copy(home()); A.act = null; A.open = 0; } }, onPerch: null, set shown(v) { root.visible = v; } };
})();
