const fs=require('fs'),root='canary/data-otservbr-global/monster/',lookup=new Map(),groups={},out='./'
for(const f of fs.readdirSync(root,{recursive:true}).filter(f=>f.endsWith('.lua'))){
 const s=fs.readFileSync(root+f,'utf8'),n=s.match(/createMonsterType\("([^"]+)/)?.[1],d=s.match(/Stars\s*=\s*(\d+)/)?.[1]
 if(n)lookup.set(n.toLowerCase(),[n,d===undefined?-1:+d])
}
let a,b
for(const l of fs.readFileSync('spawns.xml','utf8').split('\n')){
 const c=l.match(/centerx="(\d+)" centery="(\d+)"/)
 if(c){a=+c[1];b=+c[2];continue}
 const m=l.match(/name="([^"]+)" x="(-?\d+)" y="(-?\d+)" z="(\d+)"/)
 if(!m)continue
 const [name,d]=lookup.get(m[1].toLowerCase())||[m[1],-1],x=a+ +m[2],y=b+ +m[3],z=+m[4]
 if(x<31744||x>=34304||y<30976||y>=33024||z>15)continue
 ;(groups[name]??=[d,[]])[1].push([x,y,z])
}
const data=Object.entries(groups).sort().map(([n,[d,p]])=>[n,d,p])
console.log(data.length,data.reduce((t,e)=>t+e[2].length,0),data.filter(e=>e[1]<0).length,data.filter(e=>['Dragon','Rat','Husky','Demon','Troll','Frost Dragon'].includes(e[0])).map(([n,d,p])=>[n,d,p[0]]))
fs.writeFileSync(out+'spawns.js','const species='+JSON.stringify(data))

