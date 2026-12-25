/* 规则与电脑对手。整段包在函数里，网页和后台线程共用同一份。 */
self.GAZE = function GAZE() {
/* 石像不许动 rules engine. Square 0 = a8, 63 = h1. Piece = type | side<<3 (white 0, black 1).
   A turn = move one statue, then aim your lamp (a 3x3 area). Enemy statues in the light cannot move on their next turn.
   A statue that was held last time cannot be held twice running ("blink"). Take the king to win. */
const P=1,N=2,B=3,R=4,Q=5,K=6,VAL=[0,1,3,3,5,9,0];
const RULE={blink:true,span:3};
const DG=[[1,1],[1,-1],[-1,1],[-1,-1]],OR=[[1,0],[-1,0],[0,1],[0,-1]],AL=DG.concat(OR),KN=[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const T=p=>p&7,S=p=>p>>3,on=(r,c)=>r>=0&&r<8&&c>=0&&c<8;
const jump=L=>Array.from({length:64},(_,s)=>L.map(([a,b])=>[(s>>3)+a,(s&7)+b]).filter(([r,c])=>on(r,c)).map(([r,c])=>r*8+c));
const ray=L=>Array.from({length:64},(_,s)=>L.map(([a,b])=>{const o=[];let r=(s>>3)+a,c=(s&7)+b;while(on(r,c)){o.push(r*8+c);r+=a;c+=b}return o}).filter(o=>o.length));
const JN=jump(KN),JK=jump(AL),RD=ray(DG),RO=ray(OR),RA=ray(AL),PA=[0,1].map(w=>jump(w?[[1,-1],[1,1]]:[[-1,-1],[-1,1]]));
/* every place the lamp can stand: top-left corners of a span x span window */
let LAMPS=[];const setSpan=n=>{RULE.span=n;LAMPS=[];for(let r=0;r<=8-n;r++)for(let c=0;c<=8-n;c++){const o=[];for(let i=0;i<n;i++)for(let j=0;j<n;j++)o.push((r+i)*8+c+j);LAMPS.push(o)}};setSpan(3);
function start(){const s={b:new Int8Array(64),t:0,cr:15,ep:-1,held:[],awake:[],lamp:[-1,-1],ply:0,h:0};
  [R,N,B,Q,K,B,N,R].forEach((p,i)=>{s.b[i]=p|8;s.b[8+i]=P|8;s.b[48+i]=P;s.b[56+i]=p});return s}
const copy=s=>({b:s.b.slice(),t:s.t,cr:s.cr,ep:s.ep,held:s.held,awake:s.awake,lamp:s.lamp.slice(),ply:s.ply,h:s.h});
/* held: squares of t's statues frozen this turn. awake: squares of t's statues that cannot be held next time */
function moves(s,free){const {b,t}=s,o=[];
  for(let f=0;f<64;f++){const p=b[f];if(!p||S(p)!==t||(!free&&s.held.includes(f)))continue;const k=T(p),foe=x=>b[x]&&S(b[x])!==t;
    if(k===P){const d=t?8:-8,last=t?7:0,one=f+d,add=x=>o.push(x>>3===last?{f,t:x,p:Q}:{f,t:x});
      if(!b[one]){add(one);if((f>>3)===(t?1:6)&&!b[one+d])o.push({f,t:one+d})}
      for(const x of PA[t][f])if(foe(x))add(x);else if(x===s.ep)o.push({f,t:x,e:x-d})}
    else if(k===N||k===K){for(const x of(k===N?JN:JK)[f])if(!b[x]||foe(x))o.push({f,t:x});
      if(k===K){const h=t?0:56,r=R|t<<3;if(f===h+4){const ice=q=>!free&&s.held.includes(q);if(s.cr&(t?4:1)&&!b[h+5]&&!b[h+6]&&b[h+7]===r&&!ice(h+7))o.push({f,t:h+6,c:[h+7,h+5]});if(s.cr&(t?8:2)&&!b[h+3]&&!b[h+2]&&!b[h+1]&&b[h]===r&&!ice(h))o.push({f,t:h+2,c:[h,h+3]})}}}
    else for(const l of(k===B?RD:k===R?RO:RA)[f])for(const x of l){if(b[x]){if(foe(x))o.push({f,t:x});break}o.push({f,t:x})}}
  return o}
/* move only; the lamp is aimed afterwards with aim() */
function step(s,m){const n=copy(s),b=n.b,t=s.t,p=b[m.f],cap=b[m.t]||m.e!=null;
  if(m.e!=null)b[m.e]=0;b[m.t]=m.p?m.p|t<<3:p;b[m.f]=0;if(m.c){b[m.c[1]]=b[m.c[0]];b[m.c[0]]=0}
  n.ep=T(p)===P&&Math.abs(m.t-m.f)===16?(m.t+m.f)/2:-1;
  if(b[60]!==K)n.cr&=~3;if(b[4]!==(K|8))n.cr&=~12;if(b[63]!==R)n.cr&=~1;if(b[56]!==R)n.cr&=~2;if(b[7]!==(R|8))n.cr&=~4;if(b[0]!==(R|8))n.cr&=~8;
  /* my statues that were held this turn are awake: the enemy cannot hold them next */
  n.mine=RULE.blink?s.held.slice():[];n.h=cap||T(p)===P?0:s.h+1;n.moved=m;return n}
/* squares the lamp would actually hold */
const catches=(n,L)=>LAMPS[L].filter(q=>n.b[q]&&S(n.b[q])!==n.t&&!n.awake.includes(q));
function aim(n,L){const s=copy(n);s.held=L<0?[]:catches(n,L);s.lamp[n.t]=L;s.awake=n.mine;s.t=1-n.t;s.ply++;return s}
const kings=b=>[b.includes(K),b.includes(K|8)];
/* which of side w's enemies could take w's king right now, ignoring light */
function threats(s,w){const k=s.b.indexOf(K|w<<3);return[...new Set(moves({...s,t:1-w,ep:-1},true).filter(m=>m.t===k).map(m=>m.f))]}
function ended(s){const [w,b]=kings(s.b);if(!w)return{w:1,y:'king'};if(!b)return{w:0,y:'king'};if(s.h>=80)return{w:-1,y:'quiet'};return null}

/* ---------- computer player ---------- */
const C=[0,100,310,325,500,920,20000];
const PST=(()=>{const f=(k,r,c)=>{const m=3.5-Math.max(Math.abs(r-3.5),Math.abs(c-3.5));switch(k){case P:return[0,90,50,26,16,6,0,0].at(r)+(r<6&&c>2&&c<5?8:0);case N:return m*14-22;case B:return m*8-8;case R:return r===1?18:c>2&&c<5?6:0;case Q:return m*4;case K:return r===7?(c>5||c<3?22:0):-(7-r)*16}return 0};return[0,1].map(w=>Array.from({length:7},(_,k)=>Array.from({length:64},(_,q)=>f(k,w?7-(q>>3):q>>3,q&7))))})();
function score(b,t){let v=0;for(let q=0;q<64;q++){const p=b[q];if(p){const z=C[T(p)]+PST[S(p)][T(p)][q];v+=S(p)?-z:z}}return t?-v:v}
let dl=0,cnt=0;
/* n = after my move, lamp not aimed. Returns {v,L}: best worst-case for me over all lamp places */
function answer(n,d){
  const me=n.t,op=1-me,q=copy(n);q.t=op;q.held=[];q.awake=n.mine;
  if(!n.b.includes(K|op<<3))return{v:30000+d*100,L:0};
  const R0=moves(q),base=-score(n.b,op);let L=[];
  if(dl&&!(++cnt&63)&&Date.now()>dl)throw 0;
  for(const m of R0){const g=n.b[m.t];let u;if(g&&T(g)===K)u=30000+d*100;else if(d<=0){ // static: my gain on the reply, minus a likely recapture that no lamp can stop twice
      const p=T(n.b[m.f]);u=-base+(g?C[T(g)]:0)+(m.p?800:0)+PST[op][m.p||p][m.t]-PST[op][p][m.f]+(g?PST[me][T(g)][m.t]:0);
      if(guard(n,m,me))u-=C[p]*.55}
    else{const x=step(q,m);u=answer(x,d-1).v}
    L.push([u,m.f])}
  if(!L.length)return{v:base,L:0};L.sort((a,b)=>b[0]-a[0]);
  /* choose the light that leaves the enemy the least */
  let best=1e9,bl=0;const aw=n.awake,go=new Uint8Array(64);for(const [,f] of L)if(!aw.includes(f)&&go[f]<9)go[f]++;
  for(let i=0;i<LAMPS.length;i++){const A=LAMPS[i];let u=-1e5;for(const [v,f] of L)if(!A.includes(f)||aw.includes(f)){u=v;break}if(u===-1e5)u=-base;let bonus=0;if(d>=0)for(const f of A)if(go[f])bonus+=1.5+go[f]*.4;u-=bonus;if(u<best){best=u;bl=i}}
  return{v:-best,L:bl}}
function guard(n,m,me){const b=n.b,sv=b[m.f],tv=b[m.t];b[m.t]=sv;b[m.f]=0;let y=false,q=m.t;
  for(const x of PA[1-me][q])if(b[x]===(P|me<<3))y=true;if(!y)for(const x of JN[q])if(b[x]===(N|me<<3)){y=true;break}if(!y)for(const x of JK[q])if(b[x]===(K|me<<3)){y=true;break}
  if(!y)for(const l of RD[q]){for(const x of l)if(b[x]){if(S(b[x])===me&&(T(b[x])===B||T(b[x])===Q))y=true;break}if(y)break}
  if(!y)for(const l of RO[q]){for(const x of l)if(b[x]){if(S(b[x])===me&&(T(b[x])===R||T(b[x])===Q))y=true;break}if(y)break}
  b[m.f]=sv;b[m.t]=tv;return y}
/* depth 0 = one reply ahead, 1 = two, 2 = three */
function think(s,depth,{ms=0,wobble=0,seen=null}={}){const L=moves(s);if(!L.length)return null;for(const m of L)m.w=(Math.random()-.5)*2*wobble;
  let best=null;dl=0;for(let d=0;d<=depth;d++){let top=-1e9,pick=null;dl=ms&&d?ms+think.t0:0;if(!d)think.t0=Date.now();
    try{for(const m of L){const n=step(s,m),a=answer(n,d);let v=a.v+m.w;if(seen&&seen.includes(n.b.join()))v-=60;m.v=v;if(v>top){top=v;pick={m,L:a.L,v}}}best=pick;L.sort((a,b)=>b.v-a.v)}catch(e){if(e!==0)throw e;break}}
  dl=0;return best}
/* Midnight mode: each side only sees its lamp and the squares touching its own statues. */
const near=Array.from({length:64},(_,q)=>{const o=[];for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const r=(q>>3)+a,c=(q&7)+b;if(r>=0&&r<8&&c>=0&&c<8)o.push(r*8+c)}return o});
/* squares side w can see on board b; lit = the squares its lamp stands on */
function sees(b,w,lit){const v=new Set(lit||[]);for(let q=0;q<64;q++)if(b[q]&&S(b[q])===w)for(const x of near[q])v.add(x);return v}
/* mem[q] = the enemy statue side w believes is on q */
function look(mem,b,w,v){for(const q of v)mem[q]=b[q]&&S(b[q])!==w?b[q]:0;for(let q=0;q<64;q++)if(b[q]&&S(b[q])===w)mem[q]=0;return mem}
function belief(b,w,mem,v){const o=new Int8Array(64);for(let q=0;q<64;q++)o[q]=b[q]&&S(b[q])===w?b[q]:mem[q];
  const k=K|(1-w)<<3;{const ks=[];for(let q=0;q<64;q++)if(o[q]===k)ks.push(q);const real=ks.find(q=>v.has(q))??ks[0];for(const q of ks)if(q!==real)o[q]=0}if(!o.includes(k)){let c=[...Array(64).keys()].filter(q=>!o[q]&&!v.has(q));c.sort((x,y)=>w?(y>>3)-(x>>3):(x>>3)-(y>>3));const c2=c.slice(0,12);if(c2.length)o[c2[Math.floor(Math.random()*c2.length)]]=k}return o}
/* what really happens when a move planned on a belief meets the real board: you stop at the first unseen statue and take it */
function bump(b,m,w){const p=T(b[m.f]);if(m.e!=null)return m;const dr=(m.t>>3)-(m.f>>3),dc=(m.t&7)-(m.f&7);
  if(m.c){const d=Math.sign(dc);let q=m.f+d;if(b[q])return S(b[q])!==w?{f:m.f,t:q}:m;for(q=m.f+d;q!==m.c[0];q+=d)if(b[q])return{f:m.f,t:m.f+d};return m}
  if(p===N||p===K)return m;if(p===P){if(dc)return m;const one=m.f+Math.sign(dr)*8;return Math.abs(dr)===2&&b[m.t]?{f:m.f,t:one}:m}
  const st=Math.sign(dr)*8+Math.sign(dc);for(let q=m.f+st;q!==m.t;q+=st)if(b[q])return{f:m.f,t:q};return m}
/* 更强的电脑：一层一层往后算，带记忆。走子和照灯分开算，照灯时只考虑能拦住对方最强一手的位置。
   规则与上面的 moves/step/aim 完全相同，只是把格子集合换成两个 32 位整数，算得更快。 */
const LL=LAMPS.map(L=>{let a=0,b=0;for(const q of L)q<32?a|=1<<q:b|=1<<(q-32);return[a,b]}),has=(a,b,q)=>q<32?a>>>q&1:b>>>(q-32)&1;
const WIN=30000,ZR=(()=>{let r=20261224;const f=()=>{r=(r+0x6D2B79F5)|0;let t=Math.imul(r^r>>>15,1|r);t=t+Math.imul(t^t>>>7,61|t)^t;return t^t>>>14};return Array.from({length:2},()=>Int32Array.from({length:16*64+64*2+16+65+2},f))})();
const ZH=1024,ZA=1088,ZC=1152,ZE=1168,ZT=1233;
const TB=18,tK=new Int32Array(1<<TB),tV=new Int32Array(1<<TB),tM=new Int32Array(1<<TB),tH=new Int32Array(1<<TB);
const pieces=(b,x,w,see)=>{for(const q of PA[1-w][x])if(b[q]===(P|w<<3))see(q);for(const q of JN[x])if(b[q]===(N|w<<3))see(q);for(const q of JK[x])if(b[q]===(K|w<<3))see(q);
  for(const l of RD[x])for(const q of l)if(b[q]){if(S(b[q])===w&&(T(b[q])===B||T(b[q])===Q))see(q);break}for(const l of RO[x])for(const q of l)if(b[q]){if(S(b[q])===w&&(T(b[q])===R||T(b[q])===Q))see(q);break}};
let hA=0,hB=0,hN=0;const attack=(b,x,w)=>{hA=hB=hN=0;pieces(b,x,w,q=>{q<32?hA|=1<<q:hB|=1<<(q-32);hN++})};
class Deep{
  constructor(){this.hist=new Int32Array(1024);this.ref=-1;this.nodes=0;this.end=0}
  from(s){let ha=0,hb=0,aa=0,ab=0;for(const q of s.held)q<32?ha|=1<<q:hb|=1<<(q-32);for(const q of s.awake)q<32?aa|=1<<q:ab|=1<<(q-32);return{b:s.b.slice(),t:s.t,cr:s.cr,ep:s.ep,h:s.h,ha,hb,aa,ab,k:[s.b.indexOf(K),s.b.indexOf(K|8)]}}
  list(s,caps){const {b,t}=s,o=[];for(let f=0;f<64;f++){const p=b[f];if(!p||S(p)!==t||has(s.ha,s.hb,f))continue;const k=T(p),foe=x=>b[x]&&S(b[x])!==t;
      if(k===P){const d=t?8:-8,last=t?7:0,one=f+d,add=x=>o.push(x>>3===last?{f,t:x,p:Q}:{f,t:x});if(!b[one]){if(!caps||one>>3===last)add(one);if(!caps&&f>>3===(t?1:6)&&!b[one+d])o.push({f,t:one+d})}for(const x of PA[t][f])if(foe(x))add(x);else if(x===s.ep)o.push({f,t:x,e:x-d})}
      else if(k===N||k===K){for(const x of(k===N?JN:JK)[f])if(b[x]?foe(x):!caps)o.push({f,t:x});
        if(k===K&&!caps){const h=t?0:56,r=R|t<<3;if(f===h+4){if(s.cr&(t?4:1)&&!b[h+5]&&!b[h+6]&&b[h+7]===r&&!has(s.ha,s.hb,h+7))o.push({f,t:h+6,c:[h+7,h+5]});if(s.cr&(t?8:2)&&!b[h+3]&&!b[h+2]&&!b[h+1]&&b[h]===r&&!has(s.ha,s.hb,h))o.push({f,t:h+2,c:[h,h+3]})}}}
      else for(const l of(k===B?RD:k===R?RO:RA)[f])for(const x of l){if(b[x]){if(foe(x))o.push({f,t:x});break}if(!caps)o.push({f,t:x})}}return o}
  go(s,m){const b=s.b.slice(),t=s.t,p=b[m.f],cap=b[m.t]||m.e!=null,k=s.k.slice();if(m.e!=null)b[m.e]=0;if(T(b[m.t])===K)k[1-t]=-1;b[m.t]=m.p?m.p|t<<3:p;b[m.f]=0;if(m.c){b[m.c[1]]=b[m.c[0]];b[m.c[0]]=0}if(T(p)===K)k[t]=m.t;let cr=s.cr;if(cr){if(b[60]!==K)cr&=~3;if(b[4]!==(K|8))cr&=~12;if(b[63]!==R)cr&=~1;if(b[56]!==R)cr&=~2;if(b[7]!==(R|8))cr&=~4;if(b[0]!==(R|8))cr&=~8}
    return{b,t,cr,ep:T(p)===P&&Math.abs(m.t-m.f)===16?(m.t+m.f)/2:-1,h:cap||T(p)===P?0:s.h+1,ha:s.ha,hb:s.hb,aa:s.aa,ab:s.ab,k}}
  value(s){const b=s.b;let v=0;for(let q=0;q<64;q++){const p=b[q];if(p){const k=T(p),z=(k===K?0:C[k])+PST[S(p)][k][q];v+=S(p)?-z:z}}
    for(let w=0;w<2;w++){const x=s.k[1-w];attack(b,x,w);if(hN){const z=14*hN+(LL.some(([p,q])=>!(hA&~p)&&!(hB&~q))?0:120);v+=w?-z:z}let near=0;for(const y of JK[x]){attack(b,y,w);if(hN)near++}v+=(w?-6:6)*near}return s.t?-v:v}
  key(s){for(let z=0;z<2;z++){const Z=ZR[z];let k=s.t?Z[ZT]:0;const b=s.b;for(let q=0;q<64;q++){if(b[q])k^=Z[b[q]*64+q];if(has(s.ha,s.hb,q))k^=Z[ZH+q];if(has(s.aa,s.ab,q))k^=Z[ZA+q]}k^=Z[ZC+s.cr]^Z[ZE+s.ep+1];if(z)this.k2=k;else this.k1=k}}
  /* 轮到 s.t 走；返回它能争取到的最好结果 */
  play(s,d,a,be,ply){if(!(++this.nodes&255)&&this.end&&Date.now()>this.end)throw 0;const me=s.t;attack(s.b,s.k[1-me],me);const wa=hA&~s.ha,wb=hB&~s.hb;if(wa||wb){this.ref=wa?31-Math.clz32(wa):63-Math.clz32(wb);return WIN-ply}if(s.h>=80)return 0;
    const a0=a;let i1=-1,k2=0,hm=-1;if(d<=0){const v=this.value(s);if(d<=-3||v>=be){this.ref=-1;return v}if(v>a)a=v}
    else{this.key(s);i1=this.k1>>>(32-TB);k2=this.k2;const k1=this.k1;if(tK[i1]===k2&&tH[i1]===k1){const e=tM[i1];hm=e&4095;if((e>>14&63)>=d&&ply>0){let v=tV[i1];const fl=e>>12&3;if(v>WIN-200)v-=ply;else if(v<200-WIN)v+=ply;if(!fl||(fl===1&&v>=be)||(fl===2&&v<=a)){this.ref=hm===4095?-1:hm&63;return v}}}this.save=k1}const k1=this.save;
    const L=this.list(s,d<=0);if(!L.length){if(d<=0){this.ref=-1;return a}const v=this.light({...s,ep:-1},d,a,be,ply);this.ref=-1;return v}
    for(const m of L)m.w=(m.f|m.t<<6)===hm?1e9:s.b[m.t]?1e6+C[T(s.b[m.t])]*16-C[T(s.b[m.f])]:m.p?1e6:this.hist[s.b[m.f]*64+m.t];L.sort((x,y)=>y.w-x.w);let best=d<=0?a:-WIN+ply,bm=null;
    for(const m of L){const v=this.light(this.go(s,m),d,a,be,ply);if(v>best){best=v;bm=m}if(v>a)a=v;if(a>=be){if(d>0&&!s.b[m.t])this.hist[s.b[m.f]*64+m.t]+=d*d;break}}
    if(d>0){let v=best;if(v>WIN-200)v+=ply;else if(v<200-WIN)v-=ply;tK[i1]=k2;tH[i1]=k1;tV[i1]=v;tM[i1]=(bm?bm.f|bm.t<<6:4095)|(best>=be?1:best<=a0?2:0)<<12|d<<14}this.ref=bm?bm.f:-1;return best}
  /* n.t 走完了，选一个地方照灯 */
  light(n,d,a,be,ply){const me=n.t;let ea=0,eb=0;for(let q=0;q<64;q++)if(n.b[q]&&S(n.b[q])!==me)q<32?ea|=1<<q:eb|=1<<(q-32);ea&=~n.aa;eb&=~n.ab;attack(n.b,n.k[me],1-me);const ta=hA,tb=hB,D=[];
    for(let i=0;i<36;i++){const x=LL[i][0]&ea,y=LL[i][1]&eb;if((ta&~x)||(tb&~y)||D.some(o=>o.x===x&&o.y===y))continue;let w=0;for(let z=x;z;z&=z-1)w+=3+C[T(n.b[31-Math.clz32(z&-z)])]/100;for(let z=y;z;z&=z-1)w+=3+C[T(n.b[63-Math.clz32(z&-z)])]/100;D.push({x,y,w,i})}
    this.bl=0;if(!D.length)return -WIN+ply+1;D.sort((x,y)=>y.w-x.w);let best=-WIN*2,bl=D[0].i,c=0;const F=[];
    for(const o of D){if(F.some(f=>!has(o.x,o.y,f)))continue;if(d<=0&&c++>=3)break;const v=-this.play({...n,t:1-me,ha:o.x,hb:o.y,aa:n.ha,ab:n.hb},d-1,-be,-a,ply+1),f=this.ref;if(v>best){best=v;bl=o.i}if(v>a)a=v;if(a>=be||f<0)break;F.push(f)}
    this.bl=bl;return best}
  /* 选一手：d 是往后看几步，ms 是时间上限，noise 是故意的误差 */
  pick(s0,{d=2,ms=0,noise=0,seen=[]}={}){const s=this.from(s0),L=this.list(s,false);this.end=0;this.nodes=0;this.hist.fill(0);tK.fill(0);tH.fill(0);if(!L.length)return null;const hit=L.find(m=>m.t===s.k[1-s.t]);if(hit)return{m:hit,L:0,v:WIN,d:0};for(const m of L){m.z=(Math.random()*2-1)*noise;m.n=this.go(s,m);const j=m.n.b.join();for(const x of seen)if(x===j)m.z-=40}
    let best=null;const t0=Date.now();for(let k=1;k<=d;k++){let a=-WIN*2;try{for(const m of L){const lo=Math.max(-WIN*2,a-2*noise-90);const v=this.light(m.n,k,lo,WIN*2,0)+m.z;m.v=v;m.L=this.bl;if(v>a)a=v}}catch(e){if(e!==0)throw e;break}L.sort((x,y)=>y.v-x.v);best={m:L[0],L:L[0].L,v:L[0].v,d:k};if(best.v>WIN-200)break;this.end=ms?t0+ms:0}
    const m=best.m,o={f:m.f,t:m.t};if(m.p)o.p=m.p;if(m.e!=null)o.e=m.e;if(m.c)o.c=m.c;return{m:o,L:best.L,v:best.v,d:best.d,nodes:this.nodes}}
}
let brain=null;const deep=(s,o)=>(brain??=new Deep()).pick(s,o);
return { RULE, setSpan, LAMPS: () => LAMPS, start, moves, step, aim, catches, ended, think, threats, T, S, VAL, copy, score, sees, look, belief, bump, near, deep, Deep };
};
