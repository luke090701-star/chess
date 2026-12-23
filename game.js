/* 规则、对局流程与界面。规则判定使用 chess.js */
(() => {
const $ = i => document.getElementById(i), SQ = [...Array(64)].map((_, i) => 'abcdefgh'[i % 8] + ((i >> 3) + 1));
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-', CN = { p: '兵', n: '马', b: '象', r: '车', q: '后', k: '王' }, VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const WHY = { mate: '将杀', time: '超时', resign: '认输', stale: '逼和', rep: '三次重复', mat: '子力不足', fifty: '五十回合', agree: '双方同意' };
const store = (k, v) => { for (const s of ['sessionStorage', 'localStorage']) { if (s === 'sessionStorage' && k[0] === '.') continue; if (s === 'localStorage' && k[0] !== '.') continue; try { if (v === undefined) return JSON.parse(self[s].getItem('sj' + k)); v === null ? self[s].removeItem('sj' + k) : self[s].setItem('sj' + k, JSON.stringify(v)); } catch { return null; } } };
const rid = n => { const b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map(x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join(''); };

let uid = store('uid') || rid(10); store('uid', uid);
let net = null, up = false, peers = [], R = null, mode = 'menu', joining = null, host = false;   // mode: menu | seek | play
let G = new Chess(), shown = null, since = 0, chain = Promise.resolve(), busy = 0, sel = null, last = [], cursor = null, promoAsk = null, seenOpp = 0, warned = false, over = null;

/* ---------- 棋局记录 ---------- */
const enc = m => A64[SQ.indexOf(m.from)] + A64[SQ.indexOf(m.to)] + (m.promotion || '-');
const dec = s => { const o = []; for (let i = 0; i + 2 < s.length; i += 3) o.push({ from: SQ[A64.indexOf(s[i])], to: SQ[A64.indexOf(s[i + 1])], promotion: s[i + 2] === '-' ? undefined : s[i + 2] }); return o; };
function replay(s) { const g = new Chess(); try { for (const m of dec(s)) g.move(m); return g; } catch { return null; } }
const str = (x, n) => typeof x === 'string' ? x.slice(0, n) : '';
function clean(r) {                                     // 对方传来的内容一律先校验
  if (!r || typeof r !== 'object' || !/^[a-z2-9]{5}$/.test(r.id) || !/^([\w-]{2}[-qrbn])*$/.test(r.m || '') || r.m.length > 2400) return null;
  const num = x => Number.isFinite(x) ? x : 0;
  return { id: r.id, n: num(r.n), rev: num(r.rev), m: r.m, w: str(r.w, 12), b: str(r.b, 12), wn: str(r.wn, 14), bn: str(r.bn, 14), tc: [num(r.tc?.[0]), num(r.tc?.[1])], ck: [num(r.ck?.[0]), num(r.ck?.[1])], res: /^[wbd]-[a-z]+$/.test(r.res) ? r.res : '', off: /^(draw|undo|again)-[wb]$/.test(r.off) ? r.off : '', by: str(r.by, 12) };
}
const newer = (a, b) => a.n !== b.n ? a.n > b.n : !!a.res !== !!b.res ? !!a.res : a.rev !== b.rev ? a.rev > b.rev : a.m.length !== b.m.length ? a.m.length > b.m.length : a.by < b.by;
const solo = () => R && R.id === 'solo2';
const me = () => !R ? null : solo() ? G.turn() : R.w === uid ? 'w' : R.b === uid ? 'b' : null;
const near = () => !R ? 'w' : solo() ? 'w' : R.b === uid ? 'b' : 'w';
const full = () => R && R.w && R.b, live = () => mode === 'play' && full() && !R.res;
const oppUid = () => R && (R.w === uid ? R.b : R.b === uid ? R.w : '');

function commit(p) { R = { ...R, ...p, rev: R.rev + 1, by: uid }; sync(); save(); share(); }
function share() { if (net) net.set({ u: uid, nm: myName(), t: R && !solo() ? R.id : joining, R: R && !solo() ? R : null }); }
function save() { const s = R ? { R, since: Date.now() - (performance.now() - since), host } : null; store('game', s); if (R && R.m && !R.res && me()) store('.game', { ...s, uid, t: Date.now() }); else if (!R || R.res) store('.game', null); }
function adopt(r) { const old = R; if (!replay(r.m)) return; R = r; if (!old || old.m !== r.m) since = performance.now(); sync(old); save(); share(); }

/* 把记录与画面对齐：多一两步就演出来，否则直接摆好 */
function sync(old) {
  const m = R.m, base = shown; const g = replay(m); G = g; sel = null; Scene.release();
  if (base !== null && m.length > base.length && m.length - base.length <= 6 && m.startsWith(base)) {
    const pre = replay(base); for (const mv of dec(m.slice(base.length))) { const x = pre.move(mv); run(x, pre, dropFlag); }
  } else if (base !== m) { const b = m; run(null, g); }
  dropFlag = false; shown = m;
  const res = R.res; if (res && over !== R.n + res) { over = R.n + res; busy++; chain = chain.then(async () => { await finish(res); }).finally(() => { busy--; paint(); }); } else if (!res) { over = null; $('end').hidden = true; }
  paint();
}
let dropFlag = false;
const caps = g => { const c = { w: '', b: '' }; for (const m of g.history({ verbose: true })) if (m.captured) c[m.color] += m.captured; return c; };
function lay(g) { const map = {}; for (const r of g.board()) for (const p of r) if (p) map[p.square] = p.color + p.type; Scene.setPosition(map, caps(g)); const h = g.history({ verbose: true }), l = h[h.length - 1]; last = l ? [l.from, l.to] : []; }
function run(x, g, dropped) {
  const chk = g.inCheck(), mate = g.isCheckmate(), snap = x ? null : g, t0 = since; busy++;
  chain = chain.then(async () => {
    if (!x) { lay(snap); return; }
    last = [x.from, x.to]; Scene.marks({ last }); $('say').textContent = (x.color === 'w' ? '白方 ' : '黑方 ') + x.san;
    const ep = x.flags.includes('e'), r = x.color === 'w' ? '1' : '8';
    await Scene.playMove({ from: x.from, to: x.to, color: x.color, captured: x.captured, capSq: ep ? x.to[0] + x.from[1] : x.to, promo: x.promotion, dropped, check: chk, mate, castle: x.flags.includes('k') ? { from: 'h' + r, to: 'f' + r } : x.flags.includes('q') ? { from: 'a' + r, to: 'd' + r } : null });
  }).catch(e => { console.error(e); lay(g); }).finally(() => { busy--; if (x && since === t0) since = Math.min(performance.now(), t0 + SHOW); paint(); });
}
async function finish(res) {
  const [w, why] = res.split('-'); clearSel();
  if (why === 'mate') { await Scene.wait(.25); await Scene.topple(w === 'w' ? 'b' : 'w'); Scene.glory(w); await Scene.wait(1.7); }
  else if (w !== 'd') { Snd.low(); await Scene.topple(w === 'w' ? 'b' : 'w', true); await Scene.wait(.5); }
  else { Snd.join(); await Scene.wait(.6); }
  if (!R || R.res !== res) return;
  const mine = solo() ? null : me(); $('endT').textContent = w === 'd' ? '和棋' : mine ? (w === mine ? '你赢了' : '你输了') : w === 'w' ? '白方胜' : '黑方胜';
  $('endS').textContent = `${WHY[why] || ''}，共 ${Math.ceil(R.m.length / 6)} 回合`; $('end').hidden = false;
}
function judge(g) { return g.isCheckmate() ? (g.turn() === 'w' ? 'b' : 'w') + '-mate' : g.isStalemate() ? 'd-stale' : g.isInsufficientMaterial() ? 'd-mat' : g.isThreefoldRepetition() ? 'd-rep' : g.isDrawByFiftyMoves() ? 'd-fifty' : ''; }

/* ---------- 走子 ---------- */
const canPlay = () => live() && !busy && me() === G.turn();
const legal = s => G.moves({ square: s, verbose: true });
function clearSel() { sel = null; Scene.release(); marks(); }
function marks() {
  const o = { last, cursor }; if (sel) { o.sel = sel; const L = legal(sel); o.legal = L.filter(m => !m.captured).map(m => m.to); o.caps = L.filter(m => m.captured).map(m => m.to); }
  if (!busy && G.inCheck() && R) { const k = G.findPiece({ type: 'k', color: G.turn() }); o.check = k[0]; } Scene.marks(o);
}
function choose(s) { if (sel !== s) { sel = s; Scene.grab(s); } marks(); }
function attempt(to, dropped) {
  const L = legal(sel).filter(m => m.to === to); if (!L.length) return false; const from = sel;
  if (L[0].promotion) { promoAsk = { from, to, dropped }; $('promo').hidden = false; $('promo').querySelector('button').focus(); return true; }
  go({ from, to }, dropped); return true;
}
function go(m, dropped) {
  if (!canPlay()) return; const g = replay(R.m), x = g.move(m); const c = G.turn(), i = c === 'w' ? 0 : 1, ck = [...R.ck];
  if (R.tc[0] && R.m.length >= 6) ck[i] = Math.max(0, ck[i] - (performance.now() - since)) + R.tc[1]; since = performance.now(); dropFlag = dropped;
  commit({ m: R.m + enc(x), ck, off: '', res: judge(g) });
}
document.querySelectorAll('#promo button').forEach(b => { b.onclick = () => { const p = promoAsk; promoAsk = null; $('promo').hidden = true; if (b.dataset.p && p) go({ from: p.from, to: p.to, promotion: b.dataset.p }, p.dropped); else clearSel(); }; });

const cv = $('gl'), pt = new Map(); let down = null, pinch = 0, mid = null;
const xy = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function target(x, y) {
  const h = Scene.pick(x, y), own = s => s && G.get(s)?.color === G.turn();
  if (sel) { const L = legal(sel).map(m => m.to); if (h.piece && L.includes(h.piece)) return { move: h.piece }; if (h.piece && own(h.piece) && h.piece !== h.square) { if (L.includes(h.square)) return { move: h.square }; return { own: h.piece }; } if (L.includes(h.square)) return { move: h.square }; }
  return own(h.piece) ? { own: h.piece } : own(h.square) ? { own: h.square } : {};
}
cv.addEventListener('pointerdown', e => {
  const [x, y] = xy(e); $('vmenu').hidden = true; if (acting) { Scene.tempo = 5; return; } pt.set(e.pointerId, [x, y]); try { cv.setPointerCapture(e.pointerId); } catch {} cursor = null;
  if (pt.size === 2) { const p = [...pt.values()]; pinch = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); mid = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2]; down = null; Scene.release(); sel = null; marks(); return; }
  down = { x, y, orbit: true, was: sel, free: e.button > 0 }; if (e.button > 0 || !canPlay()) return; const t = target(x, y);
  if (t.move) { down.orbit = false; down.done = attempt(t.move); } else if (t.own) { down.orbit = false; down.own = t.own; choose(t.own); }
});
cv.addEventListener('pointermove', e => {
  const [x, y] = xy(e); if (e.pointerType === 'mouse') Scene.parallax(x / cv.clientWidth * 2 - 1, y / cv.clientHeight * 2 - 1);
  if (pt.has(e.pointerId)) pt.set(e.pointerId, [x, y]);
  if (pt.size === 2) { const p = [...pt.values()], d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); if (pinch) Scene.zoom(pinch / d); pinch = d; const c = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2]; if (mid) Scene.orbit(c[0] - mid[0], c[1] - mid[1]); mid = c; keepView(); return; }
  if (!down) { if (e.pointerType === 'mouse') { const t = canPlay() ? target(x, y) : {}; Scene.hover(t.own && t.own !== sel ? t.own : null); cv.style.cursor = t.own || t.move ? 'pointer' : 'grab'; } return; }
  if (!down.moved && Math.hypot(x - down.x, y - down.y) > (e.pointerType === 'mouse' ? 5 : 10)) { down.moved = true; Scene.hover(null); }
  if (down.moved) { if (down.own && sel) { const s = Scene.drag(x, y); if (s !== down.over) { down.over = s; } cv.style.cursor = 'grabbing'; } else if (down.orbit) { const dx = x - (down.lx ?? down.x), t = e.timeStamp; Scene.orbit(dx, y - (down.ly ?? down.y)); down.v = dx / Math.max(4, t - (down.t || t - 16)) * 1000; down.lx = x; down.ly = y; down.t = t; cv.style.cursor = 'grabbing'; } }
});
const lift = e => {
  pt.delete(e.pointerId); pinch = 0; const d = down; down = null; if (!d || e.type === 'pointercancel') { if (d) clearSel(); return; } const [x, y] = xy(e);
  if (d.own && sel) { if (d.moved) { const s = Scene.drag(x, y); if (!(s && attempt(s, true))) clearSel(); } else if (d.was === d.own) clearSel(); } else if (d.orbit && d.moved) { if (e.timeStamp - d.t < 60) Scene.fling(d.v * .5); keepView(); } else if (!d.moved && !d.done && !d.free && sel) clearSel();
};
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
cv.addEventListener('wheel', e => { e.preventDefault(); Scene.zoom(Math.exp(e.deltaY * .001)); keepView(); }, { passive: false }); cv.addEventListener('contextmenu', e => e.preventDefault());
let acting = false, kv = 0; const keepView = () => { clearTimeout(kv); kv = setTimeout(() => store('.view', Scene.getView()), 900); };
const VIEWS = { home: [0, null], side: [Math.PI / 2, 1.0], far: [Math.PI, .8], low: [.4, 1.3, .92], top: [0, .001] };
document.querySelectorAll('#vmenu [data-v]').forEach(b => { b.onclick = () => { Scene.setView(...VIEWS[b.dataset.v]); keepView(); $('vmenu').hidden = true; }; });
$('view').onclick = () => { $('vmenu').hidden = !$('vmenu').hidden; };
const HDN = { auto: '自动', high: '高清', low: '流畅' }, opt = () => { $('fx').textContent = '吃子绝技：' + (Scene.fx ? '开' : '关'); $('cine').textContent = '电影镜头：' + (Scene.cinema ? '开' : '关'); $('hd').textContent = '画质：' + HDN[Scene.hd]; };
$('fx').onclick = () => { Scene.fx = !Scene.fx; store('.fx', Scene.fx); opt(); }; $('cine').onclick = () => { Scene.cinema = !Scene.cinema; store('.cine', Scene.cinema); opt(); }; $('hd').onclick = () => { const L = Object.keys(HDN); Scene.hd = L[(L.indexOf(Scene.hd) + 1) % 3]; store('.hd', Scene.hd); opt(); };
if (store('.fx') === false) Scene.fx = false; if (store('.cine') === false) Scene.cinema = false; if (HDN[store('.hd')]) Scene.hd = store('.hd'); opt();
/* 绝技开演：报出招名。看过一遍的、限时的棋局放快一些；演出途中点一下就快进 */
let ct = 0, tips = 0; const seen = new Set(); Scene.onSig = n => {
  const e = $('call'); e.textContent = n; if (tips++ < 3) { const s = document.createElement('small'); s.textContent = '点一下快进'; e.append(s); } e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(ct); ct = setTimeout(() => e.classList.remove('on'), 1900);
  acting = true; document.body.classList.toggle('acting', Scene.cinema); Scene.tempo = 1; }; Scene.onSigEnd = () => { acting = false; Scene.tempo = 1; document.body.classList.remove('acting'); };
cv.addEventListener('keydown', e => {
  if (acting && (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) { e.preventDefault(); Scene.tempo = 5; return; }
  let D = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]; const f = 1;
  if (D) { const h = Scene.heading(), c = Math.round(Math.cos(h)), s = Math.round(Math.sin(h)), q = Math.abs(c) === Math.abs(s) ? [1, 0] : [c, s]; D = [D[0] * q[0] - D[1] * q[1], D[0] * q[1] + D[1] * q[0]]; }
  if (D) { e.preventDefault(); const c = cursor || sel || (near() === 'w' ? 'e2' : 'e7'), x = Math.min(7, Math.max(0, c.charCodeAt(0) - 97 + D[0] * f)), y = Math.min(8, Math.max(1, +c[1] + D[1] * f)); cursor = 'abcdefgh'[x] + y; const p = G.get(cursor); $('say').textContent = cursor + (p ? (p.color === 'w' ? ' 白' : ' 黑') + CN[p.type] : ''); marks(); }
  else if ((e.key === 'Enter' || e.key === ' ') && cursor && canPlay()) { e.preventDefault(); if (sel && attempt(cursor)) return; if (G.get(cursor)?.color === G.turn()) choose(cursor); else clearSel(); } else if (e.key === 'Escape') { cursor = null; clearSel(); }
});

/* ---------- 界面 ---------- */
const fmt = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return ms < 10000 ? (ms / 1000).toFixed(1) : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
const SHOW = 14000;                                     // 演出时双方停表，最多停 14 秒
const clockOf = c => { const i = c === 'w' ? 0 : 1; return R.ck[i] - (live() && R.m.length >= 6 && G.turn() === c ? Math.max(0, performance.now() - since - (busy ? SHOW : 0)) : 0); };
const myName = () => ($('nick').value.trim() || '棋手').slice(0, 14);
const online = u => peers.some(p => p.u === u);
function paint() {
  document.body.dataset.mode = mode; document.body.classList.toggle('over', !!(R && R.res)); $('menu').hidden = mode !== 'menu'; $('seek').hidden = mode !== 'seek'; $('demo').hidden = mode !== 'demo'; $('vmenu').hidden = true; for (const i of ['topbar', 'botbar']) $(i).hidden = mode !== 'play'; if (mode !== 'play') { $('end').hidden = true; $('list').hidden = true; }
  if (mode === 'play' && R) {
    const n = near(), c = caps(G), diff = { w: 0, b: 0 }; for (const k of 'wb') for (const t of c[k]) diff[k] += VAL[t];
    for (const [el, k] of [['pT', n === 'w' ? 'b' : 'w'], ['pB', n]]) {
      const e = $(el); e.dataset.c = k; e.classList.toggle('on', !!(live() && G.turn() === k)); const u = R[k]; e.querySelector('b').textContent = solo() ? (k === 'w' ? '白方' : '黑方') : R[k + 'n'] || '棋手';
      const gone = !solo() && u && u !== uid && !online(u); e.classList.toggle('gone', gone); const lead = diff[k] - diff[k === 'w' ? 'b' : 'w'];
      e.querySelector('small').textContent = gone ? '掉线了，等待重连' : R.res ? (k === 'w' ? '执白' : '执黑') : live() && G.turn() === k ? (G.inCheck() ? '被将军' : solo() || u !== uid ? '思考中' : '轮到你') : lead > 0 ? `子力领先 ${lead}` : k === 'w' ? '执白' : '执黑';
    }
    const seat = solo() || me(); $('undo').hidden = !seat; $('undo').disabled = !live() || !R.m || (!solo() && !lastBy(me())); $('draw').hidden = $('resign').hidden = !seat || solo(); $('draw').disabled = $('resign').disabled = !live(); $('again2').hidden = !(solo() && R.m);
    const h = G.history(), o = $('moves'); if (o.dataset.m !== R.m) { o.dataset.m = R.m; o.replaceChildren(...h.reduce((a, s, i) => { if (i % 2 === 0) a.push(document.createElement('li')); const b = document.createElement('span'); b.textContent = s; a[a.length - 1].append(b); return a; }, [])); o.scrollTop = 1e6; } $('none').hidden = !!h.length;
    // 对方的提议
    const [k, by] = R.off.split('-'), mine = me(), ask = k && mine && !solo() && by !== mine, sent = k && by === mine; $('offer').hidden = !ask && !sent;
    if (ask) { $('offT').textContent = { draw: '对方提议和棋', undo: '对方想悔一步棋', again: '对方想再来一局' }[k]; } if (sent) $('offT').textContent = { draw: '已提议和棋，等对方回应', undo: '已请求悔棋，等对方回应', again: '已邀请再来一局，等对方回应' }[k]; $('yes').hidden = !ask; $('no').textContent = ask ? '拒绝' : '撤回';
    $('again').hidden = !seat; $('again').disabled = !!(k === 'again' && by === mine);
    tick();
  }
  if (mode === 'seek') { const j = !!joining; $('seekT').textContent = j ? '正在寻找棋桌' : '等待对手入座'; $('code').textContent = (joining || R?.id || '').toUpperCase(); $('copy').hidden = j; $('seekS').textContent = !up && net?.kind !== 'none' ? '正在连接…' : j ? '请确认对方还开着页面，并且桌号一致。' : net?.kind === 'room' ? '先用右上角的分享把页面开放给对方，再把链接或桌号发过去。' : '把链接或桌号发给对方，打开就能入座。'; }
  if (mode === 'menu') {
    const T = new Map(); peers.forEach(p => { const r = clean(p.R); if (r && p.t === r.id && !r.res && (!r.w || !r.b)) T.set(r.id, { r, nm: str(p.nm, 14) }); });
    $('tables').replaceChildren(...[...T.values()].slice(0, 5).map(({ r, nm }) => { const b = document.createElement('button'); b.className = 'table'; const a = document.createElement('b'), s = document.createElement('span'); a.textContent = (nm || '棋手') + ' 在等对手'; s.textContent = `${tcName(r.tc)}，你执${r.w ? '黑' : '白'}　入座`; b.append(a, s); b.onclick = () => join(r.id); return b; }));
    $('off').hidden = !net || net.kind !== 'none'; for (const i of ['make', 'joinB']) $(i).disabled = !net || net.kind === 'none'; $('make').textContent = net ? '开一桌' : '正在连接…';
  }
  if (!busy && mode !== 'demo') marks(); lay2();
}
const lastBy = c => !!R.m && (R.m.length / 3 >= (c === 'w' ? 1 : 2));
const tcName = t => t[0] ? `${t[0] / 60000} 分${t[1] ? ` + ${t[1] / 1000} 秒` : ''}` : '不限时';
function lay2() {
  const w = innerWidth, h = innerHeight, P = mode === 'demo' ? $('demo') : mode === 'menu' ? $('menu') : mode === 'seek' ? $('seek') : null, i = { l: 14, r: 14, t: 18, b: 18 };
  if (P) { const r = P.getBoundingClientRect(); if (w > 620) i.l = r.right + 10; else { i.b = Math.min(h - r.top + 6, h * .66); i.t = 10; } } else { i.t = $('topbar').offsetHeight + 10; i.b = $('botbar').offsetHeight + 8; if (!$('list').hidden && w > 900) i.r = $('list').offsetWidth + 24; } Scene.insets(i);
}
function tick() {
  if (mode !== 'play' || !R) return; for (const e of [$('pT'), $('pB')]) { const t = e.querySelector('time'); t.hidden = !R.tc[0]; if (R.tc[0]) { const v = clockOf(e.dataset.c); t.textContent = fmt(v); t.classList.toggle('hot', v < 20000 && live()); } }
  if (live() && R.tc[0] && me()) { const c = G.turn(), v = clockOf(c); if (c === me() && v < 10000 && v > 0 && Math.ceil(v / 1000) !== warned) { warned = Math.ceil(v / 1000); Snd.clock(); } if (v <= (c === me() ? 0 : -2500)) { const o = c === 'w' ? 'b' : 'w'; commit({ res: (G.board().flat().some(p => p && p.color === o && p.type !== 'k') ? o : 'd') + '-time', off: '' }); } }
}
setInterval(tick, 100);

/* ---------- 绝技图鉴 ---------- */
const K = 'e1wk g8bk g7bp h7bp f2wp g2wp ';
const DEMO = [['雷弓法相', '象', K + 'b2wb e5bq', 'b2e5'], ['女王审判', '后，三格以上', K + 'b3wq e6br', 'b3e6'], ['千刃玫瑰', '后，两格以内', K + 'd3wq e5bp d5bn', 'd3d5'], ['双后争辉', '后对后', K + 'd2wq d5bq', 'd2d5'], ['天火攻城', '车，四格以上', K + 'd1wr d6bn', 'd1d6'], ['天降王城', '车，三格以内', K + 'd3wr d5bb', 'd3d5'], ['铁蹄天降', '马吃车或后', K + 'd3wn e5bq', 'd3e5'], ['万马奔腾', '马吃其他子', K + 'c3wn d5bb', 'c3d5'], ['王者之剑', '王', 'd3wk g8bk g7bp h7bp e4bn', 'd3e4'], ['长枪方阵', '兵', K + 'd4wp e5bn', 'd4e5'], ['以下克上', '兵吃车或后', K + 'd4wp e5bq', 'd4e5'], ['擦身斩', '兵，吃过路兵', K + 'e5wp d5bp', 'e5d6', 'd5']];
let demoing = false;
async function demo(i) {
  if (demoing) return; demoing = true; const [, , m, v, ep] = DEMO[i], map = {}; m.trim().split(' ').forEach(x => { map[x.slice(0, 2)] = x.slice(2); }); const from = v.slice(0, 2), to = v.slice(2), was = Scene.fx, bs = [...$('dlist').children]; bs.forEach((b, j) => { b.disabled = true; b.classList.toggle('cur', i === j); });
  try { Scene.fx = true; last = [from, to]; Scene.setPosition(map, { w: '', b: '' }); Scene.marks({ last }); await Scene.wait(.45); await Scene.playMove({ from, to, color: 'w', captured: map[ep || to][1], capSq: ep || to }); await Scene.wait(.5); } finally { Scene.fx = was; demoing = false; bs.forEach(b => { b.disabled = false; }); }
}
$('dlist').replaceChildren(...DEMO.map(([id, w], i) => { const b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'); n.textContent = id; s.textContent = w; b.append(n, s); b.onclick = () => demo(i); return b; }));
const pack = async () => {
  const b = $('demoB'), hd = Math.min(screen.width, screen.height) < 620 && Scene.hd !== 'high' ? null : HD(); hd?.catch(() => {}); b.disabled = true;      // 手机屏幕小，用不上 4K 贴图，省流量也省显存
  try { await PACK(k => { b.textContent = `绝技图鉴（载入 ${Math.round(k * 100)}%）`; }); Snd.samples(FXS); await FX.ready; await ARTS.warm(); b.disabled = false; b.textContent = '绝技图鉴'; self.PACKED = true; } catch (e) { console.warn(e); b.textContent = '特效没有载入，刷新重试'; } try { if (hd) { await hd; await Scene.sharpen(TEXHD); self.TEXHD = null; } } catch (e) { console.warn(e); } };
$('demoB').onclick = () => { mode = 'demo'; Scene.menu(false); Scene.view('w'); paint(); demo(0); }; $('demoX').onclick = () => { if (demoing) return; leave(); };

/* ---------- 流程 ---------- */
function enter() { const first = mode !== 'play'; mode = 'play'; if (first) { Scene.menu(false); Scene.view(near()); if (innerWidth > 1180) $('list').hidden = false; } try { if (!solo()) history.replaceState(null, '', '#' + R.id); } catch {} paint(); }
function fresh(id, tc) { shown = null; over = null; since = performance.now(); return { id, n: 1, rev: 1, m: '', w: '', b: '', wn: '', bn: '', tc, ck: [tc[0], tc[0]], res: '', off: '', by: uid }; }
const pickv = n => document.querySelector(`input[name=${n}]:checked`).value;
function make() {
  const [a, b] = pickv('tc').split('+').map(Number), s = pickv('side'), c = s === 'r' ? (Math.random() < .5 ? 'w' : 'b') : s; host = true; joining = null; store('.nick', myName());
  R = { ...fresh(rid(5), [a * 60000, b * 1000]), [c]: uid, [c + 'n']: myName() }; mode = 'seek'; net.open(R.id, true); try { history.replaceState(null, '', '#' + R.id); } catch {} sync(); save(); share();
}
function join(id) { id = id.trim().toLowerCase(); if (!/^[a-z2-9]{5}$/.test(id)) { note('桌号是 5 位字母或数字'); return; } store('.nick', myName()); host = false; joining = id; R = null; mode = 'seek'; net.open(id, false); share(); meet(); paint(); }
function leave() { if (R && live() && !solo() && me() && R.m && !leave.ok) { leave.ok = 1; $('quit').textContent = '确定离开？'; setTimeout(() => { leave.ok = 0; $('quit').textContent = '离开'; }, 2500); return; } leave.ok = 0; $('quit').textContent = '离开'; if (acting) Scene.tempo = 6; if (net) net.close(); R = null; joining = null; mode = 'menu'; shown = null; store('game', null); store('.game', null); share(); try { history.replaceState(null, '', ' '); } catch {} G = new Chess(); run(null, G); Scene.menu(true); paint(); }
function meet() {                                       // 每次收到同伴状态都走一遍
  if (joining) { for (const p of peers) { const r = clean(p.R); if (!r || r.id !== joining || p.t !== joining) continue; joining = null; shown = null; R = r; since = performance.now();
    const c = r.w === uid || r.b === uid ? null : !r.w ? 'w' : !r.b ? 'b' : r.w !== p.u && !online(r.w) ? 'w' : r.b !== p.u && !online(r.b) ? 'b' : null; Snd.join(); if (c) commit({ [c]: uid, [c + 'n']: myName() }); else { sync(); share(); note(me() ? '已回到棋局' : '两位棋手已入座，你在观战'); } enter(); save(); return; } }
  if (R && !solo()) { for (const p of peers) { const r = clean(p.R); if (r && r.id === R.id && newer(r, R)) { const was = full(), n0 = R.n; adopt(r); if (!was && full()) { Snd.join(); note((R[near() === 'w' ? 'bn' : 'wn'] || '对手') + ' 入座了'); } if (R.n !== n0) { Scene.view(near()); $('end').hidden = true; } } } if (mode === 'seek' && full()) enter(); }
  paint();
}
let nt = 0; function note(t) { const e = $('note'); e.textContent = t; e.classList.add('on'); clearTimeout(nt); nt = setTimeout(() => e.classList.remove('on'), 2600); }
function undo(c) { let k = R.m.length / 3, d = (k % 2 === 0 ? 'w' : 'b') === c ? 2 : 1; since = performance.now(); commit({ m: R.m.slice(0, -3 * d), off: '', res: '' }); }
function again() { since = performance.now(); R = { ...R, n: R.n + 1, m: '', w: R.b, b: R.w, wn: R.bn, bn: R.wn, ck: [R.tc[0], R.tc[0]], res: '', off: '' }; $('end').hidden = true; commit({}); Scene.view(near()); }
const other = c => c === 'w' ? 'b' : 'w';
$('make').onclick = make; $('joinB').onclick = () => join($('joinI').value); $('joinI').onkeydown = e => { if (e.key === 'Enter') join(e.target.value); };
$('solo').onclick = () => { R = { ...fresh('solo2', [0, 0]), w: uid, b: uid }; sync(); enter(); save(); };
$('undo').onclick = () => { if (solo()) undo(other(G.turn())); else commit({ off: 'undo-' + me() }); }; $('draw').onclick = () => commit({ off: 'draw-' + me() });
$('resign').onclick = e => { const b = e.currentTarget; if (b.dataset.s) { delete b.dataset.s; b.textContent = '认输'; commit({ res: other(me()) + '-resign', off: '' }); } else { b.dataset.s = 1; b.textContent = '确定认输？'; setTimeout(() => { delete b.dataset.s; b.textContent = '认输'; }, 2500); } };
$('yes').onclick = () => { const [k, by] = R.off.split('-'); if (k === 'draw' && live()) commit({ res: 'd-agree', off: '' }); if (k === 'undo' && live() && lastBy(by)) undo(by); if (k === 'again') again(); }; $('no').onclick = () => commit({ off: '' });
$('again').onclick = $('again2').onclick = () => { if (solo()) { R = { ...R, n: R.n + 1, m: '', res: '' }; $('end').hidden = true; commit({}); } else if (R.off === 'again-' + other(me())) again(); else commit({ off: 'again-' + me() }); }; $('look').onclick = () => { $('end').hidden = true; };
$('quit').onclick = $('home').onclick = $('cancel').onclick = leave;
const sl = () => { $('snd').textContent = Snd.on ? '声音开' : '声音关'; }; $('snd').onclick = () => { Snd.toggle(); sl(); }; sl();
$('book').onclick = () => { $('list').hidden = !$('list').hidden; paint(); };
const link = () => (self.claude?.use ? self.SHARE_URL : location.href.split('#')[0]) + '#' + R.id;
$('copy').onclick = async () => { const t = self.claude?.use && !self.SHARE_URL ? R.id.toUpperCase() : link(); try { await navigator.clipboard.writeText(t); note('已复制，发给对方吧'); } catch { note('复制不了，请直接把桌号告诉对方'); } };
$('resume').onclick = () => { const s = store('.game'); if (!s) return; uid = s.uid; store('uid', uid); restore(s); };
function restore(s) { const r = s.R.id === 'solo2' ? s.R : clean(s.R); if (!r || !replay(r.m)) return false; host = s.host; shown = null; over = null; R = r; since = performance.now() - Math.max(0, Date.now() - s.since); if (!solo()) net.open(R.id, host); sync(); if (full()) enter(); else { mode = 'seek'; paint(); } share(); save(); return true; }
addEventListener('resize', () => lay2()); new ResizeObserver(lay2).observe($('menu'));

(async () => {
  $('nick').value = store('.nick') || ''; const vw = store('.view'); if (vw && Number.isFinite(vw.o)) Scene.setView(vw.o, Number.isFinite(vw.p) ? vw.p : null, vw.z || 1); run(null, G); shown = null; await chain; await Scene.ready(); lay2(); document.body.classList.add('ready'); pack();
  let hot = null; try { self.claude?.hot?.snapshot(() => R ? { uid, R, host, since: Date.now() - (performance.now() - since) } : null); if (self.claude?.hot?.ready) await Promise.race([new Promise(r => self.claude.hot.ready(d => { hot = d; r(); })), new Promise(r => setTimeout(r, 800))]); } catch {}
  const go0 = hot?.R ? hot : store('game'); if (hot?.uid) uid = hot.uid;
  const s = store('.game'); $('resume').hidden = !(s && !go0 && Date.now() - s.t < 864e5); if (go0 && go0.R.id === 'solo2') restore(go0); paint();
  net = await makeNet(p => { peers = p.filter(x => typeof x.u === 'string'); meet(); }, c => { up = c; paint(); });
  if (go0 && go0.R.id !== 'solo2') { if (mode === 'menu') restore(go0); } else if (mode === 'menu') { const h = location.hash.slice(1); if (/^[a-z2-9]{5}$/.test(h)) join(h); }
  if (net.kind === 'p2p' && mode === 'menu') up = true; share(); paint();
})();
self.__game = { get R() { return R; }, get busy() { return busy; }, get mode() { return mode; }, go: (from, to, promotion) => { sel = from; go({ from, to, promotion }); }, get peers() { return peers; } };
})();
