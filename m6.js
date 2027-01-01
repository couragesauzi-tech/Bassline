/* MOTU M6 support. Does nothing unless the page runs inside the Bassline M6 Android app. */
(function(){
const native=window.M6Native;if(!native)return;
const RATE=48000,M6=window.M6={on:false};
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));return btoa(s)};
let warned=0;
let feed=null,master=null,inNode=null,outNode=null,timer=null,peak=0,shown=0,savedLat,module=null;
/* Both directions run on the audio thread, so a busy screen cannot punch holes in the sound. */
const WORKLET=`
/* M6 input: one continuous stream with a 120 ms cushion, nudged very slightly to follow the M6 clock */
registerProcessor('m6-in',class extends AudioWorkletProcessor{
constructor(){super();this.r=new Float32Array(96000);this.w=0;this.p=0;this.on=false;this.alive=true;
this.port.onmessage=e=>{if(!e.data){this.alive=false;return}for(const v of e.data)this.r[this.w++%96000]=v;if(this.w-this.p>24000)this.p=this.w-5760}}
process(_,out){const o=out[0][0],have=this.w-this.p;if(!this.on&&have>=5760)this.on=true;
if(this.on){const step=48000/sampleRate*(1+Math.max(-.002,Math.min(.002,(have-5760)/2e6)));
if(have<step*o.length+2)this.on=false;
else for(let i=0;i<o.length;i++){const j=Math.floor(this.p),f=this.p-j,a=this.r[j%96000];o[i]=a+(this.r[(j+1)%96000]-a)*f;this.p+=step}}
return this.alive}});
/* M6 output: 48 kHz stereo 16-bit, with peaks above 0.9 rounded off */
registerProcessor('m6-out',class extends AudioWorkletProcessor{
constructor(){super();this.b=new Int16Array(4096);this.n=0;this.over=false;this.alive=true;this.port.onmessage=()=>this.alive=false}
limit(v){const a=Math.abs(v);if(a<=.9)return v;this.over=true;return Math.sign(v)*(.9+.099*Math.tanh((a-.9)/.099))}
process(inp){const c=inp[0],L=c[0],R=c[1]||L;for(let i=0;i<128;i++){this.b[this.n++]=this.limit(L?L[i]:0)*32767;this.b[this.n++]=this.limit(R?R[i]:0)*32767}
if(this.n===4096){this.port.postMessage({pcm:this.b,over:this.over});this.n=0;this.over=false}return this.alive}});`;

const box=document.createElement('div');box.className='panel';
box.innerHTML='<h2>MOTU M6</h2><div class="row"><button class="primary" id="m6Btn">Connect M6</button><label class="sel">Listen to <select id="m6In"></select></label></div><p class="small" id="m6Msg" role="status">Plug the M6 into the phone, then tap Connect. Press MON on the M6 to hear your bass.</p><p class="small">To hear your bass, press MON on its input on the M6 and turn the input monitor mix knob toward the middle.</p><progress id="m6Level" max="60" value="0"></progress><p class="small" id="m6Db">Input level: connect the M6, then play.</p>';
$('audioBox').prepend(box);
const inputOptions=n=>$('m6In').replaceChildren(...Array.from({length:n},(_,i)=>new Option('Input '+(i+1),1<<i)),...(n>1?[new Option('Inputs 1 + 2',3)]:[]));
inputOptions(4);
$('m6In').onchange=e=>{native.setInputs(+e.target.value);saveMeta('m6in',+e.target.value)};
$('m6Btn').onclick=()=>M6.on?native.disconnect():native.connect();

/* Anything that asks for a microphone gets the M6 input instead. */
const media=navigator.mediaDevices,realGUM=media.getUserMedia.bind(media);
media.getUserMedia=async c=>{if(!M6.on||!c.audio||c.video)return realGUM(c);
const d=audioCtx().createMediaStreamDestination(),f=feed;f.connect(d);
/* unhook on stop, or every game leaves another node running and the audio starts to crackle */
for(const t of d.stream.getTracks()){const stop=t.stop.bind(t);t.stop=()=>{stop();try{f.disconnect(d)}catch{}}}return d.stream};

function pull(){if(bg&&!recording)return;const s=native.read();if(!s)return;const bin=atob(s),n=bin.length>>1;if(!n)return;
const x=new Float32Array(n);
for(let i=0;i<n;i++){let v=bin.charCodeAt(2*i)|bin.charCodeAt(2*i+1)<<8;if(v>32767)v-=65536;x[i]=v/32768;peak=Math.max(peak,Math.abs(x[i]))}
if(performance.now()-shown>200){const db=peak?20*Math.log10(peak):-90;$('m6Level').value=Math.max(0,db+60);
$('m6Db').textContent=peak<.008?'Input level: no signal. Check the input chosen above and the M6 gain knob.':peak>.98?'Input level: clipping. Turn the M6 gain down.':`Input level: ${Math.round(db)} dB, good.`;peak=0;shown=performance.now()}
inNode?.port.postMessage(x)}

/* Everything the app sends to ctx.destination is collected and written to M6 outputs 1-2. */
const theme=v=>{document.documentElement.dataset.theme=v;$('m6Theme').value=v};
box.insertAdjacentHTML('beforeend','<label class="f">Song plays through <select id="m6Out"><option value="m6">M6 outputs</option><option value="phone">Phone or Bluetooth speaker</option></select></label><label class="f">App colours <select id="m6Theme"><option value="dark">Dark</option><option value="light">Light</option></select></label>');
const vol=document.createElement('div');vol.className='row';vol.innerHTML='<span style="flex:1 0 100%">Song volume to M6 <b id="m6VolOut">60%</b></span><button id="m6Down" aria-label="Volume down 1%">−</button><input type="range" id="m6Vol" min="0" max="100" step="1" value="60" style="flex:1;width:auto" aria-label="Song volume to M6"><button id="m6Up" aria-label="Volume up 1%">+</button>';
$('transport').append(vol);
/* squared so the lower half of the slider gives fine control */
const level=()=>(+$('m6Vol').value/100)**2;
const setVol=v=>{$('m6Vol').value=v;$('m6VolOut').textContent=v+'%';if(master)master.gain.value=level()};
const changeVol=v=>{v=Math.max(0,Math.min(100,v));setVol(v);saveMeta('m6vol',v)};
$('m6Vol').oninput=e=>changeVol(+e.target.value);$('m6Down').onclick=()=>changeVol(+$('m6Vol').value-1);$('m6Up').onclick=()=>changeVol(+$('m6Vol').value+1);
$('m6Theme').onchange=e=>{theme(e.target.value);saveMeta('m6theme',e.target.value)};
$('m6Out').onchange=e=>{saveMeta('m6dest',e.target.value);if(M6.on){audio.pause();stopMix();route6(false);route6(true)}};
theme('dark');
store('meta','readonly',x=>x.getAll()).then(all=>{const get=k=>all?.find(m=>m.id===k)?.value;theme(get('m6theme')||'dark');setVol(get('m6vol')??60);$('m6Out').value=get('m6dest')||'m6'});

function route6(on){const c=audioCtx();
if(!nodes){const s=c.createMediaElementSource(audio),a=c.createBiquadFilter(),b=c.createBiquadFilter();s.connect(a).connect(b).connect(c.destination);nodes=[a,b];route()}
nodes[1].disconnect();
if(on){const real=c.destination,mine=feed=c.createGain();timer=setInterval(pull,20);let sum=null;
if($('m6Out').value==='m6'){sum=master=c.createGain();master.gain.value=level();Object.defineProperty(c,'destination',{value:master,configurable:true})}
module||=c.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET],{type:'text/javascript'})));
module.then(()=>{if(feed!==mine)return;
inNode=new AudioWorkletNode(c,'m6-in',{numberOfInputs:0,outputChannelCount:[1]});inNode.connect(mine);
if(!sum)return;outNode=new AudioWorkletNode(c,'m6-out',{channelCount:2,channelCountMode:'explicit'});
outNode.port.onmessage=e=>{if(e.data.over&&performance.now()-warned>1500){warned=performance.now();const w=$('m6Peak');if(w)w.textContent='Output peaked and was softened. Lower M6 volume if it sounds rough.'}
native.write(b64(new Uint8Array(e.data.pcm.buffer)))};
sum.connect(outNode).connect(real);/* the node outputs silence */}).catch(()=>{module=null;$('m6Msg').textContent='Could not start M6 audio. Update Android System WebView.'})}
else{clearInterval(timer);delete c.destination;inNode?.port.postMessage(null);outNode?.port.postMessage(null);if(outNode)outNode.port.onmessage=null;
for(const n of[inNode,master,outNode,feed])n?.disconnect();inNode=outNode=master=feed=null}
nodes[1].connect(c.destination)}

M6.onState=s=>{const was=M6.on;$('m6Msg').textContent=s.message;
if(s.on!==was){if(game)gameStop(false);if(recording)stopRec();if(drill)stopDrill(false);if(typeof anStop==='function')anStop();stopSpeech();closeTuner();stopMix();audio.pause();M6.on=s.on;peak=0;route6(s.on);
if(s.on){savedLat=latencyMs;if(latencyMs==null)latencyMs=300}else latencyMs=savedLat;calUI();
if(s.on){inputOptions(s.inputs);store('meta','readonly',x=>x.get('m6in')).then(m=>{const v=m?.value||1;$('m6In').value=v;native.setInputs(+$('m6In').value||1)})}
$('m6Btn').textContent=s.on?'Disconnect M6':'Connect M6';say(s.on?'M6 connected. Run Calibrate delay in Cover before Game mode.':s.message)}};

/* ---------- songs on the phone ---------- */
const scanBox=document.createElement('div');scanBox.className='box';
scanBox.innerHTML='<h2>Songs on this phone</h2><div class="row"><button class="primary" id="scanBtn">Scan phone for songs</button></div><p class="small" id="scanMsg" role="status">Finds your music like a music player. Each song is analysed the first time you play it.</p>';
$('t-library').prepend(scanBox);
async function scan(){$('scanMsg').textContent='Scanning…';await new Promise(r=>setTimeout(r,50));
const found=JSON.parse(native.scan());if(found.error){$('scanMsg').textContent=found.error;return}
await refresh();const byId=new Map(songs.map(s=>[s.id,s])),save=[];let added=0;
for(const f of found.songs){const name=f.file.replace(/\.[^.]+$/,''),id=name+'|'+f.size,old=byId.get(id);
if(old){if(old.folder!==f.folder||(!old.blob&&old.mediaId!==f.id)){if(!old.blob)old.mediaId=f.id;old.folder=f.folder;save.push(old)}continue}
const r={id,name,mediaId:f.id,folder:f.folder,artist:f.artist,album:f.album,plays:0,used:Date.now(),added:Date.now()};byId.set(id,r);save.push(r);added++}
if(save.length&&!await store('songs','readwrite',s=>{let q;for(const r of save)q=s.put(r);return q})){$('scanMsg').textContent='Could not save the song list.';return}
await refresh();$('scanMsg').textContent=`${added} new song${added===1?'':'s'} added. ${found.songs.length} on this phone.`}
$('scanBtn').onclick=scan;M6.onScanPermission=scan;
/* Phone songs are read when opened. The audio is not enumerable, so it is never copied into the app's storage. */
const open0=openSong;
openSong=async(r,autoplay)=>{if(!r.blob&&r.mediaId!=null){try{say('Loading '+r.name+'…');const res=await fetch('/media/'+r.mediaId);if(!res.ok)throw 0;
Object.defineProperty(r,'blob',{value:await res.blob(),writable:true,configurable:true,enumerable:false})}catch{say('That song is no longer on the phone. Scan again.');return false}}
return open0(r,autoplay)};

/* A WebView cannot download blob links, so files are handed to Android (Downloads/Bassline). */
saveBlob=async(name,blob)=>{if(!native.saveStart(name,blob.type||'application/octet-stream'))throw{code:'unavailable'};
try{for(let o=0;o<blob.size;o+=393216)if(!native.saveChunk(b64(new Uint8Array(await blob.slice(o,o+393216).arrayBuffer()))))throw{code:'write'}}finally{native.saveEnd()}};
})();
