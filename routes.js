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
function controls(){
 for(const id of ['playFilm','seekFilm','speedFilm'])$('#'+id).disabled=busy||!ready()
 $('#fileVideo').disabled=busy
 $('#trace').disabled=busy||!box||!ready()
 $('#stopTrace').hidden=!busy
 $('#traceProgress').hidden=!busy
 $('#splitTrail').disabled=$('#saveTrail').disabled=busy||!points.length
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
 video.pause();reset();box=null;crop.hidden=true
 if(url)URL.revokeObjectURL(url)
 url=URL.createObjectURL(file)
 video.src=url;$('#filmName').textContent=file.name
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
$('#playFilm').onclick=()=>video.paused?video.play():video.pause()
video.onplay=()=>$('#playFilm').textContent='Pause'
video.onpause=()=>$('#playFilm').textContent='Play'
$('#speedFilm').onchange=e=>video.playbackRate=+e.target.value
seek.oninput=()=>{video.currentTime=+seek.value;paint(+seek.value)}
video.ontimeupdate=()=>{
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
 video.pause();reset();busy=true;abort=false;controls()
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
   button.onclick=()=>{if(!busy){video.currentTime=p.t;paint(p.t)}}
   list.append(button);groups.push({start:p.t,items:[],button})
  }
  groups.at(-1).items.push(p)
 }
}
$('#splitTrail').onclick=()=>{
 const p=points.findLast(p=>p.t<=video.currentTime+.001)
 if(!p)return
 if(p.manual){p.manual=false;p.cut=false}
 else if(!p.cut){
  if(!p.image){
   reader.drawImage(video,...box,0,0,96,96)
   p.image=reader.getImageData(0,0,96,96)
  }
  p.manual=true;p.cut=true
 }
 regroup();paint(video.currentTime)
}
const layer=document.createElement('canvas')
layer.width=720;layer.height=540
const pen=layer.getContext('2d')
let xy
function backdrop(group){
 pen.fillStyle='#0a111d';pen.fillRect(0,0,720,540)
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
 for(const p of group.items){
  left=Math.min(left,p.x);right=Math.max(right,p.x);top=Math.min(top,p.y);bottom=Math.max(bottom,p.y)
 }
 const ratio=box[2]/box[3],k=Math.min(660/((right-left+96)*ratio),460/(bottom-top+96))
 xy=p=>[360+(p.x-(left+right)/2)*k*ratio,270+(p.y-(top+bottom)/2)*k]
 pen.imageSmoothingEnabled=false
 for(const p of group.items)if(p.image){
  reader.putImageData(p.image,0,0)
  const [x,y]=xy(p)
  pen.drawImage(sample,x-48*k*ratio,y-48*k,96*k*ratio,96*k)
 }
 pen.fillStyle='#06132377';pen.fillRect(0,0,720,540)
 pen.beginPath()
 for(const p of group.items)pen.lineTo(...xy(p))
 pen.strokeStyle='#e1f2ff88';pen.lineWidth=3;pen.stroke()
}
function paint(t){
 ctx.fillStyle='#09111c';ctx.fillRect(0,0,720,540)
 ctx.font='bold 20px system-ui';ctx.fillStyle='#bed1e1'
 if(!groups.length){
  ctx.fillText('Your minimap trail will appear here',185,275)
  $('#routeStats').textContent='Waiting for trace';return
 }
 const index=Math.max(0,groups.findLastIndex(g=>g.start<=t+.001)),group=groups[index]
 if(active!==index){
  groups[active]?.button.classList.remove('active');active=index;group.button.classList.add('active')
  backdrop(group)
 }
 ctx.drawImage(layer,0,0)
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
 ctx.fillStyle='white';ctx.fillText(label,18,28);ctx.fillText(time(t),630,28)
 $('#routeStats').textContent=label
}
function download(blob,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('#saveTrail').onclick=()=>{
 paint(groups[active].items.at(-1).t)
 const name='Hunt-section-'+(active+1)+'.png'
 trail.toBlob(blob=>download(blob,name))
 paint(video.currentTime)
}
$('#saveMovie').onclick=async()=>{
 video.pause();busy=true;abort=false;controls()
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
 finally{stream.getTracks().forEach(t=>t.stop());busy=false;controls();paint(video.currentTime)}
}
reset()
})()
