/* 棋盘、棋子、灯光与全部动效。对外只暴露 self.Scene */
(() => {
const T = THREE, V3 = T.Vector3;
const GOLD = new T.Color(1.0, .68, .28), BG = 0x07110e;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const E = {
  lin: t => t, in2: t => t * t, in3: t => t * t * t, in4: t => t ** 4,
  out2: t => 1 - (1 - t) ** 2, out3: t => 1 - (1 - t) ** 3, out5: t => 1 - (1 - t) ** 5,
  io: t => t < .5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2,
  io2: t => t < .5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2,
  back: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
};
const sq = s => new V3(s.charCodeAt(0) - 97 - 3.5, 0, 3.5 - (s.charCodeAt(1) - 49));
const name = (x, z) => { const f = Math.floor(x + 4), r = Math.floor(4 - z); return f >= 0 && f < 8 && r >= 0 && r < 8 ? 'abcdefgh'[f] + (r + 1) : null; };

/* ---------- 渲染器 ---------- */
const canvas = document.getElementById('gl');
const R = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
R.toneMapping = T.NoToneMapping;                         // 色调映射放在最后一道后期里做
R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(); scene.background = new T.Color(BG);
const cam = new T.PerspectiveCamera(27, 1, .5, 120);
const maxAniso = Math.min(16, R.capabilities.getMaxAnisotropy());

/* 摄影棚环境：几块柔光箱，决定棋子上的高光形状 */
{
  const s = new T.Scene();
  s.add(new T.Mesh(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({ color: 0x0d1512, side: T.BackSide })));
  const box = (w, h, x, y, z, r, g, b) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ side: T.DoubleSide }));
    m.material.color.setRGB(r, g, b); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(7, 4, -3, 9, 5, 9, 8.2, 7); box(1.6, 9, -10, 4, 2, 12, 10.5, 8.5); box(1.2, 8, 10, 4, -2, 5, 6.4, 7);
  box(9, 1.2, 0, 3.4, -11, 7, 6.4, 5.4); box(6, 2, 3, 6, 10, 2.2, 2.2, 2.2);
  const p = new T.PMREMGenerator(R); scene.environment = p.fromScene(s, .02).texture; scene.environmentIntensity = .62;
}
const rig = new T.Group(); scene.add(rig);
const key = new T.DirectionalLight(0xfff0da, 2.7); key.position.set(-5.5, 11, 1.5); key.castShadow = true;
Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 24 });
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.radius = 5;
const rim = new T.DirectionalLight(0xbfe0ff, .5); rim.position.set(9, 5.5, -5);
rig.add(key, key.target, rim, rim.target);
const flash = new T.PointLight(0xffb85a, 0, 7, 1.6), aura = new T.PointLight(0xffc266, 0, 16, 1.5); scene.add(flash, aura);

/* ---------- 贴图 ---------- */
const TX = {};
const tex = (k, srgb, flip = true) => {
  const t = new T.Texture(); t.flipY = flip; t.anisotropy = maxAniso; if (srgb) t.colorSpace = T.SRGBColorSpace;
  const i = new Image(); const p = new Promise(r => { i.onload = () => { t.image = i; t.needsUpdate = true; r(); }; i.onerror = r; }); i.src = TEX[k];
  loads.push(p); TX[k] = t; return t;
};
const loads = [];
const tBoard = tex('board', 1), tWood = tex('wood', 1);
tWood.wrapS = tWood.wrapT = T.RepeatWrapping;

/* ---------- 棋子 ---------- */
const buf = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const GEOS = {};
for (const k in GEO) {
  const g = new T.BufferGeometry(), d = GEO[k];
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(buf(d.p)).map(v => v * 1.1), 3));
  g.setAttribute('normal', new T.BufferAttribute(new Int16Array(buf(d.n)), 3, true));
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array(buf(d.u)), 2));
  g.setIndex(new T.BufferAttribute(new Uint16Array(buf(d.i)), 1)); g.computeBoundingBox();
  GEOS[k] = g;
}
const HT = { p: 1.02, r: 1.15, b: 1.63, q: 1.72, k: 1.8, n: 1.42 };
const nor = tex('pieces_white_nor_gl', 0, false);
const pm = (c, o) => {
  const arm = tex(`pieces_${c}_arm`, 0, false);
  return new T.MeshPhysicalMaterial({ map: tex(`pieces_${c}_diff`, 1, false), normalMap: nor, roughnessMap: arm, aoMap: arm, normalScale: new T.Vector2(.35, .35), ...o });
};
const MAT = {
  w: pm('white', { color: new T.Color(1.3, 1.1, .82), roughness: .62, clearcoat: .55, clearcoatRoughness: .16, envMapIntensity: .95 }),
  b: pm('black', { color: new T.Color(.62, .58, .56), roughness: .5, clearcoat: 1, clearcoatRoughness: .09, envMapIntensity: 1.5 }),
};
const goldIn = new T.MeshStandardMaterial({ color: 0xe9b862, metalness: 1, roughness: .28, side: T.BackSide, emissive: 0xff9a2e, emissiveIntensity: .22 });
const brass = new T.MeshStandardMaterial({ color: 0xc9a15a, metalness: 1, roughness: .3 });

/* 接触阴影 */
const blobTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(.55, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
})();
const blobGeo = new T.PlaneGeometry(1.05, 1.05).rotateX(-Math.PI / 2);
const collar = new T.TorusGeometry(1, .032, 10, 56).rotateX(Math.PI / 2);

const root = new T.Group(); scene.add(root);          // 所有会映在石面上的东西
const under = new T.Group(); scene.add(under);        // 接触阴影，不参与倒影
function makePiece(type, color) {
  const g = new T.Group(), body = new T.Mesh(GEOS[type], MAT[color]);
  body.castShadow = body.receiveShadow = true; body.rotation.y = (color === 'w' ? Math.PI : 0) + (type === 'n' ? .95 : 0); g.add(body);
  const blob = new T.Mesh(blobGeo, new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: .6 }));
  blob.renderOrder = 1; under.add(blob); root.add(g);
  const p = { type, color, g, body, blob, sq: null, tilt: new T.Vector2(), tv: new T.Vector2(), k: 1, yaw: 0, lock: false };
  p.kill = () => { root.remove(g); under.remove(blob); blob.material.dispose(); };
  p.sync = () => {
    const y = g.position.y; blob.position.set(g.position.x, .006 + (p.trophy ? .004 : 0), g.position.z);
    const s = p.k * (1 + Math.max(0, y) * .5); blob.scale.set(s, 1, s); blob.material.opacity = p.fallen ? 0 : .62 / (1 + Math.max(0, y) * 5);
  };
  return p;
}

/* ---------- 棋盘 ---------- */
const hl = new Float32Array(256), hlT = new Float32Array(256);
const hlTex = new T.DataTexture(hl, 8, 8, T.RGBAFormat, T.FloatType); hlTex.needsUpdate = true;
const U = {
  uH: { value: hlTex }, uRefl: { value: null }, uRes: { value: new T.Vector2(1, 1) }, uReflK: { value: 1 }, uT: { value: 0 },
  uW: { value: Array.from({ length: 6 }, () => new T.Vector4(0, 0, 0, 0)) },
  uL: { value: new T.Vector4() }, uLs: { value: new T.Vector3() }, uC: { value: new T.Vector3(0, 0, 0) },
};
const boardMat = new T.MeshPhysicalMaterial({ map: tBoard, color: new T.Color(.74, .74, .74), roughness: .24, clearcoat: .6, clearcoatRoughness: .05, envMapIntensity: .5 });
boardMat.onBeforeCompile = s => {
  Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; uniform sampler2D uH,uRefl; uniform vec2 uRes; uniform float uReflK,uT; uniform vec4 uW[6],uL; uniform vec3 uLs,uC;
float gBrass,gRuby,gDot; vec4 gH; vec3 gGlow;
float ln(float d,float w,float a){return 1.-smoothstep(w-a,w+a,d);}`)
    .replace('#include <map_fragment>', `#include <map_fragment>
{ vec2 p=vW.xz+4.; vec2 c=fract(p)-.5; float a=max(fwidth(p.x),fwidth(p.y))*.8+.0006; vec2 q=.5-abs(c); float e=min(q.x,q.y);
  gH=texture2D(uH,(floor(p)+.5)/8.); float r=length(c);
  float grid=ln(e,.0115,a);
  float fr=ln(abs(e-.075),.011+.008*gH.a,a)*clamp(gH.r+gH.a,0.,1.);
  float dsc=ln(r,.125*gH.g,a)*step(.01,gH.g), hal=ln(abs(r-.165*gH.g),.008,a)*step(.01,gH.g);
  gBrass=max(max(grid,fr),max(dsc,hal)); gDot=dsc;
  gRuby=ln(abs(r-.44+.02*(1.-gH.b)),.022,a)*gH.b;
  float shade=clamp(gH.r*.16+gH.a*.3,0.,.4);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.40,.12),shade);
  diffuseColor.rgb*=1.-.5*exp(-r*r*34.)*gH.g*(1.-dsc);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.56,.24),gBrass);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.02,.035),gRuby);
  gGlow=vec3(0.); float br=.75+.25*sin(uT*3.2);
  gGlow+=vec3(1.,.62,.2)*(dsc*.38*br+fr*(.18+.5*gH.a)+gH.a*.07*exp(-e*5.));
  gGlow+=vec3(1.,.05,.06)*(gRuby*.55*br+gH.b*.10*exp(-abs(r-.44)*12.));
  for(int i=0;i<6;i++){ if(uW[i].w>.001){ float d=length(vW.xz-uW[i].xy)-uW[i].z; float k=exp(-d*d*(d>0.?26.:3.2))*uW[i].w; gGlow+=vec3(1.,.62,.24)*k*(grid*3.2+.05); } }
  if(uLs.x>.001){ vec2 u=uL.zw-uL.xy; float L=length(u); vec2 n=u/L; vec2 w=vW.xz-uL.xy; float t=dot(w,n)/L; float d=abs(w.x*n.y-w.y*n.x);
    float m=step(0.,t)*smoothstep(uLs.y+.02,uLs.y-.02,t)*smoothstep(uLs.z-.35,uLs.z+.25,t); gGlow+=vec3(1.,.66,.28)*uLs.x*m*(ln(d,.014,a)*2.4+.16*exp(-d*d*60.)); }
  if(uC.z>.001){ vec2 w=vW.xz-uC.xy; float d=length(w); float k=exp(-d*d*2.6)*uC.z; gGlow+=vec3(.9,.03,.05)*k*(.42+.2*sin(uT*5.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.4,.01,.02),k*.55); }
}`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.3,gBrass);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=gBrass;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gGlow;')
    .replace('#include <opaque_fragment>', `
{ vec2 s=gl_FragCoord.xy/uRes; vec2 o=vec2(1.6)/uRes; vec4 m=texture2D(uRefl,s)*.36+(texture2D(uRefl,s+o)+texture2D(uRefl,s-o)+texture2D(uRefl,s+vec2(o.x,-o.y))+texture2D(uRefl,s+vec2(-o.x,o.y)))*.16;
  float f=.24+.76*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.); f*=uReflK;
  outgoingLight=outgoingLight*(1.-m.a*min(f*1.2,.5))+m.rgb*f; }
#include <opaque_fragment>`);
};
const board = new T.Mesh(new T.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), boardMat); board.receiveShadow = true;
const stat = new T.Group(); scene.add(stat); stat.add(board);
{
  const wood = new T.MeshPhysicalMaterial({ map: tWood, color: new T.Color(.105, .058, .042), roughness: .4, clearcoat: .8, clearcoatRoughness: .12, envMapIntensity: .9 });
  const a = 4.0, b = 5.02, P = [], N = [], UV = [], I = [];
  for (let k = 0; k < 4; k++) {                       // 四条斜接的胡桃木边框，木纹沿边走
    const c = Math.cos(k * Math.PI / 2), s = Math.sin(k * Math.PI / 2), o = P.length / 3;
    [[-a, a], [a, a], [b, b], [-b, b]].forEach(([x, z]) => { P.push(x * c - z * s, 0, x * s + z * c); N.push(0, 1, 0); UV.push(x / 6 + k * .37, z / 6 + k * .21); });
    I.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  const top = new T.Mesh(g, wood); top.receiveShadow = true;
  const side = new T.Mesh(new T.RoundedBoxGeometry(b * 2 + .16, .8, b * 2 + .16, 5, .08), wood); side.position.y = -.402; side.castShadow = side.receiveShadow = true;
  stat.add(top, side);
  const bar = (r, w, h) => { for (let k = 0; k < 4; k++) { const m = new T.Mesh(new T.BoxGeometry(2 * r + w, h, w), brass); m.position.set(k % 2 ? (k - 2) * r : 0, h / 2 - .006, k % 2 ? 0 : (k - 1) * r); m.rotation.y = k % 2 ? Math.PI / 2 : 0; m.receiveShadow = true; stat.add(m); } };
  bar(4.035, .07, .022); bar(4.93, .024, .012);
  // 刻字
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.font = '600 84px "Noto Serif SC","Cormorant Garamond",Georgia,serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  [...'abcdefgh12345678'].forEach((t, i) => x.fillText(t, i * 64 + 32, 66));
  const lt = new T.CanvasTexture(c); lt.anisotropy = maxAniso;
  const lm = new T.MeshStandardMaterial({ alphaMap: lt, map: lt, transparent: true, color: 0xd8b26c, metalness: .85, roughness: .35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const lp = [], ln = [], lu = [], li = [];
  const glyph = (i, X, Z, f) => { const o = lp.length / 3, w = .075, h = .15; [[-w, h], [w, h], [w, -h], [-w, -h]].forEach(([p, q], j) => { lp.push(X + p * f, .004, Z + q * f); ln.push(0, 1, 0); lu.push((i + (j === 1 || j === 2 ? 1 : 0)) / 16, j < 2 ? 0 : 1); }); li.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  for (let i = 0; i < 8; i++) { glyph(i, i - 3.5, 4.76, 1); glyph(i, i - 3.5, -4.76, -1); glyph(8 + i, -4.5, 3.5 - i, 1); glyph(8 + i, 4.5, 3.5 - i, -1); }
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lp, 3)); lg.setAttribute('normal', new T.Float32BufferAttribute(ln, 3)); lg.setAttribute('uv', new T.Float32BufferAttribute(lu, 2)); lg.setIndex(li);
  stat.add(new T.Mesh(lg, lm));
  // 桌面：墨绿绒面，向四周没入暗处
  const d = document.createElement('canvas'); d.width = d.height = 256; const y = d.getContext('2d'), q = y.createRadialGradient(128, 128, 20, 128, 128, 128);
  q.addColorStop(0, '#fff'); q.addColorStop(.35, '#8a8a8a'); q.addColorStop(.7, '#262626'); q.addColorStop(1, '#000'); y.fillStyle = q; y.fillRect(0, 0, 256, 256);
  const tb = new T.Mesh(new T.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x0a241f, roughness: .95, alphaMap: new T.CanvasTexture(d), transparent: true, envMapIntensity: .3 }));
  tb.position.y = -.8; tb.receiveShadow = true; tb.renderOrder = -1; stat.add(tb);
}

const gloss = [boardMat, stat.children[1].material]; gloss.forEach(m => { m.envMap = scene.environment; });

/* ---------- 时间与缓动 ---------- */
const steppers = [], goldEnv = { v: 1 }; let tempo = 1;
let now = 0, clk = 0, dtk = 1, until = 0, tweens = [];
const wake = (s = 1) => { until = Math.max(until, performance.now() + s * 1000); };
const tw = (dur, fn, ease = E.lin) => new Promise(res => { tweens.push({ t: 0, dur: Math.max(dur, .001), fn, ease, res }); });
const wait = d => tw(d, () => {});
/* 顿帧：先几乎停住 d 秒，再用约 3 倍的时间柔和地回到常速，碎片和火光在这段慢放里看得最清楚 */
const halt = { t: 9, d: 0, tail: 0 };
const hitstop = (d, tail = d * 3.2) => { if (reduced) return; if (halt.t < halt.d + halt.tail * .4 && halt.d - halt.t > d) return; Object.assign(halt, { t: 0, d, tail }); };
const flowRate = real => { halt.t += real; const u = clamp((halt.t - halt.d) / (halt.tail || 1)); return halt.t >= halt.d + halt.tail ? 1 : .04 + .96 * u * u * (3 - 2 * u); };
/* 平滑噪声：震屏、颤抖都用它。每帧随机跳动在画面上就是“抽帧” */
const nh = n => { const x = Math.sin(n * 127.1) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
const nz = (t, k = 0) => { const i = Math.floor(t), f = t - i, u = f * f * f * (f * (f * 6 - 15) + 10); return lerp(nh(i + k * 57.3), nh(i + 1 + k * 57.3), u); };

/* 冲击波 / 光痕 / 震屏 */
let wi = 0; const waves = U.uW.value.map(() => null);
function wave(x, z, power, speed = 7) { waves[wi] = { x, z, t: 0, p: power, s: speed }; wi = (wi + 1) % 6; }
let shake = 0, punch = new V3(), pv = new V3();
const quake = k => { if (!reduced) shake = Math.max(shake, k); };
const kick = (d, k) => { if (!reduced) pv.addScaledVector(d, k); };
function trace(a, b, k, dur) {
  U.uL.value.set(a.x, a.z, b.x, b.z);
  tw(dur, t => { U.uLs.value.set(k, t, -.4); }, E.io).then(() => tw(.55, t => { U.uLs.value.set(k * (1 - t), 1.1, lerp(-.4, 1.1, t)); }, E.out2)).then(() => U.uLs.value.set(0, 0, 0));
}

/* ---------- 金尘 ---------- */
const DN = 900, dust = { p: new Float32Array(DN * 3), a: new Float32Array(DN), s: new Float32Array(DN), list: [] };
const dg = new T.BufferGeometry();
dg.setAttribute('position', new T.BufferAttribute(dust.p, 3)); dg.setAttribute('al', new T.BufferAttribute(dust.a, 1)); dg.setAttribute('sz', new T.BufferAttribute(dust.s, 1));
const dm = new T.ShaderMaterial({
  transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { h: { value: 1 } },
  vertexShader: 'attribute float al,sz;uniform float h;varying float v;void main(){v=al;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=max(1.2,sz*h*projectionMatrix[1][1]/gl_Position.w);}',
  fragmentShader: 'varying float v;void main(){float d=length(gl_PointCoord-.5)*2.;float k=exp(-d*d*5.)-.007;if(k<=0.)discard;gl_FragColor=vec4(vec3(1.5,.92,.36)*k*v,1.);}',
});
const pts = new T.Points(dg, dm); pts.frustumCulled = false; scene.add(pts);
const mote = o => { if (dust.list.length < DN) dust.list.push({ t: 0, d: 0, life: 1, s: .05, a: 1, ...o }); };
function burst(at, n, pow, dir, up = 1) {
  for (let i = 0; i < n; i++) {
    const a = rnd(6.283), r = pow * rnd(.25, 1), v = new V3(Math.cos(a) * r, rnd(.2, 1) * pow * up, Math.sin(a) * r); if (dir) v.addScaledVector(dir, pow * rnd(.3, 1));
    mote({ p: at.clone().add(new V3(rnd(-.12, .12), rnd(.05, .5), rnd(-.12, .12))), v, life: rnd(.4, 1.1), s: rnd(.025, .07), a: rnd(.5, 1.2) });
  }
}
function skirt(at, n, pow) {                          // 落子时贴地散开的一圈细尘
  for (let i = 0; i < n; i++) { const a = rnd(6.283); mote({ p: new V3(at.x + Math.cos(a) * .32, .03, at.z + Math.sin(a) * .32), v: new V3(Math.cos(a) * pow * rnd(.6, 1.2), rnd(.05, .3), Math.sin(a) * pow * rnd(.6, 1.2)), life: rnd(.25, .6), s: rnd(.02, .045), a: rnd(.3, .8), low: 1 }); }
}
function stream(from, to, n, dur) {
  for (let i = 0; i < n; i++) {
    const p0 = from.clone().add(new V3(rnd(-.5, .5), rnd(.05, .7), rnd(-.5, .5))), c = from.clone().lerp(to, .4).add(new V3(rnd(-.9, .9), rnd(1, 2.3), rnd(-.9, .9)));
    mote({ p: p0.clone(), p0, c, p1: to.clone().add(new V3(rnd(-.1, .1), rnd(0, .6), rnd(-.1, .1))), life: dur * rnd(.75, 1), d: rnd(0, dur * .3), s: rnd(.03, .06), a: rnd(.6, 1.2) });
  }
}

/* ---------- 碎裂：外壳按 Voronoi 裂成带厚度的石片（断面露石、内壁鎏金），里面是实心石块和碎屑 ----------
   每块都是独立刚体：有自己的支撑点和转动，角先着地、翻滚、躺平；会撞棋盘、边框、别的棋子和彼此。 */
const FN = { p: 46, n: 56, b: 58, r: 54, q: 64, k: 68 }, GRAV = { p: 11, n: 11, b: 11, r: 15, q: 8.5, k: 11 }, EDGE = 5.1, TABLE = -.8;
const DIR14 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], ...[1, -1].flatMap(x => [1, -1].flatMap(y => [1, -1].map(z => [x * .577, y * .577, z * .577])))];
const goldSh = new T.MeshStandardMaterial({ color: 0xe9b862, metalness: 1, roughness: .28, emissive: 0xff9a2e, emissiveIntensity: .10 });
const support = (P, from = 0) => { const o = [], used = new Set(); for (const [x, y, z] of DIR14.slice(from)) { let b = 0, bd = -1e9; for (let i = 0; i < P.length; i += 3) { const d = P[i] * x + P[i + 1] * y + P[i + 2] * z; if (d > bd) { bd = d; b = i; } } if (!used.has(b)) { used.add(b); o.push(P[b], P[b + 1], P[b + 2]); } } return new Float32Array(o); };
const fracCache = {};
function fracture(type) {
  if (fracCache[type]) return fracCache[type];
  const g = GEOS[type], h = HT[type], a0 = g.attributes, N0 = a0.position.count, flat = (a, k) => { const o = []; for (let i = 0; i < N0; i++) for (let c = 0; c < k; c++) o.push(a.getComponent(i, c)); return o; }, P = flat(a0.position, 3), Nn = flat(a0.normal, 3), UV = flat(a0.uv, 2), I0 = g.index.array, I = [], mid = new Map();
  // 三角面先细分一次，裂缝才够细、够参差
  const half = (i, j) => { const k = i < j ? i * N0 + j : j * N0 + i; let m = mid.get(k); if (m === undefined) { m = P.length / 3; for (let c = 0; c < 3; c++) { P.push((P[i * 3 + c] + P[j * 3 + c]) / 2); Nn.push((Nn[i * 3 + c] + Nn[j * 3 + c]) / 2); } UV.push((UV[i * 2] + UV[j * 2]) / 2, (UV[i * 2 + 1] + UV[j * 2 + 1]) / 2); mid.set(k, m); } return m; };
  for (let t = 0; t < I0.length; t += 3) { const a = I0[t], b = I0[t + 1], c = I0[t + 2], x = half(a, b), y = half(b, c), z = half(c, a); I.push(a, x, z, x, b, y, z, y, c, x, y, z); }
  const weld = new Map(), W = [], tag = i => { const k = Math.round(P[i * 3] * 4e3) + ',' + Math.round(P[i * 3 + 1] * 4e3) + ',' + Math.round(P[i * 3 + 2] * 4e3); let w = weld.get(k); if (w === undefined) weld.set(k, w = i); W[i] = w; }; for (let i = 0; i < P.length / 3; i++) tag(i);
  // 种子中段更密：受力处碎得细，两头留下大块
  const n = FN[type], S = []; for (let i = 0; i < n; i++) { const u = (i + .5) / n * 2 - 1, y = h * (.5 + .5 * Math.sign(u) * Math.abs(u) ** 1.22), a = i * 2.39996 + nh(i) * .5, r = .2 + .07 * nh(i + 40); S.push([Math.cos(a) * r, y, Math.sin(a) * r, 1 + .35 * nh(i + 90)]); }
  // 每个顶点到各种子的距离（先用噪声扭一下，裂缝才不是直线），再沿两块的分界把三角形切开
  const cells = S.map(() => []), nV = P.length / 3, Ds = new Float32Array(nV * n), own = new Int16Array(nV);
  for (let i = 0; i < nV; i++) { let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; const j = .020 * Math.sin(x * 47 + y * 31) + .013 * Math.sin(z * 83 - y * 61 + 1.7), l = .020 * Math.sin(z * 43 - y * 37 + .6) + .011 * Math.sin(x * 71 + y * 67); y += .022 * Math.sin((x + z) * 39 + 2.1); x += j; z += l; let bd = 1e9; for (let k = 0; k < n; k++) { const s = S[k], d = ((x - s[0]) ** 2 + (y - s[1]) ** 2 * 1.25 + (z - s[2]) ** 2) * s[3]; Ds[i * n + k] = d; if (d < bd) { bd = d; own[i] = k; } } }
  const cutV = new Map(), split = (u, v, a, b, da, db) => { if (u > v) return split(v, u, a, b, db, da); const k = u + '_' + v + '_' + Math.min(a, b) + '_' + Math.max(a, b); let m = cutV.get(k); if (m) return m; const t = da / (da - db); m = P.length / 3; for (let c = 0; c < 3; c++) { P.push(lerp(P[u * 3 + c], P[v * 3 + c], t)); Nn.push(lerp(Nn[u * 3 + c], Nn[v * 3 + c], t)); } UV.push(lerp(UV[u * 2], UV[v * 2], t), lerp(UV[u * 2 + 1], UV[v * 2 + 1], t)); const D = []; for (let c = 0; c < n; c++) D.push(lerp(dist(u, c), dist(v, c), t)); xD[m] = D; tag(m); cutV.set(k, m); return m; }, xD = {}, dist = (i, k) => i < nV ? Ds[i * n + k] : xD[i][k];
  for (let t = 0; t < I.length; t += 3) {
    const A = I[t], B = I[t + 1], C = I[t + 2], a = own[A], b = own[B], c = own[C]; if (a === b && b === c) { cells[a].push(A, B, C); continue; }
    const near = [...new Set([a, b, c])]; for (const i of near) { let L = [A, B, C]; for (const j of near) { if (j === i || L.length < 3) continue; const M = []; for (let e = 0; e < L.length; e++) { const u = L[e], v = L[(e + 1) % L.length], du = dist(u, i) - dist(u, j), dv = dist(v, i) - dist(v, j); if (du <= 0) M.push(u); if (du < 0 && dv > 0 || du > 0 && dv < 0) M.push(split(u, v, i, j, du, dv)); } L = M; } for (let e = 2; e < L.length; e++) if (W[L[0]] !== W[L[e]] && W[L[0]] !== W[L[e - 1]] && W[L[e]] !== W[L[e - 1]]) cells[i].push(L[0], L[e - 1], L[e]); }
  }
  const out = [], geo = (p, m, u, ix) => { const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(p, 3)); q.setAttribute('normal', new T.Float32BufferAttribute(m, 3)); q.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); q.setIndex(ix); return q; };
  for (const C of cells) {
    if (C.length < 9) continue;
    const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const i of C) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[i * 3 + c]); hi[c] = Math.max(hi[c], P[i * 3 + c]); } const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, cz = (lo[2] + hi[2]) / 2;
    const inn = i => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], w = W[i], th = Math.min(.05, Math.hypot(x, z) * .5 + .012); return [x - Nn[w * 3] * th, y - Nn[w * 3 + 1] * th, z - Nn[w * 3 + 2] * th]; };
    const sp = [], sn = [], su = [], si = [], gp = [], gn = [], gu = [], gi = [], m = new Map(), E = new Map();
    for (const i of C) { let k = m.get(i); if (k === undefined) { m.set(i, k = sp.length / 3); const q = inn(i); sp.push(P[i * 3] - cx, P[i * 3 + 1] - cy, P[i * 3 + 2] - cz); sn.push(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]); su.push(UV[i * 2], UV[i * 2 + 1]); gp.push(q[0] - cx, q[1] - cy, q[2] - cz); { const x = P[i * 3] * 31, y = P[i * 3 + 1] * 31, z = P[i * 3 + 2] * 31, a = -Nn[i * 3] + .30 * Math.sin(y * 1.7 + z), b = -Nn[i * 3 + 1] + .30 * Math.sin(x * 1.9 - z * .7), c = -Nn[i * 3 + 2] + .30 * Math.sin(x + y * 1.3 + 2), l = Math.hypot(a, b, c) || 1; gn.push(a / l, b / l, c / l); } gu.push(0, 0); } si.push(k); }
    for (let t = 0; t < si.length; t += 3) gi.push(si[t], si[t + 2], si[t + 1]);
    for (let t = 0; t < C.length; t += 3) for (let k = 0; k < 3; k++) { const i = C[t + k], j = C[t + (k + 1) % 3], a = W[i], b = W[j], r = b + '_' + a; if (E.has(r)) E.delete(r); else E.set(a + '_' + b, [i, j]); }
    for (const [i, j] of E.values()) {                                                              // 断面：外侧六成是石头，里侧是鎏金
      const A = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], B = [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]], a = inn(i), b = inn(j), mx = (p, q) => p.map((v, c) => v + (q[c] - v) * .62), Am = mx(A, a), Bm = mx(B, b), e1 = B.map((v, c) => v - A[c]), e2 = a.map((v, c) => v - A[c]); let nx = -(e1[1] * e2[2] - e1[2] * e2[1]), ny = -(e1[2] * e2[0] - e1[0] * e2[2]), nz = -(e1[0] * e2[1] - e1[1] * e2[0]); const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
      const quad = (p, q, r, s, V, M, U, X, uv) => { const k = V.length / 3; for (const w of [p, q, r, s]) { V.push(w[0] - cx, w[1] - cy, w[2] - cz); M.push(nx, ny, nz); U.push(uv ? UV[i * 2] : 0, uv ? UV[i * 2 + 1] : 0); } X.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); };
      quad(A, B, Am, Bm, sp, sn, su, si, 1); quad(Am, Bm, a, b, gp, gn, gu, gi, 0);
    }
    const pts = support(sp.concat(gp)); let r = 0; for (let i = 0; i < pts.length; i += 3) r = Math.max(r, Math.hypot(pts[i], pts[i + 1], pts[i + 2]));
    out.push({ S: geo(sp, sn, su, si), G: geo(gp, gn, gu, gi), c: new V3(cx, cy, cz), pts, r });
  }
  // 轮廓：每一段高度的平均半径，供碎片撞到站着的棋子时使用
  const pr = new Float32Array(17), pc = new Float32Array(17); for (let i = 0; i < N0; i++) { const k = Math.min(16, Math.max(0, Math.round(P[i * 3 + 1] / h * 16))), r = Math.hypot(P[i * 3], P[i * 3 + 2]); pr[k] = Math.max(pr[k], r); pc[k] = 1; } for (let k = 1; k < 17; k++) if (!pc[k]) pr[k] = pr[k - 1];
  out.prof = pr; return fracCache[type] = out;
}
const shardGeos = fracture;
/* 外壳用 BatchedMesh：一枚棋子几十片只要两次绘制 */
const banks = {};
function bank(type, color) {
  const k = type + color; if (banks[k]) return banks[k]; const F = fracture(type), sum = (s, f) => F.reduce((a, x) => a + f(x[s]), 0), mk = (s, mat) => { const m = new T.BatchedMesh(F.length, sum(s, g => g.attributes.position.count), sum(s, g => g.index.count), mat); F.forEach(x => m.addInstance(m.addGeometry(x[s]))); m.perObjectFrustumCulled = m.sortObjects = m.frustumCulled = false; m.visible = false; root.add(m); return m; };
  const S = mk('S', MAT[color]), G = mk('G', goldSh); S.castShadow = true; return banks[k] = { S, G, n: 0 };
}
/* 实心石块和碎屑共用一种不规则多面体，靠大小和三轴比例区分 */
const chunkG = (() => { const g = new T.IcosahedronGeometry(1, 0), p = g.attributes.position, u = g.attributes.uv, m = new Map(); for (let i = 0; i < p.count; i++) { const k = [0, 1, 2].map(c => Math.round(p.getComponent(i, c) * 50)).join(), s = m.get(k) ?? (m.set(k, .72 + .28 * nh(m.size * 3 + 5)), m.get(k)); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * .86, p.getZ(i) * s); u.setXY(i, .5, .5); } g.computeVertexNormals(); return g; })(), chunkP = support(chunkG.attributes.position.array, 6);
const CMAX = 460, crumbs = {}; for (const [k, m, n] of [['w', () => MAT.w, CMAX], ['b', () => MAT.b, CMAX], ['g', () => goldSh, 170]]) crumbs[k] = { mk: m, n, live: 0, u: 0, mesh: null };
function crumb(k) { const c = crumbs[k]; if (!c.mesh) { const g = chunkG.clone(), a = GEOS.p.attributes.uv, u = g.attributes.uv, P = g.attributes.position; let j = 0, bd = 9; for (let i = 0; i < a.count; i++) { const d = Math.abs(GEOS.p.attributes.position.getY(i) - .3); if (d < bd) { bd = d; j = i; } } for (let i = 0; i < u.count; i++) u.setXY(i, a.getX(j) + P.getX(i) * .012, a.getY(j) + P.getY(i) * .012); c.mesh = new T.InstancedMesh(g, c.mk(), c.n); c.mesh.frustumCulled = false; c.mesh.castShadow = k !== 'g'; c.mesh.visible = false; c.mesh.count = 0; root.add(c.mesh); } return c; }
const shards = [], solids = []; let shardMove = 0;
function body(o) { const b = { kind: 0, x: 0, y: 0, z: 0, q: new T.Quaternion(), vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, s: new V3(1, 1, 1), k: 1, pts: null, r: .1, rb: .06, m: 1, ii: 100, G: 11, t: 0, life: 3, still: 0, rest: false, hits: 0, set: null, i: 0, ...o }; shards.push(b); return b; }
/* 补一块实心碎石：size 边长；kind 1 石块（完整碰撞）2 碎屑（小球近似） */
function pebble(color, kind, size, p, v, life) {
  const c = crumb(color); if (c.live >= c.n) return null; c.live++; const f = () => size * rnd(.7, 1.3), s = new V3(f(), f() * .85, f()), r = Math.max(s.x, s.y, s.z), b = body({ kind, set: c, s, r, rb: size * .8, m: size ** 3 * 400, life, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, G: kind === 2 ? 10 : 12 });
  b.q.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); const w = kind === 2 ? 16 : 11; b.wx = rnd(-w, w); b.wy = rnd(-w, w); b.wz = rnd(-w, w); b.ii = 1 / (.42 * r * r); if (kind === 1) { b.pts = chunkP.slice(); for (let i = 0; i < b.pts.length; i += 3) { b.pts[i] *= s.x; b.pts[i + 1] *= s.y; b.pts[i + 2] *= s.z; } } return b;
}
const heavy = (a = .16) => Math.random() < a ? rnd(1.45, 2.1) : 1;                                    // 少数几块飞得特别远，散落才有层次
function shatter(p, dir, pow, spread, up) {
  if (p.type === 'r') up *= .78; if (p.type === 'q') { spread *= 1.3; burst(p.g.position.clone(), 46, 2.4, null, 1.5); }
  const o = p.g.position, h = HT[p.type], sc = p.g.scale.clone(), Q = p.g.quaternion, Y = new T.Quaternion().setFromAxisAngle(new V3(0, 1, 0), p.body.rotation.y), F = fracture(p.type), B = bank(p.type, p.color), QY = Q.clone().multiply(Y), size = clamp(.7 + VAL[p.type] * .045, .7, 1.1), quality = reduced ? .3 : [.5, .75, 1, 1][q];
  for (let i = shards.length - 1; i >= 0; i--) if (shards[i].set === B) shards.splice(i, 1);          // 同一枚还没散尽又碎了：旧的让位
  const sk = new V3(sc.x, Math.max(sc.y, .5), sc.z), hot = solids.find(s => Math.hypot(o.x - s.x, o.z - s.z) < s.r), C = new V3(0, h * .42, 0).multiply(sc).applyQuaternion(Q).addScaledVector(dir, -.16).add(o);      // C 受力点
  const place = (b, off) => { if (hot) { const a = Math.atan2(b.z - hot.z, b.x - hot.x) + rnd(-.3, .3); b.x = hot.x + Math.cos(a) * (hot.r + rnd(.05)); b.z = hot.z + Math.sin(a) * (hot.r + rnd(.05)); b.y = rnd(.08, .35); const s = Math.max(1.5, Math.hypot(b.vx, b.vz)); b.vx = Math.cos(a) * s; b.vz = Math.sin(a) * s; b.vy = Math.abs(b.vy) * .7; } if (Math.random() < .1) return;
    // 预估落点：会飞出棋盘的，九成改落在盘面靠外的几格里，铺满棋盘而不是掉到桌下；剩下一成照旧飞出去
    const tf = 1.18 * (b.vy + Math.sqrt(b.vy * b.vy + 2 * b.G * Math.max(0, b.y))) / b.G; for (const [x, v] of [['x', 'vx'], ['z', 'vz']]) { const e = b[x] + b[v] * tf; if (Math.abs(e) > 4.6 && Math.abs(b[x]) < 4.6) b[v] = (Math.sign(e) * Math.max(Math.abs(b[x]) + .05, 4.55 - 2.6 * Math.random() ** 1.6) - b[x]) / tf; } };
  F.forEach((f, i) => {
    const off = f.c.clone().applyQuaternion(Y).multiply(sc).applyQuaternion(Q), P0 = off.clone().add(o), out = new V3(off.x, 0, off.z); if (out.lengthSq() < 1e-5) out.set(rnd(-1, 1), 0, rnd(-1, 1)); out.normalize(); const hk = .5 + off.y / h, far = heavy() * lerp(1.25, .95, clamp(f.r / .28));
    const v = out.clone().multiplyScalar(spread * rnd(.55, 1.35) * far).addScaledVector(dir, pow * hk * rnd(.55, 1.25)).add(new V3(rnd(-.5, .5), up * rnd(.4, 1.2) * hk * Math.sqrt(far), rnd(-.5, .5))); if (p.type === 'b' && off.y > h * .8) v.y += 3.4;                                   // 象的冠顶高高弹起
    const b = body({ kind: 0, set: B, i, s: sk, x: P0.x, y: Math.max(P0.y, .03), z: P0.z, vx: v.x, vy: v.y, vz: v.z, G: GRAV[p.type], r: f.r, rb: f.r * .5, m: f.r ** 2 * 6, life: rnd(2.5, 3.7), stone: p.color });
    b.q.copy(QY); b.pts = f.pts.slice(); for (let k = 0; k < b.pts.length; k += 3) { b.pts[k] *= sk.x; b.pts[k + 1] *= sk.y; b.pts[k + 2] *= sk.z; } b.ii = 1 / (.4 * f.r * f.r);
    // 转动来自受力点：离得越偏、推得越猛，转得越快
    const e = P0.sub(C), w = e.cross(v).multiplyScalar(5.2 / Math.max(.08, f.r * 2.2) * .28), L = w.length(); w.multiplyScalar(Math.min(1, 17 / (L || 1))); b.wx = w.x + rnd(-3.5, 3.5); b.wy = w.y + rnd(-3.5, 3.5); b.wz = w.z + rnd(-3.5, 3.5); place(b);
  });
  const nC = Math.round(96 * size * quality), nD = Math.round(190 * size * quality), R0 = .16; for (const x of all()) x.at0 = x.g.position.clone();
  for (let i = 0; i < nC + nD; i++) {
    const fine = i >= nC, a = rnd(6.283), y = rnd(.06, .95) * h, rr = R0 * Math.sqrt(Math.random()), off = new V3(Math.cos(a) * rr, y, Math.sin(a) * rr).multiply(sc).applyQuaternion(Q), P0 = off.clone().add(o), hk = .5 + off.y / h, k = heavy(fine ? .22 : .16) * (fine ? 1.35 : 1.12), v = new V3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(spread * rnd(.35, 1.5) * k).addScaledVector(dir, pow * hk * rnd(.4, 1.3) * (fine ? 1.1 : 1)); v.y = up * rnd(.25, 1.45) * hk * Math.sqrt(k);
    const b = pebble(Math.random() < (fine ? .16 : .13) ? 'g' : p.color, fine ? 2 : 1, fine ? .008 + .016 * Math.random() ** 2 : .026 + .042 * Math.random() ** 1.7, P0, v, fine ? rnd(1.8, 3.2) : rnd(2.3, 3.5)); if (b) place(b);
  }
  B.S.visible = B.G.visible = true; p.kill();
}
/* —— 刚体求解 —— 变步长细分，顿帧慢放时也逐帧推进，不会一跳一跳 */
const hits = [], imp = (b, x, y, z, nx, ny, nz, e, mu, ux = 0, uy = 0, uz = 0) => {                    // 在接触点 (x,y,z)（相对质心）沿法线解一次冲量，返回撞击速度
  const px = b.vx + b.wy * z - b.wz * y - ux, py = b.vy + b.wz * x - b.wx * z - uy, pz = b.vz + b.wx * y - b.wy * x - uz, vn = px * nx + py * ny + pz * nz; if (vn >= 0) return 0;
  const cx = y * nz - z * ny, cy = z * nx - x * nz, cz = x * ny - y * nx, j = -(1 + (vn < -.7 ? e : 0)) * vn / (1 + b.ii * (cx * cx + cy * cy + cz * cz)); let tx = px - vn * nx, ty = py - vn * ny, tz = pz - vn * nz; const L = Math.hypot(tx, ty, tz), f = L > 1e-5 ? -Math.min(mu * j, L / (1 + b.ii * (x * x + y * y + z * z))) / L : 0; tx *= f; ty *= f; tz *= f;
  const jx = nx * j + tx, jy = ny * j + ty, jz = nz * j + tz; b.vx += jx; b.vy += jy; b.vz += jz; b.wx += b.ii * (y * jz - z * jy); b.wy += b.ii * (z * jx - x * jz); b.wz += b.ii * (x * jy - y * jx); return -vn;
};
let mute = false; const chime = (b, v, surf) => { if (v > .55 && b.hits < 7 && !mute) { b.hits++; Snd.chip?.(b.kind, surf, v * (b.kind ? 1 : clamp(b.r / .18, .6, 1.3)), clamp(b.x / 6, -1, 1), b.stone === 'b' || b.set === crumbs.b); } };
function solve(b, h, cols) {
  const dr = b.kind === 2 ? 1.0 : b.kind ? .3 : .12, d = Math.exp(-dr * h), dw = Math.exp(-(b.kind ? .5 : .35) * h); b.vy -= b.G * h; b.vx *= d; b.vy *= d; b.vz *= d; b.wx *= dw; b.wy *= dw; b.wz *= dw;
  { const W = b.wx * b.wx + b.wy * b.wy + b.wz * b.wz; if (W > 780) { const k = 28 / Math.sqrt(W); b.wx *= k; b.wy *= k; b.wz *= k; } const U = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz; if (U > 225) { const k = 15 / Math.sqrt(U); b.vx *= k; b.vy *= k; b.vz *= k; } }
  b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; { const q = b.q, k = h * .5, { x, y, z, w } = q; q.set(x + k * (b.wx * w + b.wy * z - b.wz * y), y + k * (b.wy * w + b.wz * x - b.wx * z), z + k * (b.wz * w + b.wx * y - b.wy * x), w - k * (b.wx * x + b.wy * y + b.wz * z)).normalize(); }
  let touch = false; const ax = Math.abs(b.x), az = Math.abs(b.z), near = ax < EDGE + b.r && az < EDGE + b.r;
  if (b.y - b.r < (near ? 0 : TABLE)) {
    if (b.kind === 2) {                                                                              // 碎屑：小球弹跳，落稳后顺着速度滚一小段
      const on = ax < EDGE && az < EDGE, fl = (on ? 0 : TABLE) + b.r * .62; if (b.y < fl && !(on && b.y < -.12)) { const v = -b.vy; b.y = fl; touch = true; if (v > .55) { chime(b, v, on ? (ax > 4.04 || az > 4.04 ? 1 : 0) : 1); b.vy = v * rnd(.28, .46); const s = rnd(.62, .85), a = rnd(-.35, .35), c = Math.cos(a) * s, e = Math.sin(a) * s, x = b.vx; b.vx = x * c - b.vz * e; b.vz = x * e + b.vz * c; } else { b.vy = 0; const f = Math.exp(-4.5 * h); b.vx *= f; b.vz *= f; const r = Math.max(.012, b.r); b.wx = lerp(b.wx, b.vz / r, .3); b.wz = lerp(b.wz, -b.vx / r, .3); b.wy *= .9; } }
    } else {
      const P = b.pts, { x, y, z, w } = b.q; let deep = 0, dx = 0, dz = 0, top = 0, surf = 0;
      for (let i = 0; i < P.length; i += 3) {
        const X = P[i], Y = P[i + 1], Z = P[i + 2], tx = 2 * (y * Z - z * Y), ty = 2 * (z * X - x * Z), tz = 2 * (x * Y - y * X), rx = X + w * tx + y * tz - z * ty, ry = Y + w * ty + z * tx - x * tz, rz = Z + w * tz + x * ty - y * tx, gx = b.x + rx, gy = b.y + ry, gz = b.z + rz, ex = EDGE - Math.abs(gx), ez = EDGE - Math.abs(gz), on = ex > 0 && ez > 0, dep = (on ? 0 : TABLE) - gy; if (dep <= 0) continue; touch = true;
        if (on && dep > .1 && Math.min(ex, ez) < dep) { const nx = ex < ez ? Math.sign(gx) : 0, nz = nx ? 0 : Math.sign(gz); top = Math.max(top, imp(b, rx, ry, rz, nx, 0, nz, .3, .4)); if (nx) dx = nx * Math.max(Math.abs(dx), ex); else dz = nz * Math.max(Math.abs(dz), ez); surf = 1; }
        else { deep = Math.max(deep, dep); top = Math.max(top, imp(b, rx, ry, rz, 0, 1, 0, .36, .42)); if (!on || ex < 1.06 || ez < 1.06) surf = 1; }
      }
      b.y += deep * .85; b.x += dx * .5; b.z += dz * .5; if (top) { chime(b, top, surf); if (!b.kind && top > 2.7 && b.hits < 2 && b.r > .12) hits.push([b, top]); }
      if (touch) { const f = Math.exp(-2.6 * h); b.wx *= f; b.wy *= f; b.wz *= f; b.vx *= Math.exp(-1.1 * h); b.vz *= Math.exp(-1.1 * h); }
    }
  }
  // 站着的棋子：按轮廓把碎片弹开。棋子移动时会把碎片扫走
  if (b.t > .09 && b.y < 2) for (const c of cols) {
    const dx = b.x - c.x, dz = b.z - c.z, lim = c.R + b.rb; if (dx > lim || dx < -lim || dz > lim || dz < -lim) continue; const y = (b.y - c.y) / c.h; if (y < -.05 || y > 1) continue; const u = clamp(y) * 16, k = Math.min(15, u | 0), R = (c.p[k] + (c.p[k + 1] - c.p[k]) * (u - k)) * c.s + b.rb, L = Math.hypot(dx, dz); if (L >= R) continue;
    let nx = dx / (L || 1), nz = dz / (L || 1), ny = clamp((c.p[Math.max(0, k - 1)] - c.p[Math.min(16, k + 2)]) * c.s / (3 * c.h / 16), -.8, 1.2) * .8; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const v = imp(b, -nx * b.rb, -ny * b.rb, -nz * b.rb, nx, ny, nz, .42, .25, c.vx, c.vy, c.vz); const pen = Math.min(R - L, 2.6 * h); b.x += nx * pen; b.z += nz * pen; if (v) chime(b, v * .9, 2); b.rest = false; b.still = 0;
  }
  const E2 = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz + (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz) * b.r * b.r; if (touch && E2 < (b.kind === 2 ? .012 : .035)) { b.still += h; if (b.still > .14) { b.rest = true; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; } } else b.still = 0;
}
const cellMap = new Map();
function mingle(h) {                                                                                 // 碎片之间：同一格和相邻格里两两相撞
  cellMap.clear(); const S = .24, key = (i, j) => i * 512 + j; for (const b of shards) { if (b.kind === 2 || b.t < .11 || b.k < .9) continue; const k = key(Math.floor(b.x / S) + 128, Math.floor(b.z / S) + 128), l = cellMap.get(k); l ? l.push(b) : cellMap.set(k, [b]); }
  const pair = (a, b) => { if (a.rest && b.rest) return; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, R = a.rb + b.rb, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= R * R || d2 < 1e-9) return; const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz, M = a.m + b.m, ka = b.m / M, kb = a.m / M, pen = Math.min(R - d, 1.6 * h);
    if (!a.rest) { a.x -= nx * pen * ka; a.y -= ny * pen * ka; a.z -= nz * pen * ka; } if (!b.rest) { b.x += nx * pen * kb; b.y += ny * pen * kb; b.z += nz * pen * kb; } if (vn >= 0) return; const j = -(1 + (vn < -.6 ? .3 : 0)) * vn; for (const [o, k, s] of [[a, ka, -1], [b, kb, 1]]) { if (o.rest) { if (j * k < .45) continue; o.rest = false; o.still = 0; } o.vx += s * nx * j * k; o.vy += s * ny * j * k; o.vz += s * nz * j * k; if (vn < -.5) { const t = Math.min(3, j * k * 1.4) * s; o.wx += nz * t; o.wz -= nx * t; } } if (vn < -.8) chime(a.kind ? a : b, -vn * .8, 0); };
  for (const [k, l] of cellMap) { for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) pair(l[i], l[j]); for (const o of [1, 511, 512, 513]) { const m = cellMap.get(k + o); if (m) for (const a of l) for (const b of m) pair(a, b); } }
}
const mS = new T.Matrix4(), pS = new V3(), sS = new V3();
function stepShards(dt) {
  shardMove = 0; if (!shards.length) return; const n = Math.max(1, Math.min(6, Math.ceil(dt / .0085))), h = dt / n, cols = [];
  for (const p of all()) { const g = p.g, o = g.position, s = Math.min(g.scale.x, g.scale.z), l = p.at0 || (p.at0 = o.clone()), k = dt > 1e-5 ? 1 / Math.max(dt, .004) : 0, cv = x => clamp(x * k, -5, 5); if (g.visible && s > .4 && !p.fallen && o.y < 1.6) cols.push({ x: o.x, y: o.y, z: o.z, s, h: HT[p.type] * g.scale.y, p: fracture(p.type).prof, R: .5 * s, vx: cv(o.x - l.x), vy: cv(o.y - l.y), vz: cv(o.z - l.z) }); l.copy(o); }
  for (const s of solids) cols.push({ x: s.x, y: 0, z: s.z, s: 1, h: s.h, p: s.p || (s.p = new Float32Array(17).fill(s.r)), R: s.r, vx: 0, vy: 0, vz: 0 });
  for (let k = 0; k < n; k++) { for (const b of shards) { b.t += h; if (!b.rest) solve(b, h, cols); else for (const c of cols) if ((c.vx || c.vz) && Math.hypot(b.x - c.x, b.z - c.z) < c.R + b.rb && b.y < c.y + .5) { b.rest = false; b.still = 0; } } } mingle(dt);
  // 大块重重砸地：再崩下一小撮
  while (hits.length) { const [b, v] = hits.pop(), m = Math.min(4, v * .6 | 0); for (let i = 0; i < m; i++) { const a = rnd(6.283), s = rnd(.5, 1.5); pebble(b.stone, i ? 2 : 1, i ? rnd(.008, .018) : rnd(.022, .036), pS.set(b.x, Math.max(.03, b.y - b.r * .4), b.z), { x: b.vx * .5 + Math.cos(a) * s, y: rnd(.5, .22 * v + .7), z: b.vz * .5 + Math.sin(a) * s }, rnd(1.3, 2.2)); } mote({ p: new V3(b.x, .04, b.z), v: new V3(rnd(-.3, .3), .25, rnd(-.3, .3)), life: .45, s: .05, a: .5 }); }
  let j = 0; for (const k in crumbs) crumbs[k].u = 0;
  for (const b of shards) {
    const f = (b.t - b.life) / .55; if (f > 0) { b.k = Math.max(0, 1 - E.in2(clamp(f))); if (Math.random() < (b.kind === 0 ? .2 : b.kind === 1 ? .05 : .012)) mote({ p: new V3(b.x, b.y, b.z), v: new V3(rnd(-.3, .3), rnd(.3, 1), rnd(-.3, .3)), life: rnd(.4, .9), s: rnd(.02, .05), a: .8 }); }
    if (!b.rest || f > 0) shardMove++; const dead = f >= 1; mS.compose(pS.set(b.x, b.y, b.z), b.q, sS.copy(b.s).multiplyScalar(dead ? 1e-4 : Math.max(b.k, 1e-3)));
    if (b.kind === 0) { b.set.S.setMatrixAt(b.i, mS); b.set.G.setMatrixAt(b.i, mS); } else if (!dead) b.set.mesh.setMatrixAt(b.set.u++, mS);
    if (!dead) shards[j++] = b;
  }
  shards.length = j; for (const k in crumbs) { const c = crumbs[k], m = c.mesh; c.live = c.u; if (m) { m.count = c.u; m.visible = c.u > 0; m.instanceMatrix.needsUpdate = true; } } const live = new Set(shards.map(b => b.set)); for (const k in banks) { const v = live.has(banks[k]); banks[k].S.visible = banks[k].G.visible = v; }
}
function clearShards() { shards.length = 0; solids.length = 0; shardMove = 0; for (const k in banks) banks[k].S.visible = banks[k].G.visible = false; for (const k in crumbs) crumbs[k].live = 0; for (const k in crumbs) if (crumbs[k].mesh) { crumbs[k].mesh.count = 0; crumbs[k].mesh.visible = false; } }
const hurryShards = () => { for (const b of shards) b.life = Math.min(b.life, b.t + rnd(.35)); };             // 下一步棋开始：地上的碎片提前化尘
/* 预热：把碎片用到的网格放到台面下画一遍 */
async function warmShards(types = 'prnbqk', nap = async () => {}) { const L = []; mS.compose(pS.set(0, -6, 0), qd.identity(), sS.setScalar(.01)); for (const t of types) { for (const c of 'wb') { const b = bank(t, c); for (const m of [b.S, b.G]) { for (let i = 0; i < fracture(t).length; i++) m.setMatrixAt(i, mS); m.visible = true; L.push(m); } } await nap(); } for (const k in crumbs) { const m = crumb(k).mesh; m.setMatrixAt(0, mS); m.count = 1; m.visible = true; L.push(m); } return () => { if (!shards.length) L.forEach(m => { m.visible = false; if (m.isInstancedMesh) m.count = 0; }); }; }
/* 碰撞代码先空跑几轮，让浏览器把它编译好，第一次碎裂就不会慢半拍 */
async function drill(nap) { for (let r = 0; r < 5; r++) { await nap(); if (shards.length) return; mute = true; try { const F = fracture('p'), B = bank('p', 'w'); F.forEach((f, i) => body({ set: B, i, x: rnd(-.4, .4), y: rnd(.1, 1), z: rnd(-.4, .4), vx: rnd(-3, 3), vy: rnd(3), vz: rnd(-3, 3), wx: rnd(-9, 9), wz: rnd(-9, 9), pts: f.pts, r: f.r, rb: f.r * .5, m: .2, ii: 1 / (.4 * f.r * f.r), life: 9, stone: 'w' })); for (let i = 0; i < 160; i++) pebble('w', i % 3 ? 2 : 1, i % 3 ? .015 : .04, { x: rnd(-.4, .4), y: rnd(.1, 1), z: rnd(-.4, .4) }, { x: rnd(-3, 3), y: rnd(3), z: rnd(-3, 3) }, 9); for (let i = 0; i < 34; i++) stepShards(1 / 60); } catch (e) { console.warn(e); } mute = false; clearShards(); } }
const qd = new T.Quaternion();
function stepFx(dt) {
  stepShards(dt);
  const L = dust.list; let j = 0;
  for (let i = 0; i < L.length; i++) {
    const m = L[i]; if (m.d > 0) { m.d -= dt; } else { m.t += dt; if (m.t >= m.life) continue; }
    const k = m.t / m.life;
    if (m.p0) { const e = E.io2(k), a = 1 - e; m.p.set(a * a * m.p0.x + 2 * a * e * m.c.x + e * e * m.p1.x, a * a * m.p0.y + 2 * a * e * m.c.y + e * e * m.p1.y, a * a * m.p0.z + 2 * a * e * m.c.z + e * e * m.p1.z); }
    else { m.v.multiplyScalar(Math.exp(-dt * (m.low ? 4.5 : 2.4))); m.v.y -= (m.low ? .2 : 2.2) * dt; m.p.addScaledVector(m.v, dt); if (m.p.y < .02) { m.p.y = .02; m.v.y *= -.3; } }
    L[j] = m; dust.p[j * 3] = m.p.x; dust.p[j * 3 + 1] = m.p.y; dust.p[j * 3 + 2] = m.p.z; dust.a[j] = m.a * (m.p0 ? Math.sin(Math.PI * clamp(k * .9 + .1)) : 1 - k * k); dust.s[j] = m.s; j++;
  }
  L.length = j; dg.setDrawRange(0, j); if (j) for (const n of ['position', 'al', 'sz']) dg.attributes[n].needsUpdate = true; pts.visible = j > 0;
}

/* ---------- 局面 ---------- */
let pieces = {}, trophies = { w: [], b: [] }, side = 'w', fallen = null;
const props = new T.Group(); root.add(props); let dimT = 1, dimV = 1, fxOn = true;
const all = () => [...Object.values(pieces), ...trophies.w, ...trophies.b];
const slot = (c, i) => new V3((c === 'w' ? 1 : -1) * (-3.78 + i * .54), 0, (c === 'w' ? 1 : -1) * 4.36);
function addTrophy(by, type, i) {
  const p = makePiece(type, by === 'w' ? 'b' : 'w'); p.trophy = true; p.k = .5; p.g.scale.setScalar(.5); p.g.position.copy(slot(by, i)); p.body.rotation.y += Math.PI; p.sync(); trophies[by].push(p); return p;
}
function setPosition(map, caps) {
  tweens.forEach(t => { t.fn(1); t.res(); }); tweens = []; self.SX.reset();
  all().forEach(p => p.kill()); clearShards(); props.clear(); dimT = 1; pieces = {}; trophies = { w: [], b: [] }; fallen = null; flash.intensity = 0; U.uLs.value.set(0, 0, 0);
  for (const s in map) { const p = makePiece(map[s][1], map[s][0]); p.sq = s; p.g.position.copy(sq(s)); p.sync(); pieces[s] = p; }
  for (const c of 'wb') [...caps[c]].forEach((t, i) => addTrophy(c, t, i));
  wake(1);
}
const settle = (p, ax, k) => { p.tv.x += ax.x * k; p.tv.y += ax.z * k; };

const WT = { p: .55, n: .85, b: .7, r: 1.15, q: 1, k: 1.1 }, VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function land(p, k, at) {
  Snd.place(p.type, k); wave(at.x, at.z, .55 * k * WT[p.type] + .1, 5.5); skirt(at, Math.round(14 * k * WT[p.type] + 5), 1.5 * k + .5); quake(.018 * k * WT[p.type]);
}
/* 每种棋子有自己的走法性格 */
async function travel(p, to, dropped) {
  const g = p.g.position, a = g.clone(), d = new V3(to.x - a.x, 0, to.z - a.z), dist = d.length(); if (dist > .001) d.divideScalar(dist);
  if (dropped || dist < .4) { Snd.whoosh(.12, .3); await tw(.13, t => { g.lerpVectors(a, to, t); g.y = a.y * (1 - t); }, E.in2); land(p, 1, to); settle(p, d, 1.2); return; }
  const y0 = a.y, S = {
    p: { h: .2, t: .24, e: E.io, lean: .10 }, n: { h: 1.35, t: .46, e: E.io2, lean: -.34 }, b: { h: .1, t: .26 + dist * .03, e: E.io, lean: .2 },
    r: { h: .035, t: .34 + dist * .04, e: E.io, lean: .035 }, q: { h: .5, t: .44 + dist * .03, e: E.io, lean: .1 }, k: { h: .16, t: .44, e: E.io2, lean: .03 },
  }[p.type];
  if (y0 < .1 && p.type !== 'r') await tw(.09, t => { g.y = lerp(y0, S.h * .5, t); }, E.out2);
  if ('brq'.includes(p.type) && dist > 1.2) trace(a, to, p.type === 'r' ? .75 : .95, S.t);
  if (p.type === 'r') Snd.slide(S.t); else Snd.whoosh(S.t, p.type === 'n' ? .7 : .35);
  const y1 = g.y; let last = 0;
  await tw(S.t, t => {
    const e = S.e(t); g.x = lerp(a.x, to.x, e); g.z = lerp(a.z, to.z, e);
    const arc = p.type === 'n' ? Math.sin(Math.PI * Math.min(1, t * .94 + .02)) * S.h : S.h;
    g.y = p.type === 'n' ? Math.max(arc, y1 * (1 - t)) : lerp(y1, S.h, Math.min(1, t * 2));
    const l = Math.sin(Math.PI * 2 * t) * S.lean; p.tilt.set(d.x * l, d.z * l);
    if (p.type === 'q') { p.yaw = E.io(t) * Math.PI * 2; if (t - last > .035) { last = t; mote({ p: g.clone().add(new V3(rnd(-.15, .15), rnd(.1, 1), rnd(-.15, .15))), v: new V3(0, rnd(.1, .4), 0), life: .7, s: rnd(.03, .055), a: .7 }); } }
    if (p.type === 'r') { quake(.006 * Math.sin(Math.PI * t)); if (t - last > .06) { last = t; skirt(g, 2, .5); } }
  });
  p.yaw = 0; const y2 = g.y; await tw(.075, t => { g.y = y2 * (1 - t); }, E.in2);
  g.copy(to); land(p, 1, to); settle(p, d, p.type === 'n' ? 2.2 : 1.1);
}
function blow(p, v, at, d, dirK = 1, spread = 1, up = 1) {
  const w = clamp(.45 + VAL[v.type] * .075, 0, 1.1), y = v.g.position.y;
  Snd.capture(p.type, v.type); shatter(v, d, 2.6 * dirK * (.7 + w * .5), 1.1 * spread, 3.1 * up * (.75 + w * .35));
  burst(at.clone().setY(y), Math.round(36 + w * 60), 2.2 + w * 1.6, d.clone().multiplyScalar(.6 * dirK)); wave(at.x, at.z, .9 + w * .9, 8);
  flash.position.copy(at).setY(y + .42); tw(.42, t => { flash.intensity = (1 - t) * (4 + w * 6); }, E.out2);
  quake(.045 + .05 * w); kick(d, 1.1 + w * 1.4); hitstop(.055 + .06 * w); self.SX.onBlow?.(p, v, at, d, w, y, dirK);
}

/* ---------- 绝技 ----------
   每种棋子按距离、按对手身份触发不同的招式。道具一律是鎏金，和碎片内壁同一种材质；
   命中仍走 blow()，所以原来的碎裂、金尘、音效都在。 */
const gilt = new T.MeshStandardMaterial({ color: 0xf0c069, metalness: 1, roughness: .22, emissive: 0xffa640, emissiveIntensity: .16 });
const stone = new T.MeshPhysicalMaterial({ color: 0x123c31, roughness: .3, clearcoat: .6, clearcoatRoughness: .1 });
const boltCore = new T.MeshBasicMaterial({ color: new T.Color(3.2, 2.7, 1.8), transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending });
const boltGlow = new T.MeshBasicMaterial({ color: new T.Color(1, .55, .16), transparent: true, opacity: .2, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending });
const mesh = (g, m = gilt) => { const o = new T.Mesh(g, m); o.castShadow = true; return o; };
const kit = (...a) => () => { const g = new T.Group(); for (const [geo, y, m, rx = 0, x = 0] of a) { const o = mesh(geo, m); o.position.set(x, y, 0); o.rotation.x = rx; g.add(o); } return g; };
// 道具都以 +Y 为“尖端”方向，用 point() 指过去
const fl = new T.PlaneGeometry(.16, .3), gFl = gilt.clone(); gFl.side = T.DoubleSide;
const flat = new T.ConeGeometry(.085, 1.15, 4).scale(1, 1, .32), MAKE = {
  arrow: () => { const g = kit([new T.CylinderGeometry(.016, .016, 1.25, 8), 0], [new T.ConeGeometry(.062, .24, 4), .72])(); for (let i = 0; i < 3; i++) { const f = new T.Mesh(fl, gFl), h = new T.Group(); f.position.set(.07, -.5, 0); h.rotation.y = i * 2.094; h.add(f); g.add(h); } return g; },
  sword: kit([flat, .55], [new T.BoxGeometry(.4, .055, .08), -.04], [new T.CylinderGeometry(.026, .03, .26, 8), -.18], [new T.SphereGeometry(.05, 12, 8), -.33]),
  spear: kit([new T.CylinderGeometry(.02, .026, 1.7, 8), 0], [new T.ConeGeometry(.08, .42, 4).scale(1, 1, .5), 1.03], [new T.TorusGeometry(.045, .02, 6, 16).rotateX(Math.PI / 2), .82]),
  ball: kit([new T.SphereGeometry(.17, 24, 16), 0]),
  seal: kit([new T.RoundedBoxGeometry(1.02, .42, 1.02, 4, .05), .21], [new T.CylinderGeometry(.24, .34, .2, 24), .5], [new T.SphereGeometry(.23, 24, 16), .72]),
};
const colG = new T.CylinderGeometry(.13, .2, 1, 6).translate(0, .5, 0), capG = new T.CylinderGeometry(.05, .14, .16, 6).translate(0, 1.06, 0);
const pillar = () => { const g = new T.Group(); g.add(mesh(colG, stone), mesh(capG)); return g; };
const UP = new V3(0, 1, 0), point = (o, d) => o.quaternion.setFromUnitVectors(UP, d.clone().normalize());
const prop = k => { const o = MAKE[k](); props.add(o); return o; };
async function form(o, d = .2) { const p = o.position; for (let i = 0; i < 16; i++) mote({ p: p.clone().add(new V3(rnd(-.5, .5), rnd(-.4, .5), rnd(-.5, .5))), v: new V3(0, .2, 0), life: rnd(.2, .5), s: rnd(.02, .045), a: .8 }); await tw(d, t => o.scale.setScalar(Math.max(.001, E.back(t)))); }
function melt(o, d = .3, n = 26) { o.updateMatrixWorld(true); for (let i = 0; i < n; i++) mote({ p: new V3(rnd(-.12, .12), rnd(-.6, .8), rnd(-.12, .12)).applyMatrix4(o.matrixWorld), v: new V3(rnd(-.5, .5), rnd(.2, 1.1), rnd(-.5, .5)), life: rnd(.4, .9), s: rnd(.025, .06), a: 1 }); return tw(d, t => o.scale.setScalar(Math.max(.001, 1 - t)), E.in2).then(() => props.remove(o)); }
const gather = (c, n, r, d) => { for (let i = 0; i < n; i++) { const a = rnd(6.283), q = c.clone().add(new V3(Math.cos(a) * r * rnd(.5, 1), rnd(-.5, .9) * r * .6, Math.sin(a) * r * rnd(.5, 1))); q.y = Math.max(.05, q.y); mote({ p: q.clone(), p0: q, c: q.clone().lerp(c, .5).add(new V3(rnd(-.4, .4), rnd(.1, .6), rnd(-.4, .4))), p1: c.clone(), life: d * rnd(.6, 1), d: rnd(0, d * .4), s: rnd(.025, .055), a: 1 }); } };
const spark = (at, y, k = 8) => { flash.position.set(at.x, y, at.z); tw(.2, t => { flash.intensity = k * (1 - t); }, E.out2); };
/* 闪电：折线每 45 毫秒重画一次，带分叉 */
function bolt(a, b, w = .03, life = .2) {
  const path = (p, q, n, j) => { const o = [p.clone()], L = p.distanceTo(q); for (let i = 1; i < n; i++) o.push(p.clone().lerp(q, i / n).add(new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(L * j))); o.push(q.clone()); return o; };
  const core = new T.Mesh(new T.BufferGeometry(), boltCore.clone()), glow = new T.Mesh(new T.BufferGeometry(), boltGlow.clone()); core.frustumCulled = glow.frustumCulled = false; props.add(core, glow);
  const draw = () => {
    const main = path(a, b, 13, .035), L = [[main, 1]]; for (let i = 0; i < 4; i++) { const s = main[2 + Math.floor(rnd(9))], e = s.clone().add(new V3(rnd(-1, 1), rnd(-1.1, .1), rnd(-1, 1)).multiplyScalar(1.1)); L.push([path(s, e, 5, .07), .45]); }
    for (const [m, k] of [[core, w], [glow, w * 7]]) { const P = [], I = []; for (const [pts2, f] of L) for (let i = 0; i < pts2.length - 1; i++) { const p = pts2[i], q = pts2[i + 1], n = q.clone().sub(p).cross(cam.position.clone().sub(p)).normalize().multiplyScalar(k * f), o = P.length / 3; for (const [x, g] of [[p, 1], [p, -1], [q, 1], [q, -1]]) P.push(x.x + n.x * g, x.y + n.y * g, x.z + n.z * g); I.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } m.geometry.setAttribute('position', new T.Float32BufferAttribute(P, 3)); m.geometry.setIndex(I); }
  };
  let last = 0; draw(); return tw(life, t => { if ((t - last) * life > .045) { last = t; draw(); } const o = 1 - t * t; core.material.opacity = o; glow.material.opacity = o * .2; }).then(() => { props.remove(core, glow); core.geometry.dispose(); glow.geometry.dispose(); core.material.dispose(); glow.material.dispose(); });
}
/* 居合：棋子被斜切成两半。切面方向固定，两半沿切面滑开 */
R.localClippingEnabled = true;
const cutN = new V3(.55, 1, .2).normalize(), cutP = [new T.Plane(cutN.clone(), 0), new T.Plane(cutN.clone().negate(), 0)], CUT = {};
for (const c of 'wb') CUT[c] = cutP.map(p => { const f = MAT[c].clone(), g = goldIn.clone(); f.clippingPlanes = g.clippingPlanes = [p]; return [f, g]; });

const arrive = async (p, to) => { await travel(p, to); };
const dread = (v, d, k, t) => { const n = rnd(99); return tw(t, x => { const e = Math.min(1, x * 3) * (x > .85 ? (1 - x) / .15 : 1) * .022, w = k * smooth5(x); v.tilt.set(d.x * w + nz(now * 13, n) * e, d.z * w + nz(now * 13, n + 1) * e); }); };
const SIG = {
  bolt: { name: '雷罚', async run(p, v, to, at, d) {
    const g = p.g.position, y = g.y, top = at.clone().setY(8.5), head = () => g.clone().setY(g.y + HT.b); dimT = .42; Snd.storm(.5); gather(head(), 34, 1.2, .42); dread(v, d, .12, .5);
    await tw(.42, t => { g.y = lerp(y, .5, t); p.tilt.set(-d.x * .2 * t, -d.z * .2 * t); }, E.out3);
    Snd.zap(); bolt(head(), at.clone().setY(HT[v.type]), .02, .2); spark(at, 1.4, 5); await wait(.14);
    Snd.thunder(); bolt(top, at.clone().setY(.1), .05, .34); bolt(top.clone().add(new V3(1.2, 0, -.8)), at.clone().setY(.4), .028, .22); dimT = 1; dimV = 1.35; blow(p, v, at, d, .5, 1.9, 1.35); quake(.12);
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + rnd(.5); bolt(at.clone().setY(.05), at.clone().add(new V3(Math.cos(a) * 1.5, .05, Math.sin(a) * 1.5)), .012, rnd(.15, .4)); }
    await wait(.26); await arrive(p, to); } },
  arrow: { name: '金箭', async run(p, v, to, at, d, dist) {
    const g = p.g.position, y = g.y, a = prop('arrow'), hy = Math.min(1.0, HT[v.type] * .62), o = g.clone().addScaledVector(d, .35).setY(1.15), aim = at.clone().setY(hy).sub(o); a.position.copy(o); point(a, aim); form(a, .16); Snd.bow(.4); dread(v, d, .14, .42);
    const n = aim.clone().normalize(); await tw(.42, t => { a.position.copy(o).addScaledVector(n, -.45 * E.out2(t)).add(new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(.012 * t)); g.y = lerp(y, .2, t); p.tilt.set(-d.x * .16 * t, -d.z * .16 * t); });
    Snd.loose(); trace(g, at, 1.5, .12); const s = a.position.clone(), e = at.clone().setY(hy); p.tv.x += d.x * 3; await tw(.07 + dist * .014, t => { a.position.lerpVectors(s, e, t); mote({ p: a.position.clone(), v: new V3(rnd(-.2, .2), rnd(-.1, .2), rnd(-.2, .2)), life: .5, s: .05, a: 1 }); });
    blow(p, v, at, d, 1.9, .7, .9); tw(.13, t => { a.position.copy(e).addScaledVector(n, 1.1 * t); }, E.out2).then(() => melt(a, .2, 34)); await wait(.18); await arrive(p, to); } },
  cannon: { name: '攻城炮', async run(p, v, to, at, d, dist) {
    const g = p.g.position; dread(v, d, .1, .5); Snd.charge(.34); gather(g.clone().setY(1.2), 26, .9, .3); await tw(.32, t => { g.y = 0; p.g.scale.set(1 + .07 * t, 1 - .13 * t, 1 + .07 * t); });
    const b = prop('ball'), s = g.clone().setY(1.2), e = at.clone().setY(.5), h = 1.1 + dist * .16; b.position.copy(s); Snd.cannon(); spark(s, 1.5, 7); quake(.05); burst(s.clone().addScaledVector(d, .2), 26, 1.8, d); wave(g.x, g.z, .7, 6); p.g.scale.setScalar(1); tw(.22, t => { const k = Math.sin(Math.PI * t) * .2; p.tilt.set(-d.x * k, -d.z * k); });
    await tw(.3 + dist * .02, t => { b.position.lerpVectors(s, e, t); b.position.y += Math.sin(Math.PI * t) * h; for (let i = 0; i < 2; i++) mote({ p: b.position.clone().add(new V3(rnd(-.08, .08), rnd(-.08, .08), rnd(-.08, .08))), v: new V3(0, .15, 0), life: rnd(.3, .6), s: rnd(.04, .08), a: .9 }); });
    props.remove(b); blow(p, v, at, d, 1.2, 1.8, 1.4); burst(at, 50, 3.4, null, 1.3); quake(.11); await wait(.22); await arrive(p, to); } },
  rift: { name: '地裂', async run(p, v, to, at, d, dist) {
    const g = p.g.position, y = g.y; await tw(.16, t => { g.y = lerp(y, .75, t); }, E.out2); await tw(.08, t => { g.y = .75 * (1 - t); }, E.in3); land(p, 1.3, g.clone()); quake(.07); dread(v, d, .16, .3); Snd.rift(.1 + dist * .1);
    const n = Math.round(dist * 2.2), side = new V3(-d.z, 0, d.x), o = g.clone();
    for (let i = 1; i <= n; i++) { const f = i / n, c = pillar(), end = i === n, h = end ? 1.15 : rnd(.35, .6); c.position.copy(o).lerp(at, .12 + f * .88).addScaledVector(side, end ? 0 : rnd(-.16, .16)).setY(-1.3); point(c, new V3(d.x * .35 + rnd(-.18, .18), 1, d.z * .35 + rnd(-.18, .18))); c.rotateY(rnd(3)); c.scale.set(end ? 1.5 : 1, h, end ? 1.5 : 1); props.add(c);
      tw(.07, t => { c.position.y = lerp(-h, 0, t); }, E.out3).then(() => wait(.2 + (1 - f) * .08)).then(() => tw(.3, t => { c.position.y = -1.4 * h * t; }, E.in2)).then(() => props.remove(c)); skirt(c.position, 6, 1.2); quake(.03 + .03 * f); if (!end) await wait(.045); }
    await tw(.06, t => { v.g.position.y = .55 * t; }); blow(p, v, at, d, .8, 1.3, 1.7); await wait(.42); await arrive(p, to); } },
  swords: { name: '剑雨', async run(p, v, to, at, d) {
    const g = p.g.position, y = g.y, B = []; dimT = .6; Snd.charge(.4); tw(.5, t => { g.y = lerp(y, .55, E.out2(t)); p.yaw = E.io(t) * Math.PI * 2; }); dread(v, d, .1, .6);
    for (let i = 0; i < 5; i++) { const s = prop('sword'), a = i * 1.2566 + .5, k = i === 4 ? 0 : 1; s.position.copy(at).add(new V3(Math.cos(a) * .85 * k, 3 + i * .12, Math.sin(a) * .85 * k)); s.e = at.clone().add(new V3(Math.cos(a) * .3 * k, k ? .75 : HT[v.type] * .8, Math.sin(a) * .3 * k)); point(s, s.e.clone().sub(s.position)); form(s, .2); Snd.ring(i); B.push(s); await wait(.055); }
    await wait(.16);
    for (let i = 0; i < 5; i++) { const s = B[i], a = s.position.clone(), end = i === 4; if (end) await wait(.06); await tw(end ? .075 : .055, t => s.position.lerpVectors(a, s.e, t), E.in2); if (!end) { Snd.blade(i); quake(.028); spark(at, .8, 3); burst(s.e, 7, 1.3); v.tilt.set(rnd(-.09, .09), rnd(-.09, .09)); } }
    dimT = 1; blow(p, v, at, d, .4, 1.9, 1.2); B.forEach(s => melt(s, .3, 14)); p.yaw = 0; await wait(.2); await arrive(p, to); } },
  duel: { name: '万剑归宗', async run(p, v, to, at, d) {
    const g = p.g.position, y = g.y, B = [], c = at.clone().setY(.95); dimT = .38; Snd.storm(.8); tw(.7, t => { g.y = lerp(y, .8, E.out2(t)); p.yaw = E.io(t) * Math.PI * 4; }); tw(.9, t => { v.g.position.y = .35 * E.out2(Math.min(1, t * 1.4)); v.yaw = -t * t * 5; });
    for (let i = 0; i < 12; i++) { const s = prop('sword'); s.a = i / 12 * 6.283; s.h = i % 2; B.push(s); form(s, .25); Snd.ring(i % 6); }
    const put = (r, w) => B.forEach(s => { const a = s.a + w * (s.h ? 1 : -1), R1 = r * (s.h ? .8 : 1); s.position.set(c.x + Math.cos(a) * R1, c.y + r * (s.h ? .95 : .55), c.z + Math.sin(a) * R1); point(s, c.clone().sub(s.position)); });
    await tw(.85, t => put(1.75 + .2 * t, t * t * 4.2)); Snd.hush(); await tw(.12, () => {}); await tw(.09, t => put(lerp(1.95, .5, t), 4.2), E.in3);
    for (let i = 0; i < 4; i++) Snd.blade(i); dimT = 1; dimV = 1.4; blow(p, v, at, d, .3, 2.6, 1.7); burst(c, 90, 4.2, null, 1.2); wave(at.x, at.z, 2, 5); quake(.13); hitstop(.16); B.forEach(s => melt(s, .35, 12)); p.yaw = 0; v.yaw = 0; await wait(.36); await arrive(p, to); } },
  stomp: { name: '三踏', async run(p, v, to, at, d) {
    const g = p.g.position, H = HT[v.type]; let a = g.clone(), sy = 1; Snd.whoosh(.3, .8);
    for (let i = 0; i < 3; i++) { const h = [.7, .75, 1.7][i], y0 = a.y, y1 = H * sy, T0 = [.3, .22, .34][i]; await tw(T0, t => { g.x = lerp(a.x, at.x, t); g.z = lerp(a.z, at.z, t); g.y = lerp(y0, y1, t) + Math.sin(Math.PI * t) * h; const l = -Math.cos(Math.PI * t) * .3; p.tilt.set(d.x * -l, d.z * -l); if (i === 2) p.yaw = E.io(t) * Math.PI * 2; }, i === 2 ? E.in2 : E.lin);
      if (i < 2) { Snd.place('r', 1.2); Snd.crack(i); quake(.05 + .02 * i); wave(at.x, at.z, .7 + i * .3, 6); spark(at, y1, 4); burst(at.clone().setY(y1), 16, 1.6); skirt(at, 14, 1.8); const s0 = sy; sy -= .14; tw(.07, t => { const k = lerp(s0, sy, t); v.g.scale.set(1 + (1 - k) * .35, k, 1 + (1 - k) * .35); v.tilt.set(rnd(-.05, .05), rnd(-.05, .05)); }); a = g.clone(); } }
    p.yaw = 0; blow(p, v, at, d, .2, 2.6, .9); quake(.12); const b = g.y; await tw(.1, t => { g.y = b * (1 - t); p.tilt.multiplyScalar(1 - t); }, E.in2); g.copy(to); land(p, 1.5, to); settle(p, d, 2.4); } },
  whirl: { name: '旋风', async run(p, v, to, at, d) {
    const g = p.g.position, a = g.clone(), s = Math.atan2(a.z - at.z, a.x - at.x), r0 = Math.hypot(a.x - at.x, a.z - at.z); Snd.whoosh(.6, 1); Snd.slide(.55);
    await tw(.62, t => { const k = s + t * 8.4, r1 = lerp(r0, .62, E.out2(Math.min(1, t * 2.4))); g.set(at.x + Math.cos(k) * r1, .25 + t * 1.65, at.z + Math.sin(k) * r1); p.yaw = -(k - s); p.tilt.set(Math.cos(k) * -.2, Math.sin(k) * -.2); v.yaw = -t * t * 9; v.g.position.y = .3 * t; for (let i = 0; i < 3; i++) { const q = k - rnd(.7); mote({ p: new V3(at.x + Math.cos(q) * r1, g.y * rnd(.1, 1) + .1, at.z + Math.sin(q) * r1), v: new V3(-Math.sin(q) * 1.6, .5, Math.cos(q) * 1.6), life: rnd(.3, .7), s: rnd(.03, .06), a: 1 }); } }, E.io2);
    p.yaw = 0; v.yaw = 0; const b = g.clone(), e = at.clone().setY(HT[v.type] * .5); await tw(.09, t => g.lerpVectors(b, e, t), E.in3); blow(p, v, at, d, .3, 2.5, 1.3); await tw(.1, t => { g.y = e.y * (1 - t); p.tilt.multiplyScalar(1 - t); }, E.in2); g.copy(to); land(p, 1.2, to); settle(p, d, 2); } },
  seal: { name: '王印', async run(p, v, to, at, d) {
    const g = p.g.position, y = g.y, s = prop('seal'); dimT = .5; s.position.copy(at).setY(3.3); form(s, .26); Snd.promote(); dread(v, d, .06, .5); await tw(.4, t => { g.y = lerp(y, .35, E.out2(t)); s.rotation.y = (1 - E.out3(t)) * 3.1; s.position.y = 3.3 + .25 * t; });
    const H = HT[v.type]; await tw(.17, t => { s.position.y = lerp(3.55, .1, t); const k = clamp((s.position.y) / H, .06, 1); v.g.scale.set(1 + (1 - k) * .35, k, 1 + (1 - k) * .35); }, E.in4);
    Snd.seal(); dimT = 1; blow(p, v, at, d, .2, 2.9, .75); wave(at.x, at.z, 2.2, 4.5); quake(.14); skirt(at, 50, 3); hitstop(.12); await wait(.3); melt(s, .32, 60); await wait(.12); await arrive(p, to); } },
  launch: { name: '以下克上', async run(p, v, to, at, d) {
    const g = p.g.position, a = g.clone(), n = at.clone().addScaledVector(d, -.5); Snd.charge(.26); dread(v, d, -.06, .2); await tw(.2, t => { g.lerpVectors(a, a.clone().addScaledVector(d, -.22), t); g.y = 0; p.tilt.set(-d.x * .26 * t, -d.z * .26 * t); }, E.out2);
    const b = g.clone(); trace(b, at, 1.2, .1); await tw(.09, t => { g.lerpVectors(b, n, t); const l = lerp(-.26, .3, t); p.tilt.set(d.x * l, d.z * l); }, E.in3);
    Snd.uppercut(); quake(.09); kick(new V3(0, 1, 0), 1.6); hitstop(.1); spark(at, .5, 7); burst(at, 30, 2, d); wave(at.x, at.z, 1.2, 8); const c = g.clone();
    tw(.16, t => { g.lerpVectors(c, to, t); p.tilt.multiplyScalar(1 - t); }, E.out2).then(() => { g.copy(to); land(p, 1, to); });
    await tw(.52, t => { v.g.position.y = 3.1 * t; v.tilt.set(d.x * t * 5.2, d.z * t * 5.2); v.yaw = t * 4; mote({ p: v.g.position.clone().add(new V3(rnd(-.2, .2), rnd(0, .8), rnd(-.2, .2))), v: new V3(0, -.4, 0), life: .6, s: .05, a: 1 }); }, E.out3); await wait(.05);
    Snd.firework(); blow(p, v, at, d, .25, 3, .7); burst(at.clone().setY(3.5), 130, 4.6, null, .8); hitstop(.09); await wait(.25); } },
  spear: { name: '长枪', async run(p, v, to, at, d) {
    const g = p.g.position, a = g.clone(), s = prop('spear'), side = new V3(-d.z, 0, d.x).multiplyScalar(.24), hy = .62, put = k => { s.position.copy(g).add(side).addScaledVector(d, k).setY(g.y + hy); }; point(s, d.clone().multiplyScalar(1).setY(.03)); put(.2); form(s, .16); Snd.ring(1); dread(v, d, .12, .3);
    await tw(.26, t => { g.lerpVectors(a, a.clone().addScaledVector(d, -.16), t); g.y = .12 * t; p.tilt.set(-d.x * .2 * t, -d.z * .2 * t); put(.2 - .4 * t); }, E.out2); const b = g.clone(), e = at.clone().addScaledVector(d, -.8).setY(.1); Snd.loose();
    await tw(.085, t => { g.lerpVectors(b, e, t); const l = lerp(-.2, .3, t); p.tilt.set(d.x * l, d.z * l); put(lerp(-.2, .55, t)); }, E.in3); Snd.blade(2); blow(p, v, at, d, 1.7, .8, 1); tw(.1, t => put(.55 + .35 * t), E.out2).then(() => melt(s, .22, 30)); await wait(.12); const c = g.clone(); await tw(.14, t => { g.lerpVectors(c, to, t); p.tilt.multiplyScalar(1 - t); }, E.out2); g.copy(to); land(p, 1, to); settle(p, d, 1.5); } },
  slice: { name: '擦身斩', async run(p, v, to, at, d0) {
    const g = p.g.position, a = g.clone(), d = to.clone().sub(a).setY(0).normalize(); dimT = .55; Snd.charge(.22); await tw(.24, t => { g.y = .08 * t; p.tilt.set(-d.x * .24 * t, -d.z * .24 * t); }, E.out2); const b = g.clone();
    Snd.slice(); trace(a, to, 1.6, .06); await tw(.075, t => { g.lerpVectors(b, to, t); p.tilt.set(d.x * .3, d.z * .3); }); g.copy(to); Snd.place('p', .6); settle(p, d, -1);
    const o = v.g.position, L = new V3().crossVectors(cutN, new V3(0, 0, 1)).normalize(), m = at.clone().setY(HT[v.type] * .5); if (!self.SX.pick) bolt(m.clone().addScaledVector(L, -.75), m.clone().addScaledVector(L, .75), .014, .16); await wait(.3); dimT = 1;
    cutP[0].setFromNormalAndCoplanarPoint(cutN, m); cutP[1].setFromNormalAndCoplanarPoint(cutN.clone().negate(), m); const H = CUT[v.color].map(ms => { const h = new T.Group(); ms.forEach(x => h.add(new T.Mesh(GEOS[v.type], x))); h.position.copy(o); h.rotation.y = v.body.rotation.y; props.add(h); return h; }), slip = new V3(1, 0, 0).addScaledVector(cutN, -cutN.x).normalize(); v.g.visible = false; Snd.crack(1);
    await tw(.34, t => { H[0].position.copy(o).addScaledVector(slip, .32 * t); H[1].position.copy(o).addScaledVector(slip, -.03 * t); }, E.in2); H.forEach(h => props.remove(h)); blow(p, v, at, slip.clone().setY(0), .5, 1.2, .8); await wait(.12); } },
};
/* 沿刀痕剖成两半：返回两半的网格和滑开的方向 */
function cleave(v, at) { const o = v.g.position, m = at.clone().setY(HT[v.type] * .5); cutP[0].setFromNormalAndCoplanarPoint(cutN, m); cutP[1].setFromNormalAndCoplanarPoint(cutN.clone().negate(), m); const halves = CUT[v.color].map(ms => { const h = new T.Group(); ms.forEach(x => h.add(new T.Mesh(GEOS[v.type], x))); h.position.copy(o); h.rotation.y = v.body.rotation.y; props.add(h); return h; }); v.g.visible = false; return { halves, slip: new V3(1, 0, 0).addScaledVector(cutN, -cutN.x).normalize() }; }
function signature(p, v, m) {
  if (!fxOn || reduced) return null; const a = sq(m.from), b = sq(m.capSq), n = Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)), big = v.type === 'q' || v.type === 'r';
  if (self.SX.pick) return self.SX.pick(p, v, m, n);
  switch (p.type) {
    case 'b': return n >= 4 ? 'bolt' : n >= 2 ? 'arrow' : null;
    case 'r': return n >= 4 ? 'cannon' : n >= 2 ? 'rift' : null;
    case 'q': return v.type === 'q' ? 'duel' : n >= 3 ? 'swords' : null;
    case 'n': return big ? 'stomp' : v.type !== 'p' ? 'whirl' : null;
    case 'k': return 'seal';
    case 'p': return m.capSq !== m.to ? 'slice' : big ? 'launch' : v.type !== 'p' ? 'spear' : null;
  }
}
async function perform(id, p, v, to, at, m) {
  const g = p.g.position, o = sq(m.from), a = g.clone(); if (a.distanceTo(o) > .6) { Snd.whoosh(.16, .5); await tw(.17, t => { g.lerpVectors(a, o, t); g.y = lerp(a.y, .1, t) + Math.sin(Math.PI * t) * .3; }, E.io2); }   // 拖拽吃子：先回到起点再出招
  const d = new V3(at.x - g.x, 0, at.z - g.z), dist = d.length(); d.divideScalar(dist || 1);
  const n = steppers.length; try { await SIG[id].run(p, v, to, at, d, dist); }
  catch (e) { console.error(e); steppers.length = Math.min(steppers.length, n); self.SX.reset(); props.clear(); if (v.g.parent) blow(p, v, at, d); p.g.position.copy(to); }          // 万一某一招中途出错，也要把这步棋走完
  finally { dimT = 1; p.g.scale.setScalar(1); p.g.visible = true; p.yaw = 0; self.SX.done?.(); self.Scene.onSigEnd?.(); }
}
/* 吃子：蓄势 → 出击 → 顿帧 → 碎裂 → 归位；每种棋子的出手方式不同 */
async function strike(p, v, to, at, dropped) {
  const g = p.g.position, a = g.clone(), d = new V3(at.x - a.x, 0, at.z - a.z), dist = d.length(); if (dist > .05) d.divideScalar(dist); else d.set(0, 0, p.color === 'w' ? -1 : 1);
  const type = dropped ? 'n' : p.type, near = at.clone().addScaledVector(d, -Math.min(.62, dist * .6)); let dirK = 1, up = 1, spread = 1;
  Snd.charge({ r: .28, b: .32, n: .5, q: .55, k: .5 }[type] || .34);
  if (type === 'r') {                                   // 车：贴地撞过去
    await tw(.28, t => { g.x = a.x - d.x * .16 * t; g.z = a.z - d.z * .16 * t; }, E.out2);
    trace(a, at, 1.1, .2); Snd.slide(.22); const b = g.clone(); await tw(.15 + dist * .022, t => { g.lerpVectors(b, near, t); g.y = 0; p.tilt.set(d.x * .12 * t, d.z * .12 * t); quake(.02 * t); }, E.in3); dirK = 1.7; up = .75; spread = .7;
  } else if (type === 'b') {                            // 象：一道斜线划过，后发先至
    trace(a, at, 1.6, .3); await tw(.32, t => { g.y = lerp(a.y, .3, t); p.tilt.set(-d.x * .24 * t, -d.z * .24 * t); }, E.out3);
    const b = g.clone(), c = near.clone().setY(.22); Snd.whoosh(.16, 1); await tw(.1 + dist * .012, t => { g.lerpVectors(b, c, t); const l = lerp(-.24, .42, t); p.tilt.set(d.x * l, d.z * l); }, E.in2); dirK = 1.45; spread = .8;
  } else if (type === 'n') {                            // 马：跃起，从正上方踏下
    const top = at.clone().setY(2.15); Snd.whoosh(.5, .9);
    await tw(dropped ? .2 : .5, t => { g.x = lerp(a.x, top.x, t); g.z = lerp(a.z, top.z, t); g.y = lerp(a.y, top.y, E.out2(t)); const l = -.36 * Math.sin(Math.PI * t); p.tilt.set(d.x * l, d.z * l); }, E.out2);
    await tw(.12, t => { g.y = 2.15 + .05 * Math.sin(Math.PI * t); }); await tw(.13, t => { g.y = lerp(2.15, HT[v.type] * .55, t); }, E.in3); dirK = .25; spread = 2.3; up = .8;
  } else if (type === 'q') {                            // 后：旋身升起，再俯冲
    trace(a, at, 1.3, .5); const c = near.clone().setY(1.0); Snd.whoosh(.5, .8);
    await tw(.52, t => { g.lerpVectors(a, c, t); g.y = lerp(a.y, 1.0, E.out2(t)); p.yaw = t * Math.PI * 2; if (Math.random() < .6) mote({ p: g.clone().add(new V3(rnd(-.2, .2), rnd(.1, 1.2), rnd(-.2, .2))), v: new V3(0, .3, 0), life: .8, s: rnd(.03, .06), a: .8 }); }, E.io2); p.yaw = 0;
    await tw(.14, t => { p.tilt.set(-d.x * .2 * t, -d.z * .2 * t); }, E.io2); const b = g.clone(), e = at.clone().addScaledVector(d, -.3).setY(.3); await tw(.1, t => { g.lerpVectors(b, e, t); const l = lerp(-.2, .4, t); p.tilt.set(d.x * l, d.z * l); }, E.in3); dirK = 1.15; spread = 1.3; up = 1.2;
  } else {                                              // 兵、王：抬手，近身一击
    const k = type === 'k', c = near.clone().addScaledVector(d, -.12).setY(k ? .55 : .42); await tw(k ? .42 : .34, t => { g.lerpVectors(a, c, t); g.y = lerp(a.y, c.y, E.out2(t)); p.tilt.set(-d.x * .2 * t, -d.z * .2 * t); }, E.out2);
    if (k) await wait(.08); const b = g.clone(); await tw(.09, t => { g.lerpVectors(b, near, t); g.y = lerp(b.y, .15, t); const l = lerp(-.2, .34, t); p.tilt.set(d.x * l, d.z * l); }, E.in2); spread = k ? 1.5 : 1;
  }
  blow(p, v, at, d, dirK, spread, up);
  const b = g.clone(), t0 = p.tilt.clone(); await wait(.06); await tw(.24, t => { g.lerpVectors(b, to, t); g.y = b.y * (1 - E.in3(t)); p.tilt.set(t0.x * (1 - t), t0.y * (1 - t)); }, E.out2);
  g.copy(to); land(p, 1.15, to); settle(p, d, 2);
}
async function trophy(by, type, from) {
  const i = trophies[by].length, p = addTrophy(by, type, i), to = p.g.position.clone(); p.g.scale.setScalar(.001); p.k = 0; p.sync(); await wait(.5);
  stream(from, to, 46 + VAL[type] * 6, .85); await wait(.62); Snd.trophy(i);
  await tw(.42, t => { const s = .5 * E.back(t); p.g.scale.setScalar(Math.max(.001, s)); p.k = s; p.g.position.y = .32 * (1 - E.out3(t)); p.yaw = (1 - E.out3(t)) * 3; });
  p.g.position.y = 0; p.yaw = 0; wave(to.x, to.z, .4, 3); skirt(to, 8, .6);
}
async function promote(p, type) {
  Snd.promote(); const at = p.g.position.clone(); wave(at.x, at.z, 1.4, 4); flash.position.copy(at).setY(1.4); tw(1.5, t => { flash.intensity = 14 * Math.sin(Math.PI * t); });
  for (let i = 0; i < 110; i++) { const a = rnd(6.283), r = rnd(.3, .75); mote({ p: at.clone().add(new V3(Math.cos(a) * r, 0, Math.sin(a) * r)), v: new V3(-Math.cos(a) * .7, rnd(1.6, 4), -Math.sin(a) * .7), life: rnd(.6, 1.2), d: rnd(.35), s: rnd(.03, .07), a: 1 }); }
  await tw(.55, t => { p.g.scale.set(1 - t * .9, 1 + t * .5, 1 - t * .9); p.yaw = t * 5; }, E.in3);
  p.kill(); const q = makePiece(type, p.color); q.sq = p.sq; q.g.position.copy(at); pieces[p.sq] = q;
  await tw(.8, t => { const s = Math.max(.02, E.back(t)); q.g.scale.setScalar(s); q.k = s; q.yaw = (1 - E.out3(t)) * -6; q.g.position.y = .5 * (1 - E.out3(t)); });
  q.g.position.y = 0; q.yaw = 0; q.g.scale.setScalar(1); land(q, 1.1, at);
}
async function topple(color, soft) {
  const p = Object.values(pieces).find(x => x.type === 'k' && x.color === color); if (!p || p.fallen) return;
  const s = p.sq, f = s.charCodeAt(0) - 97, r = +s[1] - 1; let best = [1, 0], bs = -9;
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const F = f + x, Q = r + y, o = F < 0 || F > 7 || Q < 0 || Q > 7 ? -2 : pieces['abcdefgh'[F] + (Q + 1)] ? -1 : 1; if (o + Math.random() * .3 > bs) { bs = o + .3; best = [x, y]; } }
  const d = new V3(best[0], 0, -best[1]).normalize(), ax = new V3(d.z, 0, -d.x), at = p.g.position.clone(), piv = at.clone().addScaledVector(d, .35), off = d.clone().multiplyScalar(-.35), q = new T.Quaternion(); p.fallen = true; fallen = p; p.lock = true;
  const put = a => { q.setFromAxisAngle(ax, a); p.g.quaternion.copy(q); p.g.position.copy(piv).add(off.clone().applyQuaternion(q)); };
  await tw(.55, t => put(Math.sin(t * 7) * .06 * t + .1 * t)); await tw(.42, t => put(lerp(.1, 1.7, t)), E.in3);
  Snd.fall(1); quake(.05); wave(at.x + d.x, at.z + d.z, 1.2, 6); skirt(at.clone().addScaledVector(d, 1.2), 26, 1.6);
  await tw(.2, t => put(1.7 - Math.sin(Math.PI * t) * .11)); Snd.fall(.35); await tw(.12, t => put(1.7 - Math.sin(Math.PI * t) * .035));
  if (!soft) await wait(.1);
}
function glory(color) {                                // 将杀：胜方棋子依次亮起
  Snd.victory(); const own = Object.values(pieces).filter(p => p.color === color).sort((a, b) => a.g.position.x - b.g.position.x);
  own.forEach((p, i) => wait(.25 + i * .07).then(() => { const o = p.g.position; wave(o.x, o.z, .6, 3.5); for (let j = 0; j < 14; j++) mote({ p: o.clone().add(new V3(rnd(-.3, .3), rnd(0, .4), rnd(-.3, .3))), v: new V3(rnd(-.15, .15), rnd(.8, 2.6), rnd(-.15, .15)), life: rnd(.8, 1.6), s: rnd(.03, .06), a: 1 }); }));
}
async function playMove(m) {
  wake(6); hurryShards(); const p = pieces[m.from]; if (!p) return; const to = sq(m.to); delete pieces[m.from]; p.lock = true; hold = null;
  if (m.captured) { const v = pieces[m.capSq]; delete pieces[m.capSq]; pieces[m.to] = p; p.sq = m.to; if (v) { const at = sq(m.capSq); v.lock = true; const id = signature(p, v, m); if (id) { self.Scene.onSig?.(SIG[id].name); await perform(id, p, v, to, at, m); } else await strike(p, v, to, at, m.dropped); trophy(m.color, m.captured, at); } else await travel(p, to, m.dropped); }
  else { pieces[m.to] = p; p.sq = m.to; await travel(p, to, m.dropped); }
  p.lock = false;
  if (m.castle) { const r = pieces[m.castle.from]; if (r) { delete pieces[m.castle.from]; pieces[m.castle.to] = r; r.sq = m.castle.to; const a = r.g.position.clone(), b = sq(m.castle.to); r.lock = true; Snd.whoosh(.5, .5); await tw(.54, t => { r.g.position.lerpVectors(a, b, E.io2(t)); r.g.position.y = Math.sin(Math.PI * t) * 1.75; }); r.g.position.copy(b); land(r, 1.25, b); r.lock = false; } }
  if (m.promo) await promote(p, m.promo);
  if (m.check && !m.mate) { Snd.check(); quake(.02); }
}

/* ---------- 高亮、悬停、拖拽 ---------- */
let hold = null, hover = null, checkSq = null, checkK = 0;
const cell = s => ((56 - s.charCodeAt(1)) * 8 + s.charCodeAt(0) - 97) * 4;
function marks({ last = [], sel, legal = [], caps = [], check, cursor }) {
  hlT.fill(0); last.forEach(s => { hlT[cell(s)] = 1; }); legal.forEach(s => { hlT[cell(s) + 1] = 1; }); caps.forEach(s => { hlT[cell(s) + 2] = 1; });
  if (cursor) hlT[cell(cursor) + 3] = .6; if (sel) hlT[cell(sel) + 3] = 1; checkSq = check || null; if (check) { const p = sq(check); U.uC.value.x = p.x; U.uC.value.y = p.z; } wake(1.2);
}
const ray = new T.Raycaster(), nd = new T.Vector2(), plane = new T.Plane(new V3(0, 1, 0), 0), hitP = new V3();
function aim(x, y) { nd.set(x / W * 2 - 1, 1 - y / H * 2); ray.setFromCamera(nd, cam); return ray.ray; }
const ca = new V3(), cb = new V3(), c1 = new V3(), c2 = new V3();
function pick(x, y) {                                   // {piece: 光标压在哪枚棋子上, square: 光标落在哪一格}
  const r = aim(x, y); let best = null, bd = 1e9;
  for (const s in pieces) { const p = pieces[s]; if (p.lock) continue; ca.copy(p.g.position).setY(p.g.position.y + .1); cb.copy(ca).setY(ca.y + HT[p.type] - .28); const d = r.distanceSqToSegment(ca, cb, c1, c2), R0 = .27; if (d < R0 * R0) { const q = c1.distanceTo(r.origin); if (q < bd) { bd = q; best = s; } } }
  const h = r.intersectPlane(plane, hitP); return { piece: best, square: h ? name(h.x, h.z) : null };
}
function grab(s) { hold = s && pieces[s] ? { p: pieces[s], s, x: null } : null; if (hold) Snd.lift(); wake(1); }
function drag(x, y) { if (!hold) return null; const r = aim(x, y); const h = r.intersectPlane(new T.Plane(new V3(0, 1, 0), -.35), hitP); if (!h) return null; hold.x = clamp(h.x, -5, 5); hold.z = clamp(h.z, -5, 5); wake(1); return name(hold.x, hold.z); }
function release() { hold = null; wake(1); }

/* ---------- 相机 ---------- */
let W = 1, H = 1, ins = { t: 64, b: 72, l: 12, r: 12 }, az = 0, azT = 0, pol = .7, polT = .7, zoom = 1, zoomT = 1, orb = 0, orbT = 0, polU = null, ov = 0, dist = 20, menu = true, spin = 0, px = 0, py = 0, pxT = 0, pyT = 0;
const base = () => polU !== null && !menu ? polU : W / H > 1.05 ? .8 : W / H > .75 ? .62 : .47;
const corners = []; for (const x of [-5.02, 5.02]) for (const z of [-5.02, 5.02]) corners.push(new V3(x, 0, z)); for (const x of [-3.5, 3.5]) for (const z of [-3.5, 3.5]) corners.push(new V3(x, 1.5, z));
const tv = new V3();
/* 镜头演出：机位一层层叠上去，每层用最小加加速度曲线淡入。前一层没走完就换下一层，速度和加速度也都连续；
   绕着被摄主体走弧线，不会穿过棋子。最后一层是玩家自己的视角，走完就把镜头还回去。 */
const cine = { on: true, k: 0, L: [], p: new V3(), l: new V3(), fov: 27, home: 1 }, cm = new T.Matrix4(), ce = new V3(), cf = new V3();
const smooth5 = x => x * x * x * (x * (x * 6 - 15) + 10), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/* s：{p, l, fov}，不给就回到玩家视角。drift：到位之后仍缓慢环绕、推近，画面不会死住 */
function shot(s, dur, { yaw = 0, push = 0, ease = smooth5 } = {}) { if (reduced || !cine.on) return; if (!s && !cine.L.length) return; cine.L.push({ s, dur: Math.max(.05, dur), t: 0, yaw, push, ease }); }
function stepCam(dt) { const L = cine.L; for (const o of L) o.t += dt; let n = -1; for (let i = L.length - 1; i >= 0; i--) if (L[i].t >= L[i].dur) { n = i; break; } if (n >= 0) { if (L[n].s) L.splice(0, n); else L.splice(0, n + 1); } if (!L.length) cine.k = 0; }
function mixCam(o, b, w, yaw, push) {
  ce.copy(o.p).sub(o.l); cf.copy(b.p).sub(b.l); const ra = ce.length(), rb = cf.length() * Math.exp(-push), pa = Math.asin(clamp(ce.y / ra, -1, 1)), pb = Math.asin(clamp(cf.y / (rb * Math.exp(push)), -1, 1)), ya = Math.atan2(ce.x, ce.z), yb = Math.atan2(cf.x, cf.z) + yaw;
  const y = ya + wrap(yb - ya) * w, e = lerp(pa, pb, w), r = ra * (rb / ra) ** w; o.l.lerp(b.l, w); o.p.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)).multiplyScalar(r).add(o.l); if (o.p.y < .3) o.p.y = .3; o.fov = lerp(o.fov, b.fov, w);
}
const eye = { p: new V3(), l: new V3(), fov: 27 };
function place() {
  const P = pol, A0 = az + (menu ? spin + orb : 0), A1 = az + orb + (menu ? spin : 0); let A = A0, ox = 0, oy = 0; dist = 24;
  const aw = Math.max(120, W - ins.l - ins.r), ah = Math.max(120, H - ins.t - ins.b); cam.aspect = W / H; cam.clearViewOffset(); cam.updateProjectionMatrix();
  const set = d => { cam.position.set(Math.sin(A) * Math.sin(P) * d, Math.cos(P) * d, Math.cos(A) * Math.sin(P) * d); cam.up.set(P < .05 ? -Math.sin(A) : 0, P < .05 ? 0 : 1, P < .05 ? -Math.cos(A) : 0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); };
  for (let i = 0; i < 6; i++) { set(dist); let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const v of corners) { tv.copy(v).project(cam); a = Math.min(a, tv.x); b = Math.max(b, tv.x); c = Math.min(c, tv.y); e = Math.max(e, tv.y); } const sx = (b - a) / 2 * W / aw, sy = (e - c) / 2 * H / ah; ox = (a + b) / 2; oy = (c + e) / 2; const k = Math.max(sx, sy); if (Math.abs(k - 1) < .002) break; dist *= k; }
  // 绕行时距离只随角度平滑变化，不会一转就忽远忽近
  A = A1; dist *= 1 + (menu ? 0 : .2 * Math.abs(Math.sin(2 * orb)) ** 1.5); set(dist * zoom);
  { let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const v of corners) { tv.copy(v).project(cam); a = Math.min(a, tv.x); b = Math.max(b, tv.x); c = Math.min(c, tv.y); e = Math.max(e, tv.y); } const k = clamp((zoom - .4) / .6); ox = (a + b) / 2 * k * zoom; oy = (c + e) / 2 * k * zoom; }
  const cx = (ins.l + aw / 2) - W / 2, cy = (ins.t + ah / 2) - H / 2;
  cam.setViewOffset(W, H, ox * W / 2 / zoom - cx, -oy * H / 2 / zoom - cy, W, H); 
  tv.set(px * .22, py * .12, 0).applyQuaternion(cam.quaternion); eye.p.copy(cam.position).add(tv); eye.l.set(0, 0, 0); cine.p.copy(eye.p); cine.l.copy(eye.l); cine.fov = 27; let home = 1;
  for (let i = 0; i < cine.L.length; i++) { const o = cine.L[i], w = i === 0 && o.t >= o.dur ? 1 : o.ease(clamp(o.t / o.dur)), g = 2.6 * (1 - Math.exp(-o.t / 2.6)); mixCam(cine, o.s || eye, w, o.yaw * g, o.push * g); home = lerp(home, o.s ? 0 : 1, w); }
  cine.k = 1 - home; cine.home = home; const sk = shake * lerp(.9, 1.2, home), nt = clk * 17;
  cam.position.copy(cine.p).addScaledVector(punch, 1); if (shake > .0004) cam.position.add(tv.set(nz(nt, 1), nz(nt, 2), nz(nt, 3)).multiplyScalar(sk)); cam.fov = cine.fov;
  tv.copy(cine.l).addScaledVector(punch, .55); cm.lookAt(cam.position, tv, home > .999 ? cam.up : UPV); cam.quaternion.setFromRotationMatrix(cm); if (shake > .0004 && cine.k > .01) cam.quaternion.multiply(qd.setFromAxisAngle(ZV, nz(nt * .8, 4) * sk * .09));
  if (cam.view) { cam.view.offsetX *= home; cam.view.offsetY *= home; }
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}
const UPV = new V3(0, 1, 0), ZV = new V3(0, 0, 1);

/* ---------- 画质与渲染 ----------
   q：3 超清（低分屏超采样 1.5 倍） 2 原生分辨率、4 倍抗锯齿 1 略降分辨率、2 倍抗锯齿 0 省电。
   画面 → 泛光（逐级缩小再放大） → 色调映射、冲击波、锐化，一次合成。
   画面停下来时用亚像素抖动连叠 8 帧，越停越清楚，不需要重建缓冲。 */
const FIN = {
  uniforms: { tDiffuse: { value: null }, tBloom: { value: null }, bl: { value: .30 }, mixK: { value: 1 }, toneMappingExposure: { value: 1 }, px: { value: new T.Vector2() }, asp: { value: 1 }, sharp: { value: .55 }, ca: { value: 0 }, rad: { value: 0 }, foc: { value: new T.Vector2(.5, .5) }, white: { value: 0 }, mono: { value: 0 }, tint: { value: new T.Color(1, .93, .8) }, rip: { value: [new T.Vector4(), new T.Vector4()] } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `
varying vec2 vUv; uniform sampler2D tDiffuse,tBloom; uniform float bl,mixK; uniform vec2 px,foc; uniform float asp,sharp,ca,rad,white,mono; uniform vec3 tint; uniform vec4 rip[2];
#include <tonemapping_pars_fragment>
vec3 tm(vec2 u){ return clamp(ACESFilmicToneMapping(texture2D(tDiffuse,u).rgb+texture2D(tBloom,u).rgb*bl),0.,1.); }
void main(){
  vec2 u=vUv; vec2 d=u-foc;
  for(int i=0;i<2;i++){ if(rip[i].w>.0005){ vec2 q=(u-rip[i].xy)*vec2(asp,1.); float r=length(q); float k=(r-rip[i].z)/.075; u-=normalize(q+1e-5)/vec2(asp,1.)*rip[i].w*k*exp(-k*k)*1.6; } }
  vec3 c;
  vec2 o=d*ca;
  #define SMP(q) (ca>.0004?vec3(tm((q)+o).r,tm(q).g,tm((q)-o).b):tm(q))
  if(rad>.001){ c=vec3(0.); float w=0.; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); for(int i=0;i<9;i++){ float t=(float(i)+j)/9.; float k=1.-t*.6; c+=SMP(u-d*rad*t)*k; w+=k; } c/=w; }
  else c=SMP(u);
  // 对比度自适应锐化：平坦处不动，边缘和纹理收紧，不出白边
  { vec3 n=tm(u+vec2(0.,px.y)),s=tm(u-vec2(0.,px.y)),e=tm(u+vec2(px.x,0.)),w=tm(u-vec2(px.x,0.)); vec3 mn=min(c,min(min(n,s),min(e,w))),mx=max(c,max(max(n,s),max(e,w)));
    vec3 k=sqrt(clamp(min(mn,1.-mx)/max(mx,1e-4),0.,1.))*(-1./mix(8.,5.,sharp))*step(.001,sharp); c=clamp((c+(n+s+e+w)*k)/(1.+4.*k),0.,1.); }
  c=mix(c,vec3(smoothstep(.22,.80,dot(c,vec3(.3,.6,.1)))),mono); c=min(mix(c*(1.+white*2.2),tint,white*white),1.);
  gl_FragColor=vec4(mix(c*12.92,1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,c)),mixK);
}`,
};
const fin = new T.ShaderMaterial({ ...FIN, uniforms: FIN.uniforms, toneMapped: false, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor });
const quad = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)).setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))), qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
const FSV = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fsm = (u, f, o = {}) => new T.ShaderMaterial({ uniforms: u, vertexShader: FSV, fragmentShader: 'varying vec2 vUv;' + f, toneMapped: false, depthTest: false, depthWrite: false, ...o });
const draw = (m, t) => { quad.material = m; R.setRenderTarget(t); R.render(qs, qc); };
const downM = fsm({ t: { value: null }, px: { value: new T.Vector2() }, first: { value: 0 } }, `uniform sampler2D t;uniform vec2 px;uniform float first;
vec3 s(vec2 o){vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(60.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.95,1.35,l)/(1.+l*.16);}return c;}
void main(){vec3 c=s(vec2(0.))*4.+s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.));gl_FragColor=vec4(c/8.,1.);}`);
const upM = fsm({ t: { value: null }, px: { value: new T.Vector2() }, k: { value: 1 } }, `uniform sampler2D t;uniform vec2 px;uniform float k;
void main(){vec3 c=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){float w=(i==0?2.:1.)*(j==0?2.:1.);c+=texture2D(t,vUv+vec2(i,j)*px).rgb*w;}gl_FragColor=vec4(c/16.*k,1.);}`, { blending: T.AdditiveBlending, transparent: true });
const copyM = fsm({ t: { value: null } }, 'uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,vUv).rgb,1.);}');
let q = 2, main = null, refl, acc = null, mips = [], still = 0, pref = 'auto', RW = 1, RH = 1; const forced = self.__q;
R.shadowMap.autoUpdate = false; let shadowKey = 0;
function build() {
  main?.dispose(); refl?.dispose(); acc?.dispose(); mips.forEach(m => m.dispose()); acc = null; still = 0;
  const native = devicePixelRatio || 1, cap = [1.4e6, 2.6e6, 5.2e6, 9e6][q]; let dpr = q === 3 ? Math.min(Math.max(native, 1.5), 2.5) : Math.min(native, 2) * [.74, .87, 1][q]; dpr = Math.max(Math.min(1, native) * (q ? .8 : .66), Math.min(dpr, Math.sqrt(cap / (W * H)))); R.setPixelRatio(dpr); R.setSize(W, H, false);
  const w = RW = Math.max(1, Math.round(W * dpr)), h = RH = Math.max(1, Math.round(H * dpr)), hf = { type: T.HalfFloatType }; refl = new T.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), hf); main = new T.WebGLRenderTarget(w, h, { ...hf, samples: [0, 2, 4, 4][q] });
  mips = []; for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && Math.min(a, b) > 6; i++, a >>= 1, b >>= 1) mips.push(new T.WebGLRenderTarget(a, b, { ...hf, depthBuffer: false }));
  fin.uniforms.px.value.set(1 / w, 1 / h); fin.uniforms.asp.value = W / H; fin.uniforms.sharp.value = q ? .55 : .8; U.uRes.value.set(w, h); U.uRefl.value = refl.texture; U.uReflK.value = q ? 1 : 0; dm.uniforms.h.value = h * .5; wake(1);
}
const bgc = scene.background;
function shadows() {                                       // 没有东西挪动就不重画阴影
  let k = Math.round(rig.rotation.y * 2000) + shards.length * 7.31; for (const p of all()) { const o = p.g.position, r = p.g.rotation, c = p.g.scale; k += (o.x * 3.17 + o.y * 7.77 + o.z * 5.31 + r.x * 2.3 + r.y * 4.1 + r.z * 1.7 + c.x * 6.1 + c.y * 9.7) * (1 + p.g.id % 97) + (p.g.visible ? 1.7 : 0); }
  if (shardMove || Math.abs(k - shadowKey) > .002 || self.SX.casts()) { shadowKey = k; R.shadowMap.needsUpdate = true; }
}
function world() {
  shadows();
  if (q && mirror) {                                       // 石面倒影：把棋子上下翻转画一遍
    stat.visible = under.visible = false; root.scale.y = -1; root.updateMatrixWorld(true); scene.background = null; pts.visible = false; const nu = R.shadowMap.needsUpdate; R.shadowMap.needsUpdate = false;
    self.SX.mir.value = 1; R.setRenderTarget(refl); R.setClearColor(0, 0); R.clear(); R.render(scene, cam); self.SX.mir.value = 0;
    R.shadowMap.needsUpdate = nu; root.scale.y = 1; root.updateMatrixWorld(true); stat.visible = under.visible = true; scene.background = bgc; pts.visible = dust.list.length > 0;
  }
  R.setRenderTarget(main); R.render(scene, cam);
}
function render(n = 0) {                                   // n：静止画面的第几次叠加
  world(); const D = downM.uniforms, V = upM.uniforms, L = mips.length, ac = R.autoClear; R.autoClear = false;
  for (let i = 0; i < L; i++) { const s = i ? mips[i - 1] : main; D.t.value = s.texture; D.px.value.set(1 / s.width, 1 / s.height); D.first.value = i ? 0 : 1; draw(downM, mips[i]); }
  for (let i = L - 1; i > 0; i--) { V.t.value = mips[i].texture; V.px.value.set(1 / mips[i].width, 1 / mips[i].height); V.k.value = .92; draw(upM, mips[i - 1]); }
  fin.uniforms.tDiffuse.value = main.texture; fin.uniforms.tBloom.value = L ? mips[0].texture : null; fin.uniforms.mixK.value = n ? 1 / n : 1;
  if (n) { acc ??= new T.WebGLRenderTarget(RW, RH, { type: T.HalfFloatType, depthBuffer: false }); draw(fin, acc); copyM.uniforms.t.value = acc.texture; draw(copyM, null); } else draw(fin, null);
  R.autoClear = ac;
}
/* 预热：在真正的渲染目标上编译并画一遍。着色器要按输出目标编译，编错了等于没编，第一次出招就会卡住 */
async function compile(o = scene, ms = 8000) { const t = performance.now(), rt = R.getRenderTarget(); try { R.setRenderTarget(main); R.compile(o, cam, scene); } catch (e) { console.warn(e); } R.setRenderTarget(rt); const ok = () => (R.info.programs || []).every(p => { try { return p.isReady ? p.isReady() : true; } catch { return true; } }); while (!ok() && performance.now() - t < ms) await new Promise(r => setTimeout(r, 30)); }
/* 用最重的画面量一下显卡：量完就知道该用哪一档，不用等玩家吃子时才发现带不动 */
const px1 = new Uint16Array(4), sync = () => { try { R.readRenderTargetPixels(mips[mips.length - 1], 0, 0, 1, 1, px1); } catch {} };
function bench(n = 3) { const go = () => { world(); draw(downM, mips[mips.length - 1]); }; go(); sync(); const t = performance.now(); for (let i = 0; i < n; i++) { shadowKey = 1e9; go(); } sync(); R.setRenderTarget(null); return (performance.now() - t) / n; }
let mirror = true;
function step(real) {
  const dt = real * tempo * flowRate(real); now += dt; clk += real; dtk = dt * 60; U.uT.value += real;
  const cur = tweens; tweens = []; for (const t of cur) { t.t += dt; const k = clamp(t.t / t.dur); t.fn(t.ease(k)); if (k >= 1) t.res(); else tweens.push(t); }
  for (const f of steppers) f(dt, real);
  waves.forEach((w, i) => { const u = U.uW.value[i]; if (!w) return; w.t += dt; const r = w.t * w.s, k = Math.max(0, 1 - w.t / (.55 + w.p * .45)); u.set(w.x, w.z, r, w.p * k * k); if (!k) { waves[i] = null; u.w = 0; } });
  stepFx(dt);
  for (const p of all()) {
    if (p.fallen) { p.sync(); continue; }
    if (!p.lock && !p.trophy && p.sq) {                 // 拿起、悬停、归位都用弹簧
      const h = hold && hold.p === p, o = sq(p.sq), g = p.g.position, X = h && hold.x !== null ? hold.x : o.x, Z = h && hold.x !== null ? hold.z : o.z, Y = h ? .42 : hover === p.sq ? .1 : 0, k = 1 - Math.exp(-real * (h ? 20 : 15));
      const vx = (X - g.x) * k, vz = (Z - g.z) * k; g.x += vx; g.z += vz; g.y += (Y - g.y) * k; if (h) { p.tv.x += clamp(vx, -.2, .2) * 2.4; p.tv.y += clamp(vz, -.2, .2) * 2.4; }
    }
    if (!p.lock) { p.tv.x += (-p.tilt.x * 320 - p.tv.x * 17) * dt; p.tv.y += (-p.tilt.y * 320 - p.tv.y * 17) * dt; p.tilt.x = clamp(p.tilt.x + p.tv.x * dt, -.4, .4); p.tilt.y = clamp(p.tilt.y + p.tv.y * dt, -.4, .4); }
    p.g.rotation.set(p.tilt.y, p.yaw, -p.tilt.x, 'YXZ'); p.sync();
  }
  let ch = 0; const kh = 1 - Math.exp(-real * 16); for (let i = 0; i < 256; i++) { const d = hlT[i] - hl[i]; if (Math.abs(d) > .002) { hl[i] += d * kh; ch = 1; } else hl[i] = hlT[i]; } if (ch) hlTex.needsUpdate = true;
  checkK += ((checkSq ? 1 : 0) - checkK) * kh * .5; U.uC.value.z = checkK;
  dimV += (dimT - dimV) * (1 - Math.exp(-real * 9)); { const k = Math.min(1, dimV); key.intensity = 2.7 * k; rim.intensity = .5 * lerp(.45, 1, k); scene.environmentIntensity = .62 * lerp(.12, 1, k); goldEnv.v = k; fin.uniforms.toneMappingExposure.value = Math.max(1, dimV); }
  shake *= Math.exp(-real * 8.5); stepCam(real * Math.min(tempo, 3)); pv.addScaledVector(punch, -210 * real).multiplyScalar(Math.exp(-real * 17)); punch.addScaledVector(pv, real);
  const kc = 1 - Math.exp(-real * 5.5); let da = azT - az; az += da * kc; orbT += ov * real; ov *= Math.exp(-real * 5); orb += (orbT - orb) * (1 - Math.exp(-real * 16)); polT = base(); pol += (polT - pol) * (1 - Math.exp(-real * (polU === null ? 5.5 : 12))); zoom += (zoomT - zoom) * kc * 1.6; px += (pxT - px) * kc; py += (pyT - py) * kc; if (menu) spin += real * .07;
  for (const m of gloss) { m.envMapRotation.y = az + orb; m.envMapIntensity = .62 * lerp(.12, 1, Math.min(1, dimV)) * lerp(1, .1, E.io2(clamp((pol - .88) / .4))); }   // 低角度时压住石面的反光，免得发白
  rig.rotation.y = az + orb; scene.environmentRotation.y = az + orb;   // 灯跟着视角走，转到哪边光都好看
  place();
}
let prev = 0, warm = 0, idle = 0, hist = [], bad = 0, good = 0, ups = 0;
const HAL = [[.5, .333], [.25, .667], [.75, .111], [.125, .444], [.625, .778], [.375, .222], [.875, .556], [.0625, .889]];
function busy(t) { return menu || tweens.length || shards.length || dust.list.length || checkSq || hlT.some((v, i) => i % 4 && v) || t < until || Math.abs(orbT - orb) > .002 || Math.abs(ov) > .01 || props.children.length || Math.abs(dimT - dimV) > .004 || cine.L.length || self.SX.active(); }
function frame(t) {
  requestAnimationFrame(frame); if (self.__manual || document.hidden) { prev = t; warm = 0; return; }
  if (!busy(t)) { prev = t; warm = 0; if (still < 8 && ++idle > 6) { const [x, y] = HAL[still]; if (cam.view) { const { offsetX: a, offsetY: b } = cam.view, s = W / RW; cam.view.offsetX += (x - .5) * s; cam.view.offsetY += (y - .5) * s; cam.updateProjectionMatrix(); render(++still); cam.view.offsetX = a; cam.view.offsetY = b; cam.updateProjectionMatrix(); } } return; }
  still = idle = 0; const raw = (t - prev) / 1000; prev = t; step(Math.min(raw, .04)); render();
  // 掉帧就尽快降一档；载入期间的抖动不算数
  if (forced !== undefined || pref !== 'auto' || raw > .12 || !self.PACKED || ++warm < 14) return; hist.push(raw); if (hist.length < 24) return; const f = hist.sort((a, b) => a - b)[14]; hist = [];
  if (f > .0215) { good = 0; if (++bad >= 2 && q > 0) { q--; bad = 0; warm = 0; build(); } } else { bad = 0; if (f < .0172 && q < 2 && ups < 2) { if (++good > 60) { q++; ups++; good = 0; warm = 0; build(); } } else good = 0; }
}
function resize() { const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return; if (r.width === W && r.height === H) return; W = r.width; H = r.height; build(); if (forced === undefined && menu) pol = base(); }
if (forced !== undefined) q = forced; new ResizeObserver(resize).observe(canvas); addEventListener('visibilitychange', () => wake(1));

/* 高清贴图：解码好之后，趁画面空闲一张张换上去 */
async function sharpen(M) {
  for (const k in M) {
    const t = TX[k]; if (!t) continue; let i; try { const b = Uint8Array.from(atob(M[k].slice(M[k].indexOf(',') + 1)), c => c.charCodeAt(0)); M[k] = null; i = await createImageBitmap(new Blob([b], { type: 'image/jpeg' }), { imageOrientation: t.flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { continue; }
    if (Math.max(i.width, i.height) > R.capabilities.maxTextureSize) continue; while (!self.__manual && (tweens.length || hold || self.SX.active() || performance.now() < until)) await new Promise(r => setTimeout(r, 200));
    t.dispose(); t.image = i; t.needsUpdate = true; R.initTexture(t); still = 0; wake(.1); await new Promise(r => setTimeout(r, 180));
  }
}
self.SX = {
  T, V3, R, scene, root, props, cam, stat, E, tw, wait, hitstop, nz, shot, compile, bench, world, shardGeos, smooth5, get clk() { return clk; }, get dtk() { return dtk; }, get now() { return now; }, get q() { return q; }, get auto() { return forced === undefined && pref === 'auto'; }, setQ: v => { q = v; build(); }, casts: () => false, cleave, solids, warmShards, drill, get shards() { return shards; }, blob: () => new T.Mesh(blobGeo, new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: .6 })), cuts: () => [...CUT.w.flat(), ...CUT.b.flat()], wave, quake, kick, trace, mote, burst, skirt, stream, gather, spark, rnd, lerp, clamp, HT, VAL, GEOS, MAT, goldIn, gilt, flash, aura, travel, arrive, land, settle, dread, shatter, form, melt, prop, point, SIG, steppers, fin, cine, reduced, sq, wake, goldEnv,
  dim: v => { dimT = v; }, heading: () => azT + orbT, get aspect() { return W / H; }, get pol() { return pol; }, pieces: () => pieces, active: () => false, reset: () => {}, onBlow: null, pick: null, mir: { value: 0 }, blow: (...a) => blow(...a), gloss,
};
self.Scene = {
  ready: async () => { await Promise.all(loads); resize(); step(.001); const warm = Object.keys(MAKE).map(prop); warm.push(pillar(), new T.Mesh(blobGeo, goldIn), new T.Mesh(blobGeo, boltCore), new T.Mesh(blobGeo, boltGlow)); for (const c of 'wb') CUT[c].flat().forEach(m => warm.push(new T.Mesh(blobGeo, m))); warm.forEach(o => { props.add(o); o.position.y = -3; }); await compile(scene, 5000); render(); warm.forEach(o => props.remove(o)); (async () => { for (const t of 'pnbrqk') { await new Promise(r => setTimeout(r, 60)); fracture(t); } })(); requestAnimationFrame(frame); },
  setPosition, playMove, sharpen, get cinema() { return cine.on; }, set cinema(v) { cine.on = v; }, marks, pick, grab, drag, release, topple, glory, wake, step, render, wait,
  hover: s => { if (hover !== s) { hover = s; wake(.8); } },
  view: c => { side = c; let t = c === 'w' ? 0 : Math.PI; azT = t; wake(2); },
  // 自由视角：水平 360 度无限转，俯仰从正上方到几乎贴着桌面
  orbit: (dx, dy) => { orbT -= dx * .0062; polU = clamp((polU ?? pol) - dy * .0052, .001, 1.43); ov = 0; wake(.8); }, fling: v => { ov = clamp(-v * .0062, -5, 5); wake(1.5); },
  setView: (o, p, z = 1) => { const n = Math.round((orbT - o) / (Math.PI * 2)); orb -= n * Math.PI * 2; orbT = o; polU = p; zoomT = z; ov = 0; wake(2); },
  getView: () => ({ o: Math.atan2(Math.sin(orbT), Math.cos(orbT)), p: polU, z: zoomT }), heading: () => azT + orbT,
  get signatures() { return SIG; }, get fx() { return fxOn; }, set fx(v) { fxOn = v; }, onSig: null,
  zoom: k => { zoomT = clamp(zoomT * k, .42, 1.5); wake(1); }, menu: v => { if (menu && !v) { az = az + ((spin + Math.PI) % (Math.PI * 2)) - Math.PI; spin = 0; } menu = v; wake(2); },
  insets: i => { Object.assign(ins, i); wake(1); }, parallax: (x, y) => { if (reduced) return; pxT = x; pyT = y; wake(.5); },
  get quality() { return q; }, set quality(v) { q = v; build(); }, get hd() { return pref; }, set hd(v) { pref = v; if (forced === undefined) { q = v === 'low' ? 0 : v === 'high' ? 3 : 2; if (W > 1) build(); } }, get tempo() { return tempo; }, set tempo(v) { tempo = v; }, get info() { return R.info; },
};
})();
