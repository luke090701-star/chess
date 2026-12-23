/* 声音：WebAudio 现场合成 + 少量采样。
   混音台分四路：hit 打击、bed 铺底、det 细节、ui 走子与提示。
   打击落下时铺底自动让位，落下前先安静一拍，所以不用开大音量也有分量。 */
(() => {
let A, out, on = true, nb, CH = {}, key = null;
try { on = localStorage.getItem('sj.sound') !== '0'; } catch {}
const r = (a, b) => a + Math.random() * (b - a);
function init() {
  if (A) { if (A.state === 'suspended') A.resume(); decode(); return; }
  try { A = new (self.AudioContext || self.webkitAudioContext)(); } catch { return; }
  const G = (g, to) => { const x = A.createGain(); x.gain.value = g; if (to) x.connect(to); return x; }, EQ = (type, f, g, q, to) => { const x = A.createBiquadFilter(); x.type = type; x.frequency.value = f; x.gain.value = g; x.Q.value = q; if (to) x.connect(to); return x; };
  const DC = (th, ra, at, re, kn, to) => { const c = A.createDynamicsCompressor(); c.threshold.value = th; c.ratio.value = ra; c.attack.value = at; c.release.value = re; c.knee.value = kn; c.connect(to); return c; }, WS = (f, to) => { const w = A.createWaveShaper(), n = 2049, c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = f(i / (n - 1) * 2 - 1); w.curve = c; w.oversample = '2x'; w.connect(to); return w; };
  // 总线：去掉听不见的超低频 → 收一点刺耳的 3k 和高频 → 慢起音压缩（放过瞬态）→ 限幅 → 柔性削顶，峰值不会破
  const clip = WS(x => { const v = x * 2, m = Math.abs(v); return Math.sign(v) * (m < .6 ? m : .6 + .29 * Math.tanh((m - .6) / .29)); }, A.destination), lim = DC(-5, 20, .001, .1, 0, G(.42, clip)), glue = DC(-20, 2, .025, .24, 14, lim), top = EQ('highshelf', 5600, -3, .7, glue), mid = EQ('peaking', 3100, -2.5, .8, top);
  out = G(on ? 1 : 0, EQ('highpass', 40, 0, .7, EQ('lowshelf', 95, -3.5, .7, mid)));
  const n = A.sampleRate * 1.9 | 0, b = A.createBuffer(2, n, A.sampleRate);
  for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += ((Math.random() * 2 - 1) - l) * (.55 - .42 * t); d[i] = l * (1 - t) ** 3.4; } }
  const v = A.createConvolver(); v.buffer = b; v.connect(out);
  const ch = (g, w, f) => { const dry = G(1, out), lp = EQ('lowpass', f, 0, .5, dry), i = G(g, lp), d2 = G(1, v), wet = G(w, d2); return { i, wet, duck: [dry.gain, d2.gain], lp: lp.frequency, f }; };
  CH = { hit: ch(1, .26, 16000), bed: ch(.62, .26, 7000), det: ch(.95, .32, 12000), ui: ch(.5, .17, 16000) };
  // 打击并联一路轻微过载：低频在小音箱上也听得出厚度，而不是靠音量
  const dr = G(1.2, WS(x => Math.tanh(x * 2.4) * .55, EQ('bandpass', 420, 0, .5, G(.55, out)))); CH.hit.i.connect(dr);
  nb = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; grains(); decode();
}
for (const e of ['pointerdown', 'keydown']) addEventListener(e, init, true);
const bus = (g, send = 1, pan = 0, c = 'ui') => { const C = CH[c]; const o = A.createGain(); o.gain.value = g; let e = o; if (pan && A.createStereoPanner) { e = A.createStereoPanner(); e.pan.value = Math.max(-1, Math.min(1, pan)); o.connect(e); } e.connect(C.i); const s = A.createGain(); s.gain.value = send; e.connect(s); s.connect(C.wet); return o; };
/* 让位：铺底和细节在打击的一瞬间退下去，再慢慢回来。k 力度，hold 停多久，rel 回来的快慢 */
function duck(k, hold = .1, rel = .4, muff = 1, t = 0) { const T = A.currentTime + t; for (const [c, m] of [['bed', 1], ['det', .4]]) { const C = CH[c]; for (const g of C.duck) { g.cancelScheduledValues(T); g.setTargetAtTime(1 - k * m, T, .018); g.setTargetAtTime(1, T + hold, rel); } C.lp.cancelScheduledValues(T); C.lp.setTargetAtTime(C.f * (1 - .9 * k * m * muff), T, .03); C.lp.setTargetAtTime(C.f, T + hold, rel * .7); } }
function osc(o, f, g, d, { t = 0, type = 'sine', to, a = .001 } = {}) { if (f > A.sampleRate * .42) return; const s = A.createOscillator(), e = A.createGain(), T = A.currentTime + t; s.type = type; s.frequency.setValueAtTime(f, T); if (to) s.frequency.exponentialRampToValueAtTime(to, T + d * .8); e.gain.setValueAtTime(0, T); e.gain.linearRampToValueAtTime(g, T + a); e.gain.exponentialRampToValueAtTime(.0001, T + a + d); s.connect(e); e.connect(o); s.start(T); s.stop(T + d + a + .02); }
function noise(o, f, q, g, d, { t = 0, type = 'bandpass', to, a = .001 } = {}) { const s = A.createBufferSource(), e = A.createGain(), l = A.createBiquadFilter(), T = A.currentTime + t; s.buffer = nb; s.loop = true; l.type = type; l.frequency.setValueAtTime(f, T); if (to) l.frequency.exponentialRampToValueAtTime(to, T + d); l.Q.value = q; e.gain.setValueAtTime(0, T); e.gain.linearRampToValueAtTime(g, T + a); e.gain.exponentialRampToValueAtTime(.0001, T + a + d); s.connect(l); l.connect(e); e.connect(o); s.start(T, Math.random() * .8); s.stop(T + d + a + .02); }
const M = [1, 1.52, 2.31, 3.47, 4.9, 6.8];             // 石块的非谐振模态
function clack(o, f, g, d, t = 0) { M.forEach((m, i) => osc(o, f * m * r(.985, 1.015), g / (1 + i * .8), d / (1 + i * .55), { t })); noise(o, 5200, .7, g * .9, .012, { t }); }
const F = { p: 1180, n: 900, b: 1010, r: 640, q: 780, k: 560 }, HV = { p: .5, n: .8, b: .65, r: 1.15, q: .95, k: 1.1 };
const ok = f => (...a) => { if (A && on && A.state === 'running') try { f(...a); } catch (e) { console.warn(e); } };
/* 采样：雷声、重击、钟声等，进页面后再后台解码 */
const SM = {}, src = {}; let decoding = false;
async function decode() { if (!A || decoding) return; decoding = true; for (const k in src) { try { const b = Uint8Array.from(atob(src[k].slice(src[k].indexOf(',') + 1)), c => c.charCodeAt(0)).buffer; delete src[k]; SM[k] = await A.decodeAudioData(b); } catch {} } decoding = false; }
// 每个采样：走哪一路、修到多大、从何时开始收尾（秒）、收多快、滤到多亮。长而轰的收短，短而实的抬高
const TR = { slam: ['hit', 1.15, .2, .25], thud: ['hit', 1.0], boom: ['hit', .5, .16, .28, 2600, 110], clap: ['hit', .62, .14, .30, 5600, 170], sub: ['hit', .5, .25, .3], steel: ['hit', .36, .14, .38, 9000], twang: ['hit', .8, 0, 0, 0, 90], meteor: ['hit', .5, .5, .25, 3200], gallop: ['hit', .24, 0, 0, 3000, 140], whoosh: ['det', 1], rubble: ['det', .30, .3, .5, 5200], arc: ['det', .22, .35, .35, 6500], bell: ['det', .36, .5, .9, 6000, 120], chain: ['det', .26, 0, 0, 6500], choir: ['bed', .19, 0, 0, 4200], horn: ['bed', .20, .8, .5, 2600, 130], surge: ['bed', .26, 0, 0, 3600], rev: ['bed', 1.1], creak: ['bed', .8] };
function hit(n, { g = 1, rate = 1, t = 0, pan = 0, send = .25, cut = 0, off = 0, lp = 0, to = 0, fade = 0 } = {}) {
  const b = SM[n]; if (!b) return; const [c, k, dec = 0, tau = .3, f = 0, h = 0] = TR[n] || ['det', .5], G = g * k, s = A.createBufferSource(), o = bus(G, send, pan, c), T = A.currentTime + t; s.buffer = b; s.playbackRate.setValueAtTime(rate * r(.985, 1.015), T); if (to) s.playbackRate.linearRampToValueAtTime(to, T + b.duration / rate); let i = o; if (lp || f) { i = A.createBiquadFilter(); i.type = 'lowpass'; i.frequency.value = lp || f; i.Q.value = .4; i.connect(o); } if (h) { const l = A.createBiquadFilter(); l.type = 'highpass'; l.frequency.value = h; l.Q.value = .5; l.connect(i); i = l; }
  s.connect(i); s.start(T, off); if (fade) { o.gain.setValueAtTime(0, T); o.gain.linearRampToValueAtTime(G, T + fade); } if (dec) o.gain.setTargetAtTime(0, T + Math.max(dec, fade), tau); if (cut) { o.gain.setValueAtTime(G, T + cut * .5); o.gain.linearRampToValueAtTime(0, T + cut); s.stop(T + cut); }
  if (n === 'slam') { duck(Math.min(.92, .45 + g * .5), .10 + g * .12, .3 + g * .3, 1, t); if (g > .3) thump(g, t); } else if (n === 'clap' && g > .5) duck(.8, .1, .4, 1, t);
}
/* 一记重击的三层：指甲盖大小的脆响、拳头大小的实体、胸口能感到的低频；再撒一把碎石，最后是金属余韵 */
function thump(w, t = 0) {
  const o = bus(.62 * Math.min(1.15, .35 + w * .8), .35, 0, 'hit'); noise(o, 3600, .7, .55, .007, { t }); clack(o, 640 * r(.95, 1.05), .30, .035, t); osc(o, 420, .95, .06, { t, type: 'triangle', to: 150 }); osc(o, 232, 1.15, .15, { t, to: 88 }); osc(o, 78, .55 * w, .26, { t: t + .012, to: 42, a: .006 }); noise(o, 980, .6, 1.25, .06, { t, to: 420 }); noise(o, 1700, 1.2, .5, .11, { t: t + .012, to: 600 });
  const q = bus(.20 * w, .8, 0, 'det'), n = 5 + w * 8 | 0; for (let i = 0; i < n; i++) { const x = Math.random() ** 1.5; noise(q, r(900, 3400), 5, r(.25, .7) * (1 - x * .7), r(.02, .05), { t: t + .07 + x * .75 }); }
  if (key && w > .6) { bloom(key, w, t + .09); key = null; }
}
/* 余韵：落在这一招的主和弦上，像敲过的金盏慢慢静下来 */
function bloom([f, m], w = 1, t = 0) { const o = bus(.13 * w, 1.6, 0, 'det'); [1, 1.5, 2, 2 * m, 3, 4].forEach((x, i) => { [1, 2.76].forEach((h, k) => osc(o, f * 2 * x * h, (k ? .16 : .6) / (1 + i * .22), (2.4 - i * .18) / (1 + k * 1.6), { t: t + i * .055, a: .012 })); }); }
/* 碎片声库：[大小 0 石片 1 石块 2 碎屑][面 0 石板 1 木框 2 棋子] 各 5 个变体，都是衰减的模态加一点点触碰噪声 */
let GR = null; const pans = [], cas = { tok: 18, t: 0, e: 0 };
function grains() {
  GR = [0, 1, 2].map(k => [0, 1, 2].map(s => Array.from({ length: 5 }, () => {
    const f0 = [r(820, 1500), r(1700, 2900), r(3300, 5400)][k] * [1, .55, 1.25][s], d = [r(.020, .036), r(.010, .019), r(.0045, .009)][k] * [1, .7, 1.9][s], n = A.sampleRate * d * 6 | 0, b = A.createBuffer(1, n, A.sampleRate), x = b.getChannelData(0), md = (s === 2 ? [1, 1.02, 2.41, 3.9] : [1, 1.52, 2.31, 3.47, 4.9]).map((m, i) => [f0 * m * r(.97, 1.03) * 6.2832 / A.sampleRate, (s === 2 ? [1, .8, .4, .2] : [1, .75, .6, .4, .25])[i] * r(.6, 1), d * A.sampleRate / (1 + i * .55), r(0, 6)]).filter(m => m[0] < 2.6), re = r(.4, 1) > .75 ? r(.016, .04) * A.sampleRate | 0 : 0; let pk = 0, lp = 0;
    for (let i = 0; i < n; i++) { let v = 0; for (const [w, g, t, p] of md) v += g * Math.sin(w * i + p) * Math.exp(-i / t); if (re && i > re) for (const [w, g, t, p] of md) v += .35 * g * Math.sin(w * (i - re)) * Math.exp(-(i - re) / t); lp += (Math.random() * 2 - 1 - lp) * (s === 1 ? .3 : .7); v += lp * 2.2 * Math.exp(-i / (A.sampleRate * (s === 1 ? .0035 : .0016))); x[i] = v * Math.min(1, i / 12); pk = Math.max(pk, Math.abs(x[i])); } for (let i = 0; i < n; i++) x[i] /= pk; return b;
  })));
  for (const p of [-.65, -.33, 0, .33, .65]) pans.push(bus(1, .55, p, 'det'));
}
self.Snd = {
  /* 一次碰撞一颗声。同一瞬间太密时按能量压低每一颗，所以听起来是“更细更密”，不是“更响” */
  chip: ok((k, s, v, pan = 0, dark) => {
    if (!GR) return; const T = A.currentTime, dt = Math.max(0, T - cas.t); cas.t = T; cas.tok = Math.min(26, cas.tok + dt * 190); cas.e *= Math.exp(-dt / .16); const c = [1.2, 1, .7][k]; if (cas.tok < c && v < 3.2 || cas.tok < -8) return; cas.tok -= c;
    const g = [.25, .205, .14][k] * Math.min(1.25, (v / 3.4) ** .85) * [1, .85, .8][s] / Math.sqrt(1 + cas.e * .42), q = A.createBufferSource(), e = A.createGain(); cas.e += c; q.buffer = GR[k][s][Math.random() * 5 | 0]; q.playbackRate.value = r(.86, 1.16) * (dark ? .88 : 1); e.gain.value = g; q.connect(e); e.connect(pans[Math.max(0, Math.min(4, Math.round(pan * 2 + 2)))]); q.start(T + r(0, .016));
  }),
  samples(m) { Object.assign(src, m); decode(); }, hit: ok(hit),
  get on() { return on; }, get loaded() { return Object.keys(SM).length; }, toggle() { on = !on; init(); if (out) out.gain.value = on ? 1 : 0; try { localStorage.setItem('sj.sound', on ? '1' : '0'); } catch {} return on; },
  lift: ok(() => { const o = bus(.16, .5); clack(o, 1900, .3, .03); }),
  place: ok((t, k = 1) => { const o = bus(.38 * k, .6, 0, 'hit'), h = HV[t]; clack(o, F[t] * r(.97, 1.03), .42, .07 + h * .03); osc(o, 190 - h * 50, .85 * h, .11, { to: 70 }); noise(o, 420, .8, .5 * h, .05); clack(o, F[t] * 1.07, .12, .03, .034 + r(0, .008)); }),
  slide: ok(d => { const o = bus(.4, .5); noise(o, 260, 1.1, .8, d, { to: 520, a: d * .4 }); noise(o, 1900, 2.5, .13, d, { a: d * .5 }); osc(o, 58, .5, d, { a: d * .3 }); }),
  whoosh: ok((d, k) => { const o = bus(.12 * k, .5, 0, 'det'); noise(o, 500, 1.1, 1, d, { to: 1900, a: d * .55 }); }),
  charge: ok(d => { const o = bus(.075, .9, 0, 'bed'); noise(o, 260, 2.4, 1, d, { to: 1700, a: d * .9 }); osc(o, 73, .9, d, { to: 147, a: d * .85 }); osc(o, 110, .5, d, { to: 220, a: d * .9, type: 'triangle' }); }),
  tick: ok((k, p) => { const o = bus(.13 * k + .015, .8, p); clack(o, r(2100, 4300), .5, r(.03, .07)); }),
  capture: ok((by, v) => {
    const o = bus(.68, .6, 0, 'hit'), h = .6 + HV[v] * .5; duck(.6);
    osc(o, 150, 1.1 * h, .34, { to: 38 }); osc(o, 84, .7 * h, .5, { to: 32 }); noise(o, 900, .6, 1.1, .05, { type: 'lowpass' });   // 闷重的一击
    clack(o, F[by] * .8, .6, .12); noise(o, 3400, .8, .8, .09, { to: 1500 });                                                        // 裂开
    for (let i = 0; i < 9 + h * 6; i++) clack(o, r(1500, 5200), r(.05, .16), r(.03, .1), .015 + Math.random() ** 1.6 * .34);          // 碎瓷
    [1318, 1976, 2637].forEach((f, i) => osc(o, f, .06, 1.1, { t: .05 + i * .035, a: .01 }));                                          // 金箔余音
  }),
  // —— 绝技 ——
  storm: ok(d => { const o = bus(.15, .9, 0, 'bed'); osc(o, 92, .3, d + .8, { a: d }); noise(o, 130, .7, .7, d + .7, { to: 300, a: d }); }),
  zap: ok((k = 1, pan = r(-.35, .35)) => { const o = bus(.17 * k, .8, pan, 'det'); noise(o, 4200, 1, 1, .05, { to: 2200 }); noise(o, 1500, 1.6, .7, .11, { t: .012, to: 700 }); for (let i = 0; i < 5; i++) noise(o, r(1800, 4200), 5, r(.2, .5), .014, { t: .03 + Math.random() * .16 }); osc(o, 1300, .10, .10, { type: 'triangle', to: 240 }); }),
  thunder: ok(() => { const o = bus(.5, .9, 0, 'hit'); duck(.85, .2, .6); noise(o, 5200, .6, .7, .03); noise(o, 1400, .5, 1, .26, { type: 'lowpass', to: 140 }); osc(o, 170, 1, .22, { to: 56 }); noise(o, 900, .6, 1, .16, { to: 300 }); const q = bus(.26, 1, 0, 'det'); for (let i = 0; i < 4; i++) noise(q, 190 - i * 24, .6, .9 - i * .18, .5 + i * .16, { type: 'lowpass', to: 60, t: .12 + i * .24 + r(0, .06), a: .05 }); }),
  /* 拉弓：弦越拉越紧，颗粒越来越密、音高慢慢往上走，电流声跟着亮起来，拉满时收住 */
  draw: ok(d => { const o = bus(.20, .5, 0, 'bed'), n = 34; for (let i = 0; i < n; i++) { const x = (i / n) ** .72; noise(o, 420 + 620 * x + r(-40, 40), 9, .35 + .5 * x, r(.03, .055), { t: x * d + r(0, .02) }); } osc(o, 98, .30, d, { type: 'triangle', to: 208, a: d * .85 }); osc(o, 147, .16, d, { type: 'triangle', to: 311, a: d * .9 }); const q = bus(.05, .7, 0, 'det'); for (let i = 0; i < 30; i++) { const x = Math.random() ** .6; noise(q, r(2200, 4800), 6, .2 + .7 * x, r(.01, .025), { t: x * d }); } }),
  /* 铺底：这一招的和弦，从很轻开始慢慢推上去；f 主音，m 三度（1.26 明亮、1.2 沉郁、1.335 悬着） */
  aura: ok((d, f = 73.4, m = 1.2, k = 1) => { key = [f * 2, m]; const o = bus(.075 * k, 1.1, 0, 'bed'), T = A.currentTime, l = A.createBiquadFilter(); l.type = 'lowpass'; l.Q.value = .6; l.frequency.setValueAtTime(260, T); l.frequency.exponentialRampToValueAtTime(1500, T + d); l.connect(o); [[1, .55], [1.5, .42], [2, .46], [2 * m, .36], [3, .26], [4, .16]].forEach(([x, g], i) => { for (const e of [-1, 1]) { const s = A.createOscillator(), v = A.createGain(); s.type = i < 2 ? 'sine' : 'triangle'; s.frequency.value = f * x; s.detune.value = e * (3 + i); s.connect(v); v.connect(l); v.gain.setValueAtTime(0, T); v.gain.linearRampToValueAtTime(g * .28, T + Math.min(1, d * .3) + i * .05); v.gain.linearRampToValueAtTime(g * .7, T + d); v.gain.setTargetAtTime(0, T + d, .22); s.start(T); s.stop(T + d + 1.6); } }); }),
  /* 绞盘：木齿一格一格咬住，越绞越慢越沉 */
  ratchet: ok((n, d) => { const o = bus(.30, .5, .1, 'det'); for (let i = 0; i < n; i++) { const x = i / n, t = d * x ** .85; clack(o, 520 - 150 * x + r(-20, 20), .5, .03, t); noise(o, 1500, 2, .35, .012, { t }); osc(o, 120 - 30 * x, .45, .06, { t }); } }),
  /* 火：细碎的噼啪，没有持续的轰声 */
  fire: ok((d, k = 1) => { const o = bus(.13 * k, .5, 0, 'det'); for (let i = 0; i < d * 26; i++) noise(o, r(900, 3600), 4, r(.15, .8) ** 1.5, r(.008, .03), { t: Math.random() * d }); noise(o, 240, .7, .5, d, { type: 'lowpass', a: d * .6 }); }),
  /* 砖石归位：一块比一块高半步，绕着人转 */
  brick: ok((i, n) => { const x = i / n, o = bus(.20 + .08 * x, .6, Math.sin(i * 2.2) * .5, 'det'); clack(o, 380 * 2 ** (x * .9) * r(.98, 1.02), .6, .05); osc(o, 150 + 40 * x, .6, .07, { to: 80 }); clack(o, 620 * 2 ** (x * .9), .2, .03, .035); }),
  /* 马蹄：硬物敲石板，小音箱也听得出节奏 */
  clop: ok((t, k = 1) => { const o = bus(.20 * k, .5, r(-.4, .4), 'det'), f = r(300, 460); t += r(-.02, .02); osc(o, f, .7, .035, { t, type: 'triangle', to: f * .6 }); noise(o, 1300, 1.5, .8, .02, { t }); }),
  gleam: ok(d => { const o = bus(.05, 1.4, 0, 'bed'); [1, 1.5, 2, 3].forEach((x, i) => osc(o, 587 * x, .6 / (1 + i * .6), d, { to: 622 * x, a: d * .92 })); noise(o, 3200, 4, .5, d, { to: 5200, a: d * .92 }); }),
  whistle: ok(d => { const o = bus(.045, 1, 0, 'det'); osc(o, 520, .8, d, { to: 1650, a: d * .35 }); osc(o, 1040, .16, d, { to: 3300, a: d * .4 }); noise(o, 1400, 5, .7, d, { to: 3000, a: d * .3 }); }),
  pass: ok((d, k = 1, p = 1) => { const o = A.createGain(), q = A.createStereoPanner ? A.createStereoPanner() : A.createGain(), b = bus(.16 * k, .6, 0, 'det'), T = A.currentTime; o.connect(q); q.connect(b); if (q.pan) { q.pan.setValueAtTime(-.7 * p, T); q.pan.linearRampToValueAtTime(.7 * p, T + d); } noise(o, 380, 1.1, 1, d * .5, { to: 1500, a: d * .5 }); }),
  bow: ok(d => { const o = bus(.2, .5); for (let i = 0; i < 9; i++) noise(o, 700 + i * 90, 9, .8, .035, { t: i * d / 9 }); osc(o, 150, .22, d, { type: 'triangle', to: 310, a: d * .7 }); }),
  loose: ok(() => { const o = bus(.42, .6, 0, 'hit'); [196, 294, 588].forEach((f, i) => osc(o, f, .5 / (i + 1), .22, { type: 'triangle' })); noise(o, 2600, 1.6, .9, .16, { to: 900 }); }),
  cannon: ok(() => { const o = bus(.52, .7, 0, 'hit'); duck(.6); osc(o, 130, 1.2, .3, { to: 38 }); noise(o, 700, .5, .9, .16, { type: 'lowpass', to: 90 }); noise(o, 3000, .8, .5, .05); clack(o, 380, .4, .16); }),
  rift: ok(d => { const o = bus(.26, .7, 0, 'det'); noise(o, 150, .7, .9, d + .15, { type: 'lowpass', to: 380, a: d * .4 }); for (let i = 0; i < 9; i++) clack(o, r(380, 900), .3, .08, i * d / 9); }),
  ring: ok((i, k = 1) => { const o = bus(.075 * k, 1.3, (i % 6 - 2.5) * .14, 'det'), f = 1174.7 * 2 ** ([0, 3, 5, 7, 10, 12][i % 6] / 12); [1, 2.71, 5.15].forEach((m, k) => osc(o, f * m, .4 / (1 + k), .7 / (1 + k), { a: .012 })); }),
  blade: ok((i, k = 1) => { const o = bus(.17 * k, .7, (i * 1.7 % 2 - 1) * .4, 'hit'), f = 880 * 2 ** ((Math.floor(i / 5) * 12 + [0, 2, 4, 7, 9][Math.floor(i) % 5]) / 12); [1, 1.5, 2.67, 4.1].forEach((m, j) => osc(o, f * m, .34 / (1 + j * .8), .42 / (1 + j * .5))); noise(o, 3800, 1, .7, .014); osc(o, 230, .6, .07, { to: 96 }); clack(o, 740, .3, .03); }),
  hush: ok((d = .3) => { duck(.94, d + .12, .35); }),
  crack: ok((i, k = 1) => { const o = bus(.27 * k, .6, 0, 'det'); for (let k = 0; k < 5 + i * 3; k++) clack(o, r(900, 2600), r(.12, .3), .04, Math.random() * .11); noise(o, 2200, 1, .7, .03); }),
  seal: ok(() => { const o = bus(.40, .9, 0, 'hit'); duck(.8, .18, .5); osc(o, 120, 1.0, .34, { to: 46 }); clack(o, 236, .7, .3); [98, 147, 196].forEach(f => osc(o, f, .22, 1.3, { a: .004 })); noise(o, 400, .5, .8, .12, { type: 'lowpass' }); }),
  uppercut: ok(() => { const o = bus(.46, .6, 0, 'hit'); duck(.7); osc(o, 170, 1.1, .26, { to: 48 }); clack(o, 820, .7, .1); noise(o, 1200, .8, .8, .06); }),
  firework: ok(() => { const o = bus(.34, .9, 0, 'hit'); duck(.6); noise(o, 900, .5, 1, .22, { type: 'lowpass', to: 120 }); osc(o, 150, 1.1, .24, { to: 44 }); for (const p of [-.6, 0, .6]) { const q = bus(.13, 1.2, p, 'det'); for (let i = 0; i < 15; i++) noise(q, r(2400, 5600), 6, r(.15, .6), r(.012, .03), { t: .12 + Math.random() ** 1.3 * 1.15 }); } if (key) { bloom(key, 1, .12); key = null; } }),
  slice: ok(() => { const o = bus(.26, 1, 0, 'hit'); duck(.8, .3, .4); noise(o, 1500, 2, 1, .12, { to: 5200, a: .03 }); osc(o, 190, .8, .09, { to: 80, t: .02 }); [2637, 3951].forEach((f, i) => osc(o, f, .14, 1.1, { t: .04 + i * .012, a: .003 })); }),
  trophy: ok(i => { const o = bus(.2, 1.1), s = [0, 2, 4, 7, 9], n = i % 15, f = 523.25 * 2 ** ((s[n % 5] + 12 * Math.floor(n / 5)) / 12); [1, 2.76, 5.4].forEach((m, k) => osc(o, f * m, .34 / (1 + k * 1.8), 1.3 / (1 + k), { a: .003 })); clack(o, 1500, .3, .05); }),
  check: ok(() => { const o = bus(.4, 1.1); [146.8, 220, 233.1].forEach((f, i) => { osc(o, f, .3, 1.2, { type: 'triangle', a: .008, t: i * .012 }); osc(o, f * 2.76, .05, .6, { t: i * .012 }); }); }),
  promote: ok(() => { const o = bus(.32, 1.3); [392, 523.25, 659.25, 784, 1046.5].forEach((f, i) => { osc(o, f, .3, 1.2, { t: i * .075, a: .006 }); osc(o, f * 2.01, .1, .8, { t: i * .075 }); }); noise(o, 1500, 1.4, .3, .8, { to: 7000, a: .4 }); }),
  fall: ok(k => { const o = bus(.6 * k, .7, 0, 'hit'); clack(o, 520, .7, .16); osc(o, 120, .9, .3, { to: 44 }); noise(o, 500, .7, .7, .08); if (k > .6) for (let i = 0; i < 5; i++) clack(o, 700 + i * 60, .16 / (1 + i * .5), .06, .24 + i * .085 - i * i * .006); }),
  victory: ok(() => { const o = bus(.34, 1.5); osc(o, 65.4, .9, 3.4, { a: .01 }); [130.8, 196, 261.6, 329.6, 392, 523.25].forEach((f, i) => { osc(o, f, .3, 3, { t: i * .06, a: .02, type: 'triangle' }); osc(o, f * 2.756, .05, 1.4, { t: i * .06 }); }); }),
  low: ok(() => { const o = bus(.25, 1); [220, 261.6].forEach((f, i) => osc(o, f, .4, .9, { t: i * .12, a: .01, type: 'triangle' })); }),
  join: ok(() => { const o = bus(.28, 1.2); [523.25, 784].forEach((f, i) => osc(o, f, .4, 1, { t: i * .13, a: .005 })); }),
  clock: ok(() => { const o = bus(.2, .4); clack(o, 2400, .4, .03); }),
};
})();
