/* 特效引擎：粒子与序列帧、闪电、裂地、冲击波、刀光、光柱、法阵、电影机位。
   画面数据都来自真实模拟：爆燃与烟尘是流体解算后渲染的 64 帧序列（build/fluid.py）。 */
(() => {
const S = self.SX, { T, V3, R, scene, root, cam, E, tw, wait, rnd, lerp, clamp, HT, GEOS, MAT, fin, cine, reduced } = S;
const TAU = Math.PI * 2, v0 = new V3(), v1 = new V3(), v2 = new V3(), UP = new V3(0, 1, 0);
const COL = { gold: [1, .60, .2], hot: [1, .82, .5], volt: [.30, .52, 1], ruby: [1, .12, .14], holy: [1, .9, .66], ember: [1, .36, .07] };
const uN = { value: (() => { const n = 32, d = new Uint8Array(n * n * n); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 256; const t = new T.Data3DTexture(d, n, n, n); t.format = T.RedFormat; t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; })() };
const NOISE = `
uniform highp sampler3D tN;
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return texture(tN,(i+f+.5)/32.).r;}
float fbm(vec3 p){return vn(p)*.5+vn(p*2.03)*.25+vn(p*4.1)*.125+vn(p*8.3)*.0625;}`;
const PRE = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };
const uT = { value: 0 };

/* ---------- 贴图：灰度条带拆成通道 ---------- */
const loads = [];
function strips(uri, n, map, mip = true) {                     // map：每个通道取第几条，-1 填 0
  const t = new T.DataTexture(new Uint8Array(4), 1, 1); t.minFilter = mip ? T.LinearMipmapLinearFilter : T.LinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = mip; t.needsUpdate = true;
  const im = new Image(); loads.push(new Promise(ok => { im.onload = async () => {
    const s = im.height, c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d', { willReadFrequently: true }), o = new Uint8Array(s * s * 4), ch = [];
    for (let i = 0; i < n; i++) { x.drawImage(im, -i * s, 0); ch.push(x.getImageData(0, 0, s, s).data); await new Promise(r => setTimeout(r, 8)); }
    for (let k = 0; k < 4; k++) if (map[k] >= 0) { const d = ch[map[k]]; for (let i = k, j = 0; i < o.length; i += 4, j += 4) o[i] = d[j]; await new Promise(r => setTimeout(r, 4)); }
    t.dispose(); t.image = { data: o, width: s, height: s }; t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; R.initTexture(t); ok();
  }; im.onerror = ok; im.src = uri; })); return t;
}
const tx = { boom: strips(FXT.boom, 3, [0, 1, -1, 2]), puff: strips(FXT.puff, 2, [0, -1, -1, 1]), crack: strips(FXT.crack, 3, [0, 1, 2, -1]), scar: strips(FXT.scar, 3, [0, 1, 2, -1]) };

/* ---------- 粒子 ---------- */
const PN = 2600, K = { glow: 0, spark: 1, boom: 2, puff: 3, star: 4, ring: 5, ember: 6 };
const pg = new T.InstancedBufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); pg.setIndex([0, 1, 2, 0, 2, 3]);
const at = {}; for (const [n, k] of [['iP', 3], ['iV', 3], ['iC', 4], ['iS', 4]]) { at[n] = new T.InstancedBufferAttribute(new Float32Array(PN * k), k); at[n].setUsage(T.DynamicDrawUsage); pg.setAttribute(n, at[n]); }
const pm = new T.ShaderMaterial({
  ...PRE, uniforms: { tB: { value: tx.boom }, tS: { value: tx.puff } },
  vertexShader: `attribute vec3 iP,iV; attribute vec4 iC,iS; varying vec2 vU; varying vec4 vC; varying vec2 vK; varying float vY;
void main(){ vC=iC; vK=iS.zw; vU=position.xy+.5; float fl=modelMatrix[1][1]<0.?-1.:1.; vec4 m=modelViewMatrix*vec4(iP,1.); vec2 c=position.xy; float s=iS.x;
  if(iS.z<1.5&&iS.z>.5){ vec3 q=(modelViewMatrix*vec4(iV,0.)).xyz; float L=length(q.xy); vec2 d=L>1e-4?q.xy/L:vec2(0.,1.); m.xy+=vec2(d.y,-d.x)*c.x*s+d*c.y*(s+L); m.z+=q.z*c.y; }
  else { float a=iS.y,k=cos(a),n=sin(a); c.y*=fl; m.xy+=vec2(c.x*k-c.y*n,c.x*n+c.y*k)*s; m.z+=s*.12; }
  vY=(inverse(viewMatrix)*m).y*fl; gl_Position=projectionMatrix*m; }`,
  fragmentShader: `varying vec2 vU; varying vec4 vC; varying vec2 vK; varying float vY; uniform sampler2D tB,tS;
vec4 cell(sampler2D t,float f){ float i=floor(f); vec2 u=vU*.984+.008; vec2 a=vec2(mod(i,8.),floor(i/8.)); return texture2D(t,vec2((a.x+u.x)/8.,(a.y+1.-u.y)/8.)); }
vec4 flip(sampler2D t,float f){ f=clamp(f,0.,63.); return mix(cell(t,f),cell(t,min(f+1.,63.)),fract(f)); }
void main(){ vec2 p=vU*2.-1.; float r=length(p),k=vK.x; vec4 o=vec4(0.);
  if(k<.5){ float g=exp(-r*r*5.5)-.004; o=vec4(vC.rgb*max(g,0.)*vC.a,0.); }
  else if(k<1.5){ float x=abs(p.x),y=p.y*.5+.5; float g=exp(-x*x*9.)*smoothstep(0.,.7,y)*smoothstep(1.,.93,y); o=vec4((vC.rgb+vec3(exp(-x*x*60.))*.6*max(vC.r,max(vC.g,vC.b)))*g*vC.a,0.); }
  else if(k<2.5){ vec4 b=flip(tB,vK.y); float h=b.g*b.g*2.2+b.g*.25; vec3 f=vec3(1.,.27,.035)*h*2.7+vec3(1.,.55,.14)*h*h*2.6; float s=smoothstep(-.05,.12,vY)*smoothstep(0.,.09,vU.x)*smoothstep(1.,.91,vU.x)*smoothstep(1.,.9,vU.y); if(k>2.1) s*=(1.-smoothstep(.27,.47,length((vU-vec2(.5,.46))*vec2(1.,1.05))))*smoothstep(.03,.34,vU.y); o=vec4(b.r*b.a*vC.rgb*vC.a+f*vC.a,b.a*vC.a)*s; }
  else if(k<3.5){ vec4 b=flip(tS,vK.y); float a=b.a*vC.a*smoothstep(-.02,.3,vY); o=vec4((.25+.95*b.r)*vC.rgb*a,a); }
  else if(k<4.5){ vec2 q=abs(p); float g=exp(-r*r*16.)*1.6+exp(-q.y*42.)*exp(-q.x*3.2)*1.1+exp(-q.x*42.)*exp(-q.y*4.6)*.7; o=vec4(vC.rgb*max(0.,g-.01)*vC.a*smoothstep(1.,.6,r),0.); }
  else if(k<5.5){ float d=(r-.86)/.07; o=vec4(vC.rgb*(exp(-d*d*(d>0.?6.:3.))+exp(-d*d*.35)*.16)*vC.a*step(r,1.),0.); }
  else { float g=smoothstep(.8,.2,max(abs(p.x),abs(p.y))); o=vec4(vC.rgb*g*vC.a,0.); }
  gl_FragColor=o; }`,
});
const pMesh = new T.Mesh(pg, pm); pMesh.frustumCulled = false; pMesh.renderOrder = 30; root.add(pMesh);
let P = [];
const emit = o => { if (P.length < PN) P.push({ k: 0, t: 0, d: 0, life: 1, s: .1, s1: null, a: 1, c: COL.gold, i: 1, v: null, drag: 0, g: 0, rot: 0, vr: 0, str: .03, in: .08, out: .6, f0: 0, f1: 63, floor: false, ...o }); };
function sim(dt, real) {
  const quick = Math.max(dt, real * .55);                         // 顿帧时闪光照常熄灭，否则画面会糊成一片白
  let j = 0; for (const p of P) { if (p.d > 0) { p.d -= dt; P[j++] = p; continue; } p.t += p.k === 0 || p.k === 4 || p.k === 5 ? quick : dt; if (p.t >= p.life) continue; if (p.v) { if (p.drag) p.v.multiplyScalar(Math.exp(-p.drag * dt)); p.v.y -= p.g * dt; p.p.addScaledVector(p.v, dt); if (p.floor && p.p.y < .02) { p.p.y = .02; p.v.y *= -.35; p.v.x *= .7; p.v.z *= .7; } } p.rot += p.vr * dt; if (p.fn) p.fn(p, p.t / p.life, dt); P[j++] = p; }
  P.length = j; const L = P.filter(p => p.d <= 0), ez = cam.position; for (const p of L) p.z = p.k >= 2 && p.k <= 3 ? p.p.distanceToSquared(ez) : -1; L.sort((a, b) => b.z - a.z);
  const A = at.iP.array, B = at.iV.array, C = at.iC.array, D = at.iS.array; let i = 0;
  for (const p of L) {
    const u = p.t / p.life, a = p.a * Math.min(1, u / p.in) * (u > p.out ? 1 - (u - p.out) / (1 - p.out) : 1), s = p.s1 === null ? p.s : lerp(p.s, p.s1, 1 - (1 - u) ** 2.2);
    A[i * 3] = p.p.x; A[i * 3 + 1] = p.p.y; A[i * 3 + 2] = p.p.z; if (p.k === 1 && p.v) { B[i * 3] = p.v.x * p.str; B[i * 3 + 1] = p.v.y * p.str; B[i * 3 + 2] = p.v.z * p.str; } else B[i * 3] = B[i * 3 + 1] = B[i * 3 + 2] = 0;
    const m = p.i; C[i * 4] = p.c[0] * m; C[i * 4 + 1] = p.c[1] * m; C[i * 4 + 2] = p.c[2] * m; C[i * 4 + 3] = a; D[i * 4] = s; D[i * 4 + 1] = p.rot; D[i * 4 + 2] = p.k; D[i * 4 + 3] = lerp(p.f0, p.f1, u); i++;
  }
  pg.instanceCount = i; for (const n in at) { at[n].clearUpdateRanges(); at[n].addUpdateRange(0, i * at[n].itemSize); at[n].needsUpdate = i > 0; } pMesh.visible = i > 0;
}
const ball = (n = 1) => { const a = rnd(TAU), y = rnd(-1, 1), r = Math.sqrt(1 - y * y); return new V3(Math.cos(a) * r * n, y * n, Math.sin(a) * r * n); };
/* 火星四射 */
function sparks(p, n, pow, { c = COL.gold, i = 5, dir = null, up = .5, s = .035, life = [.35, 1], g = 7, drag = 1.6, str = .045 } = {}) {
  for (let k = 0; k < n; k++) { const v = ball(pow * rnd(.25, 1)); v.y = Math.abs(v.y) * (1 - up) + rnd(0, pow) * up; if (dir) v.addScaledVector(dir, pow * rnd(.3, 1.1)); emit({ k: K.spark, p: p.clone(), v, life: rnd(...life), s: s * rnd(.6, 1.4), c, i, g, drag, str, in: .01, out: .3, floor: true }); }
}
const glow = (p, s, i, life, c = COL.gold, o = {}) => emit({ k: K.glow, p: p.clone(), s, s1: s * 1.25, i, life, c, in: .02, out: .1, ...o });
const star = (p, s, i, life, c = COL.hot, o = {}) => emit({ k: K.star, p: p.clone(), s, s1: s * .7, i, life, c, in: .02, out: .15, ...o });
function boom(p, s, { life = 1.35, i = 1, a = 1, c = [.46, .40, .34], f1 = 58, rot = 0, air = false } = {}) { emit({ k: air ? 2.2 : K.boom, p: p.clone().add(v0.set(0, s * .36, 0)), s, s1: s * 1.12, life, i, a, c, f0: 0, f1, in: .001, out: .4, rot, fn: null }); }
function dust(p, n, r, pow, { c = [.62, .57, .48], s = .9, a = .5, life = [.8, 1.7], up = .4 } = {}) {   // 贴地滚开的一圈尘
  for (let k = 0; k < n; k++) { const q = k / n * TAU + rnd(.4), z = pow * rnd(.6, 1.15); emit({ k: K.puff, p: new V3(p.x + Math.cos(q) * r, .1 + rnd(.12), p.z + Math.sin(q) * r), v: new V3(Math.cos(q) * z, rnd(.1, up), Math.sin(q) * z), drag: 2.6, g: -.12, life: rnd(...life), s: s * rnd(.5, .8), s1: s * rnd(1.3, 2.1), a: a * rnd(.6, 1), c, rot: rnd(TAU), vr: rnd(-.7, .7), f0: rnd(4), f1: 60, in: .04, out: .25 }); }
}

/* ---------- 闪电 ----------
   中点位移生成折线，带多级分叉；所有电弧合成一次绘制。每根按自己的频率重画，顿帧时也照样跳动。 */
const LN = 26000, lg = new T.BufferGeometry(), la = {}; for (const [n, k] of [['position', 3], ['tan', 3], ['col', 3], ['w', 2]]) { la[n] = new T.BufferAttribute(new Float32Array(LN * k), k); la[n].setUsage(T.DynamicDrawUsage); lg.setAttribute(n, la[n]); }
{ const I = new Uint32Array(LN / 2 * 6); for (let i = 0; i < LN / 2 - 1; i++) I.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6); lg.setIndex(new T.BufferAttribute(I, 1)); }
const lm = new T.ShaderMaterial({ ...PRE, side: T.DoubleSide, uniforms: {},
  vertexShader: `attribute vec3 tan,col; attribute vec2 w; varying vec3 c; varying float x; void main(){ c=col; x=w.x; vec3 p=(modelMatrix*vec4(position,1.)).xyz,t=(modelMatrix*vec4(tan,0.)).xyz; vec3 n=cross(t,cameraPosition-p); float L=length(n); p+=(L>1e-6?n/L:vec3(0.))*w.x*w.y; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
  fragmentShader: `varying vec3 c; varying float x; void main(){ float a=abs(x); float core=exp(-a*a*420.),mid=exp(-a*a*95.),halo=pow(max(0.,1.-a),3.)*.085; float I=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(vec3(I)*core*1.5+c*(mid*.55+halo),0.); }` });
const lMesh = new T.Mesh(lg, lm); lMesh.frustumCulled = false; lMesh.renderOrder = 32; root.add(lMesh);
let A = [];
/* 一根电弧只记“偏离直线多少”，端点每帧重新取。这样弓弦、箭、弓臂始终贴着手走，不会比手慢半拍；
   形状在两次重画之间平滑过渡，是在扭动，不是在跳。 */
function jag(D, rough, L0) { let q = [new V3(), new V3()], amp = D * rough; const n = clamp(Math.round(Math.log2(Math.max(D, 1e-3) / L0)), 1, 7); for (let k = 0; k < n; k++) { const o = [q[0]]; for (let i = 1; i < q.length; i++) o.push(q[i - 1].clone().add(q[i]).multiplyScalar(.5).add(ball(amp * rnd(.35, 1))), q[i]); q = o; amp *= .52; } return q; }
/* a、b 可以是点，也可以是函数；pick：每次换形状时调用，用来挑新的落点；blink：换形状时先暗下去再亮起来 */
function arc(a, b, { w = .3, c = COL.volt, i = 7, life = .3, rough = .13, fork = 3, forkL = .4, rate = .05, seg = .16, grow = 0, fade = .5, keep = false, flick = .35, down = 0, pick = null, blink = false } = {}) {
  const o = { a, b, w, c, i, life, rough, fork, forkL, rate: keep ? Math.max(.07, rate * 2.1) : Math.max(.05, rate * 1.3), seg, grow, fade, t: 0, rt: 9, L: [], k: 1, keep, flick, down, pick, blink, f0: 1, f1: 1, dead: false }; A.push(o); return o;
}
const val = f => typeof f === 'function' ? f() : f;
function redraw(o) {
  if (o.pick) o.pick(); const a = val(o.a), b = val(o.b); if (!a || !b) { o.L = []; return; } const D = Math.max(.05, a.distanceTo(b)), old = o.L[0], q = jag(D, o.rough, o.seg), same = old && old.B.length === q.length && !o.blink;
  if (same) { old.A.forEach((p, i) => p.lerp(old.B[i], 1)); if (!o.keep) q.forEach((p, i) => p.lerp(old.B[i], .55)); }            // 劈下来的闪电沿同一条通道抖动
  o.D = D; o.L = [{ A: same ? old.A : q.map(p => p.clone()), B: q, z: 1, P: q.map(p => p.clone()) }]; o.f0 = o.f1; o.f1 = 1 - rnd(o.flick);
  const sub = (s, dep, m) => { for (let n = 0; n < m; n++) { const S = o.L[s], N = S.B.length, j = 1 + Math.floor(rnd(N - 2)); if (N < 3) continue; const e = b.clone().sub(a).normalize().multiplyScalar(D * o.forkL * rnd(.35, 1) / dep).add(ball(D * o.forkL * .55 / dep)); e.y -= o.down * D * .1; const f = jag(e.length(), o.rough * 1.3, o.seg); o.L.push({ B: f, z: .48 / dep, s, j, e, P: f.map(p => p.clone()) }); if (dep < 2 && Math.random() < .6) sub(o.L.length - 1, dep + 1, 1); } }; if (o.fork) sub(0, 1, o.fork);
}
const va = new V3(), vb = new V3(), vc = new V3();
function solve(o, m) {                                    // 按当前端点算出每个点的位置
  const a = val(o.a), b = val(o.b); if (!a || !b) return false; va.copy(a); vb.copy(b); const M = o.L[0], n = M.B.length - 1, k = clamp(va.distanceTo(vb) / o.D, .2, 3);
  for (let i = 0; i <= n; i++) { const p = M.P[i]; vc.copy(M.A[i]).lerp(M.B[i], m).multiplyScalar(k); p.lerpVectors(va, vb, i / n).add(vc); if (p.y < .015) p.y = .015; }
  for (let f = 1; f < o.L.length; f++) { const F = o.L[f], q = o.L[F.s].P[F.j], g = F.B.length - 1; for (let i = 0; i <= g; i++) { const p = F.P[i]; p.copy(q).addScaledVector(F.e, i / g * (.75 + .25 * m)).add(F.B[i]); if (p.y < .015) p.y = .015; } } return true;
}
function bolts(real, dt) {
  let j = 0, n = 0; const Q = la.position.array, Tn = la.tan.array, Cc = la.col.array, W = la.w.array;
  for (const o of A) {
    o.t += Math.max(dt, real * .3); if (o.dead) { o.k *= Math.exp(-real * 26); if (o.k < .03 || !o.L.length) continue; } if (!o.keep && o.t >= o.life) continue; A[j++] = o; o.rt += real; if (o.rt >= o.rate) { o.rt = o.rt > 1 ? 0 : o.rt - o.rate; if (o.rt > o.rate) o.rt = 0; redraw(o); } if (!o.L.length) continue;
    const m0 = clamp(o.rt / o.rate), sm = m0 * m0 * (3 - 2 * m0); if (!solve(o, sm)) continue; const u = o.keep ? 0 : o.t / o.life, fd = u > o.fade ? 1 - (u - o.fade) / (1 - o.fade) : 1, wink = Math.min(1, Math.sin(Math.PI * m0) * 1.7), k = o.k * fd * fd * (3 - 2 * fd) * lerp(o.f0, o.f1, sm) * (o.blink ? wink : 1), g = o.grow ? clamp(o.t / o.grow) : 1, lim = g * (2 - g) * .35 + g * .65;
    for (const F of o.L) { const q = F.P, z = F.z, fz = z === 1 ? 1 : wink, N = q.length, len = z === 1 ? (N - 1) * lim : lim >= 1 ? N - 1 : 0, m = Math.min(N, Math.ceil(len) + 1); if (len <= .01) continue; if (n + m * 2 + 4 > LN) break;
      for (let i = 0; i < m; i++) { let p = q[i]; const a = q[Math.max(0, i - 1)], b = q[Math.min(N - 1, i + 1)]; if (i === m - 1 && i > len) p = vc.copy(q[i - 1]).lerp(q[i], len - i + 1); const e = (z === 1 ? 1 : 1 - i / N * .8) * (m > 8 ? Math.min(1, .15 + i * (m > 20 ? .11 : .25), .15 + (m - 1 - i) * (m > 20 ? .11 : .25)) : 1), I = o.i * k * fz * (z === 1 ? 1 : .35 + z * .6);
        const first = i === 0, last = i === m - 1, rep = first || last ? 2 : 1;                                      // 首尾各补一对零宽顶点，把条带断开
        for (let r = 0; r < rep; r++) { const zero = (first && r === 0) || (last && r === 1); for (const s of [1, -1]) { Q[n * 3] = p.x; Q[n * 3 + 1] = p.y; Q[n * 3 + 2] = p.z; Tn[n * 3] = b.x - a.x; Tn[n * 3 + 1] = b.y - a.y; Tn[n * 3 + 2] = b.z - a.z; Cc[n * 3] = zero ? 0 : o.c[0] * I; Cc[n * 3 + 1] = zero ? 0 : o.c[1] * I; Cc[n * 3 + 2] = zero ? 0 : o.c[2] * I; W[n * 2] = s; W[n * 2 + 1] = zero ? 0 : o.w * (z === 1 ? 1 : z + .12) * e; n++; } } } }
  }
  A.length = j; lg.setDrawRange(0, Math.max(0, n / 2 - 1) * 6); for (const k in la) { la[k].clearUpdateRanges(); la[k].addUpdateRange(0, n * la[k].itemSize); la[k].needsUpdate = n > 0; } lMesh.visible = n > 0;
}

/* ---------- 地面：裂纹、灼痕、法阵 ---------- */
const flat = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), marks = [];
const dMat = new T.ShaderMaterial({ ...PRE, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { t: { value: null }, open: { value: 0 }, heat: { value: 1 }, a: { value: 1 }, c: { value: new T.Color() } },
  vertexShader: 'varying vec2 u; varying vec3 w; void main(){u=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
  fragmentShader: `varying vec2 u; varying vec3 w; uniform sampler2D t; uniform float open,heat,a; uniform vec3 c; void main(){ vec4 q=texture2D(t,u); float r=length(u-.5)*2.; float m=smoothstep(open+.02,open-.1,r)*step(max(abs(w.x),abs(w.z)),4.95); float k=q.r*m; float near=1.-r*.7;
  vec3 hot=(c*q.g*q.g*1.5*near+mix(c,vec3(1.,.95,.8),.5)*k*5.)*heat*m; float d=clamp(k*.9+(q.b-.1)*.22*m*(1.-r),0.,.92)*a; gl_FragColor=vec4(hot*a,d*(1.-heat*.55)); }` });
function decal(at, size, { kind = 'crack', c = COL.ember, heat = 1, hold = 1.1, fade = 1.4, open = .16, cool = .9 } = {}) {
  const m = new T.Mesh(flat, dMat.clone()), u = m.material.uniforms; u.t.value = tx[kind]; u.c.value.setRGB(...c); m.position.set(at.x, .007 + marks.length * .0006, at.z); m.rotation.y = rnd(TAU); m.scale.setScalar(size); m.renderOrder = 4; root.add(m); marks.push(m);
  const o = { t: 0 }; m.tick = dt => { o.t += dt; u.open.value = E.out3(clamp(o.t / open)) * 1.1; u.heat.value = heat * Math.exp(-Math.max(0, o.t - open) / cool * 2.2) * (1 + .15 * Math.sin(o.t * 40)); u.a.value = 1 - clamp((o.t - hold) / fade); return o.t < hold + fade; };
}
const sMat = new T.ShaderMaterial({ ...PRE, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { k: { value: 0 }, spin: { value: 0 }, i: { value: 1 }, c: { value: new T.Color() }, uT },
  vertexShader: 'varying vec2 u; void main(){u=(uv-.5)*2.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 u; uniform float k,spin,i,uT; uniform vec3 c;
float ln(float d,float w){ float a=fwidth(d)*.8; return 1.-smoothstep(w-a,w+a,abs(d)); }
vec2 fold(vec2 p,float n,float r){ float a=atan(p.y,p.x)+r,s=6.28318/n; a=mod(a+s*.5,s)-s*.5; return vec2(cos(a),sin(a))*length(p); }
void main(){ float r=length(u); if(r>1.) discard; float o=0.;                                   // 哥特玫瑰窗式的法阵
  o+=ln(r-.96,.006)+ln(r-.92,.003)+ln(r-.70,.005)+ln(r-.34,.004)+ln(r-.12,.005);
  vec2 p=fold(u,12.,spin); o+=ln(length(p-vec2(.81,0.))-.082,.004)+ln(length(p-vec2(.81,0.))-.03,.004);
  vec2 q=fold(u,12.,-spin*1.4); o+=ln(max(length(q-vec2(.50,.105))-.19,length(q-vec2(.50,-.105))-.19),.004);
  vec2 s=fold(u,6.,spin*2.); o+=ln(length(s-vec2(.17,0.))-.17,.0035)*step(r,.34);
  float tk=abs(fract((atan(u.y,u.x)+spin*.6)/6.28318*96.)-.5); o+=smoothstep(.16,.08,tk)*step(.885,r)*step(r,.915);
  float a=fract((atan(u.y,u.x)+3.14159)/6.28318+spin*.1); float m=smoothstep(k*1.25,k*1.25-.12,r)*step(.001,k);
  float g=exp(-abs(r-.70)*7.)*.10+exp(-r*3.2)*.22+exp(-abs(r-.94)*26.)*.3; gl_FragColor=vec4(c*(o*(1.+.35*sin(uT*9.+r*16.))+g)*m*i,0.); }` });
function sigil(at, size, c = COL.gold, i = 2.2) { const m = new T.Mesh(flat, sMat.clone()), u = m.material.uniforms; u.uT = uT; u.c.value.setRGB(...c); u.i.value = i; m.position.set(at.x, at.y + .012, at.z); m.scale.setScalar(size); m.renderOrder = 5; root.add(m); const o = { m, u, sp: 1.1, dead: 0 }; m.tick = dt => { u.spin.value += dt * o.sp; if (o.dead) { o.dead += dt; u.i.value = i * Math.max(0, 1 - (o.dead - 1) / .3); m.scale.setScalar(size * (1 + (o.dead - 1) * 1.4)); return o.dead < 1.3; } return true; }; o.open = d => tw(d, t => { u.k.value = t; }, E.out3); o.kill = () => { if (!o.dead) o.dead = 1; }; marks.push(m); return o; }

/* ---------- 光柱、刀光、冲击罩 ---------- */
const dup = m => { const t = m.uniforms.tN; m.uniforms.tN = { value: null }; const c = m.clone(); m.uniforms.tN = t; c.uniforms.tN = uN; return c; };
const bGeo = new T.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, .5, 0);
const bMat = new T.ShaderMaterial({ ...PRE, side: T.DoubleSide, uniforms: { k: { value: 0 }, i: { value: 1 }, c: { value: new T.Color() }, uT, tN: uN, sp: { value: 1 }, hard: { value: 2.2 } },
  vertexShader: 'varying vec3 n,v; varying vec2 u; void main(){u=uv; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=-normalize(m.xyz); gl_Position=projectionMatrix*m;}',
  fragmentShader: `varying vec3 n,v; varying vec2 u; uniform float k,i,uT,sp,hard; uniform vec3 c; ${NOISE}
void main(){ float f=pow(abs(dot(normalize(n),normalize(v))),hard); float s=vn(vec3(u.x*46.,u.y*2.2+uT*2.4*sp,1.))*.6+vn(vec3(u.x*120.,u.y*1.3+uT*3.6*sp,7.))*.4; float e=smoothstep(0.,.012,u.y)*pow(1.-u.y,1.3); gl_FragColor=vec4((c*(.45+1.3*s*s)+vec3(1.)*pow(f,6.)*.7)*f*e*k*i*.5,0.); }` });
function beam(at, r, h, c = COL.holy, i = 3) { const g = new T.Group(), L = []; for (const [q, w, x] of [[1, 1, 2.4], [.42, 2.2, 1.6], [2.1, .22, 2]]) { const m = new T.Mesh(bGeo, dup(bMat)), u = m.material.uniforms; u.uT = uT; u.c.value.setRGB(...c); u.i.value = i * w; u.hard.value = x; m.scale.set(r * q, h, r * q); m.renderOrder = 28; g.add(m); L.push(u); } g.position.copy(at); root.add(g); marks.push(g); const o = { g, dead: false, set: k => L.forEach(u => { u.k.value = k; }), kill: () => { o.dead = true; } }; g.tick = () => !o.dead; return o; }
const slMat = new T.ShaderMaterial({ ...PRE, side: T.DoubleSide, uniforms: { h: { value: 0 }, tail: { value: .5 }, i: { value: 1 }, c: { value: new T.Color() }, tN: uN },
  vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 u; uniform float h,tail,i; uniform vec3 c; ${NOISE}
void main(){ float d=h-u.x; float a=smoothstep(0.,.02,d)*pow(clamp(1.-d/tail,0.,1.),1.6); float s=vn(vec3(u.x*7.-h*2.,u.y*26.,0.))*.7+vn(vec3(u.x*16.,u.y*64.,3.))*.3; float taper=sin(3.14159*clamp(u.x*.9+.05,0.,1.)); float y=1.-(1.-u.y)/max(taper,.05); if(y<0.) discard; float body=pow(y,2.2)*(.35+1.1*s),edge=exp(-pow((1.-u.y)*34.,2.)); gl_FragColor=vec4((c*body*.8+vec3(1.,.97,.9)*edge*1.5)*a*i,0.); }` });
/* 刀光：在 (x 轴, y 轴) 张成的平面里，从角度 a0 扫到 a1 */
function slash(o, X, Y, r0, r1, a0, a1, { c = COL.gold, i = 5, dur = .3, hit = .3, tail = .7 } = {}) {
  const n = 72, pos = [], uv = [], ix = []; for (let k = 0; k <= n; k++) { const t = k / n, a = lerp(a0, a1, t), x = Math.cos(a), y = Math.sin(a); for (const [r, v] of [[r0, 0], [r1, 1]]) { v0.copy(X).multiplyScalar(x * r).addScaledVector(Y, y * r).add(o); pos.push(v0.x, v0.y, v0.z); uv.push(t, v); } if (k < n) ix.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const m = new T.Mesh(g, dup(slMat)), u = m.material.uniforms; u.c.value.setRGB(...c); u.tail.value = tail; m.frustumCulled = false; m.renderOrder = 31; root.add(m); marks.push(m); let t = 0; m.tick = dt => { t += dt; const p = clamp(t / (dur * hit)); u.h.value = E.out2(p) * 1.02 + Math.max(0, t - dur * hit) / dur * .5; u.i.value = i * (1 - clamp((t - dur * hit) / (dur * (1 - hit))) ** 1.5); return t < dur; };
}
const dGeo = new T.SphereGeometry(1, 48, 32), dmMat = new T.ShaderMaterial({ ...PRE, uniforms: { k: { value: 1 }, c: { value: new T.Color() } }, vertexShader: 'varying vec3 n,v,w; void main(){ vec4 q=modelMatrix*vec4(position,1.); w=q.xyz; vec4 m=viewMatrix*q; n=normalize(normalMatrix*normal); v=-normalize(m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'varying vec3 n,v,w; uniform float k; uniform vec3 c; void main(){ float f=1.-abs(dot(normalize(n),normalize(v))); gl_FragColor=vec4(c*(pow(f,5.)*1.6+pow(f,22.)*4.)*k,0.); }' });
function dome(at, r, dur, c = COL.gold, i = 1.6) { const m = new T.Mesh(dGeo, dmMat.clone()), u = m.material.uniforms; u.c.value.setRGB(...c); m.position.copy(at); m.renderOrder = 27; root.add(m); marks.push(m); let t = 0; m.tick = dt => { t += dt; const p = clamp(t / dur); m.scale.setScalar(Math.max(.01, r * E.out3(p))); u.k.value = i * (1 - p) ** 1.8; return p < 1; }; }

/* ---------- 碎石 ---------- */
const CN = 220, cg = new T.IcosahedronGeometry(1, 0); { const p = cg.attributes.position, h = {}; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(); h[k] ??= rnd(.55, 1.25); p.setXYZ(i, p.getX(i) * h[k], p.getY(i) * h[k] * .7, p.getZ(i) * h[k]); } cg.computeVertexNormals(); }
const chips = new T.InstancedMesh(cg, new T.MeshStandardMaterial({ roughness: .55, metalness: 0, flatShading: true }), CN); chips.count = 0; chips.castShadow = true; chips.frustumCulled = false; root.add(chips); chips.setColorAt(0, new T.Color(1, 1, 1));
let C = []; const cc = [new T.Color(.62, .55, .44), new T.Color(.07, .16, .13), new T.Color(.45, .39, .3), new T.Color(.9, .55, .2)], qd = new T.Quaternion(), md = new T.Matrix4(), sc = new V3();
function debris(p, n, pow, { s = .05, dir = null, r = .3, up = 1.2 } = {}) { for (let i = 0; i < n && C.length < CN; i++) { const a = rnd(TAU), v = new V3(Math.cos(a) * pow * rnd(.3, 1), pow * up * rnd(.4, 1.2), Math.sin(a) * pow * rnd(.3, 1)); if (dir) v.addScaledVector(dir, pow * .6); C.push({ p: new V3(p.x + Math.cos(a) * rnd(r), p.y + .05, p.z + Math.sin(a) * rnd(r)), v, q: new T.Quaternion().setFromEuler(new T.Euler(rnd(TAU), rnd(TAU), 0)), w: ball(1), sp: rnd(4, 16), s: s * rnd(.35, 1.5), t: 0, life: rnd(1.1, 2.1), c: cc[Math.floor(rnd(4))] }); } }
function rocks(dt) { let j = 0; for (const o of C) { o.t += dt; if (o.t > o.life) continue; o.v.y -= 13 * dt; o.p.addScaledVector(o.v, dt); const f = (Math.abs(o.p.x) < 5.1 && Math.abs(o.p.z) < 5.1 ? 0 : -.8) + o.s * .5; if (o.p.y < f && o.v.y < 0) { o.p.y = f; o.v.y *= -.34; o.v.x *= .6; o.v.z *= .6; o.sp *= .5; } o.q.premultiply(qd.setFromAxisAngle(o.w, o.sp * dt)); const k = o.s * Math.min(1, (o.life - o.t) / .3); chips.setMatrixAt(j, md.compose(o.p, o.q, sc.setScalar(k))); chips.setColorAt(j, o.c); C[j++] = o; } C.length = j; chips.count = j; chips.visible = j > 0; chips.instanceMatrix.needsUpdate = true; if (chips.instanceColor) chips.instanceColor.needsUpdate = true; }

/* ---------- 全屏：冲击涟漪、色散、径向模糊、白闪 ---------- */
const rips = [], F = fin.uniforms, puls = { ca: 0, rad: 0, white: 0, mono: 0 }; let ri = 0; const focus = new V3();
function ripple(p, k = .02, dur = .5, r = .55) { if (reduced) return; rips[ri = (ri + 1) % 2] = { p: p.clone(), k, dur, r, t: 0 }; }
function pulse(o) { if (reduced) return; for (const k in o) puls[k] = Math.max(puls[k], o[k]); }
function screen(real) {
  const uv = p => { v0.copy(p).project(cam); return [v0.x * .5 + .5, v0.y * .5 + .5]; };
  for (let i = 0; i < 2; i++) { const o = rips[i], w = F.rip.value[i]; if (!o) { w.w = 0; continue; } o.t += real; const u = o.t / o.dur; if (u >= 1) { rips[i] = null; w.w = 0; continue; } const [x, y] = uv(o.p); w.set(x, y, o.r * E.out2(u), o.k * (1 - u) ** 1.5); }
  F.foc.value.set(...uv(focus)); F.ca.value = puls.ca * .02; F.rad.value = puls.rad * .22; F.white.value = Math.min(.85, puls.white); F.mono.value = reduced ? 0 : Math.min(1, puls.mono) ** 2 * .7;
  puls.ca *= Math.exp(-real * 7); puls.rad *= Math.exp(-real * 6.5); puls.white *= Math.exp(-real * 20); puls.mono -= real * 11; if (puls.mono < 0) puls.mono = 0; for (const k of ['ca', 'rad', 'white']) if (puls[k] < .004) puls[k] = 0;
}

/* ---------- 受击材质：电流在表面爬行 / 由内而外的熔裂 ---------- */
const uE = { w: { k: { value: 0 }, m: { value: 0 }, c: { value: new T.Color(.42, .62, 1) } }, b: { k: { value: 0 }, m: { value: 0 }, c: { value: new T.Color(.42, .62, 1) } } }, EM = {};
for (const c of 'wb') { const m = EM[c] = MAT[c].clone(); m.onBeforeCompile = s => { Object.assign(s.uniforms, { eK: uE[c].k, eM: uE[c].m, eC: uE[c].c, uT, tN: uN });
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; uniform float eK,eM,uT; uniform vec3 eC; ${NOISE}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if(eK>.001){ vec3 q=vO*4.2; float tt=eM>.5?0.:uT; vec3 w=vec3(vn(q*1.7+tt*3.1),vn(q*1.7+9.-tt*2.7),vn(q*1.7+21.+tt*2.2))*1.5; float a=abs(vn(q+w+vec3(0.,-tt*2.6,tt*9.))-.5),b=abs(vn(q*2.3+w*1.3+vec3(tt*8.,tt*3.,0.))-.5); float l=exp(-a*mix(70.,46.,eM))*1.4+exp(-b*80.)*.7; float f=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.4);
  totalEmissiveRadiance+=(eC*(l*5.+f*2.6+.12)+vec3(1.)*pow(l*.75,4.)*3.)*eK; }`); }; }
function charge(v, on, c = COL.volt, melt = 0) { const u = uE[v.color]; if (on) { u.c.value.setRGB(...c); u.m.value = melt; v.body.material = EM[v.color]; } else v.body.material = MAT[v.color]; return u.k; }
const surf = (v, out = .02) => { const g = GEOS[v.type], P0 = g.attributes.position, i = Math.floor(rnd(P0.count)), p = new V3().fromBufferAttribute(P0, i), n = new V3().fromBufferAttribute(g.attributes.normal, i).normalize(); return v.body.localToWorld(p.addScaledVector(n, out)); };
/* 电流缠身：在棋子表面随机两点之间跳弧 */
function crawl(v, n, o = {}) { const L = [], g = GEOS[v.type], P0 = g.attributes.position, N0 = g.attributes.normal, at = i => new V3().fromBufferAttribute(P0, i).addScaledVector(v1.fromBufferAttribute(N0, i).normalize(), .03), any = () => at(Math.floor(rnd(P0.count)));
  for (let i = 0; i < n; i++) { let a = any(), b = any(); const wa = new V3(), wb = new V3(), pick = () => { a = any(); let bd = 9; for (let k = 0; k < 9; k++) { const q = any(), d = Math.abs(q.distanceTo(a) - .55); if (d < bd) { bd = d; b = q; } } }; L.push(arc(() => v.body.localToWorld(wa.copy(a)), () => v.body.localToWorld(wb.copy(b)), { keep: true, w: .085, i: 5, rough: .3, fork: 1, forkL: .5, rate: rnd(.05, .09), seg: .06, pick, blink: true, ...o })); } return { set: k => L.forEach(a => { if (!a.dead) a.k = k; }), kill: () => L.forEach(a => { a.dead = true; }) }; }

/* ---------- 风暴天穹：只在电影机位里看得见 ---------- */
const sky = new T.Mesh(new T.SphereGeometry(60, 40, 24), new T.ShaderMaterial({ side: T.BackSide, transparent: true, depthWrite: false, uniforms: { uT, tN: uN, k: { value: 0 }, fl: { value: 0 }, c: { value: new T.Color(.5, .62, 1) }, g: { value: new T.Color(1, .6, .22) } }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec3 d; uniform float uT,k,fl; uniform vec3 c,g; ${NOISE} void main(){ vec3 n=normalize(d); float y=max(n.y,-.2); vec3 p=vec3(n.xz/(y+.45)*1.5,uT*.05); float a=fbm(p+fbm(p*1.6+uT*.04)*1.2); float m=smoothstep(.32,.72,a); m*=smoothstep(-.17,.10,n.y); vec3 b=mix(vec3(.004,.009,.009),vec3(.028,.036,.036),m)+g*.03*smoothstep(.5,-.15,n.y)*m; float s=smoothstep(.35,.8,fbm(p*1.3+4.)); b+=c*fl*(m*.5+.06)*s*smoothstep(-.17,.10,n.y); gl_FragColor=vec4(b,k); }` })); sky.renderOrder = -5; sky.visible = false; scene.add(sky);
const storm = { t: 0, v: 0, next: 1 };
const amb = { sky: k => { storm.t = k; }, flick: k => { sky.material.uniforms.fl.value = k; } };

/* ---------- 电影机位 ---------- */
const FOV = 36, pc = new T.PerspectiveCamera(); 
/* 从给定方位看过去，自动退到能装下所有点的距离；横屏竖屏都成立 */
function frame(pts, yaw, pitch, { fov = FOV, m = 1.12, dx = 0, dy = 0 } = {}) {
  m *= 1 + .3 * clamp((1 - S.aspect) / .5); const c = new V3(); { let a = v1.set(1e9, 1e9, 1e9).clone(), b = v2.set(-1e9, -1e9, -1e9).clone(); for (const p of pts) { a.min(p); b.max(p); } c.copy(a).add(b).multiplyScalar(.5); }
  const dir = new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); pc.fov = fov; pc.aspect = S.aspect; pc.updateProjectionMatrix(); let D = 10; const l = c.clone();
  for (let i = 0; i < 7; i++) { pc.position.copy(l).addScaledVector(dir, D); pc.lookAt(l); pc.updateMatrixWorld(); let a = 9, b = -9, e = 9, f = -9; for (const p of pts) { v0.copy(p).project(pc); a = Math.min(a, v0.x); b = Math.max(b, v0.x); e = Math.min(e, v0.y); f = Math.max(f, v0.y); } const k = Math.max(b - a, f - e) / 2 * m, h = Math.tan(fov * Math.PI / 360) * D; v1.setFromMatrixColumn(pc.matrixWorld, 0); v2.setFromMatrixColumn(pc.matrixWorld, 1); l.addScaledVector(v1, (a + b) / 2 * h * pc.aspect * .8).addScaledVector(v2, (e + f) / 2 * h * .8); D = clamp(D * k, 3, 40); }
  v1.setFromMatrixColumn(pc.matrixWorld, 0); v2.setFromMatrixColumn(pc.matrixWorld, 1); const h = Math.tan(fov * Math.PI / 360) * D; l.addScaledVector(v1, dx * h * pc.aspect).addScaledVector(v2, dy * h); const p = l.clone().addScaledVector(dir, D); if (p.y < .5) p.y = .5; return { p, l, fov };
}
const cam2 = {
  get on() { return cine.on && !reduced; },
  /* 推到新机位：不管镜头正在哪、走多快，都从当前速度平滑接上 */
  to(s, dur, o) { S.shot(s, dur, o); },
  off(dur = 1.1) { S.shot(null, dur); },
  /* 选离玩家当前视角最近的一侧，镜头不会突然翻到对面 */
  side: d => { const h = S.heading(), n = Math.atan2(-d.z, d.x), a = v => Math.abs(Math.atan2(Math.sin(v - h), Math.cos(v - h))); return a(n) <= a(n + Math.PI) ? 1 : -1; },
};

/* ---------- 组合：一次重击 ----------
   p 位置；k 力度 0..2；样式：火、石、电、圣 */
function impact(p, k, { c = COL.gold, fire = 0, stone = 1, volt = 0, dir = null, crack = 1, white = .35, rip = 1 } = {}) {
  const g = p.clone().setY(.02), h = p.clone(); focus.copy(p); if (crack) decal(g, 1.5 + k * 1.5, { kind: volt ? 'scar' : 'crack', c: volt ? COL.volt : fire ? COL.ember : c, hold: .9 + k * .5, fade: 1.2 });
  const near = clamp(cam.position.distanceTo(p) / 10, .4, 1.15);          // 近景里闪光收小一些，别把画面盖满
  star(h, (2 + k * 2.4) * near, 3.4 + k * 1.2, .15 + k * .04, volt ? [.7, .82, 1] : COL.hot); glow(h, (2.2 + k * 1.6) * near, 1 + k * .35, .24 + k * .08, volt ? COL.volt : c); emit({ k: K.ring, p: h.clone(), s: .4, s1: 3.4 + k * 2.6, i: 1.1 + k * .4, life: .32 + k * .1, c: volt ? COL.volt : c, in: .01, out: .1 });
  sparks(h, Math.round(26 + k * 46), 4.5 + k * 4, { c: volt ? [.62, .76, 1] : c, i: 6, dir }); sparks(h, Math.round(10 + k * 16), 2.4 + k * 2, { c: COL.hot, i: 9, s: .05, dir, life: [.5, 1.3] });
  if (stone) { debris(g, Math.round((18 + k * 36) * stone), 2.6 + k * 1.6, { s: .026 + k * .009, dir }); dust(g, Math.round(9 + k * 9), .25, 2.2 + k * 2.2, { s: .75 + k * .42, a: .34 + k * .1 }); }
  if (fire) boom(g, 2.6 * fire + k * .8, {}); if (rip) ripple(h, .012 + k * .014, .42 + k * .12, .34 + k * .16); dome(h.clone().setY(.1), 1.6 + k * 1.7, .4 + k * .1, volt ? COL.volt : c, .34 + k * .1);
  pulse({ white: white * Math.min(1, k) * .6, mono: k >= 1.4 ? 1 : 0, ca: .25 + k * .5, rad: k > .8 ? .3 + k * .35 : 0 }); S.quake(.05 + k * .085); S.hitstop(.05 + k * .055);
  const a = S.aura; a.color.setRGB(...(volt ? COL.volt : c)); a.position.copy(h).setY(h.y + .9); tw(.5 + k * .2, t => { a.intensity = (18 + k * 22) * (1 - t) ** 2; });
}

function step(dt, real) {
  uT.value += real; sim(dt, real); bolts(real, dt); rocks(dt); screen(real);
  for (let i = marks.length - 1; i >= 0; i--) if (!marks[i].tick(dt)) { const m = marks[i]; root.remove(m); if (m.isMesh) m.material.dispose(); if (m.isMesh && m.geometry !== flat && m.geometry !== dGeo) m.geometry.dispose(); marks.splice(i, 1); }
  storm.v += (storm.t - storm.v) * (1 - Math.exp(-real * 5)); sky.visible = storm.v > .01; sky.material.uniforms.k.value = storm.v; const fl = sky.material.uniforms.fl; fl.value *= Math.exp(-real * 9);
}
S.steppers.push(step);
S.active = () => P.length > 0 || A.length > 0 || C.length > 0 || marks.length > 0 || storm.v > .01 || puls.ca + puls.rad + puls.white > 0 || rips.some(Boolean);
S.reset = () => { P = []; A.forEach(a => { a.dead = true; }); C = []; marks.forEach(m => root.remove(m)); marks.length = 0; storm.t = storm.v = 0; cine.L.length = 0; cine.k = 0; S.aura.intensity = 0; for (const k in puls) puls[k] = 0; };
/* 按时间撒粒子：每 1/60 秒平均 n 个。刷新率高低、快慢放都不影响疏密 */
const per = n => { const x = n * S.dtk, k = Math.floor(x); return k + (Math.random() < x - k ? 1 : 0); };
S.sky = sky; S.casts = () => chips.visible || S.props.children.some(o => o.castShadow);
self.FX = { per, uN, dup, chips, marks, mats: [dMat, sMat, bMat, slMat, dmMat], COL, K, NOISE, PRE, uT, emit, sparks, glow, star, boom, dust, arc, decal, sigil, beam, slash, dome, debris, ripple, pulse, focus, charge, crawl, surf, amb, frame, cam: cam2, impact, ball, ready: Promise.all(loads), tx, warm: [pMesh, lMesh], EM };
})();
