/* 灯：每一方有一盏，隔着九格窗照在石面上。白方是暖色的提灯，黑方是冷色的月光。
   亮的地方正好是规则里的 3×3：地面按窗格画光，站在里面的石像从头到脚都亮，外面的一点不沾。
   光源斜在一边，影子拉得长；灯一挪就像挂着的提灯一样荡两下。只管画面，不碰规则。 */
(() => {
const S = self.SX, { T, V3, clamp } = S, reduced = S.reduced, C = T.ShaderChunk, A = 1.5;
const COL = [new T.Color(1, .66, .29), new T.Color(.52, .74, 1)];   // 白方、黑方

/* ---------- 着色器：所有受光的材质共用 ----------
   uLm：窗心 x、z，亮度，开了几格（0..1）。uLx：每升高一单位光路往哪边偏 x、z，收拢多少，哪一种窗。 */
const U = { uLm: { value: [new T.Vector4(), new T.Vector4()] }, uLx: { value: [new T.Vector4(), new T.Vector4()] }, uLn: { value: S.noise }, uLt: { value: 0 }, uLq: { value: 1 }, uLf: { value: 0 } };
const WINDOW = `
uniform vec4 uLm[2], uLx[2]; uniform highp sampler3D uLn; uniform float uLt, uLq, uLf;
float lIgn(vec2 p){ p+=5.588238*uLf; return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
/* 九格从正中开始，转着圈一格一格打开 */
float lOpen(vec2 p, float o){ vec2 c=clamp(floor(p+.5),-1.,1.); float a=atan(c.x,-c.y)/6.2831853; float n=c.x==0.&&c.y==0.?0.:.22+.5*fract(a+1.); return smoothstep(n,n+.24,o); }
/* p：离窗心多远。b：边缘有多虚。返回这一点有多少光 */
float lPane(vec2 p, float b, float kind){
  vec2 a=abs(p), c=abs(fract(p+.5)-.5); float r=kind<.5?.17:.05, h=.5-(kind<.5?.052:.060);           // 提灯的格子圆角，窗格方角
  float d=length(max(c-(h-r),0.))-r; return mix(.16,1.,smoothstep(b,-b,d))*smoothstep(b,-b,max(a.x,a.y)-${A.toFixed(1)}+.05); }
/* 旧玻璃的水纹，提灯里的火光 */
float lGlass(vec2 p, float kind){
  float n=texture(uLn,vec3(p*.052+kind*.37,uLt*.0035)).x, w=texture(uLn,vec3(p*.12+n*.35,uLt*.006+.4)).y; float r=1.-abs(2.*w-1.);
  float hot=exp(-dot(p,p)*.30); return kind<.5?(.44+.80*hot)*(.88+.18*n+.22*r*r*r):(.80+.30*hot)*(.78+.20*n+.75*pow(r,7.)); }
`;
C.shadowmap_pars_vertex = '#if NUM_SPOT_LIGHT_COORDS > 0\n varying vec3 vGW;\n#endif\n' + C.shadowmap_pars_vertex;
C.shadowmap_vertex = C.shadowmap_vertex + '\n#if NUM_SPOT_LIGHT_COORDS > 0\n vGW=worldPosition.xyz;\n#endif\n';
C.shadowmap_pars_fragment += `
#if NUM_SPOT_LIGHT_COORDS > 0 && NUM_SPOT_LIGHT_SHADOWS > 0
varying vec3 vGW;
${WINDOW}
/* 软影：离挡光的石像越远越虚。先找挡光的有多近，再按距离放大取样圈 */
float lShade(sampler2D m, vec4 sc, float seed, float wide){
  vec3 s=sc.xyz/sc.w; if(s.x<=0.||s.x>=1.||s.y<=0.||s.y>=1.||s.z>=1.) return 1.; s.z-=.0011;
  float a=seed*6.2831853, near=0., hit=0.; for(int i=0;i<4;i++){ float t=a+float(i)*2.39996, r=sqrt((float(i)+.5)/4.)*.011; float d=unpackRGBAToDepth(textureLod(m,s.xy+vec2(cos(t),sin(t))*r,0.)); if(d<s.z){ near+=d; hit+=1.; } }
  if(hit<.5) return 1.; near/=hit; float w=clamp((s.z-near)*wide,.0009,.0062), o=0.; int n=uLq>1.5?14:uLq>.5?9:6;
  for(int i=0;i<14;i++){ if(i>=n) break; float t=a+float(i)*2.39996, r=sqrt((float(i)+.5)/float(n))*w; o+=step(s.z,unpackRGBAToDepth(textureLod(m,s.xy+vec2(cos(t),sin(t))*r,0.))); }
  return o/float(n); }
#endif
`;
C.lights_fragment_begin = C.lights_fragment_begin.replace(/#if \( NUM_SPOT_LIGHTS > 0 \)[\s\S]*?#pragma unroll_loop_end\s*#endif/, `
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct ) && NUM_SPOT_LIGHT_SHADOWS > 0
{ vec3 wN=inverseTransformDirection(geometryNormal,viewMatrix); if(!(dot(wN,wN)>.5)) wN=vec3(0.,1.,0.);   // 极碎的石片没有朝向，给它一个
  float seed=lIgn(gl_FragCoord.xy), up=smoothstep(.03,.12,abs(vGW.y)); SpotLight spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		if ( uLm[ i ].z > .001 ) {
			vec2 p=vGW.xz-uLm[ i ].xy; float far=max(max(abs(p.x),abs(p.y))-1.5,0.); spotLight=spotLights[ i ];
			if ( far < .12 && receiveShadow ) {
				getSpotLightInfo( spotLight, geometryPosition, directLight );
				float body=smoothstep(-.03,.03,1.5-max(abs(p.x),abs(p.y))), pane=lPane(p,.036,uLx[ i ].w)*lGlass(p,uLx[ i ].w), m=mix(pane,body*(.86+.30*exp(-dot(p,p)*.22)),up)*lOpen(p,uLm[ i ].w);
				if ( m > .002 ) {
					float sh=lShade(spotShadowMap[ i ],vSpotLightCoord[ i ],seed,.30); sh=mix(sh,.30+.70*sh,up*.75);   // 石像互相挡着的时候留一点光，照没照住要看得清
					vec3 c=spotLight.color*m*mix(1.12,.60,smoothstep(.04,.55,dot(material.diffuseColor,vec3(.333))));   // 白石头少给一点，石纹和衣褶才不会被照成一片白
					 directLight.color=c*sh; directLight.visible=true;
					RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
					reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(24.));   // 金箔正好反光时会亮到溢出，压住
					#ifdef USE_CLEARCOAT
						clearcoatSpecularDirect=min(clearcoatSpecularDirect,vec3(24.));
					#endif
					float nl=dot(wN,inverseTransformDirection(directLight.direction,viewMatrix)); reflectedLight.directDiffuse+=up*c*material.diffuseColor*mix(vec3(1.),vec3(1.,.55,.34),.6)*max(0.,(nl+.55)/1.55-max(nl,0.))*.16;   // 光渗进石头边缘
				}
			}
			reflectedLight.directDiffuse+=spotLight.color*uLm[ i ].w*material.diffuseColor*exp(-far*2.1-max(vGW.y,0.)*1.1)*mix(.05,(.55-.45*wN.y)*.085,up);   // 亮的石面把光反上来，照着石像的下半身和旁边的邻居
		}
	}
	#pragma unroll_loop_end
}
#endif`);
if (!/lShade\(spot/.test(C.lights_fragment_begin)) console.warn('灯的着色器没有接上');
T.Material.prototype.onBeforeCompile = function lampU(s) { Object.assign(s.uniforms, U); }; S.lampU = s => Object.assign(s.uniforms, U);

/* ---------- 光束 ----------
   一叠平放的薄片，从石面叠到半空，跟真的物体一样会被石像挡住；每一片只画窗格漏进来的光，减掉石像的影子，剩下的就是空气里看得见的光路 */
const NS = [0, 14, 24, 32], BH = 4.4, beamG = n => { const P = [], I = []; for (let i = 0; i < n; i++) { const o = i * 4; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push(x, (i + .5) / n, z); I.push(o, o + 2, o + 1, o, o + 3, o + 2); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; };
const layer = new T.Group(); S.scene.add(layer);
class Beam {
  constructor(i, L) {
    this.u = { ...U, mir: S.mir, id: { value: i }, col: { value: COL[i] }, k: { value: 0 }, n: { value: 20 }, sm: { value: null }, M: { value: L.shadow.matrix } };
    const m = new T.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      vertexShader: `uniform vec4 uLm[2],uLx[2]; uniform int id; uniform float mir,n; varying vec3 w; varying vec2 p; varying float h;
void main(){ vec4 m=uLm[id],x=uLx[id]; h=position.y*${BH.toFixed(1)}; p=position.xz*1.72; vec2 c=m.xy+x.xy*h+p*(1.-h*x.z); w=vec3(c.x,h+.02,c.y); gl_Position=mir>.5?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `#include <packing>
${WINDOW} 
#define HH ${BH.toFixed(1)}
uniform int id; uniform float k,n; uniform vec3 col; uniform sampler2D sm; uniform mat4 M; varying vec3 w; varying vec2 p; varying float h;
void main(){ float j=lIgn(gl_FragCoord.xy+floor(h*n/HH+.5)*5.588); vec3 V=w-cameraPosition; float dh=(j-.5)*HH/n; vec3 w=w+V*(dh/V.y); float h=h+dh; vec4 x=uLx[id]; vec2 p=(w.xz-uLm[id].xy-x.xy*h)/(1.-h*x.z);
  float b=.045+h*.016, a=lPane(p,b,x.w)*lOpen(p,uLm[id].w); if(a<.01) discard; vec4 s=M*vec4(w,1.); s.xyz/=s.w; vec2 o=vec2(cos(j*6.28),sin(j*6.28))*.0022; if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.) a*=step(s.z-.0012,unpackRGBAToDepth(textureLod(sm,s.xy+o,0.)));
  vec3 q=w*vec3(.030,.020,.030)+vec3(uLt*.0016,-uLt*.0011,uLt*.0009); float d=texture(uLn,q).x*.6+texture(uLn,q*2.7+.3).y*.4;
  a*=smoothstep(.0,.9,h)*(1.-smoothstep(.9,HH,h))*(.35+1.3*d*d*1.7);
  gl_FragColor=vec4(col*a*k/n,1.); }` });
    this.n = 0; this.m = new T.Mesh(beamG(12), m); this.m.frustumCulled = false; this.m.renderOrder = 6; this.m.visible = false; layer.add(this.m); this.L = L;
  }
  step(k) { const n = NS[S.q]; if (n && n !== this.n) { this.n = n; this.m.geometry.dispose(); this.m.geometry = beamG(n); this.u.n.value = n; } this.u.k.value = k; this.u.sm.value = this.L.shadow.map?.texture || null; this.m.visible = !!n && k > .004 && !!this.u.sm.value; }
}

/* ---------- 灯 ---------- */
const view = { me: 0 };                                 // 坐在哪一边看：自己的灯从左后方照过去，对方的灯从对面斜着照过来
class Lamp {
  constructor(w) {
    this.w = w; const L = this.L = new T.SpotLight(COL[w], 0, 0, .36, .12, 0); L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.normalBias = .012; L.shadow.camera.near = 2.4; L.shadow.camera.far = 15; L.shadow.autoUpdate = false; S.scene.add(L, L.target);
    this.p = new V3(); this.v = new V3(); this.q = new V3(); this.sw = new V3(); this.sv = new V3(); this.off = new V3(0, 8, 0); this.k = 0; this.to = 0; this.o = 0; this.oT = 0; this.kick = 0; this.on = -1; this.t = Math.random() * 99; this.B = new Beam(w, L); this.key = 0;
  }
  /* at：窗心。lit：0 关，0..1 亮度。snap：开灯的一下，九格依次打开 */
  aim(c, lit, snap) {
    if (!c) { this.to = 0; return; } this.q.set(c.x, 0, c.z); if (this.k < .02) { this.p.copy(this.q); this.v.set(0, 0, 0); if (!snap) this.o = 0; } this.to = lit; this.oT = 1; if (snap) { this.o = 0; this.kick = 1; if (reduced) this.o = 1; }
  }
  step(dt) {
    this.t += dt; const on = this.to > 0, n = Math.max(1, Math.ceil(dt / .012)), h = dt / n;
    for (let i = 0; i < n; i++) {                       // 窗心用略欠阻尼的弹簧跟手；提灯被带着荡，慢慢停
      const w = 15, z = .82, ax = (this.q.x - this.p.x) * w * w - this.v.x * 2 * z * w, az = (this.q.z - this.p.z) * w * w - this.v.z * 2 * z * w; this.v.x += ax * h; this.v.z += az * h; this.p.x += this.v.x * h; this.p.z += this.v.z * h;
      const s = 5.4; this.sv.x += (-this.sw.x * s * s - this.sv.x * 1.9 - ax * .10) * h; this.sv.z += (-this.sw.z * s * s - this.sv.z * 1.9 - az * .10) * h; this.sw.x = clamp(this.sw.x + this.sv.x * h, -2.4, 2.4); this.sw.z = clamp(this.sw.z + this.sv.z * h, -2.4, 2.4);
    }
    if (reduced) this.sw.set(0, 0, 0); this.k += (this.to - this.k) * (1 - Math.exp(-dt * (on ? 14 : 6))); if (!on && this.k < .004) this.k = 0; this.o += clamp(this.oT - this.o, -dt * 3, dt * (this.kick ? 2.5 : 5)); this.kick *= Math.exp(-dt * 3.4); if (this.kick < .01) this.kick = 0;
    const mine = this.w === view.me, sgn = view.me ? -1 : 1, warm = this.w === 0, t = this.t, fl = reduced ? 0 : 1; this.off.set((mine ? -6.2 : 5.2) * sgn, 5.8, (mine ? 2.0 : -4.6) * sgn);
    const f1 = warm ? Math.sin(t * 7.1) * .5 + Math.sin(t * 11.7 + 1.3) * .3 + Math.sin(t * 2.3) * .6 : Math.sin(t * .5), jig = warm ? .035 : .012, L = this.L;   // 火苗轻轻跳；月光几乎不动
    L.target.position.set(this.p.x, 0, this.p.z); L.position.set(this.p.x + this.off.x + this.sw.x + fl * jig * Math.sin(t * 5.3), this.off.y, this.p.z + this.off.z + this.sw.z + fl * jig * Math.sin(t * 6.7 + 2));
    const flick = 1 + fl * f1 * (warm ? .035 : .02), k = this.k * flick * (1 + this.kick * .55); L.intensity = k * (warm ? 8.0 : 6.2);
    const m = U.uLm.value[this.w], x = U.uLx.value[this.w], hy = L.position.y; m.set(this.p.x, this.p.z, k, this.o); x.set((L.position.x - this.p.x) / hy, (L.position.z - this.p.z) / hy, 1 / hy * .55, this.w);
    const key = this.k ? L.position.x * 3.1 + L.position.z * 7.7 + this.p.x * 13 + this.p.z * 17 : 0, move = Math.abs(key - this.key) > [9, .07, .03, .02][S.q] * (this.v.lengthSq() > .01 || this.sw.lengthSq() > .004 || this.kick ? S.q ? .5 : .02 : 1); if (move) { this.key = key; L.shadow.needsUpdate = true; }
    V.copy(S.cam.position).sub(L.target.position).normalize(); W.copy(L.position).sub(L.target.position).normalize(); const g = .45, c = -V.dot(W), hg = (1 - g * g) / Math.pow(1 + g * g - 2 * g * c, 1.5); this.B.step(k * this.o * (warm ? .17 + .24 * hg : .12 + .17 * hg));      // 迎着光看，光路更亮
    this.busy = this.k > 0 && (this.kick > 0 || Math.abs(this.o - this.oT) > .01 || Math.abs(this.k - this.to) > .01 || this.v.lengthSq() > 1e-4 || this.sw.lengthSq() + this.sv.lengthSq() * .05 > 2e-4);
  }
}
/* ---------- 眼睛 ----------
   没被照住的石像，眼睛是亮的；灯一照上去就灭，变回石头。藏进黑暗里的，眼睛会晚一点才隐去 */
const EN = 32, eg = new T.BufferGeometry(), eP = new Float32Array(EN * 3), eA = new Float32Array(EN); eg.setAttribute('position', new T.BufferAttribute(eP, 3).setUsage(T.DynamicDrawUsage)); eg.setAttribute('a', new T.BufferAttribute(eA, 1).setUsage(T.DynamicDrawUsage));
const em = new T.ShaderMaterial({ uniforms: { mir: S.mir, H: S.half, col: { value: new T.Color(1, .60, .20) } }, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending,
  vertexShader: 'attribute float a; uniform float mir,H; varying float v; void main(){ v=a; vec4 m=modelViewMatrix*vec4(position,1.); m.xyz-=normalize(m.xyz)*.045; gl_Position=projectionMatrix*m; gl_PointSize=a<.01||mir>.5?0.:max(2.8,.105*projectionMatrix[1][1]*H/-m.z); if(a<.01||mir>.5) gl_Position=vec4(2.,2.,2.,1.); }',
  fragmentShader: 'uniform vec3 col; varying float v; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); if(r>1.) discard; float g=exp(-r*20.)*4.2+exp(-r*4.5)*.34*(1.-r); gl_FragColor=vec4(mix(col,vec3(1.,.93,.78),exp(-r*26.))*g*v,1.); }' });
const eyeP = new T.Points(eg, em); eyeP.frustumCulled = false; eyeP.renderOrder = 7; layer.add(eyeP);
const EO = { n: [.044, .030, .055], r: [.017, .022, .052] }, f1 = new V3(), f2 = new V3(), qh = new T.Quaternion();
let eyes = [], eyeBusy = 0;                             // 每尊石像一条：{ p, to, k, a: 左右两点 }
function setEyes(L) {                                  // L：[石像, 多亮]…
  const m = new Map(L); for (const e of eyes) { e.to = m.get(e.p) ?? 0; m.delete(e.p); } for (const [p, to] of m) if (to) eyes.push({ p, to, k: 0, b: 1 + Math.random() * 5, a: [new V3(), new V3()], f: 0 }); eyes = eyes.filter(e => e.k > .01 || e.to); S.wake(.4);
}
function stepEyes(dt) {
  eyeBusy = 0; let n = 0; for (const e of eyes) {
    const p = e.p, r = p.rig, id = r.B.id, vis = p.g.visible && !!p.g.parent, to = vis ? e.to : 0; e.k += (to - e.k) * (1 - Math.exp(-dt * (to > e.k ? 5 : vis ? 16 : 1.7))); if (Math.abs(to - e.k) > .01) eyeBusy = 1; if ((e.b -= dt) < -.13) e.b = 2.5 + Math.random() * 6;   // 偶尔眨一下
    if (vis) { qh.copy(r.q[id.head]).multiply(r.B.hr); f1.set(0, 0, 1).applyQuaternion(qh).transformDirection(p.body.matrixWorld); f2.copy(S.cam.position).sub(p.g.position).normalize(); const d = f1.dot(f2);
      for (let i = 0; i < 2; i++) { const A = e.a[i], j = id[i ? 'eyeR' : 'eyeL']; if (j !== undefined) A.copy(r.H[j]); else { const o = EO[p.type]; A.set(i ? -o[0] : o[0], o[1], o[2]).applyQuaternion(qh).add(r.H[id.head]); } A.applyMatrix4(p.body.matrixWorld); } e.f = clamp((d + .4) / .5); }
    const a = e.k * e.f * (e.b < 0 ? .1 : 1); if (a < .01) continue; for (let i = 0; i < 2 && n < EN; i++, n++) { const A = e.a[i]; eP[n * 3] = A.x; eP[n * 3 + 1] = A.y; eP[n * 3 + 2] = A.z; eA[n] = a; }
  }
  eg.setDrawRange(0, n); eyeP.visible = n > 0; if (n) { eg.attributes.position.needsUpdate = true; eg.attributes.a.needsUpdate = true; } eyes = eyes.filter(e => e.k > .01 || e.to);
}

const V = new V3(), W = new V3(), lamps = [new Lamp(0), new Lamp(1)];
S.steppers.push((dt, real) => { U.uLt.value += real; U.uLf.value = (U.uLf.value + 1) % 64; U.uLq.value = S.q; for (const l of lamps) l.step(Math.min(real, .05)); stepEyes(real); if (lamps[0].busy || lamps[1].busy || eyeBusy) S.wake(.1); if (lamps[0].busy || lamps[1].busy) seen(); self.LIGHT.onMove?.(); });
let last = 0; const seen = () => { last = performance.now(); }; for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, seen, { passive: true });
S.alive = () => !reduced && S.q > 0 && lamps.some(l => l.k > .02) && performance.now() - last < 45000;   // 灯亮着时火光一直在轻轻跳；人走开一阵就停下来省电
S.casts = () => lamps.some(l => l.k > 0 && l.L.shadow.needsUpdate);
self.LIGHT = { lamps, view, COL, U, layer, setEyes, onMove: null };
})();
