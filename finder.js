const $=s=>document.querySelector(s),c=$('canvas'),g=c.getContext('2d'),img=new Image()
const X=31744,Y=30976,W=2560,H=2048,dirs=['east','southeast','south','southwest','west','northwest','north','northeast'],levels=['harmless','trivial','easy','medium','hard','challenging']
const towns={'Ab’Dendriel':[32732,31634],Ankrahmun:[33194,32853],Carlin:[32360,31782],Darashia:[33213,32454],Edron:[33217,31814],Farmine:[33023,31483],Issavi:[33921,31477],Kazordoon:[32649,31925],'Liberty Bay':[32317,32826],Marapur:[33842,32853],'Port Hope':[32594,32745],Rathleton:[33594,31899],Roshamuul:[33513,32363],Svargrond:[32212,31132],Thais:[32369,32241],Venore:[32957,32076],Yalahar:[32787,31276]}
let cx=32800,cy=31992,scale=.58,z=7,pin=null,clues=[],matches=[],focus=null,bounds=null,drag=null,zone=null
const say=t=>$('#status').textContent=t
function parse(raw){
 const s=raw.toLowerCase().replace(/[-–]/g,' ').replace(/\s+/g,' ').trim()
 const m=s.match(/\b(?:the )?(?:monster|creature|fiend) is (?:standing )?(?:(above you|below you|next to you|beside you)|(?:(?:on a (higher|lower) level |(very far|far) )?to the ((?:north|south)(?: ?(?:east|west))?|east|west)\b))/)
 if(!m)return null
 const diff=s.match(/difficulty level\s*["'“”]?([a-z]+)/)?.[1]||'unknown'
 if(diff!=='unknown'&&!levels.includes(diff))return null
 return {explicit:/difficulty level/.test(s),d:m[1]?-1:dirs.indexOf(m[4].replace(' ','')),range:m[1]?'near':m[3]||'close',floor:m[1]?.split(' ')[0]||m[2]||(m[3]?'any':'same'),diff}
}
function ranges(r){
 const n=+$('#limit').value
 return {near:[0,4],close:[5,100],far:[101,n-1],'very far':[n,4000]}[r.range]
}
function accepts(r,x,y){
 const dx=x-r.x,dy=y-r.y,dist=Math.max(Math.abs(dx),Math.abs(dy))
 return dist>=r.lo&&dist<=r.hi&&(r.d<0||(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8===r.d)
}
function floorOK(r,f){
 if(r.floor==='any')return true
 if(['above','higher'].includes(r.floor))return f<r.z
 if(['below','lower'].includes(r.floor))return f>r.z
 return f===r.z
}
function shape(r){
 const p=new Path2D()
 if(r.d<0){p.rect(r.x-4.5,r.y-4.5,9,9);return p}
 const a=r.d*Math.PI/4
 for(const [radius,sign] of [[r.hi+.5,1],[r.lo-.5,-1]])for(const i of [-1,0,1]){
 const t=a+sign*i*Math.PI/8,dx=Math.cos(t),dy=Math.sin(t),l=radius/Math.max(Math.abs(dx),Math.abs(dy))
 p.lineTo(r.x+dx*l,r.y+dy*l)
 }
 p.closePath();return p
}
let suggestions=[],choice=0
function recommend(){
 suggestions=[];choice=0
 if(!clues.length)return
 const spots=matches.flatMap(m=>m.spots)
 if(spots.length<2)return
 const last=clues.at(-1),edge=Number($('#limit').value)
 // Group spawn points by the message they would generate at a proposed origin.
 function score(name,x,y,f){
 if(x<X||x>=X+W||y<Y||y>=Y+H||clues.some(c=>c.x===x&&c.y===y&&c.z===f))return
 const buckets=new Uint32Array(48)
 let squares=0,worst=0
 for(const [a,b,z0] of spots){
 const dx=a-x,dy=b-y,r=Math.max(Math.abs(dx),Math.abs(dy))
 const dir=(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8
 const floorBand=Math.sign(z0-f)+1
 const key=r<=4?floorBand:r<=100?3+floorBand*8+dir:r<edge?27+dir:35+dir
 const n=++buckets[key];squares+=2*n-1;worst=Math.max(worst,n)
 }
 if(worst===spots.length)return
 const distance=Math.max(Math.abs(x-last.x),Math.abs(y-last.y))
 const gain=1-squares/(spots.length*spots.length)
 suggestions.push({name,x,y,f,gain,worst,size:spots.length,distance,score:gain/(1+distance/900)})
 }
 for(const [town,[x,y]] of Object.entries(towns))score(town,x,y,7)
 for(const r of [5,15,40,85,150])for(let i=0;i<8;i++){
 const angle=i*Math.PI/4
 score(r+' tiles '+dirs[i],last.x+Math.round(Math.cos(angle))*r,last.y+Math.round(Math.sin(angle))*r,last.z)
 }
 suggestions.sort((a,b)=>b.score-a.score||a.worst-b.worst)
}
function showSuggestion(){
 const s=suggestions[choice]
 $('#nextCard').hidden=!clues.length||savedId!==null
 $('#showNext').hidden=!s;$('#alternative').hidden=suggestions.length<2
 $('#nextName').textContent=s?'Next cast · '+s.name:'No useful split'
 $('#nextDesc').textContent=s?s.x+', '+s.y+' · Z'+s.f+' · ~'+Math.round(100*s.gain)+'% fewer spawn points on average. Approximate tile, check access.':'No suggested point separates the remaining spawns. Check the zone and clues.'
}
$('#alternative').onclick=()=>{choice=(choice+1)%suggestions.length;showSuggestion();draw()}
$('#showNext').onclick=()=>{
 const s=suggestions[choice];if(!s)return
 focus=null;floor(s.f);cx=s.x;cy=s.y;scale=4;render()
 say('Preview only. Click your actual casting tile before adding the next reading.')
}
function drawSuggestion(){
 const s=suggestions[choice]
 if(focus?.hunt||!s||s.f!==z||savedId!==null)return
 const [x,y]=screen(s.x,s.y)
 g.save();g.translate(x,y);g.rotate(Math.PI/4);g.fillStyle='#bd9aff';g.strokeStyle='#261044';g.lineWidth=2
 g.fillRect(-8,-8,16,16);g.strokeRect(-8,-8,16,16);g.restore()
 g.save();g.font='bold 12px system-ui';g.textAlign='center';g.lineWidth=4;g.strokeStyle='#18112c';g.fillStyle='#e8d8ff';g.strokeText('NEXT',x,y-17);g.fillText('NEXT',x,y-17);g.restore()
}

function calculate(){
 matches=[];focus=null;bounds=null;zone=null
 for(const r of clues){[r.lo,r.hi]=ranges(r);r.path=shape(r)}
 if(!clues.length)return
 zone=document.createElement('canvas');zone.width=W;zone.height=H
 const h=zone.getContext('2d',{willReadFrequently:true})
 h.translate(.5-X,.5-Y)
 for(const r of clues)h.clip(r.path)
 h.fillStyle='#ffdc54';h.fillRect(X-1,Y-1,W+2,H+2)
 const pix=new Uint32Array(h.getImageData(0,0,W,H).data.buffer)
 let l=W,t=H,b=-1,u=-1
 for(let i=0;i<pix.length;i++)if(pix[i]){let x=i%W,y=Math.floor(i/W);l=Math.min(l,x);u=Math.max(u,x);t=Math.min(t,y);b=y}
 if(b>=0)bounds=[X+l,Y+t,X+u,Y+b]
 const valid=Array.from({length:16},(_,i)=>clues.every(r=>floorOK(r,i)))
 const known=new Set(clues.map(r=>r.diff).filter(s=>s!=='unknown'))
 if(known.size>1||!valid.some(Boolean))return say('Conflicting difficulty or floor clues. Check if the nearest fiend changed.')
 for(const [name,d,positions] of species){
 const difficulty=bookDifficulty(name,d)
 if(difficulty>=0&&known.size&&!known.has(levels[difficulty]))continue
 if(!bookAccept(name,known.size,clues.some(r=>r.explicit&&r.diff==='unknown')))continue
 const spots=positions.filter(([x,y,f])=>valid[f]&&clues.every(r=>accepts(r,x,y)))
 if(spots.length)matches.push({name,d:difficulty,spots})
 }
 say(!bounds?'No overlap. Check your positions or remove a clue.':!matches.length?'No candidates. Check the Bestiary filter, clues or gold area.':'Gold = shared search zone · '+matches.length+' possible species across all floors.')
}
const screen=(x,y)=>[(x-cx)*scale+c.width/2,(y-cy)*scale+c.height/2]
// Surface entrances from TibiaWiki (Ankrahmun Pharaoh Tombs).
// Flame and exit tiles from Canary movements_all_teleports_tombs_coal_basin.lua.
const tombs=[
 ['Peninsula',[33027,32869,7],[33097,32816,13],[33093,32824,13]],
 ['Stone',[33282,32743,7],[33293,32742,13],[33299,32742,13]],
 ['Mountain',[33133,32568,7],[33073,32590,13],[33080,32588,13]],
 ['Shadow',[33255,32833,7],[33240,32856,13],[33246,32850,13]],
 ['Ancient Ruins',[33208,32591,7],[33276,32553,14],[33271,32553,14]],
 ['Tarpit',[33233,32704,7],[33234,32692,13],[33234,32687,13]],
 ['Oasis',[33133,32640,7],[33135,32683,12],[33130,32683,12]],
 ['Library',[33142,32838,7],[33162,32831,10],[33158,32832,10]]
]
const shipLinks={
 Thais:['Carlin','Ab’Dendriel','Edron','Venore','Port Hope','Svargrond','Liberty Bay','Yalahar'],
 Venore:['Carlin','Ab’Dendriel','Edron','Port Hope','Svargrond','Liberty Bay','Yalahar','Ankrahmun','Issavi'],
 Edron:['Carlin','Ab’Dendriel','Port Hope','Liberty Bay','Ankrahmun','Darashia'],
 Carlin:['Ab’Dendriel','Svargrond','Yalahar'],
 Ankrahmun:['Port Hope','Liberty Bay','Darashia','Yalahar'],
 Darashia:['Port Hope','Liberty Bay','Yalahar','Issavi'],
 'Port Hope':['Liberty Bay','Yalahar'],
 'Liberty Bay':['Yalahar'],
 Yalahar:['Ab’Dendriel']
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
function transit(start,end,mode){
 let score=distance(start,end),best=[]
 if(mode==='Walk')return best
 for(const [kind,points] of [['Boat',ports],['Carpet',carpets]]){
  if(mode!=='Auto'&&mode!==kind)continue
  const names=Object.keys(points)
  const connected=(a,b)=>kind==='Carpet'?a!==b:shipLinks[a]?.includes(b)||shipLinks[b]?.includes(a)
  for(const a of names)for(const b of names){
   if(a===b)continue
   const via=connected(a,b)?null:names.find(h=>connected(a,h)&&connected(h,b))
   if(via===undefined)continue
   const cost=distance(start,points[a])+distance(end,points[b])+(via?85:50)
   if(cost>=score)continue
   score=cost
   best=[a,via,b].filter(Boolean).map((name,i)=>({
    p:points[name],label:i?(kind==='Boat'?'Sail to ':'Fly to ')+name:'Reach '+name+' · '+kind,
    ride:i>0
   }))
  }
 }
 return best
}
// Only walking changes need stairs. Boats, carpets and teleports arrive directly.
function floorSteps(start,route){
 const steps=[]
 let from=start
 for(const leg of route){
  const delta=Math.sign(leg.p[2]-from[2])
  if(!leg.ride&&delta){
   const direction=delta>0?'down':'up'
   for(let f=from[2];f!==leg.p[2];f+=delta){
    // Known entrance or landing is the last reliable position.
    const anchor=f===7&&!steps.at(-1)?.entrance?leg.p:from
    const p=[anchor[0],anchor[1],f]
    steps.push({p,change:delta,approach:anchor===leg.p,goal:leg.label,label:'Stop on Z'+f+' · Find a way '+direction+' to Z'+(f+delta)})
    from=[p[0],p[1],f+delta]
    steps.push({p:from,landing:true,label:'Z'+(f+delta)+' · Check your landing'})
   }
  }
  steps.push(leg)
  from=leg.p
 }
 return steps
}
function markRouteTile(x,y){
 const trip=focus.hunt,step=trip.legs[trip.index]
 if(z!==step.p[2])return say('Use Fit leg to return to Z'+step.p[2]+'.')
 step.p=[x,y,z];step.marked=true
 // Carry the new estimate through unmarked floors, never past a fixed waypoint.
 for(const next of trip.legs.slice(trip.index+1)){
  if(next.marked||(!next.landing&&!next.change))break
  next.p=[x,y,next.p[2]]
 }
 showLeg(0)
}
function planTrip(){
 const {x,y,z:f}=clues.at(-1),start=[x,y,f],end=focus.p
 const tomb=tombs[$('#tomb').value],legs=[]
 if(tomb){
  const [name,entry,flame,exit]=tomb
  if(f<=7||distance(start,flame)>150)legs.push({p:entry,entrance:true,label:name+' Tomb entrance'})
  legs.push({p:flame,label:name+' · Stand on Mystic Flame'},
   {p:exit,label:'Drop 1 Scarab Coin in the coal basin. Confirm teleport',ride:true})
 }
 legs.push({p:end,label:'Find '+focus.name})
 const rides=legs[0].p===tomb?.[2]?[]:transit(start,legs[0].p,$('#travelMode').value)
 focus.hunt={start,legs:floorSteps(start,[...rides,...legs]),index:0}
 showLeg(0)
}
function currentLeg(){
 const {start,legs,index}=focus.hunt
 return {from:legs[index-1]?.p||start,...legs[index]}
}
function showLeg(delta){
 const trip=focus.hunt
 trip.index=Math.max(0,Math.min(trip.legs.length-1,trip.index+delta))
 const {from,p,ride,landing}=currentLeg()
 const a=ride||landing?p:from
 cx=(a[0]+p[0])/2;cy=(a[1]+p[1])/2
 scale=Math.min(8,c.width*.72/(Math.abs(a[0]-p[0])+1),c.height*.55/(Math.abs(a[1]-p[1])+1))
 floor(p[2]);render()
}
function renderTrip(){
 const trip=focus?.hunt
 $('#bearing').hidden=!trip
 $('#hunt').textContent=trip?'Stop route':'Go to hunt'
 if(!trip)return
 $('#nextCard').hidden=true
 const {legs,index}=trip,{from,p,label,ride,change,landing,marked,approach,goal}=currentLeg()
 const offsets=p.map((n,i)=>n-from[i]).map((n,i)=>n&&Math.abs(n)+' '+(n>0?['E','S','floors down']:['W','N','floors up'])[i]).filter(Boolean)
 $('#legTitle').textContent=(index+1)+'/'+legs.length+' · '+label
 $('#legDetail').textContent=(index?'':'Reading '+clues.length+' → ')+p.join(', ')+(ride?'':' · '+(offsets.join(' · ')||'Same tile'))
 if(change||landing){
  const hint=approach&&!marked?goal+' · '+offsets.join(' · ')+' · ':''
  $('#legDetail').textContent=hint+(marked?'Marked '+p.slice(0,2).join(', '):'Approximate position')+' · Click the map to mark '+(landing?'your landing.':'the stairs or hole.')
 }
 $('#itinerary').textContent=legs.slice(index+1).filter(l=>!l.change&&!l.landing).map(l=>l.label).join(' → ')
 $('#previousLeg').disabled=!index
 $('#nextLeg').textContent=index===legs.length-1?'Arrived':change?'Next '+(change>0?'↓':'↑'):'Next →'
}
function drawBearing(text){
 if(!focus?.hunt)return
 const {from,p,ride,change,landing,marked,approach}=currentLeg(),[x,y]=screen(...from),[i,j]=screen(...p)
 g.save()
 if(z!==p[2]){g.restore();return}
 if(!ride&&!landing&&(!change||marked||approach)){
 g.beginPath();g.moveTo(x,y);g.lineTo(i,j)
 g.strokeStyle='#081425';g.lineWidth=5;g.stroke()
 g.strokeStyle='#80ffea';g.lineWidth=3;g.setLineDash([8,5]);g.stroke();g.setLineDash([])
 }
 g.strokeStyle='#80ffea';g.lineWidth=3;g.beginPath();g.arc(i,j,15,0,7);g.stroke()
 text((change||landing)&&!marked?'Approx. · Z'+p[2]:'Step '+(focus.hunt.index+1)+' · Z'+p[2],i,j+30,'#80ffea')
 g.restore()
}
$('#hunt').onclick=()=>{
 if(!focus)return
 if(focus.hunt){focus.hunt=null;render();return}
 $('#travelMode').value='Auto'
 const choices=tombs.map(([name,,,exit],i)=>({name,i,d:distance(exit,focus.p)})).sort((a,b)=>a.d-b.d)
 $('#tomb').hidden=focus.p[2]<8||choices[0].d>160
 $('#tomb').replaceChildren(new Option('No basin detour','off'),...choices.map(({name,i,d})=>new Option(name+' · '+Math.round(d)+' tiles from exit',i)))
 planTrip()
}
$('#travelMode').onchange=$('#tomb').onchange=planTrip
$('#previousLeg').onclick=()=>showLeg(-1)
$('#overview').onclick=()=>showLeg(0)
$('#targetLeg').onclick=()=>{
 const {p}=currentLeg()
 ;[cx,cy]=p;scale=7;floor(p[2]);render()
}
$('#nextLeg').onclick=()=>{
 const {index,legs}=focus.hunt
 if(index<legs.length-1)return showLeg(1)
 $('#targetLeg').click();focus.hunt=null;render()
}

const spawnImages=new Map()
let spawnMarkers=[],spawnFrame=0
function spawnImage(name){
 const key=portraits[name]?name:'?'
 if(!spawnImages.has(key)){
  const sprite=new Image()
  sprite.onload=()=>{
   if(!spawnFrame&&$('#points').checked)spawnFrame=requestAnimationFrame(()=>{spawnFrame=0;draw()})
  }
  sprite.onerror=()=>{sprite.onerror=null;if(key!=='?')sprite.src=portraits['?']}
  spawnImages.set(key,sprite)
  sprite.src=portraits[key]
 }
 return spawnImages.get(key)
}
function drawSpawns(text){
 spawnMarkers=[]
 c.removeAttribute('title')
 if(!$('#points').checked)return
 const size=Math.min(32,Math.round(22+scale)),cells=new Map()
 for(const entry of filtered()){
  if(focus&&focus.name!==entry.name)continue
  for(const [x,y,f] of entry.spots){
   const [i,j]=screen(x,y)
   if(i<0||j<0||i>c.width||j>c.height)continue
   const key=Math.floor(x*scale/size)+','+Math.floor(y*scale/size)
   if(!cells.has(key))cells.set(key,{x:i,y:j,name:entry.name,count:0,names:new Set(),radius:size/2})
   const marker=cells.get(key)
   marker.names.add(entry.name+' (Z'+f+')')
   marker.count++
  }
 }
 spawnMarkers=Array.from(cells.values())
 for(const m of spawnMarkers){
  const sprite=spawnImage(m.name)
  if(sprite.complete&&sprite.naturalWidth){
   const ratio=size/Math.max(sprite.naturalWidth,sprite.naturalHeight)
   const w=Math.round(sprite.naturalWidth*ratio),h=Math.round(sprite.naturalHeight*ratio)
   g.drawImage(sprite,Math.round(m.x-w/2),Math.round(m.y-h/2),w,h)
  }
  if(m.count>1)text(m.count,m.x+size*.35,m.y+size*.5,'#77ffe1')
 }
}
function spawnHover(e){
 const names=new Set()
 for(const m of spawnMarkers){
  if(Math.abs(m.x-e.offsetX)<=m.radius&&Math.abs(m.y-e.offsetY)<=m.radius)
   for(const name of m.names)names.add(name)
 }
 const title=Array.from(names).join('\n')
 if(c.title!==title)c.title=title
}

function draw(){
 g.setTransform(1,0,0,1,0,0);g.fillStyle='#0c1622';g.fillRect(0,0,c.width,c.height)
 g.imageSmoothingEnabled=false
 const [a,b]=screen(X-.5,Y-.5)
 if(img.complete&&img.naturalWidth)g.drawImage(img,a,b,W*scale,H*scale)
 if(zone){
 g.globalAlpha=.44;g.drawImage(zone,a,b,W*scale,H*scale);g.globalAlpha=1
 g.save();g.translate(c.width/2-cx*scale,c.height/2-cy*scale);g.scale(scale,scale)
 if($('#guides').checked){g.strokeStyle='#b3e9ffad';g.lineWidth=1.5/scale;g.setLineDash([7/scale,5/scale]);for(const r of clues)g.stroke(r.path)}
 g.setLineDash([]);g.strokeStyle='#ffe052';g.lineWidth=4/scale
 for(const r of clues)g.clip(r.path)
 for(const r of clues)g.stroke(r.path)
 g.restore()
 }
 const text=(s,x,y,color)=>{g.font='bold 12px system-ui';g.textAlign='center';g.lineWidth=3;g.strokeStyle='#09111e';g.strokeText(s,x,y);g.fillStyle=color;g.fillText(s,x,y)}
 drawSpawns(text)
 if($('#labels').checked&&z===7)for(const [name,p] of Object.entries(towns))text(name,...screen(...p),'#fff0c3')
 drawBearing(text)
 clues.forEach((r,i)=>{let [x,y]=screen(r.x,r.y);g.beginPath();g.arc(x,y,11,0,7);g.fillStyle='#ffbd54';g.fill();text(i+1,x,y+4,'white')})
 drawSuggestion()
 if(pin){const [x,y]=screen(pin.x,pin.y);g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(x,y,13,0,7);g.moveTo(x-18,y);g.lineTo(x+18,y);g.moveTo(x,y-18);g.lineTo(x,y+18);g.stroke()}
 if(focus&&!focus.hunt){const [x,y]=screen(...focus.p);g.strokeStyle='#60ffe4';g.lineWidth=3;g.beginPath();g.arc(x,y,11,0,7);g.stroke();text(focus.name,x,y-20,'#77ffe1')}
}
function filtered(){
 const term=$('#filter').value.toLowerCase()
 return matches.filter(m=>m.name.toLowerCase().includes(term)).map(m=>$('#only').checked?{...m,spots:m.spots.filter(p=>p[2]===z)}:m).filter(m=>m.spots.length)
}

const recordKey='fiendFinder.kills.v1'
let kills=[],savedId=null
try{const data=JSON.parse(localStorage.getItem(recordKey)||'[]');if(Array.isArray(data))kills=data}catch{}
function saveKills(next){
 try{localStorage.setItem(recordKey,JSON.stringify(next))}
 catch{say('Storage unavailable. Changes are only saved for this session.');kills=next;return false}
 kills=next;return true
}
function portrait(name){
 const icon=document.createElement('img')
 icon.className='mobIcon';icon.alt='';icon.loading='lazy'
 icon.src=portraits[name]||portraits['?']
 icon.title=portraits[name]?name:'Sprite unavailable'
 return icon
}
function displayKills(){
 const entries=$('#entries');entries.replaceChildren()
 if(!kills.length)entries.textContent='No kills recorded yet.'
 for(const k of kills){
 const row=document.createElement('div'),label=document.createElement('div'),sub=document.createElement('small'),undo=document.createElement('button')
 row.className='item';label.textContent=k.name+' · Z'+k.p[2]
 sub.textContent=k.p[0]+', '+k.p[1]+' · '+new Date(k.id).toLocaleString()
 label.append(document.createElement('br'),sub)
 undo.textContent='Undo'
 undo.onclick=()=>{if(k.id===savedId){savedId=null;say('Kill removed. Select a candidate to log a find.')}
 saveKills(kills.filter(a=>a.id!==k.id));displayKills();render()}
 row.append(portrait(k.name),label,undo);entries.append(row)
 }
}
let returnToMap=true
function showLog(map){returnToMap=map;displayKills();page('log')}
$('#records').onclick=()=>showLog(true)
$('#closeLog').onclick=()=>returnToMap?page('finderPage'):$('#home').click()
$('#kill').onclick=()=>{
 if(!focus||savedId!==null)return
 focus.hunt=null; savedId=Date.now()
 const entry={id:savedId,name:focus.name,p:[...focus.p]}
 if(saveKills([entry,...kills]))say('✓ '+entry.name+' recorded. Reset for a new hunt or open Successful finds to undo.')
 render()
}
function render(){showSuggestion();
 $('#hunt').hidden=!focus
 renderTrip()
 $('#records').textContent='Successful finds · '+kills.length
 $('#kill').hidden=!focus&&savedId===null
 $('#kill').disabled=savedId!==null
 $('#kill').textContent=savedId!==null?'✓ Recorded · Reset for next hunt':'✓ Found & killed'

 $('#total').textContent='Readings · '+clues.length
 const hist=$('#history');hist.replaceChildren()
 clues.forEach((r,i)=>{
 const row=document.createElement('div');row.className='item'
 const t=document.createElement('div'),sub=document.createElement('small'),del=document.createElement('button')
 t.textContent=(i+1)+'. '+r.range+' '+(dirs[r.d]||'')+' · '+r.diff
 sub.textContent=[nearestCity(r.x,r.y,100),r.x,r.y,'Z'+r.z,r.floor].filter(Boolean).join(' · ');t.append(document.createElement('br'),sub)
 del.textContent='×';del.title='Remove reading';del.onclick=()=>{clues.splice(i,1);update()}
 row.append(t,del);hist.append(row)
 })
 const list=$('#list'),items=filtered();list.replaceChildren()
 $('#count').textContent='Candidates · '+items.length
 $('#info').textContent=focus?focus.name+' · '+focus.p.join(' / ')+' · '+(focus.index+1)+' of '+focus.size:items.reduce((a,m)=>a+m.spots.length,0).toLocaleString()+' spawn points · Drag to pan · Scroll to zoom'
 for(const {name,d,spots} of items){
 const btn=document.createElement('button'),detail=document.createElement('small'),t=document.createElement('div'),n=document.createElement('b')
 t.textContent=name;detail.textContent=bookBadge(name)+(levels[d]||'?')+' · Z '+[...new Set(spots.map(p=>p[2]))].sort((a,b)=>a-b).join(', ')
 t.append(document.createElement('br'),detail);n.textContent=spots.length;btn.append(portrait(name),t,n)
 if(focus?.name===name)btn.className='selected'
 btn.onclick=()=>{const index=focus?.name===name?(focus.index+1)%spots.length:0,p=spots[index];focus={name,p,index,size:spots.length};cx=p[0];cy=p[1];scale=6;floor(p[2]);render()}
 list.append(btn)
 }
 draw()
}
function update(){calculate();recommend();if(!clues.length)say('Click a casting tile, paste your message and press +.');render()}
function floor(f){z=Math.max(0,Math.min(15,f));f=z;$('#up').disabled=z===0;$('#down').disabled=z===15;$('#coords').textContent='Z '+z+(z===7?' · Surface':'');$('#floor').value=f;img.src='maps/'+z+'.png'}
img.onload=draw
function setPin(x,y){
 if(!Number.isInteger(x)||!Number.isInteger(y)||x<X||x>=X+W||y<Y||y>=Y+H)return say('Pick a tile inside the map.')
 pin={x,y,z};$('#x').value=x;$('#y').value=y;if(!focus?.hunt)focus=null;say('Origin set · '+x+', '+y+' · Z'+z+' · Paste a clue and press +.');render()
}
function fit(){
 floor(7);if(pin)pin.z=7
 const [l,t,r,b]=bounds||[31900,31000,34060,32900];cx=(l+r)/2;cy=(t+b)/2;scale=Math.max(.12,Math.min(22,c.width*.85/(r-l+1),c.height*.74/(b-t+1)));focus=null;render()
}
for(let i=0;i<=15;i++)$('#floor').add(new Option('Z '+i+(i===7?' · Surface':''),i))
const ports={'Ab’Dendriel':[32734,31668,6],Ankrahmun:[33092,32883,6],Carlin:[32387,31820,6],Darashia:[33289,32481,6],Edron:[33175,31764,6],Farmine:[33025,31553,14],Issavi:[33902,31464,6],Kazordoon:[32660,31957,15],'Liberty Bay':[32285,32892,6],'Port Hope':[32527,32784,6],Rathleton:[33479,31985,7],Roshamuul:[33494,32567,7],Svargrond:[32341,31108,6],Thais:[32310,32210,6],Venore:[32954,32022,6],Yalahar:[32816,31272,6]}
const carpets={Darashia:[33270,32441,6],Edron:[33193,31783,3],Farmine:[32983,31539,1],'Femor Hills':[32536,31837,4],Issavi:[33957,31515,0],Kazordoon:[32588,31942,0],Marapur:[33805,32767,2],Svargrond:[32253,31097,4]}
function nearestCity(x,y,maxDistance=Infinity){
 let best=Infinity,city=''
 for(const [name,[a,b]] of Object.entries(towns)){
 const d=(a-x)**2+(b-y)**2
 if(d<best){city=name;best=d}
 }
 return best<=maxDistance*maxDistance?city:""
}
const menu=$('#jumpMenu'),toggle=$('#town')
function openJump(show){
 menu.hidden=!show;toggle.setAttribute('aria-expanded',String(show))
 if(show){$('#townSearch').value='';$('#townSearch').oninput();menu.scrollTop=0;$('#townSearch').focus()}
}
toggle.onclick=()=>openJump(menu.hidden)
document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!e.target.closest('#jump'))openJump(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){openJump(false);toggle.focus()}})
const sail='<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 2v13H3zm2 3 7 10h-7zM2 17h20l-4 5H6z"/></svg>'
const magic='<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m10 3 2.5 7L19 13l-6.5 2.5L10 23l-2.5-7.5L1 13l6.5-3zM19 0l1.5 4L24 5.5 20.5 7 19 11l-1.5-4L14 5.5 17.5 4z"/></svg>'
for(const name of [...Object.keys(towns),'Femor Hills'].sort()){
 const row=document.createElement('div');row.className='jumpRow'
 function jumpButton(kind,p,icon){
 if(!p)return
 const button=document.createElement('button')
 if(icon)button.innerHTML=icon;else button.textContent=name
 button.className=kind
 button.title=name+' · '+({city:'Center',boat:'Boat',carpet:'Magic carpet'})[kind]+' · '+p.join(', ')
 button.setAttribute('aria-label',button.title)
 button.onclick=()=>{
 openJump(false);[cx,cy]=p;floor(7);scale=kind==='city'?2:5;setPin(cx,cy)
 say(button.title+' · Viewing surface Z7. Select the actual floor before adding a reading.')
 }
 row.append(button)
 }
 jumpButton('city',towns[name]||carpets[name])
 jumpButton('boat',ports[name],sail);jumpButton('carpet',carpets[name],magic)
 menu.append(row)
}
$('#townSearch').oninput=()=>{for(const row of menu.querySelectorAll('.jumpRow'))row.hidden=!row.textContent.toLowerCase().includes($('#townSearch').value.toLowerCase().trim())}

function browseFloor(f){floor(f);if(pin)pin.z=z;if(!focus?.hunt)focus=null;render()}
$('#floor').onchange=e=>browseFloor(+e.target.value)
$('#up').onclick=()=>browseFloor(z-1)
$('#down').onclick=()=>browseFloor(z+1)
$('#surface').onclick=()=>browseFloor(7)
$('#pin').onclick=()=>{setPin(Number($('#x').value),Number($('#y').value));if(pin){cx=pin.x;cy=pin.y;scale=Math.max(3,scale);draw()}}

$('#paste').onclick=async()=>{try{$('#message').value=await navigator.clipboard.readText()}catch{$('#message').focus();say('Clipboard unavailable. Use Ctrl+V in the message field.')}}
$('#add').onclick=()=>{
 if(!pin||pin.z!==z||pin.x!==+$('#x').value||pin.y!==+$('#y').value)return say('Click your casting tile or press Set origin on this floor first.')
 const r=parse($('#message').value)
 if(!r)return say('Could not read the spell. Paste one complete “The monster is…” message.')
 if(clues.some(k=>Object.entries({...pin,...r}).every(([key,val])=>k[key]===val)))return say('This reading is already saved.')
 clues.push({...pin,...r});pin=null;$('#message').value=$('#x').value=$('#y').value='';$('#filter').value='';update();if(bounds)fit()
}
$('#message').onkeydown=e=>{if(e.key==='Enter')$('#add').click()}
$('#clear').onclick=()=>{savedId=null;clues=[];pin=null;$('#message').value=$('#x').value=$('#y').value=$('#filter').value='';$('#only').checked=false;floor(7);update();fit()}
$('#limit').onchange=update
$('#fit').onclick=fit
for(const id of ['points','labels','guides'])$('#'+id).onchange=draw
$('#only').onchange=$('#filter').oninput=()=>{focus=null;render()}
function zoom(amount,x=c.width/2,y=c.height/2){
 const next=Math.max(.12,Math.min(32,scale*amount))
 cx+=(x-c.width/2)*(1/scale-1/next);cy+=(y-c.height/2)*(1/scale-1/next);scale=next;draw()
}
$('#minus').onclick=()=>zoom(.66);$('#plus').onclick=()=>zoom(1.5)
c.onwheel=e=>{e.preventDefault();zoom(e.deltaY>0?.8:1.25,e.offsetX,e.offsetY)}
const tile=e=>[Math.round(cx+(e.offsetX-c.width/2)/scale),Math.round(cy+(e.offsetY-c.height/2)/scale)]
c.onpointerdown=e=>{if(e.button!==0)return;c.setPointerCapture(e.pointerId);drag=[e.offsetX,e.offsetY,cx,cy]}
c.onpointermove=e=>{
 if(!drag)spawnHover(e)
 if(drag){cx=drag[2]-(e.offsetX-drag[0])/scale;cy=drag[3]-(e.offsetY-drag[1])/scale;draw()}
 $('#coords').textContent=tile(e).join(' / ')+' · Z'+z
}
c.onpointerup=e=>{
 const click=drag&&Math.hypot(e.offsetX-drag[0],e.offsetY-drag[1])<4
 drag=null
 if(!click)return
 const leg=focus?.hunt&&currentLeg()
 if(leg?.change||leg?.landing)markRouteTile(...tile(e))
 else setPin(...tile(e))
}
c.onpointercancel=()=>drag=null
function resize(){if(!c.clientWidth)return;c.width=c.clientWidth;c.height=c.clientHeight;draw()}
const panel=$('main'),bar=$('#split')
let desired=330
try{desired=Number(localStorage.getItem('finder.sidebar'))||330}catch{}
function setWidth(w,save=false){
 const max=Math.max(255,Math.min(610,panel.clientWidth-358))
 const width=Math.round(Math.max(255,Math.min(max,w)))
 panel.style.setProperty('--side',width+'px')
 bar.setAttribute('aria-valuemax',max)
 bar.setAttribute('aria-valuenow',width)
 if(save){
 desired=width
 try{localStorage.setItem('finder.sidebar',width)}catch{}
 }
}
let offset=0
bar.onpointerdown=e=>{
 if(e.button!==0)return
 offset=e.clientX-bar.getBoundingClientRect().right
 bar.setPointerCapture(e.pointerId)
 document.body.classList.add('sizing')
}
bar.onpointermove=e=>{
 if(bar.hasPointerCapture(e.pointerId))setWidth(panel.getBoundingClientRect().right-e.clientX+offset,true)
}
bar.onlostpointercapture=()=>document.body.classList.remove('sizing')
bar.ondblclick=()=>setWidth(330,true)
bar.onkeydown=e=>{
 const width=Number(bar.getAttribute('aria-valuenow'))
 const keys={ArrowLeft:width+16,ArrowRight:width-16,Home:255,End:610,Enter:330}
 if(Object.hasOwn(keys,e.key)){e.preventDefault();setWidth(keys[e.key],true)}
}
setWidth(desired)
new ResizeObserver(()=>setWidth(desired)).observe(panel)
new ResizeObserver(()=>{if(c.clientWidth!==c.width||c.clientHeight!==c.height)resize()}).observe(c)

window.onresize=resize;resize();floor(7);fit()


function page(id){
 for(const name of ['book','finderPage','dashboard','imb','routes','log']) $('#'+name).hidden=name!==id
 $('#film').pause()
 if(id==='finderPage'){resize();setWidth(desired)}
 window.scrollTo(0,0)
}
const dashboard=$('#dashboard')
$('#home').onclick=()=>{
 openJump(false)
 $('#sessionStats').textContent=clues.length?clues.length+(clues.length===1?' reading':' readings')+' · '+matches.length+(matches.length===1?' candidate':' candidates'):'Open the map to start a hunt'
 $('#killStats').textContent=kills.length+' recorded · '+new Set(kills.map(k=>k.name)).size+' species'
 const recent=$('#recent');recent.replaceChildren()
 for(const record of kills.slice(0,3)){
  const button=document.createElement('button'),place=document.createElement('small')
  place.textContent=record.p.join(' / ')
  button.append(portrait(record.name),record.name,place)
  button.onclick=()=>{
   page('finderPage')
   const [x,y,f]=record.p
   cx=x;cy=y;scale=6;floor(f);focus=null;render()
   say('Viewing saved find · '+record.name+' · '+place.textContent+'. Click a tile to set an origin.')
  }
  recent.append(button)
 }
 page('dashboard')
}
$('#backMap').onclick=$('#resume').onclick=()=>page('finderPage')
$('#viewLog').onclick=()=>showLog(false)

$('#home').click()
