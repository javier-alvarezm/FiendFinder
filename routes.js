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
const ready=()=>video.readyState>=1&&Number.isFinite(video.duration)&&video.duration>0
const point=e=>{
 const r=scene.getBoundingClientRect()
 return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]
}
const shelf=$('#library'),hunt=$('#huntInput'),area=$('#huntArea'),level=$('#huntZ'),hint=$('#mapHint')
let saved=false,playing=false,clock=0,stamp=0,camera=null,placing=false,dragMap=null,viewTime=0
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
 }
 chooseSpot()
}
area.onchange=chooseSpot
level.onchange=()=>{if(!points.length)paint(0)}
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
$('#expandRoute').onclick=e=>{
 const wide=$('#routes').classList.toggle('wide')
 e.target.textContent=wide?'Side by side':'Large map'
}
$('#rematch').onclick=async()=>{
 const p=selected()
 if(!p||busy||!centerSpot())return
 pauseRoute();busy=true;controls();hint.textContent='Checking area…'
 try{
  const match=await locate(p.image,centerSpot(),+level.value)
  if(match){p.anchor=match;camera=null;refresh()}
  else hint.textContent='No confident match. Check the area and floor or use Set start.'
 }finally{busy=false;controls()}
}
$('#placeRoute').onclick=()=>{
 if(placing){placing=false;camera=null;refresh();return}
 if(!selected()||!centerSpot()||busy)return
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
 if(placing&&dragMap&&!dragMap.moved&&+$("#pixelScale").value){
  const {v}=dragMap,[x,y]=cursor(e),s=+$('#pixelScale').value
  groups.findLast(g=>g.start<=viewTime+.001).items[0].anchor={x:Math.round(v.x+x/v.k),y:Math.round(v.y+y/v.k),z:+level.value,sx:box[2]/96/s,sy:box[3]/96/s,manual:true}
  placing=false;camera=null;refresh()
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
function pauseRoute(){video.pause();playing=false;$('#playFilm').textContent='Play'}
function jump(t){
 if(saved){clock=t;seek.value=t;$('#clockFilm').textContent=time(t);stamp=performance.now()}
 else video.currentTime=t
 paint(t)
}
function tick(now){
 if(!playing)return
 clock=Math.min(+seek.max,clock+Math.max(0,now-stamp)/1000*(+$('#speedFilm').value))
 jump(clock)
 if(clock>=+seek.max)pauseRoute()
 else requestAnimationFrame(tick)
}
$('#restoreRoute').onclick=protect(async()=>{
 if(!shelf.value)return
 const item=await storage(s=>s.get(shelf.value))
 pauseRoute();saved=true;placing=false;camera=null;reset()
 hunt.value=item.hunt;hunt.oninput();area.value=item.area;level.value=item.z;$('#pixelScale').value=item.scale
 box=item.box;points=item.points;$('#routeName').value=item.name
 $('#routes').classList.add('savedLap')
 $('#fileVideo').value='';$('#filmName').textContent=item.name
 seek.max=points.at(-1).t;regroup();jump(0);controls()
 note.textContent='Saved replay · no video required.';statusRoute.textContent='Opened '+item.name
})
protect(()=>library())()

function controls(){
 for(const id of ['huntInput','huntArea','huntZ','pixelScale','rematch','placeRoute','mapFit','storeRoute'])$('#'+id).disabled=busy
 $('#storeRoute').disabled=busy||!points.length
 $('#rematch').disabled=$('#placeRoute').disabled=busy||!points.length
 for(const id of ['playFilm','seekFilm','speedFilm'])$('#'+id).disabled=busy||(!saved&&!ready())
 $('#fileVideo').disabled=busy
 $('#trace').disabled=busy||!box||!ready()
 $('#stopTrace').hidden=!busy
 $('#traceProgress').hidden=!busy
 $('#splitTrail').disabled=busy||saved||!points.length;$('#saveTrail').disabled=busy||!points.length
 $('#saveMovie').disabled=busy||!points.length||!window.MediaRecorder||!trail.captureStream
}
function reset(){
 points=[];groups=[];active=-1;$('#segments').replaceChildren()
 controls();paint(0)
}
$('#openRoutes').onclick=()=>page('routes')
$('#routeBack').onclick=()=>$('#home').click()
$('#fileVideo').onchange=e=>{
 const file=e.target.files[0]
 if(!file)return
 pauseRoute();saved=false;placing=false;camera=null;$('#routes').classList.remove('savedLap');reset();box=null;crop.hidden=true
 if(url)URL.revokeObjectURL(url)
 url=URL.createObjectURL(file)
 $('#routeName').value=file.name.replace(/\.[^.]+$/,'').slice(0,72);video.src=url;$('#filmName').textContent=file.name
 note.textContent='Loading video…';controls()
}
video.onerror=()=>{note.textContent='Cannot decode this file. Try H.264 MP4 or VP9 WebM.';controls()}
video.onloadedmetadata=()=>{
 scene.style.aspectRatio=video.videoWidth+'/'+video.videoHeight
 $('#emptyFilm').hidden=true;seek.max=video.duration;seek.value=0
 video.playbackRate=+$('#speedFilm').value
 note.textContent=ready()?'Draw the minimap box on the video.':'Use a recording with a finite duration.'
 controls()
}
scene.onpointerdown=e=>{
 if(busy||!ready()||e.button!==0)return
 video.pause();scene.setPointerCapture(e.pointerId);origin=point(e)
}
scene.onpointermove=e=>{
 if(!origin)return
 const [x,y]=point(e),[u,v]=origin
 crop.hidden=false
 Object.assign(crop.style,{left:100*Math.min(x,u)+'%',top:100*Math.min(y,v)+'%',width:100*Math.abs(x-u)+'%',height:100*Math.abs(y-v)+'%'})
}
scene.onpointercancel=()=>{origin=null;crop.hidden=true;box=null;controls()}
scene.onpointerup=e=>{
 if(!origin)return
 scene.onpointermove(e)
 const [x,y]=point(e),[u,v]=origin,w=video.videoWidth,h=video.videoHeight
 origin=null
 const width=Math.abs(x-u)*w,height=Math.abs(y-v)*h
 box=Math.min(width,height)>=48?[Math.min(x,u)*w,Math.min(y,v)*h,width,height]:null
 note.textContent=box?Math.round(width)+' × '+Math.round(height)+' px · Ready to trace':'Box too small. Select at least 48 × 48 pixels.'
 reset()
}
$('#playFilm').onclick=()=>{
 if(placing){placing=false;camera=null;refresh()}
 if(!saved)return video.paused?video.play():video.pause()
 if(playing)return pauseRoute()
 if(clock>=+seek.max)jump(0)
 stamp=performance.now();playing=true;$('#playFilm').textContent='Pause';requestAnimationFrame(tick)
}
$('#routeBack').addEventListener('click',pauseRoute)
video.onplay=()=>$('#playFilm').textContent='Pause'
video.onpause=()=>$('#playFilm').textContent='Play'
$('#speedFilm').onchange=e=>video.playbackRate=+e.target.value
seek.oninput=()=>jump(+seek.value)
video.ontimeupdate=()=>{
 if(saved)return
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
$('#stopTrace').onclick=()=>{abort=true}
$('#trace').onclick=async()=>{
 camera=null;placing=false;video.pause();reset();busy=true;abort=false;controls()
 let last,prev,texture,frames=0
 const duration=video.duration
 try{
  for(let i=0;i<Math.ceil(duration*2.5)&&!abort;i++){
   const t=i*.4
   await seekFrame(t)
   reader.drawImage(video,...box,0,0,96,96)
   const image=reader.getImageData(0,0,96,96),shift=last&&mapShift(last,image.data)
   const p={t,x:shift?prev.x+shift.x:0,y:shift?prev.y+shift.y:0,cut:!shift}
   if(shift&&shift.x===0&&shift.y===0){
    p.since=prev.since??prev.t
    p.pause=t-p.since>=2&&prev.t-p.since<2
   }
   if(frames<1200&&(!texture||p.cut||Math.hypot(p.x-texture.x,p.y-texture.y)>20)){
    p.image=image;texture=p;frames++
   }
   points.push(p);prev=p;last=image.data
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
   button.textContent=(groups.length+1)+' · '+time(p.t)
   button.onclick=()=>{if(!busy)jump(p.t)}
   list.append(button);groups.push({start:p.t,items:[],button})
  }
  groups.at(-1).items.push(p)
 }
}
$('#splitTrail').onclick=()=>{
 const p=points.findLast(p=>p.t<=video.currentTime+.001)
 if(!p)return
 if(p.manual){p.manual=false;p.cut=false;delete p.anchor}
 else if(!p.cut){
  if(!p.image){
   reader.drawImage(video,...box,0,0,96,96)
   p.image=reader.getImageData(0,0,96,96)
  }
  const first=selected()
  if(first?.anchor){const [x,y]=world(p,first);p.anchor={...first.anchor,x,y}}
  p.manual=true;p.cut=true
 }
 regroup();paint(video.currentTime)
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
 pen.imageSmoothingEnabled=false
 for(const p of group.items)if(p.image){
  reader.putImageData(p.image,0,0)
  const [x,y]=xy(p)
  pen.drawImage(sample,x-48*k*ratio,y-48*k,96*k*ratio,96*k)
 }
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
 if(active!==index){
  if(active>=0)camera=null
  groups[active]?.button.classList.remove('active');active=index;group.button.classList.add('active')
  backdrop(group)
 }
 ctx.drawImage(layer,0,0,720,540)
 const path=group.items
 let current=path[0]
 ctx.beginPath()
 for(const p of path){if(p.t>t+.001)break;current=p;ctx.lineTo(...xy(p))}
 ctx.lineJoin='round';ctx.strokeStyle='#071721';ctx.lineWidth=8;ctx.stroke()
 ctx.strokeStyle='#63ffe2';ctx.lineWidth=4;ctx.stroke()
 function marker(p,color,r){
  ctx.beginPath();ctx.arc(...xy(p),r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#09111c';ctx.stroke()
 }
 for(const p of path)if(p.pause&&p.t<=t)marker(p,'#ffbc53',7)
 marker(path[0],'white',6);marker(current,'#63ffe2',10)
 $('#splitTrail').textContent=current.manual?'Undo split':'Split here'
 const label='Section '+(index+1)+' / '+groups.length
 ctx.fillStyle='#061323aa';ctx.fillRect(0,0,720,38);ctx.fillStyle='white';ctx.fillText(label,18,28);ctx.fillText(time(t),630,28)
 $('#routeStats').textContent=label
 const first=path[0]
 hint.textContent=first.anchor?(first.anchor.manual?'Placed':'Estimated')+' · '+world(current,first).map(Math.round).join(', ')+' · Z'+first.anchor.z+' · Scroll to zoom, drag to pan':'Video map · Unmatched. Select a hunt and floor, then Match section.'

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
 const stream=trail.captureStream(15),chunks=[]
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
   await new Promise(r=>setTimeout(r,66))
  }while(movieTime<end&&!abort)
  recorder.stop();await stopped
  if(!abort)download(new Blob(chunks,{type:'video/webm'}),'Hunting-route.webm')
  note.textContent=abort?'Export cancelled.':'Replay exported.'
 }catch{note.textContent='Video export unavailable. Save a PNG instead.'}
 finally{stream.getTracks().forEach(t=>t.stop());busy=false;controls();paint(previous)}
}
reset()
})()
