// Match translations in two minimap crops. Ignore the fixed character marker.
// A flat or ambiguous match starts a new section instead of inventing movement.
function mapShift(a,b){
 const size=96
 function error(dx,dy,stride){
  let sum=0,count=0
  for(let y=9;y<88;y+=stride)for(let x=9;x<88;x+=stride){
   if(x+dx<3||y+dy<3||x+dx>=93||y+dy>=93)continue
   if(Math.abs(x-48)<8&&Math.abs(y-48)<8)continue
   const i=4*(y*size+x),j=i+4*(dy*size+dx)
   sum+=Math.min(160,Math.abs(b[i]-a[j])+Math.abs(b[i+1]-a[j+1])+Math.abs(b[i+2]-a[j+2]))
   count++
  }
  return sum/count
 }
 const scores=[]
 for(let y=-22;y<=22;y++)for(let x=-22;x<=22;x++)scores.push({x,y,e:error(x,y,8)})
 scores.sort((u,v)=>u.e-v.e)
 const top=scores.slice(0,12)
 for(const m of top)m.e=error(m.x,m.y,3)
 top.sort((u,v)=>u.e-v.e)
 const best=top[0],alt=top.find(m=>Math.hypot(m.x-best.x,m.y-best.y)>2)
 if(best.e>53||alt&&alt.e<best.e*1.13+1.5)return null
 return best
}

;(()=>{
const video=$('#film'),scene=$('#scene'),crop=$('#crop'),seek=$('#seekFilm'),note=$('#traceNote')
const trail=$('#trail'),ctx=trail.getContext('2d'),sample=document.createElement('canvas')
sample.width=sample.height=96
const reader=sample.getContext('2d',{willReadFrequently:true})
let url,box,origin,busy=false,abort=false,groups=[],active=-1,points=[],movieTime=null
const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
const ready=()=>video.readyState>=1&&(!!stream||Number.isFinite(video.duration)&&video.duration>0)
let exact=null,pickExact=false,clipStart=0,clipEnd=0
function showExact(){
 $('#exactStart').textContent=pickExact?'Cancel pick':'Start on a specific tile'
 $('#clearExact').hidden=!exact
 $('#exactNote').textContent=exact?'Next trace starts at '+exact.join(', ')+' · '+(+$('#pixelScale').value||'⅔ (720p assumption)')+' px/tile':'Optional · lock the first tile of an OBS or video trace.'
}
function clearExact(){exact=null;pickExact=false;showExact()}
$('#clearExact').onclick=()=>{clearExact();refresh()}
$('#exactStart').onclick=()=>{
 if(busy)return
 const on=!pickExact
 resetCheck();pauseRoute();endEdit();drawingMode(false)
 if(!centerSpot()){hunt.value='Thais';hunt.oninput()}
 if(points.length)camera=null
 picking=placing=pickExact=on
 $('#nearStart').textContent='Set search center'
 if(!on)camera=null
 showExact();refresh()
}
function stampTime(t){
 const ms=Math.round(t*1000)
 return time(ms/1000)+(ms%1000?'.'+String(ms%1000).padStart(3,'0'):'')
}
function parseTime(value,fallback){
 if(!value.trim())return fallback
 if(!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(value.trim()))return NaN
 const fields=value.trim().split(':').map(Number)
 if(fields.slice(1).some(n=>n>=60))return NaN
 return fields.reduce((t,n)=>60*t+n,0)
}
function interval(){
 const a=parseTime($('#clipFrom').value,0),b=parseTime($('#clipTo').value,video.duration)
 return a>=0&&b<=video.duration+.001&&b-a>=.8?[a,Math.min(b,video.duration)]:null
}
const sourceSeek=$('#sourceSeek')
let browsing=false
function syncSource(){
 if(saved||stream||!ready())return
 sourceSeek.max=video.duration
 sourceSeek.value=video.currentTime
 $('#sourceTime').textContent=stampTime(video.currentTime)+' / '+stampTime(video.duration)
 $('#sourcePlay').textContent=video.paused?'Play video':'Pause video'
}
function scrub(t){
 video.pause();browsing=true;video.loop=false
 video.currentTime=Math.min(video.duration,Math.max(0,t))
 syncSource()
}
sourceSeek.oninput=()=>scrub(+sourceSeek.value)
for(const b of $('#sourceSteps').querySelectorAll('button'))b.onclick=()=>scrub(video.currentTime+Number(b.dataset.delta))
$('#sourcePlay').onclick=()=>{
 if(!video.paused)return video.pause()
 browsing=true;video.loop=false
 video.play()
}
for(const [id,field] of [['markFrom','clipFrom'],['markTo','clipTo']]){
 $('#'+id).onclick=()=>{video.pause();syncSource();$('#'+field).value=stampTime(video.currentTime);controls()}
 $('#'+field).oninput=()=>controls()
}
$('#entireVideo').onclick=()=>{
 $('#clipFrom').value=$('#clipTo').value=''
 controls()
}
function videoTime(){return Math.max(0,Math.min(clipEnd||video.duration,video.currentTime)-clipStart)}

let checkId=0,lastCheck=null,checking=false
function resetCheck(){
 checkId++;lastCheck=null;checking=false
 $('#positionNote').textContent='Check the crop and select your current area.'
 $('#checkPosition').disabled=false
}
function showCrop(){
 if(!box||saved||video.readyState<2)return
 const pen=$('#cropSample').getContext('2d')
 pen.imageSmoothingEnabled=false
 pen.drawImage(video,...box,0,0,144,144)
}
$('#checkPosition').onclick=async()=>{
 if(checking||busy||!box||saved)return
 const out=$('#positionNote')
 if(!centerSpot()||picking){out.textContent='Choose a city or click a nearby tile first.';return}
 if(video.readyState<2){out.textContent='Waiting for video. Try again.';return}
 if(!stream)video.pause()
 resetCheck();showCrop()
 const id=checkId
 checking=true;controls()
 out.textContent='Checking the selected area and adjacent floors…'
 try{
  if(!stream)await seekFrame(Math.max(.01,video.currentTime))
  if(id!==checkId)return
  showCrop()
  reader.drawImage(video,...box,0,0,96,96)
  const m=await locate(reader.getImageData(0,0,96,96),centerSpot(),+level.value)
  if(id!==checkId)return
  lastCheck=m
  if(m){
   camera={x:m.x,y:m.y,k:6}
   out.textContent='Estimated '+m.x+', '+m.y+' · Z'+m.z+' · Snapshot only. Start tracing to follow.'
  }else{
   camera=null
   out.textContent='No reliable match. Check the square, nearest city and floor.'
  }
  logEvent(m?'Position check matched':'Position check inconclusive')
  refresh()
 }catch{if(id===checkId)out.textContent='Could not read the preview. Check the video source.'}
 finally{if(id===checkId){checking=false;controls()}}
}
const cropKey='hunt.minimap.v1'
let stream=null,connecting=false,liveRun=null,cropBefore=null
function applyBox(rect){
 resetCheck()
 if(!rect){crop.hidden=true;box=null;return}
 const [x,y,w,h]=rect
 box=[x*video.videoWidth,y*video.videoHeight,w*video.videoWidth,h*video.videoHeight]
 crop.hidden=false
 Object.assign(crop.style,{left:100*x+'%',top:100*y+'%',width:100*w+'%',height:100*h+'%'})
}
function restoreBox(){
 let rect
 try{rect=JSON.parse(localStorage.getItem(cropKey))}catch{}
 if(!Array.isArray(rect)||rect.length!==4||!rect.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||
    rect[0]+rect[2]>1.001||rect[1]+rect[3]>1.001||rect[2]*video.videoWidth<24||rect[3]*video.videoHeight<24)rect=null
 applyBox(rect)
}
$('#clearBox').onclick=()=>{
 if(busy||saved)return
 try{localStorage.removeItem(cropKey)}catch{}
 applyBox(null);controls();note.textContent='Draw a new square around the minimap.'
}
function capturePoint(state,t){
 reader.drawImage(video,...box,0,0,96,96)
 const image=reader.getImageData(0,0,96,96),shift=state.last&&mapShift(state.last,image.data)
 const prev=points.at(-1)
 const p={t,x:shift?prev.x+shift.x:0,y:shift?prev.y+shift.y:0,cut:!shift}
 if(!prev&&exact){
  const scale=+$('#pixelScale').value||2/3
  p.anchor={x:exact[0],y:exact[1],z:exact[2],manual:true,sx:box[2]/96/scale,sy:box[3]/96/scale}
 }
 if(shift&&shift.x===0&&shift.y===0){
  p.since=prev.since??prev.t
  p.pause=t-p.since>=2&&prev.t-p.since<2
 }
 if(state.frames<1200&&(!state.texture||p.cut||Math.hypot(p.x-state.texture.x,p.y-state.texture.y)>20)){
  p.image=image;state.texture=p;state.frames++
 }
 points.push(p);state.last=image.data
 return p
}
const host=window.chrome?.webview
function releaseCamera(){
 if(host)host.postMessage('obs-release')
}
function disconnect(message){
 stopTeam()
 const running=liveRun
 if(running){clearTimeout(running.timer);liveRun=null;busy=false}
 if(stream){
  obsStatus("OBS disconnected.");resetCheck();const old=stream;stream=null
  for(const track of old.getTracks())track.stop()
  video.srcObject=null;video.removeAttribute('src');video.load()
  releaseCamera();crop.hidden=true;$('#emptyFilm').hidden=false
  $('#filmName').textContent='OBS disconnected'
  if(points.length>1){
   saved=true;$('#routes').classList.add('savedLap')
   seek.max=points.at(-1).t;regroup();jump(0)
  }else{box=null;reset()}
 }
 controls()
 if(message)note.textContent=message
}
$('#routeBack').addEventListener('click',()=>{if(stream)disconnect('OBS disconnected.')})
window.addEventListener('pagehide',()=>{if(stream)disconnect()})
const logKey='ff.local.diagnostics'
let events=[]
try{events=JSON.parse(localStorage.getItem(logKey)||'[]').slice(-100)}catch{}
function logEvent(event){
 events.push(new Date().toISOString()+' '+event)
 events=events.slice(-100)
 try{localStorage.setItem(logKey,JSON.stringify(events))}catch{}
 $('#diagnosticText').textContent=events.join('\n')
}
function obsStatus(text){
 $('#obsStatus').textContent=text;logEvent(text)
}
$('#clearEvents').onclick=()=>{
 events=[];$('#diagnosticText').textContent=''
 try{localStorage.removeItem(logKey)}catch{}
}
$('#saveEvents').onclick=()=>download(new Blob([events.join('\n')],{type:'text/plain'}),'FiendFinder-diagnostics.log')
logEvent('Hunting Routes loaded')
let attempt=0,watchdog
function armTimeout(id,delay){
 clearTimeout(watchdog)
 watchdog=setTimeout(()=>{
  if(!connecting||attempt!==id)return
  attempt++;connecting=false
  if(stream)disconnect()
  else releaseCamera()
  obsStatus('Timed out. Check the camera permission prompt or use OBS projector.')
  controls()
 },delay)
}
async function connectOBS(projector=false){
 const id=attempt
 let feed
 try{
  if(!navigator.mediaDevices)throw Error('Camera API unavailable.')
  if(projector){
   obsStatus('Select only the OBS windowed projector in the picker.')
   if(!navigator.mediaDevices.getDisplayMedia)throw Error('Window sharing unavailable in this runtime.')
   feed=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'window'},audio:false,monitorTypeSurfaces:'exclude'})
   const track=feed.getVideoTracks()[0]
   const surface=track.getSettings().displaySurface
   const label=(track.label||'').trim()
   const named=/projector|proyector|projetor/i.test(label)
   const generic=!label||/^(window|ventana|janela)(?:$|[: #_-])/i.test(label)
   logEvent('Picker · '+(['window','monitor','browser'].includes(surface)?surface:'unknown')+' · '+(named?'projector title':generic?'generic label':'other title'))
   if(surface&&surface!=='window')throw Error('Choose a window in the picker. Screens and tabs are not supported.')
   if(!named){
    if(!generic||(!surface&&!label))throw Error('Choose the OBS projector window, not the game or the full screen.')
    if(!confirm('Windows supplied a generic window label. Did you select the OBS projector (Proyector) window? Cancel if you selected anything else.'))throw Error('Projector selection cancelled.')
   }
  }else{
   obsStatus('Looking for OBS Virtual Camera…')
   const inputs=await navigator.mediaDevices.enumerateDevices()
   const obs=inputs.find(d=>d.kind==='videoinput'&&/^OBS Virtual Camera(?:$|\s*\()/i.test(d.label)&&d.deviceId&&d.deviceId!=='default')
   if(!obs)throw Error('OBS Virtual Camera unavailable. Start it in OBS and check camera permissions.')
   if(id!==attempt||$('#routes').hidden)throw Error('Connection cancelled.')
   obsStatus('OBS detected. Opening video…')
   feed=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:obs.deviceId}},audio:false})
  }
  if(id!==attempt||$('#routes').hidden)throw Error('Connection cancelled.')
  stream=feed
  armTimeout(id,12000)
  stream.getVideoTracks()[0].onended=()=>{if(stream===feed)disconnect('OBS feed ended.')}
  drawingMode(false);pauseRoute();saved=false;placing=false;camera=null
  $('#routes').classList.remove('savedLap');reset();box=null;crop.hidden=true
  if(url){URL.revokeObjectURL(url);url=null}
  $('#fileVideo').value='';video.removeAttribute('src');video.srcObject=stream
  $('#filmName').textContent=projector?'LIVE · OBS projector':'LIVE · OBS Virtual Camera'
  $('#routeName').value=(hunt.value||'OBS')+' · '+new Date().toLocaleString()
  await video.play()
  if(id===attempt&&stream===feed)obsStatus('Connected · '+video.videoWidth+' × '+video.videoHeight+' · Check the preview.')
 }catch(e){
  if(feed)for(const t of feed.getTracks())t.stop()
  if(id!==attempt)return
  if(stream)disconnect()
  else releaseCamera()
  const reason=({NotAllowedError:'Access denied or picker cancelled.',NotReadableError:'Windows found OBS but could not open it. Check the OBS Virtual Camera installation or use OBS projector.',NotFoundError:'OBS device not found.'})[e.name]||(e.name==='Error'?e.message:'Unable to open OBS.')
  obsStatus(e.name+' · '+reason);note.textContent=reason
 }finally{if(id===attempt){clearTimeout(watchdog);connecting=false;controls()}}
}
if(host)host.addEventListener('message',e=>{
 if(!connecting){if(e.data==='obs-ready'&&!stream)releaseCamera();return}
 if(e.data==='obs-ready')connectOBS()
 else if(e.data==='obs-denied'){clearTimeout(watchdog);connecting=false;controls();obsStatus('OBS camera permission denied or unavailable.')}
})
function startObs(projector){
 if(stream){disconnect('Disconnected. Save the lap to keep it.');return}
 obsStatus(projector?'OBS projector requested.':'OBS connection requested.')
 if(connecting||busy)return
 if(points.length&&!confirm('Replace the current replay with OBS? Save your lap first if needed.')){obsStatus('Cancelled. Current replay kept.');return}
 connecting=true;controls();armTimeout(++attempt,45000)
 if(projector||!host)connectOBS(projector)
 else{
  obsStatus('Waiting for Windows camera approval…')
  host.postMessage('obs-request')
 }
}
$('#obs').onclick=()=>startObs(false)
$('#projector').onclick=()=>startObs(true)

async function liveSample(run){
 if(run!==liveRun)return
 try{
  if(video.readyState>=2){
   if(video.videoWidth!==run.width||video.videoHeight!==run.height){disconnect('OBS resolution changed. Start a fresh lap.');return}
   const t=points.length?(performance.now()-run.start)/1000:0
   if(!points.length)run.start=performance.now()
   const p=capturePoint(run,t)
   if(p.cut&&!p.anchor&&centerSpot()&&p.image){
    const match=await locate(p.image,centerSpot(),+level.value)
    if(liveRun!==run)return
    p.anchor=match
   }
   sampleTeam(p,run)
   if(p.cut){regroup();controls()}
   else{groups.at(-1).items.push(p);if(points.length%10===0)groups.at(-1).zoneMobs=null;if(!lapEnd&&points.length%3===0)detectLap()}
   refresh();$('#clockFilm').textContent=time(t)
   note.textContent='LIVE · '+time(t)+' · '+points.length+' samples'+(lapEnd?' · Lap detected':'')
   if(points.length>=9000||run.frames>=1200||groups.length>=120){disconnect('Live limit reached. Review and save your trace.');return}
  }
  run.timer=setTimeout(()=>liveSample(run),400)
 }catch(e){disconnect('Live tracking stopped. '+e.message)}
}

const point=e=>{
 const r=scene.getBoundingClientRect()
 return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]
}
const colors={Party:'#6ce7dc',EK:'#ff626c',RP:'#6fa4ff',MS:'#b798ff',ED:'#36dfa8',EM:'#ffc245'}
let role='Party',drawing=false,lapEnd=0,pack=[],lastLegend='',videoFrame=0
const rosterFields={}
function roster(){return Object.fromEntries(Object.entries(rosterFields).map(([r,input])=>[r,input.value.trim()]))}
function loadRoster(data={}){
 for(const [r,input] of Object.entries(rosterFields))input.value=data[r]||''
}
function member(r){return rosterFields[r]?.value.trim()||r}
for(const r of Object.keys(colors).slice(1)){
 const input=document.createElement('input'),label=document.createElement('label')
 input.placeholder=r==='ED'?'Chilote Loco':'Player name';input.maxLength=30
 input.setAttribute('aria-label',r+' player name')
 label.style.color=colors[r];label.append(r,input);$('#roster').append(label)
 rosterFields[r]=input
 input.oninput=()=>{try{localStorage.setItem('team.names',JSON.stringify(roster()))}catch{};paint(viewTime)}
}
try{loadRoster(JSON.parse(localStorage.getItem('team.names')||'{}'))}catch{}
const feeds=new Map(),teamStatus=$('#teamStatus'),mainRole=$('#mainRole')
let pendingFeed=false,aligning=false
for(const r of Object.keys(rosterFields))mainRole.add(new Option(r,r))
function teamControls(){
 const main=mainRole.value
 mainRole.disabled=!!liveRun||!!feeds.size||pendingFeed
 $('#addPOV').disabled=pendingFeed||feeds.size>=4||busy&&!liveRun
 for(const option of $('#teamRole').options)option.disabled=option.value===main||feeds.has(option.value)
 if($('#teamRole').selectedOptions[0]?.disabled)$('#teamRole').value=[...$('#teamRole').options].find(o=>!o.disabled)?.value||''
 $('#stopTeam').disabled=!feeds.size
}
mainRole.onchange=teamControls
function closeFeed(slot){
 slot.closed=true
 for(const track of slot.feed.getTracks())track.stop()
 slot.video.srcObject=null;slot.row.remove()
 feeds.delete(slot.role);teamControls()
}
function stopTeam(){
 for(const slot of [...feeds.values()])closeFeed(slot)
 teamStatus.textContent='Teammate sharing stopped.'
}
$('#stopTeam').onclick=stopTeam
$('#routeBack').addEventListener('click',stopTeam)
window.addEventListener('pagehide',stopTeam)
function setupCrop(slot){
 const {surface,video:v,rect,status}=slot
 let start
 function relative(e){
  const b=surface.getBoundingClientRect()
  return [Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))]
 }
 surface.onpointerdown=e=>{
  if(e.button!==0)return
  start=relative(e);surface.setPointerCapture(e.pointerId)
 }
 surface.onpointermove=e=>{
  if(!start)return
  const [x,y]=relative(e),[a,b]=start
  Object.assign(rect.style,{left:100*Math.min(x,a)+'%',top:100*Math.min(y,b)+'%',width:100*Math.abs(x-a)+'%',height:100*Math.abs(y-b)+'%'})
 }
 surface.onpointercancel=()=>{start=null;slot.box=null;slot.pos=null;rect.style.width='0';status.textContent='Draw a new crop.'}
 surface.onpointerup=e=>{
  if(!start)return
  surface.onpointermove(e)
  const [x,y]=relative(e),[a,b]=start,w=v.videoWidth,h=v.videoHeight
  start=null;slot.pos=null;slot.last=null;slot.retry=0
  slot.box=[Math.min(a,x)*w,Math.min(b,y)*h,Math.abs(a-x)*w,Math.abs(b-y)*h]
  if(Math.min(slot.box[2],slot.box[3])<36){slot.box=null;status.textContent='Select at least 36 × 36 pixels.';return}
  status.textContent='Ready · tracking starts with the main OBS trace.'
 }
 v.onresize=()=>{
  surface.style.aspectRatio=v.videoWidth+'/'+v.videoHeight
  if(slot.box)surface.onpointercancel()
 }
}
$('#addPOV').onclick=async()=>{
 const r=$('#teamRole').value
 if(!r||feeds.has(r)||r===mainRole.value||pendingFeed)return
 pendingFeed=true;teamControls()
 let feed,slot
 try{
  if(!navigator.mediaDevices?.getDisplayMedia)throw Error('Window sharing unavailable.')
  feed=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'window'},audio:false,monitorTypeSurfaces:'exclude'})
  const track=feed.getVideoTracks()[0]
  if(track.getSettings().displaySurface!=='window'||/tibia|fiend.?finder/i.test(track.label)&&!/discord/i.test(track.label))throw Error('Choose only the teammate’s Discord pop-out window.')
  if(!confirm('Confirm this is the Discord pop-out for '+member(r)+' ('+r+') and you have permission to use the shared view.'))throw Error('Selection cancelled.')
  if($('#routes').hidden)throw Error('Selection cancelled.')
  const row=document.createElement('div')
  row.className='teamFeed'
  row.innerHTML='<div class="routeBar"><b></b><button>Disconnect</button></div><div class="teamVideo"><video muted playsinline></video><span></span></div><small>Drag around the minimap only.</small>'
  $('#feeds').append(row)
  slot={row,feed,role:r,video:row.querySelector('video'),status:row.querySelector('small'),surface:row.querySelector('.teamVideo'),rect:row.querySelector('span'),retry:0}
  row.querySelector('b').textContent=member(r)+' · '+r
  row.querySelector('b').style.color=colors[r]
  row.querySelector('button').onclick=()=>closeFeed(slot)
  track.onended=()=>{if(!slot.closed)closeFeed(slot)}
  feeds.set(r,slot);setupCrop(slot);slot.video.srcObject=feed;await slot.video.play()
  teamStatus.textContent='Choose each minimap, then start the main OBS trace.'
 }catch(e){
  if(slot)closeFeed(slot)
  else if(feed)feed.getTracks().forEach(t=>t.stop())
  teamStatus.textContent=e.name==='Error'?e.message:'Sharing cancelled or unavailable.'
 }finally{pendingFeed=false;teamControls()}
}
async function alignFeed(slot,image,source,origin,z,run){
 aligning=true;slot.status.textContent='Matching…'
 try{
  const match=await locate(image,origin,z,source,true)
  if(slot.closed||source!==slot.box||run!==liveRun)return
  slot.pos=match;slot.last=match?image.data:null
  slot.status.textContent=match?'Estimated · Z'+match.z:'Unaligned · check crop or area'
 }catch{slot.status.textContent='Match unavailable.'}
 finally{slot.retry=performance.now()+5000;aligning=false}
}
function sampleTeam(p,run){
 p.leader=mainRole.value
 if(!feeds.size)return
 const first=p.cut?p:selected()
 const origin=first?.anchor?world(p,first):centerSpot()
 for(const slot of feeds.values()){
  if(!slot.box||slot.video.readyState<2||!origin)continue
  reader.drawImage(slot.video,...slot.box,0,0,96,96)
  const frame=reader.getImageData(0,0,96,96)
  if(slot.last&&slot.pos){
   const shift=mapShift(slot.last,frame.data)
   if(shift){
    const m=slot.pos
    m.x+=shift.x*m.sx;m.y+=shift.y*m.sy
    slot.last=frame.data
    ;(p.team??=[]).push({role:slot.role,x:m.x,y:m.y,z:m.z})
    slot.status.textContent='Estimated · Z'+m.z+' · '+time(p.t)
    continue
   }
   slot.pos=null;slot.last=null;slot.status.textContent='Lost alignment · retrying'
  }
  if(!aligning&&performance.now()>slot.retry)alignFeed(slot,frame,slot.box,origin,first?.anchor?.z??+level.value,run)
 }
}
function drawTeam(first,current,next,mix,x,y){
 if(!current.leader)return
 ctx.save();ctx.font='bold 14px system-ui'
 function badge(r,u,v){
  const name=member(r),w=ctx.measureText(name).width+10
  ctx.fillStyle='#08121fe8';ctx.fillRect(u-w/2,v-39,w,20);ctx.fillStyle=colors[r];ctx.fillText(name,u-w/2+5,v-24)
 }
 badge(current.leader,x,y)
 for(const p of current.team||[]){
  if(p.z!==first.anchor?.z)continue
  const b=next.team?.find(a=>a.role===p.role&&a.z===p.z)||p,v=currentView
  const u=360+(p.x+(b.x-p.x)*mix-v.x)*v.k,w=270+(p.y+(b.y-p.y)*mix-v.y)*v.k
  ctx.beginPath();ctx.arc(u,w,10,0,Math.PI*2);ctx.fillStyle=colors[p.role];ctx.fill();ctx.strokeStyle='#111725';ctx.lineWidth=3;ctx.stroke()
  badge(p.role,u,w)
 }
 ctx.restore()
}
teamControls()

let brush='',stroke=null,hits=[]
function selectBrush(tool){
 brush=tool;stroke=null
 for(const b of $('#mapTools').querySelectorAll('button[data-tool]'))b.setAttribute('aria-pressed',b.dataset.tool===tool)
 trail.style.cursor=tool?'crosshair':'grab'
 $('#brushHint').textContent=tool==='Erase'?'Click a label, marker or line to erase it.':tool?'Click to place or drag to draw · '+member(role):'Drag to pan'
}
for(const tool of ['','Pull','Kite','Stairs','Kill','Erase']){
 const b=document.createElement('button')
 b.textContent=tool||'Pan';b.dataset.tool=tool
 b.onclick=()=>{
  if(busy)return
  pauseRoute();endEdit();drawingMode(false)
  if(tool&&!selected()){$('#brushHint').textContent='Draw or open a route first.';return}
  selectBrush(tool)
 }
 $('#mapTools').append(b)
}
const undo=document.createElement('button');undo.textContent='↶ Undo'
undo.onclick=()=>$('#undoEdit').click();$('#mapTools').append(undo)
function relPoint(e){
 const [dx,dy]=cursor(e),[x,y]=xy({x:0,y:0}),[u,v]=xy({x:1,y:1})
 return {x:(360+dx-x)/(u-x),y:(270+dy-y)/(v-y)}
}
function eraseAt(e){
 const [dx,dy]=cursor(e),x=360+dx,y=270+dy
 const hit=hits.slice().reverse().find(h=>Math.abs(x-h.x)<=h.w&&Math.abs(y-h.y)<=h.h)
 if(!hit){$('#brushHint').textContent='Click directly on the label or line.';return}
 checkpoint(true)
 if(hit.tag)delete hit.tag.tag
 else selected().pins=selected().pins.filter(a=>a!==hit.pin)
 paint(viewTime);$('#brushHint').textContent='Removed · Undo to restore'
}
function drawStroke(pin){
 if(!pin.line?.length)return
 ctx.beginPath();ctx.lineJoin='round';ctx.lineCap='round'
 for(const a of pin.line){
  const [x,y]=xy(a)
  ctx.lineTo(x,y);hits.push({x,y,w:10,h:10,pin})
 }
 ctx.strokeStyle='#101522';ctx.lineWidth=7;ctx.stroke()
 ctx.strokeStyle=colors[pin.role];ctx.lineWidth=4;ctx.stroke()
}
function brushPoint(e){
 const p=relPoint(e),a=stroke.line.at(-1),n=Math.ceil(distance(xy(p),xy(a))/6)
 for(let i=1;i<=n;i++)stroke.line.push({x:a.x+(p.x-a.x)*i/n,y:a.y+(p.y-a.y)*i/n})
 paint(viewTime)
}

const sprites=new Map()
for(const [name,color] of Object.entries(colors)){
 const b=document.createElement('button')
 b.textContent=name;b.style.setProperty('--role',color);b.className='role'
 b.setAttribute('aria-pressed',name===role)
 b.onclick=()=>{
  role=name;selectBrush(brush)
  for(const el of $('#roles').querySelectorAll('.role'))el.setAttribute('aria-pressed',el===b)
 }
 $('#roles').append(b)
}
for(const action of ['Pull','Kite','Stairs','Clear']){
 const b=document.createElement('button');b.textContent=action
 b.onclick=()=>{
  if(busy||stream||!points.length)return
  pauseRoute();checkpoint(true)
  let item=points.findLast(p=>p.t<=viewTime+.001)||points[0]
  const i=points.indexOf(item),after=points[i+1]
  if(action!=='Clear'&&after&&!after.cut&&viewTime-item.t>.08&&after.t-viewTime>.08){
   const r=(viewTime-item.t)/(after.t-item.t)
   item={t:viewTime,x:item.x+(after.x-item.x)*r,y:item.y+(after.y-item.y)*r}
   points.splice(i+1,0,item);regroup()
  }
  if(action==='Clear'){const previous=groups[active]?.items.findLast(p=>p.t<=viewTime+.001&&p.tag);if(previous)delete previous.tag;selectBrush('Erase')}
  else item.tag={role,action}
  paint(viewTime)
 }
 $('#roles').append(b)
}
function detectLap(){
 lapEnd=0
 const first=points[0]
 if(first){
  let length=0,away=0,prev
  for(const g of groups){
   const a=g.items[0]
   if(a!==first&&(!a.anchor||!first.anchor))break
   for(const p of g.items){
    const pos=a.anchor?world(p,a):[p.x,p.y]
    const start=first.anchor?[first.anchor.x,first.anchor.y]:[0,0]
    if(p!==a&&prev)length+=distance(prev,pos)
    prev=pos
    if(a.anchor?.z!==first.anchor?.z)continue
    const gap=distance(pos,start)
    away=Math.max(away,gap)
    if(away>=8&&length>=18&&gap<=2.5&&p.t>=3){lapEnd=p.t;break}
   }
   if(lapEnd)break
  }
 }
 $('#lapStatus').textContent=lapEnd?'Lap detected · '+lapEnd.toFixed(1)+'s':points.length?'Open route':''
 $('#repeatLap').disabled=!points.length
}
function restartLap(t){
 if(!$('#repeatLap').checked||t<(lapEnd||+seek.max)-.005)return false
 jump(0);return true
}
function videoTick(){
 if(saved||video.paused||busy)return
 if(browsing)paint(videoTime())
 else if(clipEnd&&video.currentTime>=clipEnd){
  if($('#repeatLap').checked)jump(0)
  else{video.pause();paint(clipEnd-clipStart);return}
 }else if(!restartLap(videoTime()))paint(videoTime())
 videoFrame=requestAnimationFrame(videoTick)
}
$('#stopLap').onclick=()=>{if(!busy&&points.length){pauseRoute();jump(0)}}
function floorJump(dir){
 if(busy||active<0)return
 const z=selected()?.anchor?.z
 for(let i=active+dir;groups[i];i+=dir){
  if(groups[i].items[0].anchor?.z!==z){pauseRoute();jump(groups[i].start);return}
 }
 $('#actionNote').textContent='No other mapped floor in this direction.'
}
$('#floorPrev').onclick=()=>floorJump(-1)
$('#floorNext').onclick=()=>floorJump(1)
function scaleMap(f){
 const v=view()
 if(v&&!busy){camera={...v,k:Math.max(.25,Math.min(24,v.k*f))};refresh()}
}
$('#moreMap').onclick=()=>scaleMap(1.4)
$('#lessMap').onclick=()=>scaleMap(1/1.4)
function drawingMode(on){
 drawing=on;$('#drawLap').textContent=on?'Finish drawing':'Draw route'
 $('#undoPoint').hidden=!on
 trail.style.cursor=on?'crosshair':'grab'
}
$('#drawLap').onclick=()=>{
 if(busy)return
 if(drawing){drawingMode(false);if(points.length)jump(0);return}
 if(!centerSpot()){hint.textContent='Choose a monster, tomb or town before drawing.';hunt.focus();return}
 if(points.length&&!confirm('Start a new route? Save any changes before replacing this lap.'))return
 const startView=!points.length&&camera?camera:null
 pauseRoute();saved=true;placing=false;reset();drawingMode(true)
 const [x,y]=centerSpot()
 camera=startView||{x,y,k:11};box=[0,0,96,96];clock=0;seek.value=0
 $('#routes').classList.add('savedLap')
 $('#fileVideo').value='';$('#filmName').textContent='Hand-drawn lap'
 $('#routeName').value=hunt.value+' · Z'+level.value
 note.textContent='Click waypoints on the map. Return to your starting tile to close the lap. Press Play to preview.'
 paint(0)
}
function appendPoint(e){
 const [dx,dy]=cursor(e),v=dragMap.v
 const x=Math.round(v.x+dx/v.k),y=Math.round(v.y+dy/v.k)
 const last=points.at(-1),start=points[0]?.anchor
 if(!last)points.push({x:0,y:0,t:0,cut:true,anchor:{x,y,z:+level.value,sx:1,sy:1,manual:true}})
 else{
  const d=Math.hypot(x-start.x-last.x,y-start.y-last.y)
  if(d<1)return
  points.push({x:x-start.x,y:y-start.y,t:last.t+d/4})
 }
 redrawLap()
}
function redrawLap(){
 if(!points.length){pack=[];$("#packLegend").replaceChildren();lastLegend=""}
 regroup();controls();seek.max=points.at(-1)?.t||1;jump(points.at(-1)?.t||0)
}
$('#undoPoint').onclick=()=>{if(drawing&&!busy){points.pop();redrawLap()}}
function preparePack(group){
 pack=[]
 const m=group.items[0].anchor
 if(!m||!$('#showPack').checked)return
 if(!group.zoneMobs){
  const zone=new Set(),first=group.items[0]
  let prev
  for(const p of group.items){
   const pos=world(p,first)
   const n=prev?Math.max(1,Math.ceil(distance(prev,pos)/4)):1
   for(let i=1;i<=n;i++){
    const x=prev?prev[0]+(pos[0]-prev[0])*i/n:pos[0],y=prev?prev[1]+(pos[1]-prev[1])*i/n:pos[1]
    zone.add(Math.floor(x/8)+','+Math.floor(y/8))
   }
   prev=pos
  }
  const near=new Set()
  for(const key of zone){
   const [x,y]=key.split(',').map(Number)
   for(let u=x-2;u<=x+2;u++)for(let v=y-2;v<=y+2;v++)near.add(u+','+v)
  }
  group.zoneMobs=[]
  for(const [name,,spots] of species)for(const [x,y,z] of spots){
   if(z===m.z&&near.has(Math.floor(x/8)+','+Math.floor(y/8)))group.zoneMobs.push({name,x,y})
  }
 }
 pack=group.zoneMobs
 for(const mob of pack)if(!sprites.has(mob.name)){
  const image=new Image()
  image.onload=()=>{if(!busy&&!playing&&video.paused)paint(viewTime)}
  image.src=portraits[mob.name]||portraits['?'];sprites.set(mob.name,image)
 }
}
$('#showPack').onchange=()=>{if(!busy)refresh()}
function drawPack(pos,t){
 const counts=new Map(),v=currentView
 let slot=0
 for(const mob of pack){
  const [x,y]=pos,d=Math.hypot(mob.x-x,mob.y-y)
  const a=slot++*2.4,range=1.8+(Math.floor(slot/8)%4)*1.2
  const weight=Math.max(0,Math.min(1,(12-d)/8))
  const bob=Math.sin(t*4+a)
  const u=mob.x+(x+Math.cos(a)*range-mob.x)*weight
  const w=mob.y+(y+Math.sin(a)*range-mob.y)*weight
  const px=360+(u-v.x)*v.k,py=270+(w-v.y)*v.k
  counts.set(mob.name,(counts.get(mob.name)||0)+1)
  if(px<0||px>720||py<38||py>540)continue
  const image=sprites.get(mob.name),size=Math.max(20,Math.min(72,v.k*4.5))
  if(image?.naturalWidth)ctx.drawImage(image,px-size/2,py-size/2+bob*2,size,size)
 }
 const legend=JSON.stringify([...counts])
 if(legend===lastLegend)return
 lastLegend=legend
 const target=$('#packLegend');target.replaceChildren()
 for(const [name,n] of counts){
  const el=document.createElement('span');el.append(portrait(name),name+' ×'+n);target.append(el)
 }
}
function drawMotion(path,current,next,t){
 const a=xy(current),b=xy(next)
 const mix=next===current?0:Math.min(1,Math.max(0,(t-current.t)/(next.t-current.t)))
 const p={x:current.x+(next.x-current.x)*mix,y:current.y+(next.y-current.y)*mix}
 const [x,y]=xy(p),first=path[0]
 const pos=first.anchor?world(p,first):null
 drawPack(pos,t)
 let tag=null
 for(const point of path)if(point.tag){
  if(point.t<=t+.001)tag=point.tag
  const [u,v]=xy(point),text=member(point.tag.role)+' · '+point.tag.action
  ctx.font='bold 16px system-ui';ctx.fillStyle='#07121bec';ctx.fillRect(u-6,v-43,ctx.measureText(text).width+14,23)
  ctx.fillStyle=colors[point.tag.role];ctx.fillText(text,u,v-26);hits.push({x:u+ctx.measureText(text).width/2,y:v-32,w:ctx.measureText(text).width/2+8,h:14,tag:point})
 }
 $('#actionNote').textContent=tag?tag.role+' · '+tag.action:''
 $('#lapFloor').textContent=pos?'Z'+first.anchor.z:'Video'
 ctx.save();ctx.translate(x,y)
 const color=colors[tag?.role||current.leader||'Party']
 ctx.beginPath();ctx.arc(0,0,19+Math.sin(t*5)*3,0,Math.PI*2);ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke()
 ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.fillStyle='#07202c';ctx.fill()
 ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]))
 ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(-8,9);ctx.lineTo(-4,0);ctx.lineTo(-8,-9);ctx.closePath();ctx.fillStyle=color;ctx.fill();ctx.restore()
 drawTeam(first,current,next,mix,x,y)
 return p
}

const shelf=$('#library'),hunt=$('#huntInput'),area=$('#huntArea'),level=$('#huntZ'),hint=$('#mapHint')
let saved=false,playing=false,clock=0,stamp=0,camera=null,placing=false,dragMap=null,viewTime=0
const mode=$('#editMode'),kind=$('#iconKind'),help=$('#editHelp')
let historyEdits=[],moving=null
for(const r of Object.keys(colors))$('#iconRole').add(new Option(r,r))
function endEdit(){
 selectBrush('')
 mode.value=kind.value='';moving=null
 help.textContent='Choose a section, then an edit tool. Drag to pan. Save route to keep edits.'
}
function checkpoint(annotation=false){
 historyEdits.push({annotation,points:points.map(p=>({...p})),time:viewTime})
 if(historyEdits.length>20)historyEdits.shift()
}
function changeTimeline(time){
 saved=true
 $('#routes').classList.add('savedLap')
 seek.max=points.at(-1)?.t||1
 regroup();controls();jump(Math.min(+seek.max,Math.max(0,time)))
}
function editTool(isIcon){
 cityPreview=false;closeReview()
 selectBrush('')
 if(isIcon)mode.value=''
 else kind.value=''
 moving=null
 if(!mode.value&&!kind.value){endEdit();refresh();return}
 if(!selected()?.anchor||busy||stream||placing){
  endEdit();help.textContent='First draw a route or align this section with Set start.';return
 }
 pauseRoute();drawingMode(false)
 help.textContent=kind.value?'Click the map to place the icon. Choose Remove to erase the closest icon.':({
  extend:'Click to draw from the end of this section. Later sections shift in time.',
  insert:'Click the missing turn. It will be inserted on the nearest route segment.',
  move:'Click a waypoint, then click its new tile.',
  remove:'Click the waypoint to remove. The first tile anchors the section.',
  floor:'Choose a different Floor above and click the landing tile to start a new section.'
 })[mode.value]
 refresh()
}
mode.onchange=()=>editTool(false)
kind.onchange=()=>editTool(true)
$('#doneEdit').onclick=()=>{endEdit();refresh()}
$('#undoEdit').onclick=()=>{
 if(busy||stream||!historyEdits.length)return
 pauseRoute();endEdit();drawingMode(false)
 const before=historyEdits.pop();points=before.points;if(before.annotation){regroup();jump(before.time)}else changeTimeline(before.time)
}
$('#deleteSection').onclick=()=>{
 if(busy||stream||active<0)return
 if(groups.length<2){help.textContent='Keep at least one section. Use Draw route to start over.';return}
 if(!confirm('Remove this section from the working route?'))return
 pauseRoute();checkpoint();endEdit();drawingMode(false)
 const g=groups[active],index=points.indexOf(g.items[0])
 points.splice(index,g.items.length)
 if(points[index])points[index].manual=false
 const offset=(points[index]?.t??g.start)-g.start
 for(let i=index;i<points.length;i++)points[i].t-=offset
 camera=null;changeTimeline(g.start)
}
function editTile(e){
 const first=selected()
 if(!first?.anchor||busy||placing||cityPreview)return
 const a=first.anchor,path=groups[active].items,v=dragMap.v,[dx,dy]=cursor(e)
 const x=Math.round(v.x+dx/v.k),y=Math.round(v.y+dy/v.k)
 const pos={x:first.x+(x-a.x)/a.sx,y:first.y+(y-a.y)/a.sy}
 const gap=p=>Math.hypot((p.x-pos.x)*a.sx,(p.y-pos.y)*a.sy)
 const nearest=path.reduce((u,w)=>gap(u)<gap(w)?u:w)
 const last=path.at(-1),end=points.indexOf(last)
 if(kind.value){
  const pins=first.pins||[]
  if(kind.value==='Remove'){
   const pick=pins.reduce((best,p)=>!best||gap(p)<gap(best)?p:best,null)
   if(!pick||gap(pick)*v.k>30)return
   checkpoint();first.pins=pins.filter(p=>p!==pick)
  }else{
   checkpoint();first.pins=[...pins,{...pos,role:$('#iconRole').value,icon:kind.value}]
  }
  paint(viewTime);return
 }
 if(mode.value==='extend'||mode.value==='floor'){
  const floorChange=mode.value==='floor'
  if(floorChange&&+level.value===a.z){help.textContent='Select another floor first.';return}
  if(!floorChange&&gap(last)<.1)return
  checkpoint()
  const dt=floorChange?.5:Math.max(.2,gap(last)/4)
  for(let j=end+1;j<points.length;j++)points[j].t+=dt
  const next=floorChange?{x:0,y:0,cut:true,anchor:{x,y,z:+level.value,sx:1,sy:1,manual:true}}:pos
  next.t=last.t+dt;points.splice(end+1,0,next)
  if(floorChange){mode.value='extend';help.textContent='Click to extend the new floor.'}
  changeTimeline(next.t);return
 }
 if(mode.value==='insert'){
  let best=Infinity,at=0
  for(let j=1;j<path.length;j++){
   const u=path[j-1],w=path[j]
   const d=gap(u)+gap(w)-Math.hypot((w.x-u.x)*a.sx,(w.y-u.y)*a.sy)
   if(d<best&&w.t-u.t>.02){best=d;at=j}
  }
  if(!at){help.textContent='Use Extend section to add another waypoint.';return}
  const u=path[at-1],w=path[at]
  checkpoint();pos.t=(u.t+w.t)/2
  points.splice(points.indexOf(w),0,pos);changeTimeline(pos.t);return
 }
 if(!moving&&gap(nearest)*v.k>26){help.textContent='Click closer to a waypoint.';return}
 if(mode.value==='move'&&moving){
  if(!path.includes(moving)){moving=null;return}
  checkpoint()
  if(moving===first){
   for(const p of path.slice(1)){p.x-=pos.x-first.x;p.y-=pos.y-first.y}
   first.pins=first.pins?.map(p=>({...p,x:p.x-pos.x+first.x,y:p.y-pos.y+first.y}))
   first.anchor={...a,x,y}
  }else Object.assign(moving,pos)
  const t=moving.t;moving=null;changeTimeline(t);help.textContent='Waypoint moved. Select another or click Done.';return
 }
 if(mode.value==='move'){moving=nearest;help.textContent='Now click its new tile.';paint(viewTime)}
 if(mode.value==='remove'){
  if(nearest===first){help.textContent='Move the first waypoint instead. It anchors the section.';return}
  checkpoint();points.splice(points.indexOf(nearest),1);changeTimeline(Math.min(nearest.t,groups[active].items.at(-2)?.t??first.t))
 }
}
function drawPins(path){
 if(['insert','move','remove'].includes(mode.value))for(const p of path){
  ctx.beginPath();ctx.arc(...xy(p),moving===p?9:4,0,Math.PI*2);ctx.fillStyle=moving===p?'#ffe082':'white';ctx.fill();ctx.strokeStyle='#122030';ctx.lineWidth=2;ctx.stroke()
 }
 ctx.save();ctx.font='bold 15px system-ui'
 const offsets=new Map()
 for(const p of [...(path[0].pins||[]),...(stroke?[stroke]:[])]){
  drawStroke(p)
  const [x,y]=xy(p),key=x+','+y,n=offsets.get(key)||0
  offsets.set(key,n+1)
  const title=p.icon+' · '+member(p.role),color=colors[p.role],w=ctx.measureText(title).width+14
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill()
  const left=Math.max(2,Math.min(718-w,x-w/2)),top=y<80?y+16+n*26:y-44-n*26
  ctx.fillStyle='#08131df5';ctx.fillRect(left,top,w,24)
  ctx.fillStyle=color;ctx.fillText(title,left+7,top+17);hits.push({x:left+w/2,y:top+12,w:w/2,h:13,pin:p},{x,y,w:9,h:9,pin:p})
 }
 ctx.restore()
}

const maps=new Map()
function mapImage(z){
 if(!maps.has(z)){
  const image=new Image()
  image.src=typeof mapFiles==='undefined'?'maps/'+z+'.png':mapFiles[z]
  image.onload=refresh
  maps.set(z,image)
  if(maps.size>4)maps.delete(maps.keys().next().value)
 }
 return maps.get(z)
}
const places=new Map([['Issavi West · Goanna',[[33871,31604,6],[33799,31716,7]]],...Object.entries(towns).map(([name,p])=>[name,[[...p,7]]]),...tombs.map(([name,entry,flame])=>[name+' Tomb',[entry,flame]]),...species.map(([name,d,spots])=>[name,spots])])
for(const name of [...places.keys()].sort())$('#huntList').append(new Option(name,name))
for(let f=0;f<16;f++)level.add(new Option('Z'+f,f))
level.value=7
const cityMenu=$('#routeCity'),ideas=$('#ideas')
for(const name of Object.keys(towns).sort())cityMenu.add(new Option(name,name))
for(const name of ['Issavi West · Goanna','Cobra Assassin','Cobra Scout','Asura Dawnfire','Dawnfire Asura','Midnight Asura','Werehyaena','Werelion','Burster Spectre','Gazer Spectre','Ripper Spectre','Lava Lurker','Ravenous Lava Lurker','Frost Flower Asura','Grim Reaper','Medusa','Silencer','Frazzlemaw','Guzzlemaw','Draken Warmaster','Draken Spellweaver','Quara Predator','Summer Court','Crazed Summer Vanguard','Crazed Winter Vanguard','Falcon Knight','Sphinx','Crypt Warden','Lost Soul','Rotworm','Cyclops','Dragon Lord','Demon','Bonebeast','Ancient Scarab',...tombs.map(t=>t[0]+' Tomb')]){
 if(places.has(name))ideas.add(new Option(name,name))
}
for(const menu of [cityMenu,ideas])menu.onchange=()=>{
 if(!menu.value)return
 hunt.value=menu.value;hunt.oninput();menu.value=''
 if(menu===cityMenu){
  level.value=7;$('#lapFloor').textContent='Z7'
  pauseRoute();cityPreview=!!points.length;camera=null;controls();refresh()
  hint.textContent='City center · Z7. Select a section or press Play to return to your route.'
  return
 }
 if(points.length)hint.textContent='Area chosen. Use Place manually to realign or Draw route to start a new lap.'
}
let picking=false
function customArea(value){
 if(!value||!value.startsWith('pin:'))return
 const coords=value.slice(4)
 if(![...area.options].some(o=>o.value===value))area.add(new Option('Near '+coords,value))
 area.value=value
}
$('#goanna').onclick=()=>{
 hunt.value='Issavi West · Goanna';hunt.oninput()
 $('#pixelScale').value=0
 if(!saved&&ready()&&video.videoWidth===1280&&video.videoHeight===720&&!points.length)$('#obsLayout').click()
}
$('#nearStart').onclick=()=>{
 pickExact=false;showExact()
 resetCheck()
 if(busy)return
 pauseRoute();endEdit();drawingMode(false)
 if(!centerSpot()){hunt.value='Thais';hunt.oninput()}
 picking=!picking;placing=picking;camera=null
 $('#nearStart').textContent=picking?'Cancel pick':'Set search center'
 refresh()
}
function centerSpot(){return area.value?area.value.replace(/^pin:/,'').split(',').map(Number):null}
function chooseSpot(){
 cityPreview=false
 clearExact()
 resetCheck()
 picking=false;$('#nearStart').textContent='Set search center'
 if(placing){placing=false;refresh()}
 const pos=centerSpot()
 if(pos)level.value=pos[2]
 camera=null;placing=false
 hint.textContent=pos?'Search within 280 tiles of '+pos.join(', ')+'. Confirm the floor before tracing.':'Select a listed hunt for world-map matching.'
 if(!points.length){controls();paint(0)}
}
hunt.oninput=()=>{
 area.replaceChildren(new Option('No area',''))
 const spots=places.get(hunt.value)
 if(spots){
  const clusters=[]
  for(const p of spots){
   const nearby=clusters.find(c=>c.p[2]===p[2]&&distance(c.p,p)<65)
   if(nearby)nearby.count++
   else clusters.push({p,count:1})
  }
  for(const {p,count} of clusters.sort((a,b)=>b.count-a.count)){
   area.add(new Option(nearestCity(...p.slice(0,2))+' · Z'+p[2]+' · '+p[0]+', '+p[1]+' ('+count+')',p.join(',')))
  }
  if(clusters.length)area.selectedIndex=1
  $('#spotNote').textContent=clusters.length===1?'One area':clusters.length+' areas · ordered by spawn count'
 }
 chooseSpot()
}
area.onchange=chooseSpot
$('#pixelScale').onchange=()=>{showExact();resetCheck();controls();refresh()}
level.onchange=()=>{if(exact&&!pickExact)clearExact();resetCheck();controls();if(!points.length||cityPreview)paint(0);else if(mode.value==='floor'||placing)refresh()}
function fitView(x,y,z,k){
 const im=mapImage(z)
 pen.fillStyle='#09111c';pen.fillRect(0,0,720,540)
 pen.imageSmoothingEnabled=false
 if(im.naturalWidth)pen.drawImage(im,360-(x-X+.5)*k,270-(y-Y+.5)*k,W*k,H*k)
 ctx.drawImage(layer,0,0,720,540)
}
function preview(){
 const p=centerSpot()
 if(!p)return false
 const v=camera||{x:p[0],y:p[1],k:2}
 fitView(v.x,v.y,lastCheck?.z??+level.value,v.k)
 const dot=exact&&!picking?{x:exact[0],y:exact[1]}:lastCheck
 if(dot){
  const x=360+(dot.x-v.x)*v.k,y=270+(dot.y-v.y)*v.k
  ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fillStyle='#6effe3';ctx.fill();ctx.strokeStyle='#071521';ctx.lineWidth=4;ctx.stroke()
 }
 $('#lapFloor').textContent='Z'+(lastCheck?.z??level.value)
 $('#routeStats').textContent=lastCheck?'Snapshot · Z'+lastCheck.z:'Area preview · Z'+level.value
 return true
}
// Compare terrain at two resolutions. OBS downscaling blends several tiles into one pixel.
async function locate(frame,origin,z,source=box,auto=false,strictFloor=false){
 if(!origin||!frame)return null
 const src=frame.data,ranked=[]
 const scales=!auto&&+$('#pixelScale').value?[+$('#pixelScale').value]:[2/3,4/3,1,2,4,8,.5]
 const mid=424,size=848
 const cv=document.createElement('canvas');cv.width=cv.height=size
 const g=cv.getContext('2d',{willReadFrequently:true})
 const small=document.createElement('canvas');small.width=small.height=size/2
 const blur=small.getContext('2d',{willReadFrequently:true})
 const floors=strictFloor?[z]:[z,z+1,z-1].filter(n=>n>=0&&n<16)
 const samples=[]
 for(let y=7;y<90;y+=4)for(let x=7;x<90;x+=4){
  if(Math.abs(x-48)<7&&Math.abs(y-48)<7)continue
  const i=(y*96+x)*4
  samples.push([x,y,src[i],src[i+1],src[i+2]])
 }
 const visible=samples.filter(a=>a[2]+a[3]+a[4]>80)
 if(visible.length<15)return null
 for(const floor of floors){
  const im=mapImage(floor);await im.decode()
  g.fillStyle='black';g.fillRect(0,0,size,size)
  g.drawImage(im,X-Math.round(origin[0])+mid,Y-Math.round(origin[1])+mid)
  const raw=g.getImageData(0,0,size,size).data
  blur.drawImage(cv,0,0,size/2,size/2);g.drawImage(small,0,0,size,size)
  const smooth=g.getImageData(0,0,size,size).data
  for(const scale of scales){
   const sx=source[2]/96/scale,sy=source[3]/96/scale
   if(Math.max(sx,sy)>3||Math.min(sx,sy)<.12)continue
   const pixels=sx>=.85?smooth:raw
   function pattern(list){
    return list.map(([x,y,r,g,b])=>[4*(Math.floor((y-47.5)*sy)*size+Math.floor((x-47.5)*sx)),r,g,b])
   }
   const dense=pattern(samples),quick=pattern([...samples.filter((_,i)=>i%31===4),...visible.filter((_,i)=>i%Math.ceil(visible.length/14)===0)])
   function score(x,y,items,limit=180){
    const base=(size*y+x)*4,cap=limit*items.length
    let sum=0
    for(let i=0;i<items.length;i++){
     const a=items[i],j=base+a[0]
     sum+=Math.min(180,Math.abs(pixels[j]-a[1])+Math.abs(pixels[j+1]-a[2])+Math.abs(pixels[j+2]-a[3]))
     if(sum>=cap)return 180
    }
    return sum/items.length
   }
   const top=[]
   let limit=90
   for(let y=mid-280;y<=mid+280;y+=3)for(let x=mid-280;x<=mid+280;x+=3){
    const e=score(x,y,quick,limit)
    if(e>=limit)continue
    top.push({x,y,e})
    if(top.length>=96){top.sort((a,b)=>a.e-b.e);top.length=48;limit=top[47].e}
   }
   for(const a of top.sort((u,v)=>u.e-v.e).slice(0,48)){
    let e=76,u,v
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
     const cost=score(a.x+i,a.y+j,dense,e)
     if(cost<e){e=cost;u=a.x+i;v=a.y+j}
    }
    if(u!==undefined)ranked.push({x:u+Math.round(origin[0])-mid,y:v+Math.round(origin[1])-mid,z:floor,sx,sy,e,scale})
   }
  }
  await new Promise(r=>setTimeout(r,0))
 }
 ranked.sort((a,b)=>a.e-b.e)
 const best=ranked[0]
 if(!best||best.e>68)return null
 const other=ranked.find(p=>p.z!==best.z||Math.hypot(best.x-p.x,best.y-p.y)>6)
 if(other&&other.e<best.e*1.06+2)return null
 return best
}

// Recover an unaligned saved section without requiring a nearby town.
// Use several snapshots so empty underground areas cannot win on black pixels alone.
async function searchFloor(group,z,valid=null){
 const first=group.items[0],images=group.items.filter(p=>p.image)
 if(!images.length)return null
 const frames=[...new Set([images[0],images[1],images[Math.floor(images.length/2)],images.at(-1)].filter(Boolean))]
 const im=mapImage(z);await im.decode()
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H
 const g=canvas.getContext('2d',{willReadFrequently:true})
 g.drawImage(im,0,0)
 const raw=g.getImageData(0,0,W,H).data
 const half=document.createElement('canvas');half.width=W/2;half.height=H/2
 half.getContext('2d').drawImage(im,0,0,W/2,H/2)
 g.drawImage(half,0,0,W,H)
 const blurred=g.getImageData(0,0,W,H).data
 const fixed=+$('#pixelScale').value
 const scales=fixed?[fixed]:[2/3,1,4/3,2,.5,4,8,1.5,.75,3]
 const results=[]
 for(const [index,scale] of scales.entries()){
  if(valid ? !valid() : abort)return null
  if(!valid)$('#traceProgress').value=index/scales.length
  const sx=box[2]/96/scale,sy=box[3]/96/scale
  if(Math.min(sx,sy)<.12||Math.max(sx,sy)>3)continue
  const pixels=sx>=.85?blurred:raw
  const pattern=[],bright=[]
  // Ignore borders, static controls and the crosshair in oversized OBS selections.
  const rx=Math.min(38,Math.max(19,Math.floor(2950/box[2])))
  const ry=Math.min(38,Math.max(19,Math.floor(2950/box[3])))
  for(const p of frames){
   const data=p.image.data
   for(let y=48-ry;y<48+ry;y+=3)for(let x=48-rx;x<48+rx;x+=3){
    if(Math.abs(x-48)<6&&Math.abs(y-48)<6)continue
    const i=4*(y*96+x),dx=Math.floor((x-47.5+p.x-first.x)*sx),dy=Math.floor((y-47.5+p.y-first.y)*sy)
    const a=[4*(dy*W+dx),data[i],data[i+1],data[i+2],dx,dy]
    pattern.push(a)
    if(a[1]+a[2]+a[3]>105)bright.push(a)
   }
  }
  if(bright.length<24||bright.length===pattern.length&&bright.every(a=>Math.abs(a[1]-bright[0][1])+Math.abs(a[2]-bright[0][2])+Math.abs(a[3]-bright[0][3])<45))continue
  function pick(a,n){return Array.from({length:n},(_,i)=>a[Math.floor((i+.5)*a.length/n)])}
  const sparse=[...pick(bright,14),...pick(pattern,12)]
  const dense=[...pick(bright,140),...pick(pattern,210)]
  function score(x,y,list,cut){
   const start=4*(y*W+x),limit=cut*list.length
   let sum=0
   for(let j=0;j<list.length;j++){
    const a=list[j],i=start+a[0]
    if(x+a[4]<0||x+a[4]>=W||y+a[5]<0||y+a[5]>=H)sum+=180
    else sum+=Math.min(180,Math.abs(pixels[i]-a[1])+Math.abs(pixels[i+1]-a[2])+Math.abs(pixels[i+2]-a[3]))
    if(sum>=limit)return 180
   }
   return sum/list.length
  }
  const best=[]
  let limit=94
  for(let y=0;y<H;y+=3){
   if(y%480===0){await new Promise(r=>setTimeout(r,0));if(valid?!valid():abort)return null}
   for(let x=0;x<W;x+=3){
    const e=score(x,y,sparse,limit)
    if(e>=limit)continue
    best.push({x,y,e})
    if(best.length>=180){best.sort((a,b)=>a.e-b.e);best.length=90;limit=best[89].e}
   }
  }
  for(const candidate of best.sort((a,b)=>a.e-b.e).slice(0,90)){
   let e=70,pos
   for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
    const x=candidate.x+dx,y=candidate.y+dy
    if(x<0||x>=W||y<0||y>=H)continue
    const v=score(x,y,dense,e)
    if(v<e){e=v;pos={x:X+x,y:Y+y,z,sx,sy,e,scale}}
   }
   if(pos)results.push(pos)
  }
 }
 results.sort((a,b)=>a.e-b.e)
 const best=results[0]
 if(!best||best.e>62)return null
 const second=results.find(p=>Math.hypot(best.x-p.x,best.y-p.y)>6)
 if(second&&second.e<best.e*1.12+3)return null
 return best
}
let floorSearching=false
$('#wholeFloor').onclick=async()=>{
 if(busy||stream||!groups.length)return
 pauseRoute();endEdit();drawingMode(false);placing=picking=false
 const floor=+level.value,missing=groups.filter(group=>!group.items[0].anchor)
 const report=$('#floorResult')
 if(!missing.length){report.textContent='All sections are placed.';return}
 busy=true;floorSearching=true;abort=false;controls();checkpoint()
 let count=0
 try{
  for(const [i,group] of missing.entries()){
   report.textContent='Searching Z'+floor+' · '+(i+1)+' / '+missing.length
   const match=await searchFloor(group,floor)
   if(abort)break
   if(match){group.items[0].anchor=match;count++}
  }
  report.textContent=(abort?'Stopped · ':'')+count+' / '+missing.length+' placed on Z'+floor+'. '+(count?'Review and save the route.':'Use Place manually to place the first tile manually.')
  logEvent('Whole-floor search · '+count+' of '+missing.length+' sections matched')
 }catch{report.textContent='Could not load the selected map.'}
 finally{
  busy=false;floorSearching=false;abort=false;camera=null;regroup();controls();refresh()
 }
}

async function matchGroup(group){
 const first=group.items[0],frames=group.items.filter(p=>p.image)
 for(const p of new Set([frames[0],frames[1],frames[Math.floor(frames.length/2)]])){
  if(!p||abort)break
  const match=await locate(p.image,centerSpot(),+level.value)
  if(match){
   match.x-=(p.x-first.x)*match.sx
   match.y-=(p.y-first.y)*match.sy
   return match
  }
 }
 return null
}
async function matchMissing(){
 if(!centerSpot())return
 const missing=groups.filter(g=>!g.items[0].anchor&&g.items.some(p=>p.image))
 $('#stopTrace').textContent='Stop matching'
 for(const [i,group] of missing.entries()){
  if(abort)break
  $('#traceProgress').value=i/missing.length
  note.textContent='Matching '+(i+1)+' / '+missing.length+' near '+hunt.value
  group.items[0].anchor=await matchGroup(group)
 }
 regroup()
}
function summaryText(){
 logEvent('Matched '+groups.filter(g=>g.items[0].anchor).length+' of '+groups.length+' sections')
 return groups.filter(g=>g.items[0].anchor).length+' / '+groups.length+' sections mapped. Review estimated positions.'
}
$('#matchMissing').onclick=async()=>{
 if(busy||!groups.length)return
 if(!centerSpot()){hint.textContent='Choose the nearest hunt or city first.';return}
 pauseRoute();endEdit();placing=false;busy=true;abort=false;controls()
 try{await matchMissing();note.textContent=summaryText()}
 catch(e){note.textContent=e.message}
 finally{busy=false;controls();refresh()}
}
$('#obsLayout').onclick=()=>{
 if(busy||saved||!ready())return
 const rect=[1168/1280,22/720,72/1280,72/720]
 applyBox(rect)
 try{localStorage.setItem(cropKey,JSON.stringify(rect))}catch{}
 note.textContent='Top-right minimap preset. Check the box before tracing.'
 controls()
}

function world(p,first){
 const m=first.anchor
 return [m.x+(p.x-first.x)*m.sx,m.y+(p.y-first.y)*m.sy]
}
let currentView
function worldLayer(group){
 const first=group.items[0],m=first.anchor
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const p of group.items){
  const [x,y]=world(p,first)
  l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
 }
 for(const p of group.items)for(const mate of p.team||[])if(mate.z===m.z){
  l=Math.min(l,mate.x);r=Math.max(r,mate.x);t=Math.min(t,mate.y);b=Math.max(b,mate.y)
 }
 const v=currentView=camera||{x:(l+r)/2,y:(t+b)/2,k:Math.min(10,640/(r-l+48),460/(b-t+48))}
 fitView(v.x,v.y,m.z,v.k)
 xy=p=>{const [x,y]=world(p,first);return [360+(x-v.x)*v.k,270+(y-v.y)*v.k]}
}
function refresh(){groups[active]?.button.classList.remove("active");active=-1;paint(viewTime)}
function selected(){return groups[active]?.items[0]}
$('#mapFit').onclick=()=>{cityPreview=false;camera=null;refresh()}
const expand=$('#expandRoute'),floorPicker=level.parentElement
const homeRow=expand.parentElement,levelRow=floorPicker.parentElement
$('#expandRoute').onclick=e=>{
 const wide=$('#routes').classList.toggle('wide')
 if(wide)$('#editPane').prepend(expand,floorPicker)
 else{homeRow.append(expand);levelRow.insertBefore(floorPicker,levelRow.lastElementChild)}
 e.target.textContent=wide?'Exit large map':'Large map'
 window.scrollTo(0,0)
}
let review=null,cityPreview=false
const retryFloor=$('#retryFloor')
for(let z=0;z<=15;z++)retryFloor.add(new Option('Z'+z,z))
function closeReview(){
 review=null;$('#review').hidden=true;$('#useMatch').hidden=true
}
function previewMatch(canvas,img){
 const pen=canvas.getContext('2d')
 pen.fillStyle='#09111c';pen.fillRect(0,0,96,96)
 if(img)pen.putImageData(img,0,0)
}
function reviewFrames(group){
 const frames=group.items.filter(p=>p.image)
 const list=[frames[0],frames.at(-1),frames[Math.floor(frames.length/2)],...frames]
 if(liveRun?.last&&group===groups.at(-1)&&group.items.at(-1)===points.at(-1)){
  list.unshift({...group.items.at(-1),image:new ImageData(liveRun.last,96,96)})
 }
 return [...new Set(list.filter(Boolean))]
}
function reviewSection(group){
 if(!group||busy&&!liveRun)return
 if(!liveRun){
  pauseRoute();endEdit();drawingMode(false);cityPreview=placing=picking=pickExact=false;camera=null
  jump(group.start);refresh()
 }
 const first=group.items[0]
 retryFloor.value=first.anchor?.z??level.value
 review={first,frames:reviewFrames(group),index:0}
 $('#review').hidden=false
 $('#reviewTitle').textContent='Section '+(groups.indexOf(group)+1)+' · '+time(group.start)
 $('#review').scrollIntoView({block:'nearest'})
 checkSection()
}
async function checkSection(){
 const session=review
 if(!session)return
 const group=groups.find(g=>g.items[0]===session.first)
 if(!group)return closeReview()
 if(liveRun&&group===groups.at(-1))session.frames=reviewFrames(group)
 const id=session.request=(session.request||0)+1
 const valid=()=>session===review&&session.request===id
 const status=$('#verdict'),first=session.first,z=+retryFloor.value
 session.match=null;$('#useMatch').hidden=true;$('#retry').disabled=false
 previewMatch($('#candidate'))
 const frames=session.frames
 if(!frames.length){
  previewMatch($('#observed'));status.textContent='No snapshot for this section. Use Place manually to set the first tile.'
  $('#retry').disabled=true;return
 }
 $('#retry').disabled=true
 try{
  const origin=centerSpot()||[first.anchor?.x||towns.Thais[0],first.anchor?.y||towns.Thais[1]]
  const attempts=Math.min(3,frames.length)
  for(let i=0;i<=attempts;i++){
   const wide=i===attempts
   const p=wide?frames[0]:frames[session.index++%frames.length]
   previewMatch($('#observed'),p.image)
   status.textContent='Checking '+time(p.t)+' on Z'+z+' near '+origin.slice(0,2).join(', ')+'…'
   if(wide)status.textContent='Checking the full Z'+z+' map using multiple snapshots…'
   const m=wide?await searchFloor(group.items.some(a=>a.image)?group:{items:[first,p]},z,valid):await locate(p.image,origin,z,box,false,true)
   if(!valid())return
   if(!m)continue
   const im=mapImage(m.z);await im.decode()
   if(!valid())return
   const pen=$('#candidate').getContext('2d')
   const dx=(p.x-first.x)*m.sx,dy=(p.y-first.y)*m.sy
   session.match=wide?m:{...m,x:m.x-dx,y:m.y-dy}
   pen.drawImage(im,session.match.x+dx-X-48*m.sx,session.match.y+dy-Y-48*m.sy,96*m.sx,96*m.sy,0,0,96,96)
   status.textContent='Frame '+time(p.t)+' · Estimated start '+Math.round(session.match.x)+', '+Math.round(session.match.y)+' · Z'+m.z+'. Compare the terrain before applying.'
   $('#useMatch').hidden=false
   return
  }
  status.textContent='No clear match. Try another floor, change the nearby area or use Place manually.'
 }catch{if(valid())status.textContent='Could not read the snapshot or map. Try again.'}
 finally{if(valid())$('#retry').disabled=false}
}
$('#retry').onclick=checkSection
retryFloor.onchange=()=>{if(review){review.index=0;checkSection()}}
$('#dismiss').onclick=closeReview
$('#useMatch').onclick=()=>{
 if(!review?.match||busy&&!liveRun)return
 const group=groups.find(g=>g.items[0]===review.first)
 if(!group)return closeReview()
 if(!liveRun)checkpoint(true)
 review.first.anchor=review.match
 const number=groups.indexOf(group)+1
 closeReview();camera=null;regroup();refresh()
 $('#missingCount').textContent='Applied to section '+number+' only. Save route to keep it.'
}

$('#rematch').onclick=()=>reviewSection(groups[active])
$('#placeRoute').onclick=()=>{
 cityPreview=false;closeReview()
 picking=false;$('#nearStart').textContent='Set search center'
 endEdit()
 if(placing){placing=false;camera=null;refresh();return}
 if(!selected()||!centerSpot()||busy||drawing)return
 if(!+$('#pixelScale').value){$('#pixelScale').value=String(2/3);$('#floorResult').textContent='Using ⅔ px/tile for 720p OBS. Adjust Zoom if needed.'}
 pauseRoute();placing=!placing;camera=null
 hint.textContent=placing?'Click the first tile of this section. Scroll to zoom and drag to pan.':'Placement cancelled.'
 refresh()
}
trail.style.touchAction='none'
function view(){
 const p=centerSpot()
 return camera||((placing||cityPreview||!points.length)&&p?{x:p[0],y:p[1],k:2}:selected()?.anchor?currentView:null)
}
function cursor(e){const r=trail.getBoundingClientRect();return [(e.clientX-r.left)*720/r.width-360,(e.clientY-r.top)*540/r.height-270]}
trail.onwheel=e=>{
 const v=view();if(!v||busy)return
 e.preventDefault()
 const [dx,dy]=cursor(e),k=Math.max(.25,Math.min(24,v.k*(e.deltaY<0?1.35:1/1.35)))
 camera={x:v.x+dx*(1/v.k-1/k),y:v.y+dy*(1/v.k-1/k),k};refresh()
}
trail.onpointerdown=e=>{
 if(brush&&selected()&&!busy){
  if(brush==='Erase'){eraseAt(e);return}
  trail.setPointerCapture(e.pointerId)
  const p=relPoint(e);stroke={...p,role,icon:brush,line:[p]};paint(viewTime);return
 }
 const v=view();if(!v||busy)return
 trail.setPointerCapture(e.pointerId);dragMap={v,start:cursor(e)}
}
trail.onpointermove=e=>{
 if(stroke){brushPoint(e);return}
 if(!dragMap)return
 const {v,start}=dragMap,[x,y]=cursor(e)
 if(Math.hypot(x-start[0],y-start[1])<4)return
 dragMap.moved=true;camera={x:v.x+(start[0]-x)/v.k,y:v.y+(start[1]-y)/v.k,k:v.k};refresh()
}
trail.onpointerup=e=>{
 if(stroke){
  brushPoint(e);checkpoint(true)
  const first=selected();first.pins=[...(first.pins||[]),stroke];stroke=null;paint(viewTime);return
 }
 if(picking&&placing&&dragMap&&!dragMap.moved){
  const {v}=dragMap,[dx,dy]=cursor(e)
  if(pickExact){
   exact=[Math.round(v.x+dx/v.k),Math.round(v.y+dy/v.k),+level.value]
   customArea('pin:'+exact.join(','))
   placing=picking=pickExact=false;dragMap=null
   camera={x:exact[0],y:exact[1],k:v.k};showExact();refresh();return
  }
  customArea('pin:'+ [Math.round(v.x+dx/v.k),Math.round(v.y+dy/v.k),+level.value].join(','))
  dragMap=null;picking=false;placing=false;$('#nearStart').textContent='Set search center'
  chooseSpot();refresh();$('#spotNote').textContent='Search near '+centerSpot().join(', ');return
 }
 if((mode.value||kind.value)&&dragMap&&!dragMap.moved&&!placing){editTile(e);dragMap=null;return}
 if(drawing&&dragMap&&!dragMap.moved){appendPoint(e);dragMap=null;return}
 if(placing&&dragMap&&!dragMap.moved&&+$("#pixelScale").value){
  const {v}=dragMap,[x,y]=cursor(e),s=+$('#pixelScale').value
  groups.findLast(g=>g.start<=viewTime+.001).items[0].anchor={x:Math.round(v.x+x/v.k),y:Math.round(v.y+y/v.k),z:+level.value,sx:box[2]/96/s,sy:box[3]/96/s,manual:true}
  placing=false;camera=null;regroup();refresh()
 }
 dragMap=null
}
trail.onpointercancel=()=>{dragMap=null;stroke=null;paint(viewTime)}

let db
async function storage(action){
 if(!db)db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('hunt-routes',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('laps',{keyPath:'name'})
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
 })
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('laps','readwrite'),request=action(tx.objectStore('laps'))
  tx.oncomplete=()=>resolve(request.result)
  tx.onabort=()=>reject(tx.error)
 })
}
const statusRoute=$('#storageNote')
async function library(name){
 const names=await storage(s=>s.getAllKeys())
 shelf.replaceChildren(new Option('Saved locally · '+names.length,''))
 for(const key of names)shelf.add(new Option(key,key))
 shelf.value=name||''
}
function protect(fn){return async()=>{
 if(busy)return
 try{await fn()}catch{statusRoute.textContent='Local storage unavailable or full.'}
}}
$('#storeRoute').onclick=protect(async()=>{
 const name=$('#routeName').value.trim()
 if(!name||!points.length){statusRoute.textContent='Name a traced lap first.';return}
 if([...shelf.options].some(o=>o.value===name)&&!confirm('Replace saved route “'+name+'”?'))return
 await storage(s=>s.put({name,points,box,roster:roster(),hunt:hunt.value,area:area.value,z:level.value,scale:$('#pixelScale').value}))
 await library(name);statusRoute.textContent='Saved on this device.'
})
$('#removeRoute').onclick=protect(async()=>{
 if(shelf.value&&confirm('Delete saved route “'+shelf.value+'”?')){
  await storage(s=>s.delete(shelf.value));await library();statusRoute.textContent='Deleted.'
 }
})
let lapFrame=0
function pauseRoute(){cancelAnimationFrame(lapFrame);if(!stream)video.pause();playing=false;$('#playFilm').textContent='Play'}
function jump(t){
 cityPreview=false
 browsing=false
 if(saved){clock=t;seek.value=t;$('#clockFilm').textContent=time(t);stamp=performance.now()}
 else video.currentTime=clipStart+t
 paint(t)
}
function tick(now){
 if(!playing)return
 clock=Math.min(+seek.max,clock+Math.max(0,now-stamp)/1000*(+$('#speedFilm').value))
 if(!restartLap(clock))jump(clock)
 if(clock>=+seek.max)pauseRoute()
 else lapFrame=requestAnimationFrame(tick)
}
$('#restoreRoute').onclick=protect(async()=>{
 if(!shelf.value)return
 const item=await storage(s=>s.get(shelf.value))
 drawingMode(false);pauseRoute();saved=true;placing=false;camera=null;reset()
 hunt.value=item.hunt;hunt.oninput();customArea(item.area);area.value=item.area;level.value=item.z;$('#pixelScale').value=item.scale
 if(item.roster)loadRoster(item.roster);box=item.box;points=item.points;$('#routeName').value=item.name
 $('#routes').classList.add('savedLap')
 $('#fileVideo').value='';$('#filmName').textContent=item.name
 seek.max=points.at(-1).t;regroup();jump(0);controls()
 note.textContent='Saved replay · no video required.';statusRoute.textContent='Opened '+item.name
})
protect(()=>library())()

function controls(){
 teamControls()
 syncSource()
 showExact()
 $('#clearExact').disabled=$('#exactStart').disabled=busy
 $('#trimPanel').hidden=saved||!!stream||!ready()
 for(const el of $('#trimPanel').querySelectorAll('button,input'))el.disabled=busy
 const range=interval()
 $('#trimNote').textContent=range?'Duration '+stampTime(range[1]-range[0])+' · mm:ss':'Use mm:ss or seconds. Select at least 0.8 s within the video.'
 $('#wholeFloor').textContent='Search whole floor · Z'+level.value
 $('#wholeFloor').disabled=busy||!!stream||!groups.length
 $('#stopFloor').hidden=!floorSearching
 $('#stopFloor').onclick=()=>{abort=true}
 $('#routes').classList.toggle('livePreview',!!stream)
 $('#checkPanel').hidden=saved||!box||!ready()||busy||!!points.length
 $('#checkPosition').disabled=checking
 if(!$('#checkPanel').hidden&&!checking)showCrop()
 cityMenu.disabled=ideas.disabled=busy
 $('#projector').disabled=busy||connecting||!!stream
 $('#nearStart').disabled=$('#goanna').disabled=busy
 $('#obsLayout').disabled=busy||saved||!ready()
 $('#matchMissing').disabled=busy||!groups.length
 for(const el of [mode,kind,$('#deleteSection'),$('#undoEdit')])el.disabled=!!stream||busy
 $('#obs').textContent=stream?'Disconnect OBS':connecting?'Connecting…':'Connect OBS'
 $('#obs').disabled=connecting||busy&&!stream
 $('#clearBox').disabled=busy||saved||!box
 $('#trace').textContent=stream?'Start live trace':$('#clipFrom').value||$('#clipTo').value?'Trace selection':'Trace full video'
 $('#stopTrace').textContent=liveRun?'Finish lap':'Stop'
 for(const id of ['restoreRoute','drawLap'])$('#'+id).disabled=busy||connecting||!!stream
 for(const id of ['huntInput','huntArea','huntZ','pixelScale','rematch','placeRoute','mapFit','storeRoute'])$('#'+id).disabled=busy
 $('#storeRoute').disabled=busy||!points.length
 $('#rematch').disabled=(busy&&!liveRun)||!points.length;$('#placeRoute').disabled=busy||!points.length
 for(const id of ['playFilm','seekFilm','speedFilm'])$('#'+id).disabled=busy||!!stream||(!saved&&!ready())
 $('#fileVideo').disabled=busy||connecting||!!stream
 $('#trace').disabled=checking||busy||!box||!ready()||(!stream&&!range)
 $('#stopTrace').hidden=!busy
 $('#traceProgress').hidden=!busy||!!liveRun
 $('#splitTrail').disabled=busy||!points.length;$('#saveTrail').disabled=busy||!points.length
 $('#saveMovie').disabled=busy||!points.length||!window.MediaRecorder||!trail.captureStream
}
function reset(){
 closeReview();cityPreview=false;$("#missingCount").textContent=""
 browsing=false
 pickExact=false;clipStart=clipEnd=0;if(!saved&&!stream&&ready())seek.max=video.duration
 $('#floorResult').textContent=''
 resetCheck()
 picking=false;placing=false;$('#nearStart').textContent='Set search center'
 endEdit();historyEdits=[]
 lapEnd=0;pack=[];lastLegend="";$("#lapStatus").textContent="";$("#packLegend").replaceChildren()
 points=[];groups=[];active=-1;$('#segments').replaceChildren()
 controls();paint(0)
}
$('#openRoutes').onclick=()=>page('routes')
$('#routeBack').onclick=()=>$('#home').click()
$('#fileVideo').onchange=e=>{
 const file=e.target.files[0]
 if(!file)return
 drawingMode(false);pauseRoute();saved=false;placing=false;camera=null;$('#routes').classList.remove('savedLap');reset();box=null;crop.hidden=true
 if(url)URL.revokeObjectURL(url)
 url=URL.createObjectURL(file)
 $('#routeName').value=file.name.replace(/\.[^.]+$/,'').slice(0,72);video.src=url;$('#filmName').textContent=file.name
 note.textContent='Loading video…';controls()
}
video.onerror=()=>{if(stream){disconnect('OBS stream error.');return}note.textContent='Cannot decode this file. Try H.264 MP4 or VP9 WebM.';controls()}
video.onresize=()=>{if(!saved&&ready()&&!busy){scene.style.aspectRatio=video.videoWidth+'/'+video.videoHeight;restoreBox();controls()}}
video.onloadeddata=()=>{
 if(!saved&&!busy){
  if(!stream&&video.currentTime===0)video.currentTime=.01
  controls()
 }
}
video.addEventListener('seeked',()=>{if(!saved&&!busy&&!checking){syncSource();showCrop()}})
video.onloadedmetadata=()=>{
 $('#clipFrom').value=$('#clipTo').value=''
 scene.style.aspectRatio=video.videoWidth+'/'+video.videoHeight
 $('#emptyFilm').hidden=true;restoreBox();seek.max=stream?1:video.duration;seek.value=0
 video.playbackRate=stream?1:+$('#speedFilm').value
 note.textContent=box?'Saved minimap square restored. Check alignment.':ready()?'Draw the minimap box on the video.':'Use a recording with a finite duration.'
 controls()
}
scene.onpointerdown=e=>{
 if(busy||!ready()||e.button!==0)return
 cropBefore=box?[box[0]/video.videoWidth,box[1]/video.videoHeight,box[2]/video.videoWidth,box[3]/video.videoHeight]:null
 if(!stream)video.pause()
 scene.setPointerCapture(e.pointerId);origin=point(e)
}
scene.onpointermove=e=>{
 if(!origin)return
 const [x,y]=point(e),[u,v]=origin
 crop.hidden=false
 Object.assign(crop.style,{left:100*Math.min(x,u)+'%',top:100*Math.min(y,v)+'%',width:100*Math.abs(x-u)+'%',height:100*Math.abs(y-v)+'%'})
}
scene.onpointercancel=()=>{origin=null;applyBox(cropBefore);controls()}
scene.onpointerup=e=>{
 if(!origin)return
 scene.onpointermove(e)
 const [x,y]=point(e),[u,v]=origin,w=video.videoWidth,h=video.videoHeight
 origin=null
 const width=Math.abs(x-u)*w,height=Math.abs(y-v)*h
 if(Math.min(width,height)<48){applyBox(cropBefore);note.textContent='Box too small. Select at least 48 × 48 pixels.';return}
 const rect=[Math.min(x,u),Math.min(y,v),width/w,height/h]
 applyBox(rect)
 try{localStorage.setItem(cropKey,JSON.stringify(rect));note.textContent='Minimap saved · '+Math.round(width)+' × '+Math.round(height)+' px'}
 catch{note.textContent='Square set for this session only.'}
 reset()
}
$('#playFilm').onclick=()=>{
 cityPreview=false;closeReview()
 browsing=false
 endEdit();refresh()
 if(points.length<2&&saved)return
 if(drawing){drawingMode(false);jump(0)}
 if(!saved)video.loop=!clipEnd&&$('#repeatLap').checked
 if(placing){placing=false;camera=null;refresh()}
 if(!saved){
  if(video.paused&&clipEnd&&(video.currentTime>=clipEnd-.01||video.currentTime<clipStart))jump(0)
  return video.paused?video.play():video.pause()
 }
 if(playing)return pauseRoute()
 if(clock>=+seek.max)jump(0)
 stamp=performance.now();playing=true;$('#playFilm').textContent='Pause';lapFrame=requestAnimationFrame(tick)
}
$('#routeBack').addEventListener('click',pauseRoute)
video.onplay=()=>{if(stream)return;syncSource();$('#playFilm').textContent='Pause';cancelAnimationFrame(videoFrame);videoTick()}
$('#repeatLap').onchange=()=>{if(stream)return;video.loop=$('#repeatLap').checked}
video.onpause=()=>{syncSource();$('#playFilm').textContent='Play'}
$('#speedFilm').onchange=e=>video.playbackRate=+e.target.value
seek.oninput=()=>jump(+seek.value)
video.ontimeupdate=()=>{
 if(saved||stream)return
 syncSource();seek.value=videoTime()
 $('#clockFilm').textContent=time(videoTime())
 if(!busy)paint(videoTime())
}
function seekFrame(t){
 return new Promise((resolve,reject)=>{
  function finish(){clearTimeout(timer);video.removeEventListener('seeked',done)}
  function done(){finish();resolve()}
  const timer=setTimeout(()=>{finish();reject(Error('Could not seek video. Try a shorter MP4.'))},8000)
  video.addEventListener('seeked',done)
  video.currentTime=t
 })
}
$('#stopTrace').onclick=()=>{if(liveRun)disconnect('OBS stopped. Review and save this lap.');else abort=true}
$('#trace').onclick=async()=>{
 resetCheck()
 if(picking){hint.textContent='Click your nearby starting tile or cancel the pick first.';return}
 if(stream){
  camera=null;placing=false;reset();busy=true
  liveRun={frames:0,checked:0,width:video.videoWidth,height:video.videoHeight};controls();liveSample(liveRun);return
 }
 const range=interval()
 if(!range)return
 camera=null;placing=false;video.pause();reset();busy=true;abort=false;controls()
 clipStart=range[0];clipEnd=range[1];video.loop=false
 logEvent('Trace started · '+video.videoWidth+'x'+video.videoHeight+' crop '+Math.round(box[2])+'x'+Math.round(box[3]))
 const state={frames:0}
 const duration=clipEnd-clipStart
 try{
  for(let i=0;i<Math.ceil(duration*2.5)&&!abort;i++){
   const t=i*.4
   await seekFrame(clipStart+t)
   if(t>=duration-.00001)break
   capturePoint(state,t)
   $('#traceProgress').value=t/duration
   note.textContent='Tracing '+time(t)+' / '+time(duration)
  }
  if(points.length<2||points.every(p=>p.cut)){
   reset();note.textContent='No reliable matches. Try a tighter crop or a clearer video.'
  }else{
   const partial=abort
   abort=false
   regroup()
   try{await matchMissing();note.textContent=(partial?'Partial trace':'Trace ready')+' · '+summaryText()}
   catch(e){note.textContent='Trace kept. Matching failed: '+e.message}
   if(partial)clipEnd=Math.min(clipEnd,clipStart+points.at(-1).t+.4)
   seek.max=clipEnd-clipStart
   await seekFrame(clipStart)
  }
 }catch(e){reset();note.textContent=e.message}
 finally{busy=false;controls();paint(videoTime())}
}
function regroup(){
 closeReview();cityPreview=false
 groups=[];active=-1
 const list=$('#segments');list.replaceChildren()
 for(const p of points){
  if(p.cut){
   const button=document.createElement('button')
   const group={start:p.t,items:[],button},row=document.createElement('div')
   row.className='segmentRow'
   button.textContent=(groups.length+1)+' · '+time(p.t)+(p.anchor?' · Z'+p.anchor.z:' · Unmatched')
   button.onclick=()=>{if(!busy){closeReview();cityPreview=placing=picking=false;pauseRoute();drawingMode(false);endEdit();camera=null;jump(p.t);refresh()}}
   row.append(button)
   if(!p.anchor){
    const retry=document.createElement('button')
    retry.className='retryOne';retry.textContent='Recheck'
    retry.setAttribute('aria-label','Recheck section '+(groups.length+1))
    retry.onclick=()=>reviewSection(group);row.append(retry)
   }
   list.append(row);groups.push(group)
  }
  groups.at(-1).items.push(p)
 }
 $('#missingCount').textContent=groups.length?groups.filter(g=>g.items[0].anchor).length+' of '+groups.length+' sections mapped':''
 detectLap()
}
$('#splitTrail').onclick=()=>{
 pauseRoute();endEdit();drawingMode(false)
 const p=points.findLast(p=>p.t<=viewTime+.001)
 if(!p||(!p.manual&&p.cut)||p===points[0])return
 checkpoint()
 if(p.manual){
  const previous=groups[active-1]?.items[0]
  if(previous&&p.pins?.length)previous.pins=[...(previous.pins||[]),...p.pins]
  delete p.pins;p.manual=false;p.cut=false;delete p.anchor
 }
 else if(!p.cut){
  if(!p.image&&!saved){
   reader.drawImage(video,...box,0,0,96,96)
   p.image=reader.getImageData(0,0,96,96)
  }
  const first=selected()
  if(first?.anchor){
   const [x,y]=world(p,first);p.anchor={...first.anchor,x,y}
   if(first.pins){
    const items=groups[active].items,split=items.indexOf(p)
    const after=pin=>items.indexOf(items.reduce((a,b)=>Math.hypot(a.x-pin.x,a.y-pin.y)<Math.hypot(b.x-pin.x,b.y-pin.y)?a:b))>=split
    p.pins=first.pins.filter(after);first.pins=first.pins.filter(pin=>!after(pin))
   }
  }
  p.manual=true;p.cut=true
 }
 regroup();paint(viewTime)
}
const layer=document.createElement('canvas')
layer.width=1440;layer.height=1080
const pen=layer.getContext('2d')
ctx.scale(2,2);pen.scale(2,2)
let xy
function backdrop(group){
 pen.fillStyle='#0a111d';pen.fillRect(0,0,720,540)
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
 for(const p of group.items){
  left=Math.min(left,p.x);right=Math.max(right,p.x);top=Math.min(top,p.y);bottom=Math.max(bottom,p.y)
 }
 const ratio=box[2]/box[3],k=Math.min(660/((right-left+96)*ratio),460/(bottom-top+96))
 xy=p=>[360+(p.x-(left+right)/2)*k*ratio,270+(p.y-(top+bottom)/2)*k]
 if(group.items[0].anchor)worldLayer(group)
 else{
 pen.strokeStyle='#1c3446';pen.lineWidth=1
 for(let i=0;i<=720;i+=24){pen.beginPath();pen.moveTo(i,0);pen.lineTo(i,540);pen.moveTo(0,i);pen.lineTo(720,i);pen.stroke()}
 }
 pen.fillStyle=group.items[0].anchor?'#06132318':'#06132377';pen.fillRect(0,0,720,540)
 pen.beginPath()
 for(const p of group.items)pen.lineTo(...xy(p))
 pen.strokeStyle='#e1f2ff88';pen.lineWidth=3;pen.stroke()
}
function paint(t){
 hits=[]
 viewTime=t
 ctx.fillStyle='#09111c';ctx.fillRect(0,0,720,540)
 ctx.font='bold 20px system-ui';ctx.fillStyle='#bed1e1'
 if(!groups.length||placing||cityPreview){
  if(placing)hint.textContent=pickExact?'Click your exact starting tile on Z'+level.value+'. Scroll to zoom.':picking?'Click near the start to center the search. Drag to pan.':'Click the first tile of this section. Scroll to zoom and drag to pan.'
  if(preview())return
  ctx.fillText('Your minimap trail will appear here',185,275)
  $('#routeStats').textContent='Waiting for trace';return
 }
 const index=Math.max(0,groups.findLastIndex(g=>g.start<=t+.001)),group=groups[index]
 if(mode.value==='floor'&&group.items[0].anchor&&+level.value!==group.items[0].anchor.z){
  active=index
  const v=camera||currentView
  fitView(v.x,v.y,+level.value,v.k)
  $('#lapFloor').textContent='Z'+level.value
  hint.textContent='Choose the landing tile on Z'+level.value
  return
 }
 if(active!==index){
  if(active>=0)camera=null
  groups[active]?.button.classList.remove('active');active=index;group.button.classList.add('active')
  backdrop(group);preparePack(group)
 }
 ctx.drawImage(layer,0,0,720,540)
 const path=group.items
 let current=path[0],next=path.at(-1)
 ctx.beginPath()
 for(const p of path){if(p.t>t+.001){next=p;break}current=p;ctx.lineTo(...xy(p))}
 if(next!==current){
  const mix=(t-current.t)/(next.t-current.t)
  ctx.lineTo(...xy({x:current.x+(next.x-current.x)*mix,y:current.y+(next.y-current.y)*mix}))
 }
 ctx.lineJoin='round';ctx.strokeStyle='#071721';ctx.lineWidth=8;ctx.stroke()
 ctx.strokeStyle='#63ffe2';ctx.lineWidth=4;ctx.stroke()
 function marker(p,color,r){
  ctx.beginPath();ctx.arc(...xy(p),r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#09111c';ctx.stroke()
 }
 for(const p of path)if(p.pause&&p.t<=t)marker(p,'#ffbc53',7)
 marker(path[0],'white',6);const live=drawMotion(path,current,next,t);drawPins(path)
 $('#splitTrail').textContent=current.manual?'Undo split':'Split here'
 const label='Section '+(index+1)+' / '+groups.length
 ctx.fillStyle='#061323aa';ctx.fillRect(0,0,720,38);ctx.fillStyle='white';ctx.fillText(label,18,28);ctx.fillText(time(t),630,28)
 $('#routeStats').textContent=label
 const first=path[0]
 hint.textContent=first.anchor?(first.anchor.manual?'Placed':'Estimated')+' · '+world(live,first).map(Math.round).join(', ')+' · Z'+first.anchor.z+' · Scroll to zoom, drag to pan':'Unaligned path · Select an area and floor, then Recheck or Place manually.'

}
function download(blob,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('#saveTrail').onclick=()=>{
 if(placing){placing=false;camera=null;refresh()}
 const previous=viewTime
 paint(groups[active].items.at(-1).t)
 const name='Hunt-section-'+(active+1)+'.png'
 trail.toBlob(blob=>download(blob,name))
 paint(previous)
}
$('#saveMovie').onclick=async()=>{
 if(placing){placing=false;camera=null;refresh()}
 pauseRoute();busy=true;abort=false;controls()
 const previous=viewTime
 const stream=trail.captureStream(30),chunks=[]
 try{
  const recorder=new MediaRecorder(stream,{mimeType:'video/webm'})
  recorder.ondataavailable=e=>chunks.push(e.data)
  const stopped=new Promise(resolve=>recorder.onstop=resolve)
  recorder.start(1000)
  const start=performance.now(),end=points.at(-1).t+.5
  do{
   movieTime=(performance.now()-start)/1000*video.playbackRate
   paint(Math.min(movieTime,end));$('#traceProgress').value=movieTime/end
   note.textContent='Recording replay · '+time(movieTime)
   await new Promise(r=>setTimeout(r,33))
  }while(movieTime<end&&!abort)
  recorder.stop();await stopped
  if(!abort)download(new Blob(chunks,{type:'video/webm'}),'Hunting-route.webm')
  note.textContent=abort?'Export cancelled.':'Replay exported.'
 }catch{note.textContent='Video export unavailable. Save a PNG instead.'}
 finally{stream.getTracks().forEach(t=>t.stop());busy=false;controls();paint(previous)}
}
hunt.value='Thais';hunt.oninput();reset()
})()
