/* Pure music logic shared by the app and the tests. */
(function(root){
const NAMES=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'],MAJ=[0,2,4,5,7,9,11],MIN=[0,2,3,5,7,8,10];
const KSM=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],KSN=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
const mod=n=>((n%12)+12)%12,dist=(a,b)=>{const d=mod(a-b);return Math.min(d,12-d)};
const scaleOf=k=>k.minor?MIN:MAJ,inScale=(pc,k)=>scaleOf(k).includes(mod(pc-k.root));
const keyName=k=>NAMES[k.root]+(k.minor?' minor':' major');
function degree(m,k){const sc=scaleOf(k),i=mod(m-k.root),x=sc.indexOf(i);if(x>=0)return String(x+1);
for(let j=i+1;j<12;j++){const y=sc.indexOf(j);if(y>=0)return'♭'+(y+1)}return'♯7'}
const QUAL={'':[0,4,7],m:[0,3,7],'7':[0,4,7,10],m7:[0,3,7,10],maj7:[0,4,7,11]};
function chordPcs(name){const m=/^([A-G](?:#|b)?)(maj7|m7|m|7)?$/.exec(name||'');if(!m)return[];const r=NAMES.indexOf(m[1]);return r<0?[]:QUAL[m[2]||''].map(i=>(r+i)%12)}

/* scoring */
/* Per written note, first match wins: exact 1.5, chord root 1, chord tone .5 (only when that chord has no root).
   When a chord has a well timed root, each other tone played while it lasts (3rd, 5th, 7th, octave) adds .25.
   A passing note into the next chord adds .5, and every 10 good notes in a row add .5. Nothing is ever taken away. */
const POINTS={exact:1.5,root:1,chordTone:.5,added:.25,passing:.5,streak:.5,miss:0};
/* c: {played, target, chord} */
function classify(c){const p=mod(c.played);if(p===mod(c.target))return'exact';
const tones=chordPcs(c.chord);return p===tones[0]?'root':tones.includes(p)?'chordTone':'miss'}
/* plays: [{t,pc,midi,exact}] in time order. heard: the pitches played during each chord. passes: times of passing
   notes: up to 2 beats before a chord change, a step from the next root (a chord tone counts, e.g. 1 3 4), then that root.
   run: good notes in a row now. streak: bonus earned. A wrong note only restarts the run. */
function extras(plays,chords,key,beat=.5,end=Infinity){const heard=chords.map(()=>new Set()),passes=[],done=new Set();
const at=t=>{let j=-1;while(j+1<chords.length&&chords[j+1].t<=t+.1)j++;return j};
/* a root within a beat of the chord change counts as well timed, even if no written note asked for it */
const rooted=new Set();
let run=0,streak=0;
plays.forEach((x,i)=>{const j=at(x.t);if(j>=0&&x.t<end){heard[j].add(x.midi??x.pc);
if(x.pc===chordPcs(chords[j].name)[0]&&x.t<=chords[j].t+Math.max(beat,.4))rooted.add(j)}
let pass=false;const k=chords.findIndex(c=>c.t>x.t-.25),nx=chords[k];
if(k>=1&&!done.has(k)&&nx.name!==chords[k-1].name&&nx.t-x.t<=beat*2+.1){
const root=chordPcs(nx.name)[0],d=dist(x.pc,root),kk=typeof key==='function'?key(x.t):key;
/* the landing may follow one stray reading, and may come a touch before the detected change */
const lands=plays.slice(i+1,i+3).some(p=>p.pc===root&&p.t>=nx.t-.35&&p.t<=nx.t+beat+.1);
if(lands&&x.pc!==chordPcs(chords[k-1].name)[0]&&(d===1||(d===2&&kk&&inScale(x.pc,kk)))){done.add(k);passes.push(x.t);pass=true}}
if(x.exact||pass||(j>=0&&chordPcs(chords[j].name).includes(x.pc))){if(++run%10===0)streak+=POINTS.streak}else run=0});
return{heard,passes,run,streak,rooted}}
/* results: Map noteIndex -> class */
function award(results,i,cls){if(cls!=='miss'&&(!results.has(i)||POINTS[cls]>POINTS[results.get(i)])){results.set(i,cls);return true}return false}
/* practice games: every 10 hits in a row add .5; a miss only restarts the run */
function streakBonus(list){let run=0,b=0;for(const ok of list){if(!ok)run=0;else if(++run%10===0)b+=POINTS.streak}return b}
/* bonus: {passes, heard, streak, chords, notes, chordOf(noteIndex)} */
function tally(results,total,bonus={}){const t={exact:0,root:0,chordTone:0,passingTone:bonus.passes?.length||0,miss:0,points:0,total,max:total*POINTS.exact,added:0,streakBonus:bonus.streak||0};
const rootOf=j=>chordPcs(bonus.chords?.[j]?.name)[0],roots=new Set();
for(const[i,c]of results){const j=bonus.chordOf?.(i);if(c==='root'||(c==='exact'&&bonus.notes&&mod(bonus.notes[i].m)===rootOf(j)))roots.add(j)}
for(const[i,c]of results)if(c!=='miss'){t[c]++;if(!(c==='chordTone'&&roots.has(bonus.chordOf?.(i))))t.points+=POINTS[c]}
for(const j of new Set([...roots,...(bonus.rooted||[])])){const[root,...others]=chordPcs(bonus.chords?.[j]?.name),h=[...(bonus.heard?.[j]||[])];
const ivs=bonus.fourth?[...others,mod(root+5)]:others;
t.added+=ivs.filter(p=>h.some(m=>mod(m)===p)).length+(new Set(h.filter(m=>mod(m)===root)).size>1?1:0)}
t.points+=t.added*POINTS.added+t.passingTone*POINTS.passing+t.streakBonus;t.miss=total-t.exact-t.root-t.chordTone;t.pct=total?Math.min(100,Math.round(t.points/t.max*100)):0;return t}

/* Overall progress: song games 80%, practice games 20%, each the average of its last 20 results.
   If one side has no results yet, the other counts for 100%. */
/* song games 70%, practice games 20%, library songs gamed 10%; missing parts are left out and the rest re-weighted */
function overall(scores,n=20,library=null){const avg=a=>a.length?a.slice(-n).reduce((x,s)=>x+s.pct,0)/Math.min(n,a.length):null,
song=avg(scores.filter(s=>!s.practice)),practice=avg(scores.filter(s=>s.practice)),lib=library&&library.total?library.done/library.total*100:null,
parts=[[song,.7],[practice,.2],[lib,.1]].filter(p=>p[0]!=null),w=parts.reduce((a,p)=>a+p[1],0),
all=song==null&&practice==null&&!lib?null:parts.reduce((a,p)=>a+p[0]*p[1],0)/w,r=v=>v==null?null:Math.round(v);
return{songs:r(song),practice:r(practice),library:r(lib),overall:r(all)}}
/* share of real library songs (not recordings, licks or the demo) that have been gamed */
function coverage(songs,scores){const ids=new Set(scores.filter(s=>!s.practice&&!s.section).map(s=>s.id)),list=songs.filter(r=>!r.rec&&!r.lick&&!r.demo),done=list.filter(r=>r.gamed>0||ids.has(r.id)).length;
return{done,total:list.length,pct:list.length?Math.round(done/list.length*100):0}}
/* one major scale inside a box of 3, 4 or 5 frets; start null picks the fullest position */
function compactScale(root,open,width=4,start=null,minor=false){const key={root,minor},build=a=>{const notes=scaleShape(key,open,width,a).sort((x,y)=>x.m-y.m),have=new Set(notes.map(x=>x.degree));
return{root,minor,width,start:a,notes,first:Math.max(0,notes.findIndex(x=>x.degree==='1')),missing:['1','2','3','4','5','6','7'].filter(d=>!have.has(d))}};
if(start!=null)return build(Math.max(0,Math.min(13-width,start)));
const rank=b=>(b.missing.includes('1')?0:100)+(7-b.missing.length)*10+b.notes.length+(b.start?.5:0);
let best=build(0);for(let a=1;a<=13-width;a++){const b=build(a);if(rank(b)>rank(best))best=b}return best}
/* the i-th note of the walk: from the lowest root up to the top, down to the bottom, and round again */
function walkNote(box,i){const n=box.notes.length;if(n<2)return box.notes[0];const p=2*n-2,j=(box.first+i)%p;return box.notes[j<n?j:p-j]}
/* an English voice for English text, whatever the phone's own language is */
function pickVoice(voices){const rank=v=>{const l=v.lang.toLowerCase().replace('_','-');return(l==='en-us'?4:l==='en-gb'?3:1)+(v.localService?4:0)+(/natural|enhanced|premium|neural/i.test(v.name)?2:0)};
return voices.filter(v=>/^en([-_]|$)/i.test(v.lang)).sort((a,b)=>rank(b)-rank(a))[0]||null}

/* keys */
function rankKeys(h){const cor=(a,b)=>{const ma=a.reduce((x,y)=>x+y)/12,mb=b.reduce((x,y)=>x+y)/12;let s=0,sa=0,sb=0;for(let i=0;i<12;i++){s+=(a[i]-ma)*(b[i]-mb);sa+=(a[i]-ma)**2;sb+=(b[i]-mb)**2}return s/Math.sqrt(sa*sb||1)};
const out=[];for(let r=0;r<12;r++){const rot=h.map((_,i)=>h[(i+r)%12]);out.push(cor(rot,KSM),cor(rot,KSN))}return out}
const keyAtIndex=i=>({root:i>>1,minor:!!(i&1)});
function histogram(notes,chords,a,b){const h=new Array(12).fill(0);
for(const n of notes){const o=Math.min(b,n.t+n.d)-Math.max(a,n.t);if(o>0)h[mod(n.m)]+=Math.min(o,2)}
(chords||[]).forEach((c,i)=>{const o=Math.min(b,chords[i+1]?.t??b)-Math.max(a,c.t);if(o>0)for(const p of chordPcs(c.name))h[p]+=o*.4});return h}
function detectKey(notes,chords){const s=rankKeys(histogram(notes,chords,0,Infinity));let b=0;for(let i=1;i<24;i++)if(s[i]>s[b])b=i;return{...keyAtIndex(b),c:s[b]}}
/* Windowed key scores, smoothed so a change must hold for a while. */
function keyRegions(notes,chords,bpm,win=12,hop=2,penalty=.9,minLen=10){
const end=notes.reduce((a,n)=>Math.max(a,n.t+n.d),0),bar=240/(bpm||90);
const make=(a,b,k,conf)=>({t:a,end:b,root:k.root,minor:k.minor,confidence:Math.round(Math.max(0,Math.min(1,conf))*100)/100,startBar:Math.floor(a/bar)+1,endBar:Math.max(1,Math.ceil(b/bar))});
if(end<=win*1.5){const k=detectKey(notes,chords);return[make(0,end,k,k.c)]}
const S=[];for(let a=0;a+win<=end+hop;a+=hop)S.push(rankKeys(histogram(notes,chords,a,a+win)));
let prev=S[0].slice();const back=[];
for(let t=1;t<S.length;t++){let bi=0;for(let i=1;i<24;i++)if(prev[i]>prev[bi])bi=i;const cur=[],bp=[];
for(let k=0;k<24;k++){const stay=prev[k],jump=prev[bi]-penalty;cur[k]=Math.max(stay,jump)+S[t][k];bp[k]=stay>=jump?k:bi}prev=cur;back.push(bp)}
let k=prev.indexOf(Math.max(...prev));const path=[k];for(let t=back.length-1;t>=0;t--){k=back[t][k];path.unshift(k)}
let runs=[];path.forEach((k,i)=>{const last=runs[runs.length-1];if(last&&last.k===k)last.b=i+1;else runs.push({k,a:i,b:i+1})});
const time=i=>i===0?0:i>=S.length?end:Math.min(end,i*hop+win/2-hop/2);
let regs=runs.map(r=>({k:r.k,t:time(r.a),end:time(r.b)})).filter(r=>r.end>r.t);
for(let i=0;i<regs.length&&regs.length>1;)if(regs[i].end-regs[i].t<minLen){const r=regs.splice(i,1)[0];if(i)regs[i-1].end=r.end;else regs[0].t=r.t;i=0}else i++;
regs=stableKeys(regs.reduce((a,r)=>{const l=a[a.length-1];if(l&&l.k===r.k)l.end=r.end;else a.push(r);return a},[]),notes,chords,bar);
return regs.map(r=>make(r.t,r.end,keyAtIndex(r.k),rankKeys(histogram(notes,chords,r.t,r.end))[r.k]))}
/* A key change needs real evidence: it lasts 4 bars or more, and notes that are new to the scale
   outweigh the notes it would drop. A chord detour or a relative key never flips the key. */
function changes(from,to,notes,a,b){const x=keyAtIndex(from),y=keyAtIndex(to),h=histogram(notes,null,a,b),all=h.reduce((s,v)=>s+v,0)||1;
let gain=0,lost=0;h.forEach((v,p)=>{const o=inScale(p,x),n=inScale(p,y);if(n&&!o)gain+=v;if(o&&!n)lost+=v});return gain/all>=.05&&gain>lost*1.5}
function stableKeys(regs,notes,chords,bar){if(regs.length<2)return regs;
const s=rankKeys(histogram(notes,chords,0,Infinity)),home=s.indexOf(Math.max(...s)),out=[];
for(const r of regs){const last=out[out.length-1],base=last?last.k:home;
const k=r.k!==base&&(r.end-r.t<bar*4||!changes(base,r.k,notes,r.t,r.end))?base:r.k;
if(last&&last.k===k)last.end=r.end;else out.push({...r,k})}
return out}
const keyAt=(regs,t)=>{let k=regs[0];for(const r of regs)if(r.t<=t+.001)k=r;return k};

/* fretboard */
function fitsIn(m,open,a,size){return open.some(o=>m-o>=a&&m-o<a+size)}
function bestStart(notes,open,size){let best=0,score=-1;for(let a=0;a<=13-size;a++){let n=0;for(const x of notes)if(fitsIn(x.m,open,a,size))n++;if(n>score){score=n;best=a}}return best}
/* size 0 = no lock. A locked note moves by octave, or is marked "outside" if the window has no such pitch. */
function positions(notes,open,size=0,start=null){let hand=3;const a=size?(start??bestStart(notes,open,size)):0,top=size?Math.min(12,a+size-1):12;
return notes.map(n=>{const find=(m,lo,hi)=>{let best=null,cost=1e9;open.forEach((o,s)=>{const f=m-o;if(f<lo||f>hi)return;const c=(f?Math.abs(f-hand):1)+f*.15;if(c<cost){cost=c;best={s,f,m}}});return best};
let p=find(n.m,a,top);
if(!p&&size)p=find(n.m-12,a,top)||find(n.m+12,a,top);
if(!p){p=find(n.m,0,12);if(p&&size)p.outside=true}
if(p&&p.f)hand=hand*.5+p.f*.5;return p})}
/* all scale notes inside a window */
function scaleShape(key,open,size,start){const out=[];open.forEach((o,s)=>{for(let f=start;f<start+size;f++){const m=o+f;if(inScale(m,key))out.push({s,f,m,degree:degree(m,key)})}});return out}

/* routines */
function routineSong(r,scores){const id=r.action?.id??(/^(?:slow|clean|tempo):(.*)$/.exec(r.k||'')||/^weak:(.*):[^:]*$/.exec(r.k||''))?.[1];
return id!=null&&scores.some(s=>s.id===id)?id:null}

/* daily goal: past days keep the target that applied then */
function migrateStats(s,today){if(s.v>=2)return s;const old=s.goal||30,goal=old===30?60:old;return{...s,v:2,goal,goalHist:[['',old],[today,goal]]}}
const dayNum=d=>{if(!d)return 0;const[y,m,x]=d.split('-').map(Number);return y*10000+m*100+x};
function goalFor(s,day){let g=s.goal;for(const[from,v]of s.goalHist||[])if(dayNum(from)<=dayNum(day))g=v;return g}

/* pitch and tuner */
function detectPitch(buf,sr,{D=4,gate=.008,fmax=450,fmin=28,loose=0,deep=false,lp=600}={}){const n=buf.length/D|0,x=new Float32Array(n);let e=0;
for(let i=0;i<n;i++){let s=0;for(let j=0;j<D;j++)s+=buf[i*D+j];x[i]=s/D;e+=x[i]*x[i]}
/* the gate listens to the whole sound; the pitch only to the lows, so bright EQ and string clicks do not mislead it */
if(Math.sqrt(e/n)<gate)return null;const fs=sr/D;if(lp)lowPass(x,fs,lp);const tmin=Math.max(2,Math.floor(fs/fmax)),tmax=Math.min(n/2|0,Math.ceil(fs/fmin)),m=n-tmax,d=new Float32Array(tmax+1);
for(let t=1;t<=tmax;t++){let s=0;for(let j=0;j<m;j++){const v=x[j]-x[j+t];s+=v*v}d[t]=s}
let run=0;const c=new Float32Array(tmax+1);c[0]=1;for(let t=1;t<=tmax;t++){run+=d[t];c[t]=run?d[t]*t/run:1}
const refine=t=>{const a=c[t-1],b=c[t],g=c[t+1],den=a-2*b+g,sh=den?.5*(a-g)/den:0;return fs/(t+sh)};
/* a strong harmonic can dip first: take a period 2 or 3 times longer when it fits far better */
const deeper=t=>{if(!deep||c[t]<.015)return t;for(const k of[2,3]){const at=t*k;if(at+k>=tmax)break;let u=at-k;for(let i=at-k+1;i<=at+k;i++)if(c[i]<c[u])u=i;if(c[u]<c[t]*.35)return u}return t};
for(let t=tmin;t<tmax;t++){if(c[t]<.15){while(t+1<tmax&&c[t+1]<c[t])t++;return refine(deeper(t))}}
/* games: a messy pluck may never dip that low, so take its clearest period if it is still a fair match */
if(loose){let t=tmin;for(let i=tmin+1;i<tmax;i++)if(c[i]<c[t])t=i;if(c[t]<loose&&t>tmin&&t<tmax-1){while(t/2>=tmin){const h=Math.round(t/2);let u=h-1;for(let i=h;i<=h+1;i++)if(c[i]<c[u])u=i;if(c[u]<c[t]+.1)t=u;else break}return fs/deeper(t)}}
return null}
/* two gentle low-pass stages in a row (24 dB per octave) */
function lowPass(x,fs,hz){const w=2*Math.PI*hz/fs,al=Math.sin(w)/Math.SQRT2,c=Math.cos(w),a0=1+al,b0=(1-c)/2/a0,b1=(1-c)/a0,a1=-2*c/a0,a2=(1-al)/a0;
for(let pass=0;pass<2;pass++){let x1=x[0],x2=x[0],y1=x[0],y2=x[0];for(let i=0;i<x.length;i++){const v=x[i],y=b0*v+b1*x1+b0*x2-a1*y1-a2*y2;x2=x1;x1=v;y2=y1;y1=y;x[i]=y}}}
const TUNINGS={bass:[28,33,38,43],guitar:[40,45,50,55,59,64],chromatic:null};
const noteLabel=m=>NAMES[mod(m)]+(Math.floor(m/12)-1);
function tune(f,mode='chromatic',a4=440){const x=69+12*Math.log2(f/a4),t=TUNINGS[mode];let m=Math.round(x),string=null;
if(t){string=0;t.forEach((v,i)=>{if(Math.abs(v-x)<Math.abs(t[string]-x))string=i});m=t[string]}
return{midi:m,name:noteLabel(m),string,cents:Math.round((x-m)*100)}}

/* change tempo without changing pitch (overlap-add with a small alignment search) */
function stretch(x,rate){if(rate===1)return x;const N=2048,H=N/2,out=new Float32Array(Math.floor(x.length/rate));let prev=0;
for(let k=0;k*H<out.length;k++){let at=Math.round(k*H*rate);
if(k){const want=prev+H;let best=-Infinity,pick=at;for(let d=-512;d<=512;d+=8){const s=at+d;if(s<0||s+H>x.length||want+H>x.length)continue;let c=0;for(let i=0;i<H;i+=8)c+=x[s+i]*x[want+i];if(c>best){best=c;pick=s}}at=pick}
prev=at;for(let i=0;i<N&&k*H+i<out.length;i++){const w=k===0&&i<H?1:.5-.5*Math.cos(2*Math.PI*i/N);out[k*H+i]+=(x[at+i]||0)*w}}
return out}
/* practice minutes: one bar per day, or the daily average for longer ranges */
function buckets(days,range,now){const key=d=>`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`,day=n=>new Date(now.getFullYear(),now.getMonth(),now.getDate()-n),min=d=>(days[key(d)]||0)/60;
const group=(from,to)=>{let s=0,n=0;for(let i=from;i>=to;i--){s+=min(day(i));n++}return s/n};
if(range==='week'||range==='month')return Array.from({length:range==='week'?7:30},(_,i,a)=>{const d=day((range==='week'?7:30)-1-i);return{date:d,min:min(d)}});
if(range==='quarter')return Array.from({length:13},(_,i)=>{const from=(12-i)*7+6;return{date:day(from),min:group(from,from-6)}});
let months=12;if(range==='all'){const first=Object.keys(days).map(k=>k.split('-').map(Number)).sort((a,b)=>a[0]-b[0]||a[1]-b[1])[0];months=first?Math.min(36,(now.getFullYear()-first[0])*12+now.getMonth()+2-first[1]):1}
return Array.from({length:months},(_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-(months-1-i),1),last=new Date(d.getFullYear(),d.getMonth()+1,0),end=last<now?last:day(0);
let s=0,n=0;for(let x=new Date(d);x<=end;x.setDate(x.getDate()+1)){s+=min(x);n++}return{date:d,min:n?s/n:0}})}
/* practice games */
const judge=off=>{const a=Math.abs(off);return a<=.15?1:a<=.4?.5:0};
/* root, then a 3rd or 5th of the same chord */
function drillTarget({key,open,turn=0,prev},rng=Math.random){const pick=a=>a[rng()*a.length|0],sc=scaleOf(key),atLeast=pc=>open[0]+mod(pc-open[0]);
const i=pick([0,1,2,3,4,5]),r=mod(key.root+sc[i]),t=mod(sc[(i+2)%7]-sc[i]),f=mod(sc[(i+4)%7]-sc[i]),cr=turn%2&&prev?.chord?prev.chord:{root:r,third:t,fifth:f,qual:t===4?'':f===6?'dim':'m'};
const name=turn%2?pick(['3rd','5th']):'root',m=atLeast(cr.root)+(name==='3rd'?cr.third:name==='5th'?cr.fifth:0),chord=spoken(NAMES[cr.root])+(cr.qual==='m'?' minor':cr.qual==='dim'?' diminished':'');
return{m,label:NAMES[cr.root]+cr.qual+' · '+name,sub:`Play the ${name} of ${NAMES[cr.root]}${cr.qual}`,say:name==='root'?`Hit ${chord}`:`Hit the ${name} of ${chord}`,chord:cr,hide:true}}
const spoken=s=>s.replace('#',' sharp').replace('♭','flat ');
/* The notes of one bar of a warm-up. Every note gets its own click. Index 1 was removed; the others keep their numbers so old scores still match. */
function warmBar(w,bar,open){const off=open.length-4,at=(s,f)=>({s:off+s,f,m:open[off+s]+f}),named=n=>({...n,say:spoken(NAMES[n.m%12])}),deg=(n,k={root:0})=>({...n,say:spoken(degree(n.m,k))}),
root=pc=>at(0,mod(pc-open[off])),times=(n,f)=>Array.from({length:n},(_,i)=>f(i)),cfgc=root([0,5,7,0][bar%4]),hit=n=>({...n,say:'Hit '+spoken(NAMES[n.m%12])}),one=(list)=>list.map((n,i)=>i?{...n,say:null}:n),
ping=(list,i)=>{const p=2*list.length-2,j=i%p;return list[j<list.length?j:p-j]};
switch(w){
case 0:{const s=bar%4;return[1,2,3,4].map(f=>named(at(s,f)))}
case 2:{const iv=[4,7,12][bar%3],a=at(1,3),b=iv===4?at(2,2):iv===7?at(2,5):at(3,5),say=iv===4?'3':iv===7?'5':'octave';return[0,1,2,3].map(i=>i%2?{...b,say,exact:true}:{...a,say:'1'})}
case 3:return one(times(8,()=>hit(cfgc)));
case 4:{const k=bar%8,s=k<4?k:7-k;return(k<4?[5,6,7,8]:[8,7,6,5]).map(f=>named(at(s,f)))}
case 5:{const a=bar%2;return[0,1,2,3].map(i=>named(at(a+(i%2)*2,0)))}
case 6:return one(times(8,i=>({...hit(i%2?at(2,cfgc.f+2):cfgc),exact:true})));
case 9:{const list=[1,3,5,7,8,10,12].map(f=>at(0,f));return times(4,i=>deg(ping(list,bar*4+i)))}
case 11:return times(4,i=>i%2?{...cfgc,any:true,muted:true,say:null}:i?{...cfgc,say:null}:hit(cfgc));
default:return[]}}
/* vi arpeggio into IV, as [semitones above the vi root, strings above it, major-scale number]. */
const VI_PATTERNS={tenth:['Root, 3rd up an octave, 5th, to 4',[[0,0,'6'],[15,3,'1'],[7,1,'3'],[8,1,'4']]],
fifth:['Root, 5th, 3rd, to 4',[[0,0,'6'],[7,1,'3'],[15,3,'1'],[8,1,'4']]],
turn:['Turnaround walk through 5',[[0,0,'6'],[3,0,'1'],[7,1,'3'],[10,2,'5'],[8,1,'4']]],
down:['Descending into 4',[[12,2,'6'],[7,1,'3'],[3,0,'1'],[2,0,'7'],[-4,0,'4']]],
box:['4-fret box',[[0,0,'6'],[3,0,'1'],[7,1,'3'],[8,1,'4']]]};
function viShape(pattern,keyRoot,open){const off=open.length-4;let s0=off,f0=mod(keyRoot+9-open[off]);if(f0>9){s0++;f0-=5}
return VI_PATTERNS[pattern][1].map(([iv,ds,num])=>{if(iv<0){if(f0>=4)ds=0;else{iv+=12;ds=1}}let s=s0+ds,f=open[s0]+f0+iv-open[s];
while(s>=open.length||f<0){s--;f=open[s0]+f0+iv-open[s]}if(f>12&&s<open.length-1){s++;f=open[s0]+f0+iv-open[s]}
return{s,f,m:open[s]+f,num,chord:num==='4'?'IV':'vi'}})}
/* What happened on one day, compared with the day before. */
function dayReport(stats,scores,date){const key=d=>`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`,back=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()-n);
const info=d=>{const games=scores.filter(s=>key(new Date(s.t))===key(d)),total=games.reduce((a,s)=>a+(s.total||0),0),hits=games.reduce((a,s)=>a+Math.min(s.hits||0,s.total||0),0),secs=stats.days[key(d)]||0,goal=goalFor(stats,key(d));
return{games,secs,min:Math.floor(secs/60),goal,met:secs>0&&secs>=goal*60,acc:games.length?Math.round(games.reduce((a,s)=>a+s.pct,0)/games.length):null,total,hits,miss:Math.max(0,Math.round(total-hits))}};
const a=info(date),b=info(back(date,1)),lines=[];
lines.push(!a.secs&&!b.secs?'No practice time on this day or the day before.':!b.secs?`You practised ${a.min} min. Nothing the day before, so this is a fresh start.`:!a.secs?`No practice time. The day before had ${b.min} min.`:
(()=>{const p=Math.round((a.secs-b.secs)/b.secs*100);return p?`You practised ${Math.abs(p)}% ${p>0?'more':'less'} than the day before (${a.min} vs ${b.min} min).`:`Same practice time as the day before (${a.min} min).`})());
if(a.acc!=null)lines.push(b.acc==null?`Average accuracy ${a.acc}%. No games the day before to compare.`:a.acc===b.acc?`Accuracy held at ${a.acc}%.`:`${Math.abs(a.acc-b.acc)} points ${a.acc>b.acc?'better':'worse'} accuracy than the day before (${a.acc}% vs ${b.acc}%).`);
if(a.total){const d=n=>n>0?'+'+n:String(n);lines.push(`${Math.round(a.hits)} points hit, ${a.miss} missed`+(b.total?` (${d(Math.round(a.hits-b.hits))} hit, ${d(a.miss-b.miss)} missed against the day before).`:'.'))}
let streak=0;for(let d=date;info(d).met;d=back(d,1))streak++;let before=0;for(let d=back(date,1);info(d).met;d=back(d,1))before++;
lines.push(a.met?`Target met (${a.min}/${a.goal} min). Streak: ${streak} day${streak===1?'':'s'}.`:`${Math.ceil((a.goal*60-a.secs)/60)} min short of the ${a.goal} min target.`+(before?` A ${before}-day streak was on the line.`:''));
const worst=[...a.games].sort((x,y)=>x.pct-y.pct)[0];
const tip=!a.secs&&!a.games.length?'Tip: even 10 minutes restarts the habit.':worst&&worst.pct<60?`Tip: slow ${worst.name} down by 10 BPM and repeat until you pass 80%.`:worst&&worst.pct<85?`Tip: run ${worst.name} twice more and listen for late notes.`:!a.games.length?'Tip: finish one practice game so accuracy can be tracked.':!a.met?'Tip: split the target into two short sessions.':'Tip: strong day. Raise the tempo by 2 to 5 BPM.';
const kpi={min:a.min,goal:a.goal,met:a.met,acc:a.acc,streak};return{lines,tip,kpi,games:a.games}}
/* the day's games, sorted into sections and score bands */
const BANDS=[[85,'85%+','good'],[60,'60–84%','warn'],[40,'40–59%','bad'],[20,'20–39%','bad'],[0,'0–19%','bad']];
function daySections(games){const kind=s=>s.id.startsWith('game:w')?'Warm-ups':s.id.startsWith('game:')?'Games':s.practice?'Analyze parts':'Songs';
return['Games','Warm-ups','Songs','Analyze parts'].map(name=>{const list=games.filter(s=>kind(s)===name);return{name,count:list.length,bands:BANDS.map(([min,label,tone],i)=>({label,tone,list:list.filter(s=>s.pct>=min&&(!i||s.pct<BANDS[i-1][0]))})).filter(b=>b.list.length)}})}
/* Simple chords: basic major/minor triads, with brief passing chords folded into the chord before them
   (a brief first chord joins the one after it). The input is left untouched. */
function simplifyChords(chords,bpm,end){const bar=240/(bpm||90),thr=Math.max(.75,bar*.36),tri=n=>n.replace(/maj7|m7|7/,q=>q==='m7'?'m':'');
const out=[];let run=[],len=0;
const add=(t,name)=>{if(out.at(-1)?.name!==name)out.push({t,name})};
/* a run of short chords keeps its first (downbeat) chord unless another lasts much longer; a tiny leftover joins its neighbour */
const flush=next=>{if(!run.length)return;if(len>=bar*.5-.01||(!out.length&&!next)){const sum={};for(const c of run)sum[c.name]=(sum[c.name]||0)+c.d;
const first=run[0].name,top=Object.keys(sum).reduce((b,n)=>sum[n]>sum[b]?n:b,first);add(run[0].t,sum[top]>sum[first]*1.6?top:first)}else if(!out.length)next.t=run[0].t;run=[];len=0};
chords.forEach((c,i)=>{const x={t:c.t,name:tri(c.name),d:(chords[i+1]?.t??(end>c.t?end:c.t+bar))-c.t};
if(x.d>=thr-.01){flush(x);add(x.t,x.name)}else{run.push(x);len+=x.d;if(len>=bar*.5-.01)flush()}});
flush();return out}
/* The simple bass line: detected notes that belong to the simple chord, at most one per beat. A chord that was
   played only with other notes gets its root. So passing notes and fast runs are no longer asked for. */
function simplifyNotes(notes,chords,beat){if(!chords.length)return notes;const out=[];
chords.forEach((c,i)=>{const a=i?c.t-.1:-Infinity,b=(chords[i+1]?.t??Infinity)-.1,inside=notes.filter(n=>n.t>=a&&n.t<b),tones=chordPcs(c.name);let last=-Infinity,kept=0;
for(const n of inside)if((!tones.length||tones.includes(mod(n.m)))&&n.t-last>=beat*.9){out.push({...n});last=n.t;kept++}
if(!kept&&inside.length){const n=inside[0];let m=n.m-mod(n.m-tones[0]);if(m<28)m+=12;out.push({...n,m})}});
return out}
/* never gamed songs first (ones a session has not tried yet before the rest), then the least gamed */
function leastGamed(pool,count){const min=Math.min(...pool.map(count)),low=pool.filter(s=>count(s)===min),old=Math.min(...low.map(s=>s.tried||0));return low.filter(s=>(s.tried||0)===old)}
function nextBpm(last,fallback){if(!last)return{bpm:fallback,auto:false};const step=last.pct==null?0:last.pct>80?2:last.pct<50?-4:0,bpm=step>0?Math.min(240,last.bpm+step):step<0?Math.min(last.bpm,Math.max(40,last.bpm+step)):last.bpm;return{bpm,auto:bpm!==last.bpm,from:last.bpm}}
/* a song's next game tempo: 4 BPM slower under 50%, 2 back above 80%; never under half speed or 40. null is full speed */
function songTempo(full,played,pct){const floor=Math.min(full,Math.max(40,Math.round(full/2)));if(pct<50)return Math.max(floor,played-4);const v=pct>80?played+2:played;return v>=full?null:v}
/* gain that brings the loud parts of a bass take up to the song's level */
function levelBass(x,sr,songRms){const w=Math.max(1,Math.round(sr*.05)),r=[];for(let i=0;i+w<=x.length;i+=w){let e=0;for(let j=i;j<i+w;j++)e+=x[j]*x[j];r.push(Math.sqrt(e/w))}
const ref=[...r].sort((a,b)=>a-b)[Math.floor(r.length*.98)]||0;if(ref<.0015)return{gain:1,silent:true};
const on=r.filter(v=>v>=ref*.2&&v<=ref*1.5),rms=Math.sqrt(on.reduce((a,v)=>a+v*v,0)/on.length);return{gain:Math.max(.25,Math.min(60,Math.max(.08,songRms*1.2)/rms)),silent:false}}
const softLimit=v=>{const a=Math.abs(v);return a<=.6?v:Math.sign(v)*(.6+.35*Math.tanh((a-.6)/.35))};
/* chord targets: each chord is worth 1, shared between its tones */
const toneWeights=(n,simple)=>simple?[.75,.25,.25]:n===4?[.4,.25,.15,.2]:[.5,.3,.2];
function scoreChords(plays,chords,end,simple){const marks=[];let points=0,at=0;
chords.forEach((c,i)=>{const tones=chordPcs(c.name),stop=chords[i+1]?.t??end;if(!tones.length||c.t>=end-.05)return;
while(at<plays.length&&plays[at].t<c.t-.15)at++;const got=new Set();
for(let k=at;k<plays.length&&plays[k].t<Math.min(stop,end)-.05;k++)got.add(plays[k].pc);
const w=toneWeights(tones.length,simple);let v=0;tones.forEach((p,j)=>{if(got.has(p))v+=w[j]});v=Math.min(1,v);points+=v;
marks.push({i,t:c.t,name:c.name,v,c:v>=.7?'exact':got.has(tones[0])?'root':v?'chordTone':'miss'})});
const total=marks.length,r=v=>Math.round(v*100)/100,n=k=>marks.filter(m=>m.c===k).length;
return{marks,total,max:total,points:r(points),pct:total?Math.round(points/total*100):0,exact:n('exact'),root:n('root'),chordTone:n('chordTone'),passingTone:0,miss:n('miss'),added:0,streakBonus:0}}
/* bassline target for a recorded take: the same rules as the live game, applied to all plays at once */
function scoreBass(plays,notes,chords,key,beat,end=Infinity,fourth=false){const res=new Map(),n=notes.filter(x=>x.t<end).length;
const chordIdx=t=>{let j=-1;while(j+1<chords.length&&chords[j+1].t<=t+.05)j++;return j};let from=0;
for(const p of plays){while(from<n&&notes[from].t+Math.max(notes[from].d,.15)+.12<p.t)from++;
const open=[];for(let i=from;i<n&&notes[i].t-.12<=p.t;i++)if(p.t<=notes[i].t+Math.max(notes[i].d,.15)+.12)open.push(i);
let i=open.find(k=>mod(notes[k].m)===p.pc&&res.get(k)!=='exact');
if(i!=null){award(res,i,'exact');p.exact=true;continue}
i=open.find(k=>!res.has(k));if(i!=null)award(res,i,classify({played:p.pc,target:notes[i].m,chord:chords[chordIdx(notes[i].t)]?.name}))}
const x=extras(plays,chords,key,beat,end),t=tally(res,n,{...x,fourth,chords,notes,chordOf:i=>chordIdx(notes[i].t)});
return{...t,marks:notes.slice(0,n).map((v,i)=>({i,c:res.get(i)||'miss'}))}}
const targetOf=s=>s.target||(s.simple?'simple':'bass');
/* ---------- clip analysis ---------- */
/* fast tempos are usually counted double, so phrases are measured on a 70–140 beat */
const feel=bpm=>{let b=bpm||90;while(b>140)b/=2;while(b<70)b*=2;return b};
/* drop blips, join a note the detector split, and pull back short one-octave slips */
function tidy(notes,beat=.6){const out=[];for(const n of notes){if(n.d<.1)continue;const l=out[out.length-1];
if(l&&l.m===n.m&&n.t-(l.t+l.d)<.05){l.d=n.t+n.d-l.t;continue}out.push({...n})}
for(let i=0;i<out.length;i++){const n=out[i],a=out[i-1]?.m,b=out[i+1]?.m;if(n.d>beat*.5||(a==null&&b==null))continue;
const far=m=>[a,b].filter(v=>v!=null).every(v=>Math.abs(v-m)>7),gap=m=>[a,b].filter(v=>v!=null).reduce((s,v)=>s+Math.abs(v-m),0);
if(far(n.m))for(const m of[n.m-12,n.m+12])if(m>=23&&m<=55&&gap(m)<gap(n.m)-8){n.m=m;break}}
return out}
function tidyChords(chords,beat){const out=[];chords.forEach((c,i)=>{const d=(chords[i+1]?.t??Infinity)-c.t;if(!chordPcs(c.name).length||(d<beat*.9&&out.length))return;
if(out[out.length-1]?.name!==c.name)out.push({t:c.t,name:c.name})});return out}
const chordsIn=(chords,a,b)=>chords.filter((c,i)=>c.t<b-.05&&(chords[i+1]?.t??Infinity)>a+.05);
/* share of one line found, in order, in another */
function alike(a,b){const d=new Array(b.length+1).fill(0);for(const x of a){let diag=0;for(let j=1;j<=b.length;j++){const up=d[j];d[j]=x===b[j-1]?diag+1:Math.max(up,d[j-1]);diag=up}}return d[b.length]/Math.max(a.length,b.length,1)}
/* how far to trust a part: held notes that fit the chord or key */
function confidence(notes,chords,key){if(!notes.length)return 0;let s=0;for(const n of notes){const c=chordsIn(chords,n.t,n.t+n.d)[0],fit=c&&chordPcs(c.name).includes(mod(n.m))?1:inScale(n.m,key)?.75:.2;s+=fit*(n.d>=.18?1:.7)}
return Math.round(s/notes.length*100)}
/* phrases of 1 to 4 bars, cut at rests */
function segment(notes,chords,bpm){if(!notes.length)return[];const beat=60/feel(bpm),bar=beat*4,parts=[[]];
for(const n of notes){const cur=parts[parts.length-1],last=cur[cur.length-1];
if(last){const rest=n.t-(last.t+last.d),len=n.t-cur[0].t;
if(cur.length>=4&&((rest>=beat&&len>=bar*.9)||(rest>=beat*.4&&len>=bar*2-.05)||len>=bar*4-.05||rest>=bar)){parts.push([n]);continue}}
cur.push(n)}
if(parts.length>1&&parts[parts.length-1].length<4){const tail=parts.pop();parts[parts.length-1].push(...tail)}
const home=detectKey(notes,chords),shape=parts.map(p=>p.map(n=>mod(n.m)));
return parts.map((p,i)=>{const t=p[0].t,l=p[p.length-1],end=l.t+l.d,in_=chordsIn(chords,t,end),len=end-t,rate=p.length/Math.max(1,len/beat);
const repeats=shape.some((s,j)=>j!==i&&s.length>=4&&alike(shape[i],s)>=.7),next=parts[i+1],ms=p.map(n=>n.m),range=Math.max(...ms)-Math.min(...ms);
const turn=next&&len<=bar*2.1&&in_.length&&chordPcs(in_[in_.length-1].name)[0]===mod(home.root+7)&&chordPcs(chordsIn(chords,next[0].t,next[0].t+beat)[0]?.name)[0]===home.root;
const kind=turn?'Turnaround':len<=bar*1.5&&rate>=2?'Fill':repeats?'Groove':rate>=1.6||range>=14?'Lick':'Bassline';
return{kind,t,end,notes:p,chords:in_.map(c=>c.name),key:home,conf:confidence(p,chords,home)}})}
/* song form for longer clips: 4-bar blocks, alike blocks share a group, then each run gets a name.
   These are estimates from repetition, loudness and position. */
function sections(notes,chords,bpm,dur,loud=()=>0){if(dur<45||notes.length<16)return[];const bar=240/feel(bpm),size=bar*4,first=notes[0].t,blocks=[];
for(let a=first;a<dur-bar;a+=size){const b=Math.min(dur,a+size),h=histogram(notes,chords,a,b),seq=chordsIn(chords,a,b).map(c=>chordPcs(c.name)[0]);blocks.push({t:a,end:b,h,seq,loud:loud(a,b)})}
if(!blocks.length)return[];blocks[blocks.length-1].end=dur;
const cos=(a,b)=>{let s=0,x=0,y=0;for(let i=0;i<12;i++){s+=a[i]*b[i];x+=a[i]*a[i];y+=b[i]*b[i]}return s/Math.sqrt(x*y||1)},groups=[];
for(const k of blocks){let g=groups.findIndex(x=>cos(x.h,k.h)*.5+alike(x.seq,k.seq)*.5>=.8);if(g<0){g=groups.length;groups.push(k)}k.g=g}
const runs=[];for(const k of blocks){const l=runs[runs.length-1];if(l&&l.g===k.g&&k.end-l.t<=size*4+.1){l.end=k.end;l.loud=(l.loud*l.n+k.loud)/++l.n}else runs.push({g:k.g,t:k.t,end:k.end,loud:k.loud,n:1})}
const count=g=>runs.filter(r=>r.g===g).length,level=g=>{const a=runs.filter(r=>r.g===g);return a.reduce((s,r)=>s+r.loud,0)/a.length};
const rep=[...new Set(runs.map(r=>r.g))].filter(g=>count(g)>1);
const chorus=rep.length>1?rep.reduce((a,b)=>level(b)>level(a)?b:a):null,rest=rep.filter(g=>g!==chorus),verse=rest.length?rest.reduce((a,b)=>count(b)>count(a)?b:a):rep[0]??runs[Math.min(1,runs.length-1)].g;
const names=runs.map((r,i)=>{if(r.g===chorus)return'Chorus';if(i===0&&(count(r.g)===1||r.end-r.t<=size+.1)&&runs.length>1)return'Intro';
if(i===runs.length-1&&i>0&&(count(r.g)===1||r.end-r.t<=size+.1))return'Outro';if(r.g===verse)return'Verse';
if(count(r.g)===1&&r.t>dur*.5&&runs.slice(0,i).some(x=>x.g===chorus))return'Bridge';
if(chorus!=null&&runs[i+1]?.g===chorus&&r.end-r.t<=size*1.1)return'Pre-Chorus';
if(count(r.g)===1&&r.t>dur*.5)return'Bridge';return'Verse'});
/* neighbours with the same name are one section */
for(let i=runs.length-1;i>0;i--)if(names[i]===names[i-1]){runs[i-1].end=runs[i].end;runs.splice(i,1);names.splice(i,1)}
return runs.map((r,i)=>{const p=notes.filter(n=>n.t>=r.t-.05&&n.t<r.end-.05),in_=chordsIn(chords,r.t,r.end),home=detectKey(notes,chords);
return{kind:names[i],section:true,t:r.t,end:r.end,notes:p,chords:in_.map(c=>c.name),key:home,conf:confidence(p,chords,home)}}).filter(s=>s.notes.length)}
/* one hand position: every note inside 4 frets from `start`. A note with no such pitch there moves by
   octave (moved); one that fits nowhere keeps its own place (outside). Open strings only near the nut. */
function lockPositions(notes,open,start){const a=Math.max(1,Math.min(9,start)),openOK=a<=2;let hand=a+1;
return notes.map(n=>{for(const shift of[0,-12,12,-24,24]){let best=null,cost=1e9;open.forEach((o,s)=>{const f=n.m+shift-o;if(!((f>=a&&f<a+4)||(f===0&&openOK)))return;
const c=(f?Math.abs(f-hand):1)+f*.05;if(c<cost){cost=c;best={s,f,m:n.m+shift}}});
if(best){if(shift)best.moved=true;if(best.f)hand=hand*.5+best.f*.5;return best}}
const p=positions([n],open)[0];return p&&{...p,outside:true}})}
/* share of the sounding time that fits the key, to say when scale numbers can be trusted */
function keyFit(notes,key){let fit=0,all=0;for(const n of notes){all+=n.d;if(inScale(n.m,key))fit+=n.d}return all?fit/all:0}
/* Stem combos: one fixed order, so the same choice always gets the same signature. */
const STEM_NAMES=['Bass','Drums','Vocals','Instruments'];
const stemCombo=ids=>{const i=[...new Set(ids)].filter(x=>STEM_NAMES[x]).sort();return{stems:i.map(x=>STEM_NAMES[x].toLowerCase()),sig:i.map(x=>STEM_NAMES[x].toLowerCase()).join('+'),label:i.map(x=>STEM_NAMES[x]).join(' + ')}};
/* Weak spots: missed scale numbers (last 20 games; top 3 plus any 2nd or 3rd) and key changes. */
function weakSpots(scores){const count={},who={},add=(m,s)=>{if(!s.id.startsWith('game:'))m.set(s.id,s.name)};
for(const s of scores.slice(-20))for(const[d,n]of Object.entries(s.missedBy||{})){if(!n)continue;count[d]=(count[d]||0)+n;add(who[d]||=new Map(),s)}
const ranked=Object.keys(count).sort((a,b)=>count[b]-count[a]),out=ranked.filter((d,i)=>i<3||['2','♭2','3','♭3'].includes(d)).map(d=>({name:'Missing '+d,label:'Missing scale degree '+d,count:count[d]+'×',songs:who[d]}));
const mods=new Map();for(const s of scores)if(s.modulates)add(mods,s);if(mods.size)out.push({name:'Key changes',label:'Songs with key changes',count:String(mods.size),songs:mods});return out}
const Core={coverage,compactScale,walkNote,pickVoice,stemCombo,weakSpots,lockPositions,keyFit,scoreChords,scoreBass,targetOf,segment,sections,tidy,tidyChords,feel,leastGamed,nextBpm,songTempo,levelBass,softLimit,simplifyNotes,simplifyChords,streakBonus,extras,overall,stretch,buckets,judge,drillTarget,warmBar,viShape,VI_PATTERNS,dayReport,daySections,NAMES,degree,keyName,chordPcs,POINTS,classify,award,tally,detectKey,keyRegions,keyAt,inScale,bestStart,positions,scaleShape,routineSong,migrateStats,goalFor,detectPitch,TUNINGS,noteLabel,tune};
if(typeof module!=='undefined')module.exports=Core;else root.Core=Core;
})(this);
