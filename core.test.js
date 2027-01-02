const test=require('node:test'),assert=require('node:assert'),C=require('./core.js');
const G={root:7,minor:false},open=[28,33,38,43];
const chords=[{t:0,name:'G'},{t:4,name:'C'}],notes=[{m:31},{m:35},{m:38},{m:31}],chordOf=()=>0;
const score=(res,plays,n=4)=>C.tally(new Map(res),n,{...C.extras(plays,chords,{root:7,minor:false}),chordOf,chords,notes});
const play=(midi,k)=>({t:.2*k,pc:midi%12,midi});
test('exact 1.5, root 1, chord tone .5 without the root',()=>{
  assert.equal(C.classify({played:43,target:31,chord:'G'}),'exact');
  assert.equal(C.classify({played:31,target:35,chord:'G'}),'root');
  assert.equal(score([[1,'chordTone']],[]).points,.5);
  assert.equal(score([[1,'root']],[]).points,1);
});
test('each tone added to a root in the same chord is +.25',()=>{
  const t=score([[1,'root'],[2,'chordTone']],[play(31,0),play(35,1),play(38,2),play(43,3),play(35,4)]);
  assert.equal(t.added,3);assert.equal(t.points,1.75);
});
test('practice weighs 20 against songs 70, with fallback',()=>{
  assert.equal(C.overall([{pct:100},{pct:0,practice:true}]).overall,78);
  assert.equal(C.overall([{pct:60}]).overall,60);assert.equal(C.overall([{pct:40,practice:true}]).overall,40)});
function song(parts){const notes=[],chords=[];let t=0;for(const[up,len]of parts)for(let i=0;i<len;i++){const[root,name]=[[31,'G'],[36,'C'],[38,'D'],[31,'G']][i%4];
  chords.push({t,name:C.NAMES[(C.NAMES.indexOf(name)+up)%12]});for(const iv of[0,4,7,0]){notes.push({t,d:.45,m:root+up+iv});t+=.5}}return{notes,chords}}
test('steady song is one key region; G maps to 1',()=>{const s=song([[0,24]]),r=C.keyRegions(s.notes,s.chords,120);
  assert.equal(r.length,1);assert.equal(C.keyName(r[0]),'G major');assert.equal(C.degree(31,r[0]),'1')});
test('a modulation makes a second region with its own numbers',()=>{const s=song([[0,20],[3,20]]),r=C.keyRegions(s.notes,s.chords,120);
  assert.deepEqual(r.map(C.keyName),['G major','Bb major']);assert.ok(Math.abs(r[1].t-40)<=6,String(r[1].t));
  assert.equal(C.degree(34,C.keyAt(r,50)),'1');assert.ok(r[1].startBar>1&&r[1].confidence>.5)});
test('4 and 5 fret windows',()=>{const notes=[31,33,35,36,38,40,42].map(m=>({m}));
  for(const size of[4,5]){const p=C.positions(notes,open,size,2);for(const x of p)if(!x.outside)assert.ok(x.f>=2&&x.f<2+size)}
  assert.ok(C.positions(notes,open,5,2).every(x=>!x.outside));
  assert.ok(C.scaleShape(G,open,4,2).every(x=>x.f>=2&&x.f<6))});
test('routines for gamed songs start in Game mode',()=>{const scores=[{id:'a|1'}];
  assert.equal(C.routineSong({k:'slow:a|1'},scores),'a|1');assert.equal(C.routineSong({k:'weak:a|1:G'},scores),'a|1');
  assert.equal(C.routineSong({k:'x',action:{id:'a|1'}},scores),'a|1');assert.equal(C.routineSong({k:'g:metro'},scores),null)});
test('goal moves to 60 without rewriting past days',()=>{const s=C.migrateStats({goal:30,days:{'2026-12-20':1900}},'2026-12-26');
  assert.equal(s.goal,60);assert.equal(C.goalFor(s,'2026-12-20'),30);assert.equal(C.goalFor(s,'2026-12-26'),60);
  assert.equal(C.migrateStats({goal:45,days:{}},'2026-12-26').goal,45)});
test('tuner finds pitch, string and cents',()=>{
  for(const sr of[44100,48000])for(const f of[41.2,55,82.41,196,329.63]){const b=Float32Array.from({length:8192},(_,i)=>.3*Math.sin(2*Math.PI*f*i/sr)+.15*Math.sin(4*Math.PI*f*i/sr));
    const got=C.detectPitch(b,sr,{D:2});assert.ok(Math.abs(1200*Math.log2(got/f))<6,f+' '+got)}
  assert.deepEqual(C.tune(41.2,'bass'),{midi:28,name:'E1',string:0,cents:0});
  assert.equal(C.tune(110*2**(10/1200),'guitar').cents,10);assert.equal(C.tune(432,'chromatic',432).cents,0);
  assert.equal(C.detectPitch(new Float32Array(8192),48000),null)});
test('10 good notes in a row add .5 and nothing is taken away',()=>{
  const n=(ok,k)=>Array(k).fill(ok);
  assert.equal(C.streakBonus(n(true,9)),0);assert.equal(C.streakBonus(n(true,20)),1);assert.equal(C.streakBonus(n(false,20)),0);
  const good=Array.from({length:10},(_,k)=>play(31,k));
  assert.equal(C.extras(good,chords).streak,.5);
  assert.equal(C.extras([...good.slice(1),play(32,9.5)],chords).streak,0);
});
test('simple chords: triads, brief chords folded in, original kept',()=>{
  const src=[{t:0,name:'Cmaj7'},{t:2.4,name:'F'},{t:4.8,name:'G7'},{t:6.6,name:'Ab'},{t:7.2,name:'Am7'}],copy=JSON.stringify(src);
  assert.deepEqual(C.simplifyChords(src,100,9.6).map(c=>c.name),['C','F','G','Am']);
  assert.equal(JSON.stringify(src),copy);
  assert.deepEqual(C.simplifyChords([{t:0,name:'D'},{t:.5,name:'G'}],100,5),[{t:0,name:'G'}]);
  const two=['Am','F','C','G'].map((name,i)=>({t:i*1.2,name}));
  assert.deepEqual(C.simplifyChords(two,100,4.8).map(c=>c.name),['Am','F','C','G']);
  const quick=[{t:0,name:'C'},{t:2.4,name:'Dm'},{t:2.9,name:'Em'},{t:3.4,name:'F'}];
  assert.deepEqual(C.simplifyChords(quick,100,6).map(c=>c.name),['C','F']);
});
test('simple bass line: chord tones, one per beat, root when none',()=>{
  const n=(t,m)=>({t,d:.3,m}),src=[n(0,33),n(.3,36),n(.6,35),n(1.2,40),n(2.4,34),n(3,32)],copy=JSON.stringify(src);
  const out=C.simplifyNotes(src,[{t:0,name:'Am'},{t:2.4,name:'F'}],.6);
  assert.deepEqual(out.map(x=>[x.t,x.m]),[[0,33],[1.2,40],[2.4,29]]);
  assert.equal(JSON.stringify(src),copy);
});
test('walking 1 3 4 into the next chord earns a passing bonus',()=>{
  const ch=[{t:0,name:'C'},{t:2.4,name:'F'}],p=(t,pc)=>({t,pc,midi:36+pc}),key={root:0,minor:false};
  assert.equal(C.extras([p(0,0),p(1.2,4),p(2.4,5)],ch,key,.6).passes.length,1);
  assert.equal(C.extras([p(0,0),p(1.8,4),p(2.2,5)],ch,key,.6).passes.length,1); // landing a little early
  assert.equal(C.extras([p(1.2,4),p(1.8,9),p(2.4,5)],ch,key,.6).passes.length,1); // one stray reading
  assert.equal(C.extras([p(1.8,0),p(2.4,5)],ch,key,.6).passes.length,0); // root to root
  assert.equal(C.extras([p(1.2,4),p(2.4,7)],ch,key,.6).passes.length,0); // never lands
});
test('loose pitch reading hears a noisy low E and stays quiet on noise',()=>{
  let s=1;const rnd=()=>(s=s*16807%2147483647)/2147483647*2-1,sr=48000,f=41.2,wave=(amp,noise)=>Float32Array.from({length:4096},(_,i)=>amp*(.5*Math.sin(2*Math.PI*f*i/sr)+Math.sin(4*Math.PI*f*i/sr)+.4*Math.sin(6*Math.PI*f*i/sr))+noise*rnd());
  const got=C.detectPitch(wave(.2,.25),sr,{loose:.22});assert.ok(got&&Math.abs(12*Math.log2(got/f))<.5,String(got));
  assert.equal(C.detectPitch(wave(0,.3),sr,{loose:.22}),null);
});

test('next bpm, least gamed and bass levelling',()=>{
 assert.deepStrictEqual(C.nextBpm({bpm:90,pct:81},60),{bpm:92,auto:true,from:90});
 assert.strictEqual(C.nextBpm({bpm:90,pct:80},60).bpm,90);
 assert.strictEqual(C.nextBpm(undefined,60).bpm,60);
 const p=[{g:1},{g:0,tried:5},{g:0}];assert.deepStrictEqual(C.leastGamed(p,s=>s.g),[p[2]]);
 const quiet=Float32Array.from({length:48000},(_,i)=>.004*Math.sin(i*.05));
 assert.ok(C.levelBass(quiet,48000,.15).gain>30);
 assert.ok(C.levelBass(new Float32Array(48000),48000,.15).silent);
 assert.ok(Math.abs(C.softLimit(9))<1);
});
test('chords target: root and tones of each chord, extensions count',()=>{
  const cl=[{t:0,name:'Gmaj7'},{t:4,name:'C'}],p=(t,pc)=>({t,pc});
  const full=C.scoreChords([p(0,7),p(1,11),p(2,2),p(3,6),p(4,0)],cl,8,false);
  assert.equal(full.marks[0].v,1);assert.equal(full.marks[1].v,.5);assert.equal(full.pct,75);
  assert.equal(C.scoreChords([p(0,7),p(4,0)],cl,8,true).pct,75);
});
test('3rd, 5th, octave and optional 4th add to a root, also late in a short chord',()=>{
  const cl=[{t:0,name:'G'}],plays=[31,35,38,43,36].map((m,i)=>({t:.1*i,pc:m%12,midi:m}));
  const x=C.extras(plays,cl,{root:7,minor:false}),run=fourth=>C.tally(new Map(),1,{...x,fourth,chords:cl}).added;
  assert.equal(run(false),3);assert.equal(run(true),4);
});
test('recorded take scored against the bassline',()=>{
  const cl=[{t:0,name:'G'}],nt=[0,1,2,3,4].map(t=>({t,d:.5,m:31}));
  assert.equal(C.scoreBass(nt.map(n=>({t:n.t+.02,pc:7,midi:31})),nt,cl,{root:7,minor:false},.5).pct,100);
});
test('a chord detour with unchanged notes does not change key',()=>{
  const notes=[],chords=[];for(let i=0;i<64;i++){const bar=i>>2,det=bar>=6&&bar<12,set=det?[38,45,38,42-12+12]:[31,35,38,31];
    notes.push({t:i*.66,d:.5,m:det?[38,45,38,43][i%4]:set[i%4]});if(i%4===0)chords.push({t:i*.66,name:det?'D':bar%2?'C':'G'})}
  assert.equal(C.keyRegions(notes,chords,90).length,1);
});
test('clips are cut into phrases, not fragments',()=>{
  const n=Array.from({length:64},(_,i)=>({t:i*.375+(i%16>=12?.0:0),d:.3,m:31+[0,4,7,4][i%4]}));
  const s=C.segment(n,[{t:0,name:'G'}],160);assert.ok(s.length>=2&&s.length<=4);assert.equal(s[0].kind,'Groove');assert.ok(s[0].conf>=80);
});
test('a long song gets named sections',()=>{
  const notes=[],chords=[],form=['i','v','c','v','c','b','c'],prog={i:['C'],v:['G','Em'],c:['C','D'],b:['Bm','Am']};
  form.forEach((f,b)=>{for(let i=0;i<8;i++){const t=(b*8+i)*1.333,name=prog[f][i%prog[f].length],r=C.chordPcs(name)[0];chords.push({t,name});for(let k=0;k<2;k++)notes.push({t:t+k*.66,d:.5,m:28+(r+8)%12})}});
  const s=C.sections(notes,chords,90,7*8*1.333,(a)=>{const f=form[Math.floor(a/(8*1.333)+.2)];return f==='c'?.3:.1});
  const k=s.map(x=>x.kind);assert.equal(k[0],'Intro');assert.ok(k.includes('Verse')&&k.filter(x=>x==='Chorus').length===3&&k.includes('Bridge'),k.join());
});
test('tidy drops blips and pulls back a short octave slip',()=>{
  const t=C.tidy([{t:0,d:.4,m:32},{t:.4,d:.05,m:50},{t:.5,d:.2,m:44},{t:.8,d:.4,m:34}],.6);
  assert.deepEqual(t.map(n=>n.m),[32,32,34]);
});
test('4-fret lock keeps notes in one hand position, moving octaves only when needed',()=>{
  const p=C.lockPositions([{m:32},{m:36},{m:55},{m:46}],[28,33,38,43],4);
  assert.ok(p.every(x=>x.f>=4&&x.f<8&&!x.outside));assert.ok(p[2].moved);assert.equal(p[2].m%12,55%12);assert.ok(!p[0].moved);
});
test('stem combos get one signature whatever the tick order',()=>{
  assert.deepEqual(C.stemCombo([1,0]),{stems:['bass','drums'],sig:'bass+drums',label:'Bass + Drums'});
});
test('weak spots group songs by missed number and key change',()=>{
  const w=C.weakSpots([{id:'a',name:'A',missedBy:{2:3}},{id:'b',name:'B',missedBy:{2:1},modulates:true},{id:'game:x',name:'Drill',missedBy:{2:1}}]);
  assert.deepEqual(w.map(x=>[x.name,x.count,[...x.songs.keys()]]),[['Missing 2','5×',['a','b']],['Key changes','1',['b']]]);
});
test('compact major scale boxes: Ab in 4 frets from fret 3, narrower boxes differ',()=>{
  const open=[28,33,38,43],b=C.compactScale(8,open,4,3);
  assert.deepEqual(b.notes.map(n=>n.degree).join(''),'71234567 1234'.replace(' ',''));
  assert.equal(C.walkNote(b,0).degree,'1');assert.equal(C.walkNote(b,0).f,4);
  assert.notEqual(C.compactScale(8,open,3,3).notes.length,b.notes.length);
  for(const w of[3,4,5])for(let r=0;r<12;r++)assert.ok(!C.compactScale(r,open,w).missing.includes('1'));
});
test('library coverage counts for 10% and missing parts re-weight',()=>{
  const s=[{id:'a',pct:80},{id:'game:x',pct:50,practice:true}];
  const lib=C.coverage([{id:'a'},{id:'b'},{id:'r',rec:true}],s);
  assert.deepEqual(lib,{done:1,total:2,pct:50});
  assert.equal(C.overall(s,20,lib).overall,71);
  assert.equal(C.overall([s[0]],20,lib).overall,76);
  assert.equal(C.overall([],20,{done:0,total:4}).overall,null);
});
test('an English voice is picked over a French default',()=>{
  const v=[{lang:'fr-FR',name:'a',localService:true},{lang:'en_GB',name:'b',localService:true},{lang:'en-US',name:'c',localService:true}];
  assert.equal(C.pickVoice(v).name,'c');assert.equal(C.pickVoice([v[0]]),null);
});
test('a note with a weak fundamental is not read an octave up',()=>{
  const sr=48000,f=55,x=Float32Array.from({length:4096},(_,i)=>{const t=i/sr;return .03*Math.sin(2*Math.PI*f*t)+.3*Math.sin(4*Math.PI*f*t)});
  assert.ok(Math.abs(C.detectPitch(x,sr,{loose:.22,deep:true})-f)<1);
});
test('chord drill names the root, 3rd or 5th',()=>{const o=[28,33,38,43];const a=C.drillTarget({key:{root:4},open:o,turn:0},()=>0),b=C.drillTarget({key:{root:4},open:o,turn:1,prev:a},()=>.9);
assert.equal(a.say,'Hit E');assert.equal(b.say,'Hit the 5th of E');});
test('warm-up bars give one note per subdivision on the neck',()=>{const o=[28,33,38,43],per={0:1,2:1,3:2,4:1,5:1,6:2,9:1,11:1};
for(const[w,p]of Object.entries(per))for(let b=0;b<8;b++){const n=C.warmBar(+w,b,o);assert.equal(n.length,4*p);for(const x of n)assert.equal(x.m,o[x.s]+x.f)}});
test('compact minor scale uses minor degrees',()=>{const b=C.compactScale(9,[28,33,38,43],4,null,true);assert.ok(b.notes.some(n=>n.degree==='3'&&n.m%12===0));});
test('day report compares with the day before',()=>{const r=C.dayReport({goal:1,days:{'2027-1-1':140,'2027-1-2':196}},[{t:new Date(2027,0,1,12).getTime(),name:'x',pct:70,hits:7,total:10},{t:new Date(2027,0,2,12).getTime(),name:'x',pct:80,hits:8,total:10}],new Date(2027,0,2));
assert.match(r.lines[0],/40% more/);assert.match(r.lines[1],/10 points better/);assert.match(r.lines[3],/Streak: 2 days/);});
test('pitch survives bright EQ: weak fundamental, loud treble and clicks',()=>{
  const sr=48000;let seed=1;const rnd=()=>(seed=seed*16807%2147483647)/2147483647-.5;
  for(const f of[41.2,55,73.4,98,130.8]){const x=Float32Array.from({length:4096},(_,i)=>{const w=2*Math.PI*f*i/sr;return .05*Math.sin(w)+.12*Math.sin(2*w)+.12*Math.sin(23*w+1)+.1*Math.sin(31*w)+.1*rnd()});
    const got=C.detectPitch(x,sr,{loose:.22,deep:true});assert.ok(got&&Math.abs(got-f)/f<.03,`${f} gave ${got}`)}
});
test('tempo drops 4 under 50% and stops at the floor',()=>{
  assert.equal(C.nextBpm({bpm:90,pct:40},90).bpm,86);assert.equal(C.nextBpm({bpm:40,pct:10},90).bpm,40);
  assert.equal(C.songTempo(100,100,30),96);assert.equal(C.songTempo(100,50,30),50);assert.equal(C.songTempo(100,98,90),null);
});
test('day sections split games, warm-ups, songs and parts into bands',()=>{
  const s=C.daySections([{id:'game:box',pct:90},{id:'game:w3',pct:10},{id:'a',pct:65},{id:'p',pct:45,practice:true}]);
  assert.deepEqual(s.map(x=>[x.count,x.bands[0].label]),[[1,'85%+'],[1,'0–19%'],[1,'60–84%'],[1,'40–59%']]);
});
test('vi to IV shapes stay on the neck in every key',()=>{const o=[28,33,38,43];
for(let k=0;k<12;k++)for(const p of Object.keys(C.VI_PATTERNS)){const n=C.viShape(p,k,o);for(const x of n){assert.ok(x.s>=0&&x.s<4&&x.f>=0&&x.f<=12,`${k} ${p} ${x.s} ${x.f}`);assert.equal(x.m,o[x.s]+x.f)}assert.equal(n.at(-1).m%12,(k+5)%12)}
assert.deepEqual(C.viShape('tenth',0,o).map(x=>x.m),[33,48,40,41]);
const f=C.viShape('box',0,o).map(x=>x.f);assert.ok(Math.max(...f)-Math.min(...f)<=3);});
