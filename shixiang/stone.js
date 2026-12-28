/* 石化：灯照住谁，谁就从脚往上结出一层石壳，停在被逮个正着的那个姿势里；放开时石壳崩落，抖一抖灰，裂过的地方用金补上。
   石头的样子在 scene.js 的 CRUSTGL，这里管先后、姿势、掉下来的石屑和灰。只管画面，不碰规则 */
(() => {
const S = self.SX, { T, V3, clamp, rnd, reduced, HT } = S, U = self.LIGHT.U, pick = a => a[Math.floor(Math.random() * a.length)], smooth = x => x * x * (3 - 2 * x);

/* ---------- 石灰 ----------
   不发光的灰，照着灯才看得清；飘得慢，落得轻 */
const DN = 150, P = new Float32Array(DN * 3), Aa = new Float32Array(DN), Sz = new Float32Array(DN), Sd = new Float32Array(DN), dg = new T.BufferGeometry(), at = (a, n) => new T.BufferAttribute(a, n).setUsage(T.DynamicDrawUsage); dg.setAttribute('position', at(P, 3)); dg.setAttribute('a', at(Aa, 1)); dg.setAttribute('s', at(Sz, 1)); dg.setAttribute('r', at(Sd, 1));
const dust = [], amb = { value: 1 }, dm = new T.ShaderMaterial({ uniforms: { ...U, H: S.half, mir: S.mir, amb, lc: { value: self.LIGHT.COL } }, transparent: true, depthWrite: false, toneMapped: false,
  vertexShader: `attribute float a,s,r; uniform vec4 uLm[2],uLx[2]; uniform vec3 lc[2]; uniform float H,mir,amb; varying vec4 v; varying float vr;
void main(){ vec3 L=vec3(.030,.034,.036)*amb; for(int i=0;i<2;i++){ vec4 m=uLm[i],x=uLx[i]; vec2 q=(position.xz-m.xy-x.xy*position.y)/(1.-position.y*x.z); L+=lc[i]*m.z*m.w*smoothstep(1.9,1.3,max(abs(q.x),abs(q.y)))*.62; } v=vec4(L,a); vr=r;
 vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(400.,s*projectionMatrix[1][1]*H/-m.z); if(mir>.5||a<.003) gl_Position=vec4(2.,2.,2.,1.); }`,
  fragmentShader: `uniform highp sampler3D uLn; uniform float uLt; varying vec4 v; varying float vr; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); if(r>1.) discard; vec3 q=vec3(gl_PointCoord*.055+vr,vr*3.+uLt*.004); float n=texture(uLn,q).x*.65+texture(uLn,q*2.6).y*.35; float a=(1.-r)*(1.-r)*smoothstep(.22,.72,n)*v.a; gl_FragColor=vec4(v.rgb*(.7+.6*n),a); }` });
const cloud = new T.Points(dg, dm); cloud.frustumCulled = false; cloud.renderOrder = 5; cloud.visible = false; self.LIGHT.layer.add(cloud);
const puff = (x, y, z, v, o = {}) => { const m = self.STAGE?.A.mode; if (dust.length < DN) dust.push({ x, y, z, vx: v[0], vy: v[1], vz: v[2], t: 0, d: 1.2, s: .16, a: .35, g: .16, r: Math.random(), ...o, ...(m && m !== 'end' ? { a: (o.a ?? .35) * .22 } : {}) }); };   // 开场的镜头贴得近，灰少一点
function stepDust(dt) {
  let n = 0; for (const o of dust) { if ((o.t += dt) >= o.d) continue; const f = Math.exp(-dt * 3.1); o.vx *= f; o.vz *= f; o.vy = o.vy * f - o.g * dt; o.x += o.vx * dt; o.y = Math.max(.03, o.y + o.vy * dt); o.z += o.vz * dt; const u = o.t / o.d; P[n * 3] = o.x; P[n * 3 + 1] = o.y; P[n * 3 + 2] = o.z; Aa[n] = o.a * Math.min(1, u * 9) * (1 - u) ** 1.4; Sz[n] = o.s * (1 + 1.7 * Math.sqrt(u)); Sd[n] = o.r; dust[n++] = o; }
  dust.length = n; cloud.visible = n > 0; dg.setDrawRange(0, n); if (n) { for (const k of ['position', 'a', 's', 'r']) dg.attributes[k].needsUpdate = true; amb.value = .35 + S.goldEnv.v; S.wake(.1); }
}

/* ---------- 掉下来的石屑 ---------- */
const girth = (p, y) => { const a = S.prof(p.type), u = clamp(y / HT[p.type]) * 16, i = Math.min(15, u | 0); return a[i] + (a[i + 1] - a[i]) * (u - i); }, key = p => p.color === 'w' ? 'W' : 'B', less = () => [.35, .6, 1, 1][S.q];
function crumb(p, y, v, up, size, life, flat = .45) {   // 从 y 高处的石皮上崩出一粒
  const a = rnd(6.283), R = girth(p, y) * .94, o = p.g.position, c = Math.cos(a), s = Math.sin(a), b = S.pebble(key(p), size > .02 ? 1 : 2, size, { x: o.x + c * R, y: o.y + y, z: o.z + s * R }, { x: c * v, y: up, z: s * v }, life); if (b) { b.s.y *= flat; b.k = 1; b.shell = 1; } return b;
}
function shed(p, n) {                                   // 整层石壳崩落：大片贴着身子往下滑，小片往外蹦，最后一层灰
  const H = HT[p.type], o = p.g.position; n = Math.round(n * less()); for (let i = 0; i < n; i++) { const y = H * (.10 + .86 * Math.random()), big = Math.random() < .42; crumb(p, y, rnd(.25, big ? .75 : 1.25), rnd(-.1, big ? .6 : 1.3), big ? rnd(.028, .058) : rnd(.009, .02), rnd(1.5, 2.5), big ? .34 : .6); }
  const m = Math.round(9 * less() + 3); for (let i = 0; i < m; i++) { const a = rnd(6.283), y = H * (.15 + .8 * i / m), R = girth(p, y); puff(o.x + Math.cos(a) * R, y, o.z + Math.sin(a) * R, [Math.cos(a) * .55, rnd(-.1, .25), Math.sin(a) * .55], { s: rnd(.2, .38), a: rnd(.34, .6), d: rnd(1, 1.9) }); }
  for (let i = 0; i < 6 * less(); i++) { const a = rnd(6.283); puff(o.x + Math.cos(a) * .3, .05, o.z + Math.sin(a) * .3, [Math.cos(a) * .9, .05, Math.sin(a) * .9], { s: rnd(.2, .34), a: rnd(.2, .34), d: rnd(1, 1.7), g: .02 }); }
}

/* ---------- 姿势 ---------- */
/* 灯照着但还没定：站得笔直，憋着气，装石像 */
const TENSE = { p: { '@hips': [0, .025, 0], chest: [-.07, 0, 0], look: [-.05, 0, 0], brow: [.009, .10], lid: [-.4, -.4], smile: [-.5, -.5] }, n: { look: [-.14, 0, 0], ears: [.35, 0], chest: [-.03, 0, 0] }, b: { chest: [-.04, 0, 0], look: [-.03, 0, 0], lid: [-.25, -.25], brow: [.007, .05] }, r: { '@hips': [0, .05, 0], chest: [-.05, 0, 0], look: [-.05, 0, 0] }, q: { chest: [-.04, 0, 0], look: [-.10, 0, 0], lid: [.15, .15], brow: [.003, -.1] }, k: { chest: [-.05, 0, 0], look: [-.05, 0, 0], brow: [.002, -.12], lid: [-.15, -.15], smile: [-.3, -.3] } };
/* 刚被照过，这次照不住：灯打过来就抬手挡着光，一脸得意 */
const SMUG = { p: { HL: [-.10, .30, .06], look: [-.04, .10, .12], smile: [1.3, 1.3], lid: [.35, .35], brow: [.006, 0] }, n: { look: [-.20, .12, .10], ears: [.3, .1], jaw: [.8] }, b: { look: [.02, 0, .08], lid: [.6, .6], smile: [.9, .9] }, r: { HL: [-.13, .56, .04], chest: [-.05, 0, 0], look: [0, .1, 0] }, q: { look: [-.14, -.10, .08], lid: [.45, .45], smile: [.9, .4], brow: [.005, -.1] }, k: { look: [-.06, 0, .06], smile: [1.2, 1.2], brow: [.008, 0], lid: [.2, .2] } };

/* ---------- 每尊石像的状态 ---------- */
const st = p => p.st ??= { mode: 'free', f: -9, ft: -9, peel: 0, scar: 0, hot: 0, hotT: 0, seed: Math.random(), seq: null, dirty: true };
const write = p => { const s = p.st, M = p.rig.M; M[3] = s.f; M[7] = s.peel; M[11] = s.scar; M[19] = s.hot; M[23] = s.seed; p.rig.tex.needsUpdate = true; s.dirty = false; };
const soul = p => self.LIFE.soul(p);
const pan = p => clamp(p.g.position.x / 5, -1, 1);
function harden(p) { const s = st(p); s.seq = null; s.f = s.ft = 9; s.peel = 0; s.hot = s.hotT = 0; p.frozen = true; write(p); }
function soften(p) { const s = st(p); s.seq = null; s.scar = s.sc ?? s.scar; s.f = s.ft = -9; s.peel = 0; p.frozen = false; write(p); }

let order = 0;                                          // 这一盏灯里第几个被定住，用来排音高
/* want：石像 → 'stone' | 'tense' | 'smug'，没写的就是自由的。live：现场演，不是直接摆好 */
function sync(want, live, from) {
  const L = Object.values(S.pieces()), fresh = []; for (const p of L) {
    const w = want.get(p) || 'free', s = st(p), was = s.mode; if (w === was) continue; s.mode = w; const act = live && !reduced && p.g.visible;
    if (w === 'stone') { if (act) fresh.push(p); else harden(p); continue; }
    if (was === 'stone') { if (act) s.seq = { k: 'out', t: -(typeof live === 'object' ? live.out ?? .35 : .35) - rnd(.12), e: 0 }; else soften(p); }
    if (w === 'tense') { s.ft = .07; s.f = Math.max(s.f, -.25); } else if (was === 'tense') s.ft = -.35;
    if (!s.seq && !reduced && self.LIFE) { const A = soul(p); if (w === 'tense') A.feel('tense', TENSE[p.type], null, 1, 15); else if (w === 'smug') A.feel('smug', SMUG[p.type], null, 1, 8); else self.LIFE.refeel(p); if (was === 'tense' && w === 'free') A.act({ d: 1.5, k: { chest: [[.35, -.05, 0, 0], [.8, .05, 0, 0]], clavL: [[.35, 0, 0, .08], [.8, 0, 0, -.03]], clavR: [[.35, 0, 0, -.08], [.8, 0, 0, .03]], lid: [[.5, 0, 0], [.75, .9, .9], [1.1, 0, 0]] } }); }
  }
  if (!fresh.length) return; const c = from || fresh[0].g.position; fresh.sort((a, b) => a.g.position.distanceTo(c) - b.g.position.distanceTo(c)); order = 0; fresh.forEach((p, i) => { st(p).seq = { k: 'in', t: -.08 - i * Math.min(.035, .14 / fresh.length), e: 0, n: fresh.length, i }; }); S.wake(2);
}
/* 一整片石化：从 c 往外一圈圈漫过去（擒王收场用） */
function sweep(L, c, speed = 3.2, wait = 0) { L = L.filter(p => st(p).mode !== 'stone'); L.sort((a, b) => a.g.position.distanceTo(c) - b.g.position.distanceTo(c)); L.forEach((p, i) => { const s = st(p); s.mode = 'stone'; if (reduced || !p.g.visible) harden(p); else s.seq = { k: 'in', t: -wait - p.g.position.distanceTo(c) / speed, e: 0, n: L.length, i, wave: 1 }; }); }

const DUR = .34;                                        // 从脚到头，三分之一秒
function seqStep(p, s, dt) {
  const q = s.seq, H = HT[p.type]; q.t += dt; const t = q.t; if (t < 0) return;
  if (q.k === 'in') {
    if (q.e === 0) { q.e = 1; p.frozen = true; if (!q.wave || q.i % 2 === 0) self.Snd.stone?.('crawl', H, pan(p), q.n, DUR); }      // 正在做什么动作，就停在那一刻
    const u = clamp(t / DUR); s.f = Math.max(s.f, -.08 + (H + .44) * u * (.6 + .4 * u)); s.dirty = true;
    if (u >= 1) { s.seq = null; s.ft = H + 2.2; self.Snd.stone?.('lock', H, pan(p), q.n, order++, !!q.wave, p.type); }                 // 石壳到顶，金缝的亮光再往上退干净
  } else {
    const T0 = .12; if (t < T0) { q.c = (q.c || 0) + dt; if (q.c > .045) { q.c = 0; S.nudge(p, rnd(-.35, .35), rnd(-.35, .35), 0, rnd(-.5, .5)); if (Math.random() < .6) crumb(p, rnd(.15, .9) * H, rnd(.1, .4), .1, rnd(.007, .014), 1.3, .7); } if (!q.e) { q.e = 1; self.Snd.stone?.('strain', H, pan(p)); } return; }
    if (q.e < 2) { q.e = 2; p.frozen = false; s.scar = s.sc ?? Math.min(3, s.scar + 1); s.hot = 1.15; shed(p, { p: 26, r: 34, n: 34, b: 36, q: 40, k: 42 }[p.type]); S.nudge(p, rnd(-.4, .4), rnd(-.4, .4), .7); self.Snd.stone?.('burst', H, pan(p), p.type); if (self.LIFE && !reduced) { const A = soul(p); for (const a of A.acts) a.out = 1; self.LIFE.refeel(p); A.sw = 9; } }
    s.peel = clamp((t - T0) / .30); s.dirty = true; if (s.peel >= 1) { s.seq = null; s.f = s.ft = -9; s.peel = 0; }
  }
}
S.steppers.push((dt, real) => {
  const h = Math.min(real, .05); let on = 0; for (const p of Object.values(S.pieces())) { const s = p.st; if (!s) continue;
    if ((S.hold?.p === p || p.lock) && s.mode === 'stone' && !(s.seq?.k === 'in')) { }                                  // 被吃掉的那一刻还是石头，碎也碎成石头
    if (s.seq) { seqStep(p, s, h); on = 1; } else if (s.ft !== s.f) { const d = s.ft - s.f; s.f += clamp(d, -h * 2.2, h * 1.6); if (Math.abs(s.ft - s.f) < 1e-3) s.f = s.ft === -.35 ? s.ft = -9 : s.ft; s.dirty = true; on = 1; }
    if (Math.abs(s.hot - s.hotT) > .003) { s.hot += (s.hotT - s.hot) * (1 - Math.exp(-h * (s.hotT > s.hot ? 5 : 1.5))); s.dirty = true; on = 1; } else if (s.hot !== s.hotT) { s.hot = s.hotT; s.dirty = true; } if (s.dirty) write(p); }
  if (on) S.wake(.1); if (dust.length) stepDust(h); else cloud.visible = false; stepRubble(h);
});

/* ---------- 脚边的碎石壳 ----------
   刚挣脱的石像脚边留一圈碎壳：看得见碎壳，就知道这一尊这回合照不住。真的石片，受光也落影子 */
const RN = 30, RM = 9, rub = [], Mx = new T.Matrix4(), Qx = new T.Quaternion(), Ex = new T.Euler(), Px = new V3(), Sx = new V3(); let rubM = null;
const rng = s => () => (s = (s * 16807 + 11) % 2147483647) / 2147483647;
function rubble(L) { for (const r of rub) r.to = L.includes(r.p) ? 1 : 0; for (const p of L) if (!rub.some(r => r.p === p)) rub.push({ p, k: 0, to: 1, w: st(p).seq ? .5 : 0, x: p.g.position.x, z: p.g.position.z, c: p.color, s: 1 + st(p).seed * 1e6 | 0 }); if (rub.length) S.wake(.5); drawR = true; }
let drawR = false;
function stepRubble(dt) {
  if (!rub.length && !drawR) return; let mv = 0; for (const r of rub) { if (r.w > 0) { r.w -= dt; mv = 1; continue; } if (r.k !== r.to) { r.k = clamp(r.k + Math.sign(r.to - r.k) * dt * (r.to ? 2.2 : 3)); mv = 1; } } if (!mv && !drawR) return; drawR = false; S.wake(.1);
  if (!rubM) { rubM = {}; for (const c of 'wb') { const m = rubM[c] = new T.InstancedMesh(S.chunkG, S.CRM[c === 'w' ? 'W' : 'B'], RN * RM); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; S.root.add(m); } }
  for (const c of 'wb') { let n = 0; for (const r of rub) { if (r.c !== c || !r.k) continue; const f = rng(r.s); for (let i = 0; i < RN && n < RN * RM; i++, n++) { const a = (i + f() * .9) / RN * 6.283, d = .372 + .10 * f() ** 1.5, big = f() < .40, z = big ? .040 + .034 * f() : .011 + .016 * f(), k = smooth(clamp(r.k * 1.6 - f() * .6)); Px.set(r.x + Math.cos(a) * d, z * .30 * k, r.z + Math.sin(a) * d); Ex.set((f() - .5) * .5, f() * 6.283, (f() - .5) * .5); Sx.set(z * (.8 + .7 * f()), z * .42, z * (.7 + .5 * f())).multiplyScalar(Math.max(k, .001)); rubM[c].setMatrixAt(n, Mx.compose(Px, Qx.setFromEuler(Ex), Sx)); } }
    rubM[c].count = n; rubM[c].visible = n > 0; rubM[c].instanceMatrix.needsUpdate = true; }
  for (let i = rub.length - 1; i >= 0; i--) if (!rub[i].k && !rub[i].to) rub.splice(i, 1); const p = Object.values(S.pieces())[0]; if (p) p.rig.ver++;
}
/* L：刚挣脱的石像。它们身上的金缝亮着，脚边有碎壳 */
function awake(L) { for (const p of Object.values(S.pieces())) { const s = p.st, on = L.includes(p); if (s) s.hotT = on ? .34 : 0; else if (on) st(p).hotT = .34; } rubble(L); }
const scars = f => { for (const p of Object.values(S.pieces())) { const n = f(p) || 0, s = st(p); s.sc = n; if ((s.mode === 'stone' && n > s.scar && s.f > 0) || (s.seq?.k === 'out' && s.seq.e < 2)) continue;   // 还裹在石壳里：等崩开那一下再添新的金线
    if (s.scar !== n) { s.scar = n; s.dirty = true; } } S.wake(.2); };
const api = self.STONE = { sync, sweep, awake, scars, puff, crumb, shed, st, harden, soften, TENSE, SMUG, dust, busy: () => Object.values(S.pieces()).some(p => p.st?.seq) };
})();
