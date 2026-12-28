const bookKey='ff.bestiary.v1',bookIndex=new Map(bestiaryCatalog.map(row=>[row[0].toLowerCase(),row]))
for(const [name,d] of species)if(!bookIndex.has(name.toLowerCase()))bookIndex.set(name.toLowerCase(),[name,'Other spawns',d])
const bookRows=[...bookIndex.values()].sort((a,b)=>a[0].localeCompare(b[0]))
// The Cyclopedia displays 15 classes on page one and six on page two.
const bookClasses=['Amphibic','Aquatic','Bird','Construct','Demon','Dragon','Elemental','Extra Dimensional','Fey','Giant','Human','Humanoid','Inkborn','Lycanthrope','Magical',
 'Mammal','Plant','Reptile','Slime','Undead','Vermin','Other spawns']
const bookSequence=new Map(bookClasses.map(group=>[group,bookRows.filter(r=>r[1]===group)
 .sort((a,b)=>(a[6]??Infinity)-(b[6]??Infinity))]))
const bookPositions=new Map([...bookSequence.values()].flat().map((row,i)=>[row,i]))
const bookName=n=>bookIndex.get(n.toLowerCase())?.[0]||n
const bookDifficulty=(name,d)=>bookIndex.get(name.toLowerCase())?.[2]??d
const bookStatus=t=>$('#bookStatus').textContent=t
let bookData={},bookReturn=false
function bookBadge(name){
 const item=bookData[bookName(name)]
 return item?(item.stage===3?'✓ ':item.stage+'/3 · '):''
}
function bookAccept(name,known,unknown){
 const mode=$('#bookMode').value,item=bookData[bookName(name)]
 if(mode==='off'||(!known&&!unknown)||(!item&&mode==='partial'))return true
 return known?item?.stage===3:item?.stage!==3
}
function bookValidate(data){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error()
 for(const [name,item] of Object.entries(data)){
  if(!bookIndex.has(name.toLowerCase())||bookName(name)!==name||![0,1,2,3].includes(item.stage)||
     (item.kills!=null&&(!Number.isSafeInteger(item.kills)||item.kills<0)))throw Error()
 }
 return data
}
function bookSave(data){
 try{localStorage.setItem(bookKey,JSON.stringify(bookValidate(data)))}
 catch{bookStatus('Could not save. Check storage and entries.');return false}
 bookData=data
 bookStatus('Saved locally.')
 bookTotals()
 return true
}
function bookTotals(){
 const items=Object.values(bookData),count=items.filter(v=>v.stage===3).length
 $('#bookCount').textContent=$('#bookTotal').textContent=count+' complete · '+items.length+' recorded'
}
function bookMode(mode){
 $('#bookMode').value=$('#bookPolicy').value=mode
 try{localStorage.setItem(bookKey+'.mode',mode)}catch{bookStatus('Could not save filter preference.')}
 if(clues.length)update()
}
$('#bookPolicy').innerHTML=$('#bookMode').innerHTML
$('#bookMode').onchange=$('#bookPolicy').onchange=e=>bookMode(e.target.value)
try{
 bookData=bookValidate(JSON.parse(localStorage.getItem(bookKey)||'{}'))
 bookMode(localStorage.getItem(bookKey+'.mode')||'partial')
}catch{bookStatus('Could not read local progress.')}
bookTotals()
for(const group of bookClasses)$('#bookClass').add(new Option(group+' · '+bookSequence.get(group).length,group))
for(const [name] of bookRows)$('#bookNames').append(new Option(name,name))
function bookStages(value){
 const el=document.createElement('select')
 for(const [i,t] of ['Unrecorded','0 / 3','1 / 3','2 / 3','✓ Complete'].entries())el.add(new Option(t,i-1))
 el.value=value??-1
 return el
}
function bookRender(){
 const grid=$('#bookGrid'),term=$('#bookFind').value.toLowerCase().trim(),group=$('#bookClass').value,state=$('#bookState').value
 grid.replaceChildren()
 const rows=bookRows.filter(([name,family])=>{
  const item=bookData[name]
  return (!group||family===group)&&name.toLowerCase().includes(term)&&(!state||state===(item?item.stage===3?'done':'started':'blank'))
 })
 const sort=$('#bookSort').value
 const value=([name,family,d])=>sort==='stage'?(bookData[name]?.stage??-1):sort==='kills'?(bookData[name]?.kills??-1):d
 if(sort!=='name')rows.sort((a,b)=>sort==='class'?bookPositions.get(a)-bookPositions.get(b):sort==='reverse'?b[0].localeCompare(a[0]):value(b)-value(a))
 $('#bookResults').textContent=rows.length+' creatures'
 let lastGroup
 for(const [name,family,d,first,second,target,id] of rows){
  if(sort==='class'&&family!==lastGroup){
   const heading=document.createElement('h3')
   heading.style.cssText='grid-column:1/-1;margin:14px 0 0;color:#83e7d2'
   const groupRows=bookSequence.get(family)
   heading.textContent=family+' · '+groupRows.filter(r=>bookData[r[0]]?.stage===3).length+' / '+groupRows.length+' complete'
   grid.append(heading);lastGroup=family
  }
  const card=document.createElement('article'),title=document.createElement('b'),info=document.createElement('small')
  const item=bookData[name],stage=bookStages(item?.stage),kills=document.createElement('input')
  title.textContent=name;info.textContent=family+' · '+(levels[d]||'unrated')+(!id&&family!=='Other spawns'?' · Order unverified':'')
  kills.type='number';kills.min=0;kills.placeholder=target?'Kills / '+target:'Kills';kills.value=item?.kills??''
  kills.setAttribute('aria-label',name+' kills');stage.setAttribute('aria-label',name+' stage')
  if(target)kills.title='Unlocks at '+[first,second,target].join(' / ')+' kills'
  function commit(change){
   const data={...bookData},count=kills.value===''?null:Number(kills.value)
   if(count!==null&&(!Number.isSafeInteger(count)||count<0)){bookStatus('Enter whole kills, zero or higher.');return}
   if(change&&+stage.value<0)delete data[name]
   else{
    if(!change&&count!==null&&target)stage.value=[first,second,target].filter(n=>count>=n).length
    if(+stage.value<0)stage.value=0
    data[name]={stage:+stage.value,kills:change&&target?null:count}
   }
   if(bookSave(data)){
    kills.value=data[name]?.kills??''
    card.classList.toggle('complete',data[name]?.stage===3)
    if(state||['stage','kills'].includes($('#bookSort').value))bookRender()
   }
  }
  stage.onchange=()=>commit(true);kills.onchange=()=>commit(false)
  card.classList.toggle('complete',item?.stage===3)
  card.append(portrait(name),title,info,stage,kills);grid.append(card)
 }
}
for(const id of ['bookFind','bookClass','bookState','bookSort'])$('#'+id).oninput=bookRender
$('#mapBook').onclick=$('#openBook').onclick=e=>{
 bookReturn=e.currentTarget.id==='mapBook'
 page('book');bookRender()
}
$('#bookBack').onclick=()=>{
 stopBook()
 if(clues.length)update()
 if(bookReturn)page('finderPage');else $('#home').click()
}
$('#bookExport').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(bookData,null,2)],{type:'application/json'}))
 a.download='Bestiary-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('#bookImport').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 try{
  const data=bookValidate(JSON.parse(await file.text()))
  if(confirm('Merge '+Object.keys(data).length+' entries? Matching names will be replaced.')&&bookSave({...bookData,...data}))bookRender()
 }catch{bookStatus('Invalid Bestiary progress file.')}
 e.target.value=''
}
const bookHost=window.chrome?.webview,bookVideo=$('#bookVideo'),preview=$('#bookPreview')
let bookSource,bookRect,bookDrag,bookTimer,bookPending=false,bookStagesRead,bookSession=0
const bookFeed=()=>$('#bookFeed').value
$('#bookFeed').onchange=()=>{
 $('#discordHelp').hidden=bookFeed()!=='Discord'
 $('#bookCam').textContent='Connect '+bookFeed()
}
function stopBook(){
 bookSession++;clearInterval(bookTimer);clearInterval(bookDetectTimer)
 bookManual=false;bookKind='';bookDrag=null;$('#bookHint').textContent='';$('#bookScan').disabled=false
 if(bookFeed()==='OBS'&&(bookSource===bookVideo||bookPending))bookHost?.postMessage('obs-release')
 bookPending=false
 bookVideo.srcObject?.getTracks().forEach(t=>t.stop())
 bookVideo.srcObject=null;bookSource?.close?.();bookSource=null
 $('#bookResolution').textContent='';preview.hidden=true;$('#bookFeed').disabled=false;$('#bookCam').textContent='Connect '+bookFeed()
 $('#bookReview').replaceChildren();finishSweep()
}
addEventListener('pagehide',stopBook)
function bookFrame(){
 if(!bookSource)return
 const g=preview.getContext('2d')
 g.drawImage(bookSource,0,0,preview.width,preview.height)
 const visible=bookKind==='grid'||bookKind==='manual'
 const resolution=(bookSource===bookVideo?bookFeed():'Image')+' · '+preview.width+' × '+preview.height
 const size=visible?' · Grid '+Math.round(bookRect[2])+' × '+Math.round(bookRect[3]):''
 const tip=bookSource===bookVideo&&visible&&bookRect[2]<530?' · Small text. Maximize the source or try a 1080p stream.':''
 const label=resolution+size+tip
 if($('#bookResolution').textContent!==label)$('#bookResolution').textContent=label
 if(!visible)return
 const [x,y,w,h]=bookRect
 g.strokeStyle='#6fffe2';g.lineWidth=2
 for(let i=0;i<15;i++)g.strokeRect(x+i%5*w/5,y+Math.floor(i/5)*h/3,w/5,h/3)
}
function resetBookRect(){
 const w=preview.width,h=preview.height,k=w/1920
 bookRect=[w/2-327*k,h/2-195.5*k,660*k,375*k]
 bookFrame()
}
function showBook(source){
 bookSource=source;preview.width=source.videoWidth||source.width;preview.height=source.videoHeight||source.height
 preview.hidden=false;resetBookRect()
 try{const saved=JSON.parse(localStorage.getItem('book.crop.'+preview.width+'x'+preview.height));if(saved)bookRect=saved}catch{}
 bookStatus('');checkBookHeader()
 if(source===bookVideo)bookDetectTimer=setInterval(()=>{if(!sweep)checkBookHeader()},1500)
 if(source===bookVideo)bookTimer=setInterval(bookFrame,250)
}
$('#bookDefault').onclick=()=>{if(sweep||!bookSource)return;manualBook();resetBookRect();rememberBookRect()}
function rememberBookRect(){try{localStorage.setItem('book.crop.'+preview.width+'x'+preview.height,JSON.stringify(bookRect))}catch{}}
const bookPoint=e=>[e.offsetX*preview.width/preview.clientWidth,e.offsetY*preview.height/preview.clientHeight]
preview.onpointerdown=e=>{if(sweep)return;preview.setPointerCapture(e.pointerId);bookDrag=bookPoint(e)}
preview.onpointermove=e=>{
 if(!bookDrag)return
 const [a,b]=bookDrag,[x,y]=bookPoint(e)
 if(Math.abs(a-x)>100&&Math.abs(b-y)>60){manualBook();bookRect=[Math.min(a,x),Math.min(b,y),Math.abs(a-x),Math.abs(b-y)];bookFrame()}
}
preview.onpointerup=preview.onpointercancel=()=>{bookDrag=null;rememberBookRect()}
$('#bookShot').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 stopBook();e.target.value=''
 const session=bookSession
 try{const bitmap=await createImageBitmap(file);if(session===bookSession)showBook(bitmap);else bitmap.close()}
 catch{bookStatus('Cannot open image.')}
}
bookVideo.onresize=()=>{
 if(bookSource!==bookVideo||!bookVideo.videoWidth)return
 preview.width=bookVideo.videoWidth;preview.height=bookVideo.videoHeight
 bookManual=false;checkBookHeader()
}
async function openBookDiscord(){
 const session=bookSession
 let stream
 try{
  if(!navigator.mediaDevices?.getDisplayMedia)throw Error('Window sharing unavailable.')
  stream=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'window',frameRate:{ideal:5}},audio:false,monitorTypeSurfaces:'exclude'})
  if(session!==bookSession)throw Error('Cancelled.')
  const track=stream.getVideoTracks()[0],label=track?.label?.trim()||''
  const generic=!label||/^(window|ventana|janela)(?:$|[: #_-])/i.test(label)
  if(track?.getSettings().displaySurface!=='window'||(!/discord/i.test(label)&&(!generic||/tibia|fiend.?finder/i.test(label))))throw Error('Select the Discord pop-out window only.')
  if(!confirm('Is this the Discord pop-out you have permission to scan? Captured progress will be saved to your local Bestiary.'))throw Error('Cancelled.')
  await playBookFeed(stream,session)
 }catch(e){
  stream?.getTracks().forEach(t=>t.stop())
  if(session===bookSession){stopBook();bookStatus('Discord · '+e.message)}
 }
}
async function playBookFeed(stream,session){
 if(session!==bookSession){stream.getTracks().forEach(t=>t.stop());return}
 bookVideo.srcObject=stream
 stream.getVideoTracks()[0].onended=()=>{if(session===bookSession){stopBook();bookStatus(bookFeed()+' ended.')}}
 await bookVideo.play()
 if(session===bookSession){showBook(bookVideo);bookPending=false;$('#bookCam').textContent='Disconnect '+bookFeed();if(sweepWanted)startSweep()}
}
async function openBookCamera(){
 const session=bookSession
 try{
  const devices=await navigator.mediaDevices.enumerateDevices()
  const obs=devices.find(d=>d.kind==='videoinput'&&/^OBS Virtual Camera(?:$|\s*\()/i.test(d.label)&&d.deviceId&&d.deviceId!=='default')
  if(!obs)throw Error('Start OBS Virtual Camera and check camera permissions.')
  if(session!==bookSession)return
  const stream=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:obs.deviceId},width:{ideal:1920},height:{ideal:1080}},audio:false})
  await playBookFeed(stream,session)
 }catch(e){if(session===bookSession){stopBook();bookStatus('OBS unavailable. '+e.message)}}
}
$('#bookCam').onclick=()=>{
 if(bookSource===bookVideo||bookPending){stopBook();bookStatus('Disconnected.');return}
 if(!bookHost)return bookStatus('Use the Live EXE for Windows OCR.')
 stopBook();bookPending=true;$('#bookFeed').disabled=true;$('#bookCam').textContent='Cancel'
 if(bookFeed()==='Discord'){bookStatus('Select the Discord pop-out window.');openBookDiscord();return}
 bookStatus('Waiting for OBS approval…');bookHost.postMessage('book-request')
}
bookHost?.addEventListener('message',async e=>{
 if(e.data==='book-ready'){if(bookPending&&bookFeed()==='OBS')openBookCamera();else bookHost.postMessage('obs-release')}
 if(e.data==='book-denied'&&bookFeed()==='OBS'){stopBook();bookStatus('Camera permission unavailable.')}
 if(e.data==='book-error'){bookStagesRead=null;if(sweep)stopBook();bookStatus('Windows OCR unavailable. Check installed OCR languages.')}
 if(typeof e.data==='string'&&e.data.startsWith('book-result:')&&bookStagesRead){
  const scan=bookStagesRead,names=JSON.parse(e.data.slice(12))
  const order=bookPageOrder(names,!!scan.run)
  const visual=scan.run||!order.length?await bookVisualOrder(scan.colors,!!scan.run):[]
  const page=order.length?order:visual
  scan.visual=visual
  if(bookStagesRead!==scan)return
  bookStagesRead=null
  if(scan.run)processSweep(scan,names,order,page)
  else if(scan.session===bookSession)bookReview(names,scan.stages,page)
 }
})
function bookReadGrid(){
 const [left,top,w,h]=bookRect
 const frame=document.createElement('canvas');frame.width=660;frame.height=375
 const ctx=frame.getContext('2d',{willReadFrequently:true})
 ctx.drawImage(bookSource,left,top,w,h,0,0,660,375)
 const strip=document.createElement('canvas');strip.width=640;strip.height=1440
 const g=strip.getContext('2d'),stages=[],colors=[]
 g.fillStyle='white';g.fillRect(0,0,640,1440)
 for(let i=0;i<15;i++){
  const x=i%5*132,y=Math.floor(i/5)*125
  g.drawImage(frame,x+3,y+2,120,14,16,i*96+20,480,56)
  colors.push(bookColors(ctx.getImageData(x+35,y+43,56,34).data))
  const p=ctx.getImageData(x+43,y+89,40,16).data
  let green=0
  const digit=[]
  for(let j=0;j<p.length;j+=4){
   if(p[j+1]>95&&p[j+1]>p[j]*1.45&&p[j+1]>p[j+2]*1.4)green++
   if(j/4%40<14&&p[j]>130)digit.push([j/4%40,Math.floor(j/160)])
  }
  let stage=-1
  if(green>=6)stage=3
  else if(digit.length>=10){
   const min=Math.min(...digit.map(p=>p[1])),mid=digit.filter(p=>p[1]>=min+2&&p[1]<=min+5).map(p=>p[0])
   const width=Math.max(...mid)-Math.min(...mid)
   if(mid.length)stage=width<=2?1:mid.length>=14?0:2
  }
  if(w<530&&stage!==3){
   let mass=0,span=0
   for(let col=2;col<14;col++){
    let brightness=0
    for(let r=0;r<16;r++)brightness+=Math.max(0,p[(40*r+col)*4]-95)
    mass+=brightness
    if(brightness>70)span++
   }
   if(mass>650)stage=span<=4?1:mass>1750?0:2
  }
  stages.push(stage)
 }
 const pixels=g.getImageData(0,0,640,1440)
 for(let i=0;i<pixels.data.length;i+=4)pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=pixels.data[i]>110&&pixels.data[i]<240?0:255
 g.putImageData(pixels,0,0)
 return {stages,colors,png:strip.toDataURL().split(',')[1]}
}
$('#bookScan').onclick=()=>{
 if(!bookHost)return bookStatus('Use the Live EXE for Windows OCR.')
 if(!bookSource)return bookStatus('Connect a feed or select a screenshot first.')
 if(bookStagesRead)return
 if(!bookManual){checkBookHeader();if(bookKind!=='grid')return}
 const {stages,colors,png}=bookReadGrid()
 bookStagesRead={stages,colors,session:bookSession};bookStatus('Reading names locally…')
 $('#bookReview').replaceChildren()
 bookHost.postMessage('book-read:'+png)
}
const bookClean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
function bookGuess(raw,all=false){
 const key=bookClean(raw)
 if(!key||key==='unknown')return ''
 const names=bookRows.filter(r=>all||!$('#bookClass').value||r[1]===$('#bookClass').value).map(r=>r[0])
 const exact=names.find(n=>bookClean(n)===key)
 if(exact&&!raw.includes('..'))return exact
 if(key.length<5)return ''
 const possible=names.filter(n=>{
  const v=bookClean(n)
  return v.startsWith(key)||(key.length===v.length&&[...key].filter((c,i)=>v[i]!==c).length===1)
 })
 return possible.length===1?possible[0]:''
}
function bookReview(names,stages,order=bookPageOrder(names),review=false){
 const box=$('#bookReview'),items=[]
 box.replaceChildren()
 names.forEach((raw,i)=>{
  if(!review&&!raw.trim()&&stages[i]<0)return
  const row=document.createElement('div'),name=document.createElement('input'),stage=bookStages(stages[i]),apply=document.createElement('input')
  row.className='bar';name.setAttribute('list','bookNames');name.placeholder='Choose name'
  const guess=bookGuess(raw),expected=order[i]?.[0]
  const inferred=expected&&expected!==guess&&stages[i]>=0&&(!guess||bookClean(expected).startsWith(bookClean(guess)))
  name.value=review?expected:inferred?expected:guess;apply.type='checkbox'
  apply.checked=!review&&!inferred&&!!name.value&&stages[i]>=0&&bookClean(name.value)===bookClean(raw)&&!raw.includes('..')&&names.filter(n=>bookClean(n)===bookClean(raw)).length===1
  name.oninput=stage.onchange=()=>{apply.checked=true}
  row.append(apply,inferred?'Suggested · ':'','#'+(i+1)+' · '+(raw.trim()||'Unreadable'),name,stage)
  box.append(row);items.push({apply,name,stage})
 })
 if(!items.length)return bookStatus('No names found. Adjust the grid or try a clearer frame.')
 const save=document.createElement('button');save.textContent='Save checked entries'
 save.onclick=()=>{
  const changes=new Map()
  for(const {apply,name,stage} of items)if(apply.checked){
   const entry=bookIndex.get(name.value.trim().toLowerCase())
   if(!entry||+stage.value<0||changes.has(entry[0]))return bookStatus('Check for missing names, stages or duplicates.')
   changes.set(entry[0],+stage.value)
  }
  if(!changes.size)return bookStatus('Check at least one row.')
  const data={...bookData}
  for(const [name,stage] of changes)if(data[name]?.stage!==stage)data[name]={stage}
  if(bookSave(data)){box.replaceChildren();bookRender()}
 }
 box.append(save);bookStatus('Review names and stages. Check truncated names, especially Scouts. A changed stage replaces the saved count.')
}
function bookPageOrder(names,all=false){
 const votes=new Map()
 names.forEach((raw,i)=>{
  const name=bookGuess(raw,all)
  const row=bookIndex.get(name.toLowerCase())
  if(!row?.[6]||bookClean(name)!==bookClean(raw))return
  const group=bookSequence.get(row[1]).filter(r=>r[6])
  const offset=group.indexOf(row)-i
  if(offset<0)return
  const key=row[1]+'-'+offset
  if(!votes.has(key))votes.set(key,{rows:group.slice(offset,offset+15),count:0})
  votes.get(key).count++
 })
 const [a,b]=[...votes.values()].sort((x,y)=>y.count-x.count)
 return a&&a.count>=3&&a.count>(b?.count||0)?a.rows:[]
}

// Locate the purple Cyclopedia tab, then verify the Bestiary heading,
// green creature icon and adjacent tabs at the same UI scale.
function locateBook(source){
 const frame=document.createElement('canvas')
 const w=frame.width=source.videoWidth||source.width,h=frame.height=source.videoHeight||source.height
 const ctx=frame.getContext('2d')
 ctx.drawImage(source,0,0)
 const p=ctx.getImageData(0,0,w,h).data,mask=new Uint8Array(w*h)
 for(let i=0;i<mask.length;i++){
  const j=i*4,r=p[j],g=p[j+1],b=p[j+2]
  if(b-r>40&&b-g>60&&r-g>10)mask[i]=1
 }
 const todo=[]
 let best=null
 for(let i=0;i<mask.length;i++){
  if(!mask[i])continue
  let x=0,y=0,count=0
  todo.push(i);mask[i]=0
  while(todo.length){
   const a=todo.pop()
   count++;x+=a%w;y+=Math.floor(a/w)
   for(const b of [a-w,a+w,a-1,a+1])if(mask[b]){mask[b]=0;todo.push(b)}
  }
  if(count<30||count>4000)continue
  x=x/count+.5;y=y/count+.5
  const estimate=Math.sqrt(count/450)
  for(let step=Math.max(35,Math.floor(estimate*80));step<=Math.min(300,estimate*150);step++){
   const k=step/100
   if(x-244*k< -3||x+416*k>w+3||y+401*k>h+3)continue
   function fraction(dx,dy,width,height,test){
    let hits=0,n=0
    for(let j=Math.floor(y+dy*k);j<y+(dy+height)*k;j++)
     for(let a=Math.floor(x+dx*k);a<x+(dx+width)*k;a++){
      const t=(j*w+a)*4
      if(test(p[t],p[t+1],p[t+2]))hits++
      n++
     }
    return hits/n
   }
   const green=(r,g,b)=>g>r+16&&g>b+12
   const icon=fraction(-195,-7,18,18,green)
   if(icon<.06)continue
   const gold=fraction(22,-12,25,24,(r,g,b)=>r>145&&r>b+30&&g>95)
   const leaf=fraction(126,-9,16,19,green)
   if(gold<.18||leaf<.06)continue
   const white=(r,g,b)=>r>99&&Math.abs(r-b)<15
   const title=fraction(-135,-3,53,10,white)
   const margin=fraction(-157,-3,20,10,white)+fraction(-79,-3,20,10,white)
   if(title<.17||margin>.16)continue
   const score=icon+gold+leaf+title-margin
   if(!best||score>best.score)best={score,x,y,k,fraction}
  }
 }
 if(!best)return null
 const {x,y,fraction}=best
 const k=[.5,2/3,.75,1,1.25,1.5,2].find(s=>Math.abs(s-best.k)<(s===1?.026:.015))||best.k
 const parchment=(r,g,b)=>r>130&&r>b+14&&r>g&&g>b
 let cards=0
 for(let i=0;i<15;i++)if(fraction(-212+i%5*132,50+Math.floor(i/5)*125,60,60,parchment)>.32)cards++
 const kind=cards>=4?'menu':fraction(-104,61,153,15,(r,g,b)=>r>90&&r>b+40&&g>b+10)>.2?'detail':'grid'
 return {kind,rect:[Math.round(x-244*k),Math.round(y+26*k),660*k,375*k]}
}

let bookKind='',bookManual=false,bookDetectTimer
function checkBookHeader(){
 if(!bookSource||bookDrag||bookManual)return
 const found=locateBook(bookSource)
 bookKind=found?.kind||'missing'
 if(found)bookRect=found.rect
 $('#bookHint').textContent=({
  menu:'Bestiary menu detected. Open a category in Tibia to show the creatures.',
  detail:'Creature details detected. Go back to the creature grid before scanning.',
  grid:'Bestiary grid detected. Check alignment and scan this page.',
  missing:'Looking for the Bestiary header. Show the full menu bar or drag around the 5 × 3 creature grid.'
 })[bookKind]
 $('#bookScan').disabled=!!sweep||bookKind!=='grid'
 bookFrame()
}
$('#bookDetect').onclick=()=>{
 if(!bookSource)return bookStatus('Connect a feed or select an image first.')
 bookManual=false;checkBookHeader()
}
function manualBook(){
 if(sweep)return
 bookManual=true;bookKind='manual'
 $('#bookHint').textContent='Manual grid · Drag to adjust or use Detect Bestiary to resume automatic alignment.'
 $('#bookScan').disabled=false
}

// Compare hue distributions across a whole category page, never one sprite in isolation.
function bookColors(p){
 const bins=Array(12).fill(0)
 let total=0
 for(let i=0;i<p.length;i+=4){
  const r=p[i],g=p[i+1],b=p[i+2],max=Math.max(r,g,b),delta=max-Math.min(r,g,b)
  if(p[i+3]<128||delta<26)continue
  const hue=max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta
  bins[(Math.round(hue*2)+12)%12]+=delta;total+=delta
 }
 return total>180?bins.map(v=>v/total):null
}
const bookPalette=new Map()
async function bookVisualOrder(colors,all=false){
 const groups=new Map(),canvas=document.createElement('canvas')
 canvas.width=canvas.height=48
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 for(const row of bookRows){
  if(!row[6]||(!all&&$('#bookClass').value&&row[1]!==$('#bookClass').value))continue
  if(!groups.has(row[1]))groups.set(row[1],[])
  groups.get(row[1]).push(row)
  const name=row[0]
  if(!portraits[name]||bookPalette.has(name))continue
  try{
   const sprite=new Image();sprite.src=portraits[name];await sprite.decode()
   ctx.clearRect(0,0,48,48);ctx.drawImage(sprite,0,0,48,48)
   bookPalette.set(name,bookColors(ctx.getImageData(0,0,48,48).data))
  }catch{bookPalette.set(name,null)}
 }
 const ranks=[]
 for(const rows of groups.values()){
  rows.sort((a,b)=>bookPositions.get(a)-bookPositions.get(b))
  for(let offset=0;offset<rows.length;offset+=15){
   const page=rows.slice(offset,offset+15)
   let score=0,hits=0
   colors.forEach((color,i)=>{
    if(!color)return
    const ref=bookPalette.get(page[i]?.[0])
    if(!ref){score-=.25;return}
    const overlap=color.reduce((t,v,j)=>t+Math.min(v,ref[j]),0)
    if(overlap>.5)hits++
    score+=overlap
   })
   ranks.push({score,hits,page})
  }
 }
 const [a,b]=ranks.sort((a,b)=>b.score-a.score)
 return a?.hits>=4&&a.score>(b?.score||0)+1.4?a.page:[]
}

let sweep=null,sweepTimer,sweepWanted=false
const sweepLabel=t=>$('#sweepInfo').textContent=t
function sweepSummary(run,msg){
 sweepLabel(msg+' · '+run.pages.size+(run.pages.size===1?' page · ':' pages · ')+run.saved.size+' saved · '+run.review.size+' to review')
}
function finishSweep(){
 clearInterval(sweepTimer)
 sweepWanted=false
 $('#sweep').textContent='Start continuous scan'
 $('#bookCam').disabled=false;$('#bookShot').disabled=false
 $('#bookScan').disabled=false
 if(!sweep)return
 const run=sweep
 sweep=null
 sweepSummary(run,'Finished')
 if(run.review.size){
  const entries=[...run.review.values()]
  bookReview(entries.map(r=>r.raw),entries.map(r=>r.stage),entries.map(r=>[r.name]),true)
 }
 bookRender()
}
function startSweep(){
 sweepWanted=false
 $('#bookReview').replaceChildren()
 $('#bookCam').disabled=true;$('#bookShot').disabled=true
 $('#bookScan').disabled=true
 $('#sweep').textContent='Finish scan'
 bookManual=false
 sweep={saved:new Set(),review:new Map(),pages:new Set(),previous:'',last:''}
 sweepSummary(sweep,'Open a creature page')
 sweepTimer=setInterval(sweepTick,480)
 sweepTick()
}
$('#sweep').onclick=()=>{
 if(sweep||sweepWanted){stopBook();return}
 if(!bookHost)return bookStatus('Use the Live EXE for Windows OCR.')
 if(bookPending)return
 if(bookSource===bookVideo){startSweep();return}
 $('#bookCam').click()
 if(bookPending){sweepWanted=true;$('#sweep').textContent='Cancel scan'}
}
function sweepTick(){
 if(!sweep||bookStagesRead||bookDrag||bookVideo.readyState<2)return
 checkBookHeader()
 if(bookKind!=='grid'){
  sweep.previous='';sweep.last=''
  sweepSummary(sweep,'Waiting for a creature page')
  return
 }
 const {stages,colors,png}=bookReadGrid()
 if(!stages.some(v=>v>=0)){sweep.previous='';sweepSummary(sweep,'No stages detected · Check the grid');return}
 if(png===sweep.last&&sweep.lastStages===stages.join())return
 bookStagesRead={stages,colors,png,run:sweep}
 bookHost.postMessage('book-read:'+png)
}
function processSweep(scan,names,order,page){
 const run=scan.run
 if(!run||run!==sweep)return
 const {stages,colors}=scan
 // A whole page can survive compression even when individual titles disappear.
 // Only infer positions in fully indexed classes with a matching page boundary.
 const visual=scan.visual||[]
 const group=page.length&&bookSequence.get(page[0][1])
 const indexed=group&&group.every(r=>r[6])&&group.indexOf(page[0])%15===0
 const samePage=indexed&&visual.length===page.length&&visual.every((row,i)=>row===page[i])
 const similarity=page.map(([name],i)=>{
  const ref=bookPalette.get(name)
  return ref&&colors[i]?colors[i].reduce((s,v,j)=>s+Math.min(v,ref[j]),0):0
 })
 const guesses=names.map(raw=>bookGuess(raw,true))
 const conflict=guesses.some((guess,i)=>guess&&bookClean(guess)===bookClean(names[i])&&
  !bookClean(page[i]?.[0]||'').startsWith(bookClean(guess)))
 const strong=samePage&&!conflict&&similarity.filter(n=>n>.5).length>=Math.max(6,Math.ceil(page.length*.65))&&
  stages.slice(page.length).every(stage=>stage<0)
 const key=JSON.stringify([strong?null:names.map(bookClean),stages,page[0]?.[0]])
 if(run.previous!==key){
  run.previous=key
  sweepSummary(run,'Hold this page briefly')
  return
 }
 run.last=scan.png;run.lastStages=stages.join()
 if(run.pages.has(key)){sweepSummary(run,'Already scanned · Next page');return}
 const data={...bookData},saved=[],pending=[]
 names.forEach((raw,i)=>{
  const stage=stages[i],word=bookClean(raw)
  if(word==='unknown'||(!word&&stage<0))return
  const guess=guesses[i],expected=page[i]?.[0]
  const name=expected||guess
  const exact=guess&&word===bookClean(guess)&&!raw.includes('..')&&names.filter(t=>bookClean(t)===word).length===1
  const completeOrder=expected&&bookSequence.get(page[i][1]).every(r=>r[6])
  const aligned=completeOrder&&order.length&&expected&&(!guess||expected===guess||bookClean(expected).startsWith(bookClean(guess)))
  const overlap=similarity[i]||0
  const supported=strong&&expected&&(!guess||guess===expected||bookClean(expected).startsWith(bookClean(guess)))&&
   (overlap>.4||(!word&&!colors[i]&&similarity[i-1]>.5&&similarity[i+1]>.5))
  const reliable=supported||(exact&&(!expected||expected===guess))||(aligned&&guess===expected&&word.length>=5)||
   (aligned&&word.length>=5&&bookClean(expected).startsWith(word))||(!order.length&&completeOrder&&expected&&overlap>.72&&!guess)
  const prior=data[name]
  if(name&&stage>=0&&reliable&&(!prior||stage===prior.stage||(stage>prior.stage&&prior.kills==null))){
   if(!prior||stage>prior.stage){data[name]={stage};saved.push(name)}
   run.review.delete(name)
  }else if(!name||!prior||stage!==prior.stage){
   pending.push({name:name||'',raw,stage,i})
  }
 })
 if(saved.length&&!bookSave(data)){run.last='';return}
 run.pages.add(key)
 for(const name of saved)run.saved.add(name)
 for(const r of pending)run.review.set(r.name||key+'-'+r.i,r)
 sweepSummary(run,'Page captured · Next page')
 if(saved.length&&!$('#bookGrid').contains(document.activeElement))bookRender()
}
