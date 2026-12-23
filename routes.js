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
const cropKey='hunt.minimap.v1'
let stream=null,connecting=false,liveRun=null,cropBefore=null
function applyBox(rect){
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
 const running=liveRun
 if(running){clearTimeout(running.timer);liveRun=null;busy=false}
 if(stream){
  const old=stream;stream=null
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
async function connectOBS(){
 try{
  if(!navigator.mediaDevices)throw Error('Camera API unavailable.')
  const inputs=await navigator.mediaDevices.enumerateDevices()
  const obs=inputs.find(d=>d.kind==='videoinput'&&/^OBS Virtual Camera(?:$|\s*\()/i.test(d.label)&&d.deviceId&&d.deviceId!=='default')
  if(!obs)throw Error('OBS Virtual Camera unavailable. Start it in OBS and allow camera access for this app. No other camera opened.')
  if($('#routes').hidden)throw Error('Connection cancelled.')
  stream=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:obs.deviceId},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:15}},audio:false})
  if($('#routes').hidden)throw Error('Connection cancelled.')
  stream.getVideoTracks()[0].onended=()=>disconnect('OBS feed ended.')
  drawingMode(false);pauseRoute();saved=false;placing=false;camera=null
  $('#routes').classList.remove('savedLap');reset();box=null;crop.hidden=true
  if(url){URL.revokeObjectURL(url);url=null}
  $('#fileVideo').value='';video.removeAttribute('src');video.srcObject=stream
  $('#filmName').textContent='LIVE · OBS Virtual Camera'
  $('#routeName').value=(hunt.value||'OBS')+' · '+new Date().toLocaleString()
  await video.play()
 }catch(e){
  if(stream)disconnect()
  else releaseCamera()
  note.textContent=e.message
 }finally{connecting=false;controls()}
}
if(host)host.addEventListener('message',e=>{
 if(!connecting)return
 if(e.data==='obs-ready')connectOBS()
 else if(e.data==='obs-denied'){connecting=false;controls();note.textContent='OBS camera access unavailable.'}
})
$('#obs').onclick=()=>{
 if(stream){disconnect('Disconnected. Save the lap to keep it.');return}
 if(connecting||busy)return
 if(points.length&&!confirm('Replace the current replay with OBS? Save your lap first if needed.'))return
 connecting=true;controls();note.textContent='Looking for OBS Virtual Camera…'
 if(host)host.postMessage('obs-request')
 else connectOBS()
}
async function liveSample(run){
 if(run!==liveRun)return
 try{
  if(video.readyState>=2){
   if(video.videoWidth!==run.width||video.videoHeight!==run.height){disconnect('OBS resolution changed. Start a fresh lap.');return}
   const t=points.length?(performance.now()-run.start)/1000:0
   if(!points.length)run.start=performance.now()
   const p=capturePoint(run,t)
   if(p.cut&&centerSpot()&&run.checked++<12){
    const match=await locate(p.image,centerSpot(),+level.value)
    if(liveRun!==run)return
    p.anchor=match
   }
   if(p.cut)regroup()
   else{groups.at(-1).items.push(p);if(!lapEnd&&points.length%3===0)detectLap()}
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
const sprites=new Map()
for(const [name,color] of Object.entries(colors)){
 const b=document.createElement('button')
 b.textContent=name;b.style.setProperty('--role',color);b.className='role'
 b.setAttribute('aria-pressed',name===role)
 b.onclick=()=>{
  role=name
  for(const el of $('#roles').querySelectorAll('.role'))el.setAttribute('aria-pressed',el===b)
 }
 $('#roles').append(b)
}
for(const action of ['Pull','Kite','Stairs','Clear']){
 const b=document.createElement('button');b.textContent=action
 b.onclick=()=>{
  if(busy||stream||!points.length)return
  pauseRoute()
  let item=points.findLast(p=>p.t<=viewTime+.001)||points[0]
  const i=points.indexOf(item),after=points[i+1]
  if(action!=='Clear'&&after&&!after.cut&&viewTime-item.t>.08&&after.t-viewTime>.08){
   const r=(viewTime-item.t)/(after.t-item.t)
   item={t:viewTime,x:item.x+(after.x-item.x)*r,y:item.y+(after.y-item.y)*r}
   points.splice(i+1,0,item);regroup()
  }
  if(action==='Clear')delete item.tag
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
 if(!restartLap(video.currentTime))paint(video.currentTime)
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
 const v=currentView
 for(const [name,,spots] of species){
  for(const [x,y,z] of spots){
   if(z!==m.z||Math.abs(x-v.x)*v.k>385||Math.abs(y-v.y)*v.k>290)continue
   pack.push({name,x,y,dist:Math.hypot(x-v.x,y-v.y)})
  }
 }
 pack.sort((a,b)=>a.dist-b.dist);pack.length=Math.min(60,pack.length)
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
  const a=slot++*2.4,range=1.8+Math.floor(slot/8)*1.4
  const weight=Math.max(0,Math.min(1,(12-d)/8))
  const bob=Math.sin(t*4+a)
  const u=mob.x+(x+Math.cos(a)*range-mob.x)*weight
  const w=mob.y+(y+Math.sin(a)*range-mob.y)*weight
  const px=360+(u-v.x)*v.k,py=270+(w-v.y)*v.k
  if(px<0||px>720||py<38||py>540)continue
  const image=sprites.get(mob.name),size=Math.max(20,Math.min(72,v.k*4.5))
  if(image?.naturalWidth)ctx.drawImage(image,px-size/2,py-size/2+bob*2,size,size)
  counts.set(mob.name,(counts.get(mob.name)||0)+1)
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
  const [u,v]=xy(point),text=point.tag.role+' · '+point.tag.action
  ctx.font='bold 16px system-ui';ctx.fillStyle='#07121bec';ctx.fillRect(u-6,v-43,ctx.measureText(text).width+14,23)
  ctx.fillStyle=colors[point.tag.role];ctx.fillText(text,u,v-26)
 }
 $('#actionNote').textContent=tag?tag.role+' · '+tag.action:''
 $('#lapFloor').textContent=pos?'Z'+first.anchor.z:'Video'
 ctx.save();ctx.translate(x,y)
 const color=colors[tag?.role||'Party']
 ctx.beginPath();ctx.arc(0,0,19+Math.sin(t*5)*3,0,Math.PI*2);ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke()
 ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.fillStyle='#07202c';ctx.fill()
 ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]))
 ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(-8,9);ctx.lineTo(-4,0);ctx.lineTo(-8,-9);ctx.closePath();ctx.fillStyle=color;ctx.fill();ctx.restore()
 return p
}

const shelf=$('#library'),hunt=$('#huntInput'),area=$('#huntArea'),level=$('#huntZ'),hint=$('#mapHint')
let saved=false,playing=false,clock=0,stamp=0,camera=null,placing=false,dragMap=null,viewTime=0
const mode=$('#editMode'),kind=$('#iconKind'),help=$('#editHelp')
let historyEdits=[],moving=null
for(const r of Object.keys(colors))$('#iconRole').add(new Option(r,r))
function endEdit(){
 mode.value=kind.value='';moving=null
 help.textContent='Choose a section, then an edit tool. Drag to pan. Save route to keep edits.'
}
function checkpoint(){
 historyEdits.push({points:points.map(p=>({...p})),time:viewTime})
 if(historyEdits.length>20)historyEdits.shift()
}
function changeTimeline(time){
 saved=true
 $('#routes').classList.add('savedLap')
 seek.max=points.at(-1)?.t||1
 regroup();controls();jump(Math.min(+seek.max,Math.max(0,time)))
}
function editTool(isIcon){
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
 const before=historyEdits.pop();points=before.points;changeTimeline(before.time)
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
 if(!first?.anchor||busy||placing)return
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
 for(const p of path[0].pins||[]){
  const [x,y]=xy(p),key=x+','+y,n=offsets.get(key)||0
  offsets.set(key,n+1)
  const title=p.icon+' · '+p.role,color=colors[p.role],w=ctx.measureText(title).width+14
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill()
  const left=Math.max(2,Math.min(718-w,x-w/2)),top=y<80?y+16+n*26:y-44-n*26
  ctx.fillStyle='#08131df5';ctx.fillRect(left,top,w,24)
  ctx.fillStyle=color;ctx.fillText(title,left+7,top+17)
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
const places=new Map([...Object.entries(towns).map(([name,p])=>[name,[[...p,7]]]),...tombs.map(([name,entry,flame])=>[name+' Tomb',[entry,flame]]),...species.map(([name,d,spots])=>[name,spots])])
for(const name of [...places.keys()].sort())$('#huntList').append(new Option(name,name))
for(let f=0;f<16;f++)level.add(new Option('Z'+f,f))
level.value=7
const cityMenu=$('#routeCity'),ideas=$('#ideas')
for(const name of Object.keys(towns).sort())cityMenu.add(new Option(name,name))
for(const name of ['Cobra Assassin','Cobra Scout','Asura Dawnfire','Dawnfire Asura','Midnight Asura','Werehyaena','Werelion','Burster Spectre','Gazer Spectre','Ripper Spectre','Lava Lurker','Ravenous Lava Lurker','Frost Flower Asura','Grim Reaper','Medusa','Silencer','Frazzlemaw','Guzzlemaw','Draken Warmaster','Draken Spellweaver','Quara Predator','Summer Court','Crazed Summer Vanguard','Crazed Winter Vanguard','Falcon Knight','Sphinx','Crypt Warden','Lost Soul','Rotworm','Cyclops','Dragon Lord','Demon','Bonebeast','Ancient Scarab',...tombs.map(t=>t[0]+' Tomb')]){
 if(places.has(name))ideas.add(new Option(name,name))
}
for(const menu of [cityMenu,ideas])menu.onchange=()=>{
 if(!menu.value)return
 hunt.value=menu.value;hunt.oninput();menu.value=''
 if(points.length)hint.textContent='Area chosen. Use Set start to realign or Draw route to start a new lap.'
}
function centerSpot(){return area.value?area.value.split(',').map(Number):null}
function chooseSpot(){
 if(placing){placing=false;refresh()}
 const pos=centerSpot()
 if(pos)level.value=pos[2]
 camera=null;placing=false
 hint.textContent=pos?'Search within 180 tiles of '+pos.join(', ')+'. Confirm the floor before tracing.':'Select a listed hunt for world-map matching.'
 if(!points.length)paint(0)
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
level.onchange=()=>{if(!points.length)paint(0);else if(mode.value==='floor'||placing)refresh()}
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
 fitView(v.x,v.y,+level.value,v.k)
 $('#routeStats').textContent='Area preview · Z'+level.value
 return true
}
// Search the selected floor using a sparse pass, then check finalists on denser samples.
async function locate(frame,origin,z){
 if(!origin||!frame)return null
 const im=mapImage(z);await im.decode()
 const cv=document.createElement('canvas');cv.width=cv.height=600
 const g=cv.getContext('2d')
 g.drawImage(im,X-origin[0]+300,Y-origin[1]+300)
 const rgb=g.getImageData(0,0,600,600).data,src=frame.data
 const ranked=[]
 for(const scale of +$('#pixelScale').value?[+$('#pixelScale').value]:[1,2,4,8,.5]){
  const sx=box[2]/96/scale,sy=box[3]/96/scale
  if(Math.max(sx,sy)>3||Math.min(sx,sy)<.16)continue
  const sparse=[],dense=[]
  for(let y=6;y<91;y+=4)for(let x=6;x<91;x+=4){
   if(Math.abs(x-48)<7&&Math.abs(y-48)<7)continue
   const i=(y*96+x)*4
   const entry=[4*(Math.floor((y-47.5)*sy)*600+Math.floor((x-47.5)*sx)),src[i],src[i+1],src[i+2]]
   dense.push(entry)
   if(dense.length%17===1)sparse.push(entry)
  }
  function score(x,y,items){
   let sum=0
   for(const a of items){
    const j=(600*y+x)*4+a[0]
    sum+=Math.min(180,Math.abs(rgb[j]-a[1])+Math.abs(rgb[j+1]-a[2])+Math.abs(rgb[j+2]-a[3]))
   }
   return sum/items.length
  }
  const candidates=[]
  for(let y=120;y<=480;y++)for(let x=120;x<=480;x++){
   const e=score(x,y,sparse)
   if(e<68)candidates.push({x,y,e})
  }
  candidates.sort((a,b)=>a.e-b.e)
  for(const p of candidates.slice(0,100))ranked.push({x:p.x+origin[0]-300,y:p.y+origin[1]-300,z,sx,sy,e:score(p.x,p.y,dense)})
  await new Promise(r=>setTimeout(r,0))
 }
 ranked.sort((a,b)=>a.e-b.e)
 const best=ranked[0]
 if(!best||best.e>58||ranked.some(p=>p.e<best.e*1.1+4&&Math.hypot(best.x-p.x,best.y-p.y)>4))return null
 return best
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
 const v=currentView=camera||{x:(l+r)/2,y:(t+b)/2,k:Math.min(10,640/(r-l+48),460/(b-t+48))}
 fitView(v.x,v.y,m.z,v.k)
 xy=p=>{const [x,y]=world(p,first);return [360+(x-v.x)*v.k,270+(y-v.y)*v.k]}
}
function refresh(){groups[active]?.button.classList.remove("active");active=-1;paint(viewTime)}
function selected(){return groups[active]?.items[0]}
$('#mapFit').onclick=()=>{camera=null;refresh()}
const expand=$('#expandRoute'),floorPicker=level.parentElement
const homeRow=expand.parentElement,levelRow=floorPicker.parentElement
$('#expandRoute').onclick=e=>{
 const wide=$('#routes').classList.toggle('wide')
 if(wide)$('#editPane').prepend(expand,floorPicker)
 else{homeRow.append(expand);levelRow.insertBefore(floorPicker,levelRow.lastElementChild)}
 e.target.textContent=wide?'Exit large map':'Large map'
 window.scrollTo(0,0)
}
$('#rematch').onclick=async()=>{
 const p=selected()
 if(!p||busy||!centerSpot()||drawing)return
 pauseRoute();busy=true;controls();hint.textContent='Checking area…'
 try{
  const match=await locate(p.image,centerSpot(),+level.value)
  if(match){p.anchor=match;camera=null;detectLap();refresh()}
  else hint.textContent='No confident match. Check the area and floor or use Set start.'
 }finally{busy=false;controls()}
}
$('#placeRoute').onclick=()=>{
 endEdit()
 if(placing){placing=false;camera=null;refresh();return}
 if(!selected()||!centerSpot()||busy||drawing)return
 if(!+$('#pixelScale').value){hint.textContent='Choose minimap pixels per tile before placing the start.';return}
 pauseRoute();placing=!placing;camera=null
 hint.textContent=placing?'Click the first tile of this section. Scroll to zoom and drag to pan.':'Placement cancelled.'
 refresh()
}
trail.style.touchAction='none'
function view(){
 const p=centerSpot()
 return camera||((placing||!points.length)&&p?{x:p[0],y:p[1],k:2}:selected()?.anchor?currentView:null)
}
function cursor(e){const r=trail.getBoundingClientRect();return [(e.clientX-r.left)*720/r.width-360,(e.clientY-r.top)*540/r.height-270]}
trail.onwheel=e=>{
 const v=view();if(!v||busy)return
 e.preventDefault()
 const [dx,dy]=cursor(e),k=Math.max(.25,Math.min(24,v.k*(e.deltaY<0?1.35:1/1.35)))
 camera={x:v.x+dx*(1/v.k-1/k),y:v.y+dy*(1/v.k-1/k),k};refresh()
}
trail.onpointerdown=e=>{
 const v=view();if(!v||busy)return
 trail.setPointerCapture(e.pointerId);dragMap={v,start:cursor(e)}
}
trail.onpointermove=e=>{
 if(!dragMap)return
 const {v,start}=dragMap,[x,y]=cursor(e)
 if(Math.hypot(x-start[0],y-start[1])<4)return
 dragMap.moved=true;camera={x:v.x+(start[0]-x)/v.k,y:v.y+(start[1]-y)/v.k,k:v.k};refresh()
}
trail.onpointerup=e=>{
 if((mode.value||kind.value)&&dragMap&&!dragMap.moved&&!placing){editTile(e);dragMap=null;return}
 if(drawing&&dragMap&&!dragMap.moved){appendPoint(e);dragMap=null;return}
 if(placing&&dragMap&&!dragMap.moved&&+$("#pixelScale").value){
  const {v}=dragMap,[x,y]=cursor(e),s=+$('#pixelScale').value
  groups.findLast(g=>g.start<=viewTime+.001).items[0].anchor={x:Math.round(v.x+x/v.k),y:Math.round(v.y+y/v.k),z:+level.value,sx:box[2]/96/s,sy:box[3]/96/s,manual:true}
  placing=false;camera=null;detectLap();refresh()
 }
 dragMap=null
}
trail.onpointercancel=()=>dragMap=null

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
 await storage(s=>s.put({name,points,box,hunt:hunt.value,area:area.value,z:level.value,scale:$('#pixelScale').value}))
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
 if(saved){clock=t;seek.value=t;$('#clockFilm').textContent=time(t);stamp=performance.now()}
 else video.currentTime=t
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
 hunt.value=item.hunt;hunt.oninput();area.value=item.area;level.value=item.z;$('#pixelScale').value=item.scale
 box=item.box;points=item.points;$('#routeName').value=item.name
 $('#routes').classList.add('savedLap')
 $('#fileVideo').value='';$('#filmName').textContent=item.name
 seek.max=points.at(-1).t;regroup();jump(0);controls()
 note.textContent='Saved replay · no video required.';statusRoute.textContent='Opened '+item.name
})
protect(()=>library())()

function controls(){
 for(const el of [mode,kind,$('#deleteSection'),$('#undoEdit'),cityMenu,ideas])el.disabled=!!stream||busy
 $('#obs').textContent=stream?'Disconnect OBS':connecting?'Connecting…':'Connect OBS'
 $('#obs').disabled=connecting||busy&&!stream
 $('#clearBox').disabled=busy||saved||!box
 $('#trace').textContent=stream?'Start live trace':'Trace full video'
 $('#stopTrace').textContent=liveRun?'Finish lap':'Stop'
 for(const id of ['restoreRoute','drawLap'])$('#'+id).disabled=busy||connecting||!!stream
 for(const id of ['huntInput','huntArea','huntZ','pixelScale','rematch','placeRoute','mapFit','storeRoute'])$('#'+id).disabled=busy
 $('#storeRoute').disabled=busy||!points.length
 $('#rematch').disabled=$('#placeRoute').disabled=busy||!points.length
 for(const id of ['playFilm','seekFilm','speedFilm'])$('#'+id).disabled=busy||!!stream||(!saved&&!ready())
 $('#fileVideo').disabled=busy||connecting||!!stream
 $('#trace').disabled=busy||!box||!ready()
 $('#stopTrace').hidden=!busy
 $('#traceProgress').hidden=!busy||!!liveRun
 $('#splitTrail').disabled=busy||!points.length;$('#saveTrail').disabled=busy||!points.length
 $('#saveMovie').disabled=busy||!points.length||!window.MediaRecorder||!trail.captureStream
}
function reset(){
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
video.onloadedmetadata=()=>{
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
 endEdit();refresh()
 if(points.length<2&&saved)return
 if(drawing){drawingMode(false);jump(0)}
 if(!saved)video.loop=$('#repeatLap').checked
 if(placing){placing=false;camera=null;refresh()}
 if(!saved)return video.paused?video.play():video.pause()
 if(playing)return pauseRoute()
 if(clock>=+seek.max)jump(0)
 stamp=performance.now();playing=true;$('#playFilm').textContent='Pause';lapFrame=requestAnimationFrame(tick)
}
$('#routeBack').addEventListener('click',pauseRoute)
video.onplay=()=>{if(stream)return;$('#playFilm').textContent='Pause';cancelAnimationFrame(videoFrame);videoTick()}
$('#repeatLap').onchange=()=>{if(stream)return;video.loop=$('#repeatLap').checked}
video.onpause=()=>$('#playFilm').textContent='Play'
$('#speedFilm').onchange=e=>video.playbackRate=+e.target.value
seek.oninput=()=>jump(+seek.value)
video.ontimeupdate=()=>{
 if(saved||stream)return
 seek.value=video.currentTime
 $('#clockFilm').textContent=time(video.currentTime)
 if(!busy)paint(video.currentTime)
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
 if(stream){
  camera=null;placing=false;reset();busy=true
  liveRun={frames:0,checked:0,width:video.videoWidth,height:video.videoHeight};controls();liveSample(liveRun);return
 }
 camera=null;placing=false;video.pause();reset();busy=true;abort=false;controls()
 const state={frames:0}
 const duration=video.duration
 try{
  for(let i=0;i<Math.ceil(duration*2.5)&&!abort;i++){
   const t=i*.4
   await seekFrame(t)
   capturePoint(state,t)
   $('#traceProgress').value=t/duration
   note.textContent='Tracing '+time(t)+' / '+time(duration)
  }
  if(points.length<2||points.every(p=>p.cut)){
   reset();note.textContent='No reliable matches. Try a tighter crop or a clearer video.'
  }else{
   if(centerSpot()&&!abort){
    let checked=0
    for(const p of points){
     if(!p.cut||!p.image)continue
     if(abort||checked>=12)break
     note.textContent='Matching section '+(++checked)+' on Z'+level.value
     p.anchor=await locate(p.image,centerSpot(),+level.value)
    }
   }
   regroup();await seekFrame(0)
   note.textContent=(abort?'Partial trace':'Trace ready')+' · '+groups.length+(groups.length===1?' section.':' sections.')+' Check gaps before sharing.'
  }
 }catch(e){reset();note.textContent=e.message}
 finally{busy=false;controls();paint(video.currentTime)}
}
function regroup(){
 groups=[];active=-1
 const list=$('#segments');list.replaceChildren()
 for(const p of points){
  if(p.cut){
   const button=document.createElement('button')
   button.textContent=(groups.length+1)+' · '+time(p.t)+(p.anchor?' · Z'+p.anchor.z:' · Align')
   button.onclick=()=>{if(!busy){pauseRoute();drawingMode(false);endEdit();camera=null;jump(p.t);refresh()}}
   list.append(button);groups.push({start:p.t,items:[],button})
  }
  groups.at(-1).items.push(p)
 }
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
 viewTime=t
 ctx.fillStyle='#09111c';ctx.fillRect(0,0,720,540)
 ctx.font='bold 20px system-ui';ctx.fillStyle='#bed1e1'
 if(!groups.length||placing){
  if(placing)hint.textContent="Click the first tile of this section. Scroll to zoom and drag to pan."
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
 hint.textContent=first.anchor?(first.anchor.manual?'Placed':'Estimated')+' · '+world(live,first).map(Math.round).join(', ')+' · Z'+first.anchor.z+' · Scroll to zoom, drag to pan':'Unaligned path · Select an area and floor, then Match section or Set start.'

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
