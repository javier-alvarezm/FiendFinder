const bookKey='ff.bestiary.v1',bookIndex=new Map(bestiaryCatalog.map(row=>[row[0].toLowerCase(),row]))
for(const [name,d] of species)if(!bookIndex.has(name.toLowerCase()))bookIndex.set(name.toLowerCase(),[name,'Other spawns',d])
const bookRows=[...bookIndex.values()].sort((a,b)=>a[0].localeCompare(b[0]))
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
for(const group of [...new Set(bookRows.map(r=>r[1]))].sort())$('#bookClass').add(new Option(group,group))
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
 $('#bookResults').textContent=rows.length+' creatures'
 for(const [name,family,d,first,second,target] of rows){
  const card=document.createElement('article'),title=document.createElement('b'),info=document.createElement('small')
  const item=bookData[name],stage=bookStages(item?.stage),kills=document.createElement('input')
  title.textContent=name;info.textContent=family+' · '+(levels[d]||'unrated')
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
    if(state)bookRender()
   }
  }
  stage.onchange=()=>commit(true);kills.onchange=()=>commit(false)
  card.classList.toggle('complete',item?.stage===3)
  card.append(portrait(name),title,info,stage,kills);grid.append(card)
 }
}
for(const id of ['bookFind','bookClass','bookState'])$('#'+id).oninput=bookRender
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
function stopBook(){
 bookSession++;clearInterval(bookTimer)
 if(bookSource===bookVideo||bookPending)bookHost?.postMessage('obs-release')
 bookPending=false
 bookVideo.srcObject?.getTracks().forEach(t=>t.stop())
 bookVideo.srcObject=null;bookSource?.close?.();bookSource=null
 preview.hidden=true;$('#bookCam').textContent='Connect OBS'
 $('#bookReview').replaceChildren();bookStagesRead=null
}
addEventListener('pagehide',stopBook)
function bookFrame(){
 if(!bookSource)return
 const g=preview.getContext('2d')
 g.drawImage(bookSource,0,0,preview.width,preview.height)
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
 bookFrame();bookStatus('Check that all five columns and three rows line up, then scan.')
 if(source===bookVideo)bookTimer=setInterval(bookFrame,250)
}
$('#bookDefault').onclick=()=>{resetBookRect();rememberBookRect()}
function rememberBookRect(){try{localStorage.setItem('book.crop.'+preview.width+'x'+preview.height,JSON.stringify(bookRect))}catch{}}
const bookPoint=e=>[e.offsetX*preview.width/preview.clientWidth,e.offsetY*preview.height/preview.clientHeight]
preview.onpointerdown=e=>{preview.setPointerCapture(e.pointerId);bookDrag=bookPoint(e)}
preview.onpointermove=e=>{
 if(!bookDrag)return
 const [a,b]=bookDrag,[x,y]=bookPoint(e)
 if(Math.abs(a-x)>100&&Math.abs(b-y)>60){bookRect=[Math.min(a,x),Math.min(b,y),Math.abs(a-x),Math.abs(b-y)];bookFrame()}
}
preview.onpointerup=preview.onpointercancel=()=>{bookDrag=null;rememberBookRect()}
$('#bookShot').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 stopBook();e.target.value=''
 const session=bookSession
 try{const bitmap=await createImageBitmap(file);if(session===bookSession)showBook(bitmap);else bitmap.close()}
 catch{bookStatus('Cannot open image.')}
}
async function openBookCamera(){
 const session=bookSession
 try{
  const devices=await navigator.mediaDevices.enumerateDevices()
  const obs=devices.find(d=>d.kind==='videoinput'&&/^OBS Virtual Camera(?:$|\s*\()/i.test(d.label)&&d.deviceId&&d.deviceId!=='default')
  if(!obs)throw Error('Start OBS Virtual Camera and check camera permissions.')
  if(session!==bookSession)return
  const stream=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:obs.deviceId},width:{ideal:1920},height:{ideal:1080}},audio:false})
  if(session!==bookSession){stream.getTracks().forEach(t=>t.stop());return}
  bookVideo.srcObject=stream
  stream.getVideoTracks()[0].onended=()=>{if(session===bookSession){stopBook();bookStatus('OBS ended.')}}
  await bookVideo.play()
  if(session===bookSession){showBook(bookVideo);bookPending=false;$('#bookCam').textContent='Disconnect OBS'}
 }catch(e){if(session===bookSession){stopBook();bookStatus('OBS unavailable. '+e.message)}}
}
$('#bookCam').onclick=()=>{
 if(bookSource===bookVideo||bookPending){stopBook();bookStatus('Disconnected.');return}
 if(!bookHost)return bookStatus('Use the Live EXE for Windows OCR.')
 stopBook();bookPending=true;$('#bookCam').textContent='Cancel';bookStatus('Waiting for OBS approval…');bookHost.postMessage('book-request')
}
bookHost?.addEventListener('message',e=>{
 if(e.data==='book-ready'){if(bookPending)openBookCamera();else bookHost.postMessage('obs-release')}
 if(e.data==='book-denied'){stopBook();bookStatus('Camera permission unavailable.')}
 if(e.data==='book-error'){bookStagesRead=null;bookStatus('Windows OCR unavailable. Check installed OCR languages.')}
 if(typeof e.data==='string'&&e.data.startsWith('book-result:')&&bookStagesRead){
  bookReview(JSON.parse(e.data.slice(12)),bookStagesRead);bookStagesRead=null
 }
})
function bookReadGrid(){
 const [left,top,w,h]=bookRect
 const frame=document.createElement('canvas');frame.width=660;frame.height=375
 const ctx=frame.getContext('2d',{willReadFrequently:true})
 ctx.drawImage(bookSource,left,top,w,h,0,0,660,375)
 const strip=document.createElement('canvas');strip.width=640;strip.height=1440
 const g=strip.getContext('2d'),stages=[]
 g.fillStyle='white';g.fillRect(0,0,640,1440)
 for(let i=0;i<15;i++){
  const x=i%5*132,y=Math.floor(i/5)*125
  g.drawImage(frame,x+3,y+2,120,14,16,i*96+20,480,56)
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
  stages.push(stage)
 }
 const pixels=g.getImageData(0,0,640,1440)
 for(let i=0;i<pixels.data.length;i+=4)pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=pixels.data[i]>110&&pixels.data[i]<240?0:255
 g.putImageData(pixels,0,0)
 return {stages,png:strip.toDataURL().split(',')[1]}
}
$('#bookScan').onclick=()=>{
 if(!bookHost)return bookStatus('Use the Live EXE for Windows OCR.')
 if(!bookSource)return bookStatus('Connect OBS or select a screenshot first.')
 if(bookStagesRead)return
 const {stages,png}=bookReadGrid()
 bookStagesRead=stages;bookStatus('Reading names locally…')
 $('#bookReview').replaceChildren()
 bookHost.postMessage('book-read:'+png)
}
const bookClean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
function bookGuess(raw){
 const key=bookClean(raw)
 if(!key||key==='unknown')return ''
 const names=bookRows.filter(r=>!$('#bookClass').value||r[1]===$('#bookClass').value).map(r=>r[0])
 const exact=names.find(n=>bookClean(n)===key)
 if(exact&&!raw.includes('..'))return exact
 if(key.length<5)return ''
 const possible=names.filter(n=>{
  const v=bookClean(n)
  return v.startsWith(key)||(key.length===v.length&&[...key].filter((c,i)=>v[i]!==c).length===1)
 })
 return possible.length===1?possible[0]:''
}
function bookReview(names,stages){
 const box=$('#bookReview'),items=[],order=bookPageOrder(names)
 box.replaceChildren()
 names.forEach((raw,i)=>{
  if(!raw.trim()&&stages[i]<0)return
  const row=document.createElement('div'),name=document.createElement('input'),stage=bookStages(stages[i]),apply=document.createElement('input')
  row.className='bar';name.setAttribute('list','bookNames');name.placeholder='Choose name'
  const guess=bookGuess(raw),expected=order[i]?.[0]
  const inferred=expected&&expected!==guess&&stages[i]>=0&&(!guess||bookClean(expected).startsWith(bookClean(guess)))
  name.value=inferred?expected:guess;apply.type='checkbox'
  apply.checked=!inferred&&!!name.value&&stages[i]>=0&&bookClean(name.value)===bookClean(raw)&&!raw.includes('..')&&names.filter(n=>bookClean(n)===bookClean(raw)).length===1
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
function bookPageOrder(names){
 const votes=new Map()
 names.forEach((raw,i)=>{
  const name=bookGuess(raw)
  const row=bookIndex.get(name.toLowerCase())
  if(!row?.[6]||bookClean(name)!==bookClean(raw))return
  const group=bookRows.filter(r=>r[1]===row[1]&&r[6]).sort((a,b)=>a[6]-b[6])
  const offset=group.indexOf(row)-i
  if(offset<0)return
  const key=row[1]+'-'+offset
  if(!votes.has(key))votes.set(key,{rows:group.slice(offset,offset+15),count:0})
  votes.get(key).count++
 })
 const [a,b]=[...votes.values()].sort((x,y)=>y.count-x.count)
 return a&&a.count>=3&&a.count>(b?.count||0)?a.rows:[]
}
