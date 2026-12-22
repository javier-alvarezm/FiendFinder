;(()=>{
const tiers=['Basic','Intricate','Powerful'],fees=[7500,60000,250000]
const groups={
 'Leech & critical':{Void:'Mana leech',Vampirism:'Life leech',Strike:'Critical hits'},
 Skills:{Punch:'Fist',Epiphany:'Magic level',Precision:'Distance',Slash:'Sword',Chop:'Axe',Bash:'Club',Blockade:'Shielding'},
 Protection:{'Lich Shroud':'Death','Snake Skin':'Earth','Dragon Hide':'Fire','Quara Scale':'Ice','Cloud Fabric':'Energy','Demon Presence':'Holy'},
 Damage:{Scorch:'Fire',Frost:'Ice',Reap:'Death',Venom:'Earth',Electrify:'Energy'},
 Utility:{Swiftness:'Speed',Vibrancy:'Paralysis removal',Featherweight:'Capacity'}
}
const eligible=n=>Object.hasOwn(groups['Leech & critical'],n)
const storeKey='fiendFinder.imbuements.v1',token='Gold Token'
let plan=[],prices={},strategy='market',copy=''
try{
 const saved=JSON.parse(localStorage.getItem(storeKey))
 if(saved){plan=saved.plan.filter(e=>Object.hasOwn(recipes,e.name)&&[0,1,2].includes(e.t)&&Number.isInteger(e.q)&&e.q>0&&e.q<=99);prices=saved.prices||{};strategy=saved.strategy||'market'}
}catch{}
const money=n=>n==null?'—':n.toLocaleString('en-US',{maximumFractionDigits:2})+' gp'
const title=s=>s[0].toUpperCase()+s.slice(1)
function el(tag,text,cls=''){const a=document.createElement(tag);a.textContent=text;a.className=cls;return a}
function line(a,b){const div=el('div','','line row');div.append(el('span',a),el('b',b));return div}
function save(){
 try{localStorage.setItem(storeKey,JSON.stringify({plan,prices,strategy}));$('#imbSave').textContent=''}
 catch{$('#imbSave').textContent='Storage unavailable. Prices last for this session only.'}
}
for(const [label,entries] of Object.entries(groups)){
 const group=document.createElement('optgroup');group.label=label
 for(const [name,effect] of Object.entries(entries))group.append(new Option(name+' · '+effect,name))
 $('#recipe').append(group)
}
function ingredients(e){return recipes[e.name].slice(0,e.t+1)}
function cost(lines){
 let total=0
 for(const [item,q] of lines){if(!Number.isFinite(prices[item]))return null;total+=prices[item]*q}
 return total
}
function combine(map,items,count){for(const [item,q] of items)map.set(item,(map.get(item)||0)+q*count)}
function options(e){
 const items=ingredients(e),choices=[items]
 if(eligible(e.name))for(let i=1;i<=items.length;i++)choices.push([[token,2*i],...items.slice(i)])
 return choices.map(list=>({list,cost:cost(list)}))
}
function totals(){
 const trades=[]
 let fee=0,missing=false,market=0,alternatives=true,savings=0
 const basket=new Map()
 plan.forEach((e,i)=>{
 const opts=options(e),known=opts.filter(o=>o.cost!==null).sort((a,b)=>a.cost-b.cost)
 const all=known.length===opts.length
 if(!all)alternatives=false
 const pick=strategy==='market'?opts[0]:strategy==='tokens'?opts.at(-1):known[0]||opts[0]
 if(opts[0].cost!==null)market+=opts[0].cost*e.q
 if(pick.list[0][0]===token)trades.push(e.q+" × "+tiers[pick.list[0][1]/2-1]+" "+e.name)
 if(all)savings+=(opts[0].cost-known[0].cost)*e.q
 fee+=fees[e.t]*e.q
 combine(basket,pick.list,e.q)
 const subtotal=pick.cost==null?null:(pick.cost+fees[e.t])*e.q
 $('#subtotal'+i).textContent=(subtotal==null?'Price needed':money(subtotal)+' incl. fees')+(pick.list[0][0]===token?' · '+pick.list[0][1]*e.q+' tokens':'')
 })
 $('#exchange').textContent=trades.length?'Yana · '+trades.join(', '):''
 const list=$('#shopping');list.replaceChildren()
 let lines=[]
 for(const [name,q] of basket){
 const sum=cost([[name,q]])
 if(sum===null)missing=true
 lines.push(q+' × '+title(name)+' — '+money(sum))
 list.append(line(q+' × '+title(name),money(sum)))
 }
 const spend=cost(basket),total=missing||!plan.length?null:spend+fee
 $('#fees').textContent=money(fee);$('#supplyCost').textContent=money(plan.length?spend:null)
 $('#grand').textContent=money(total);$('#hourly').textContent=money(total==null?null:total/20)
 $('#copyList').disabled=!plan.length
 copy=[...($('#exchange').textContent?[$('#exchange').textContent]:[]),...lines,'Shrine fees: '+money(fee),'Total: '+money(total)].join('\n')
 let tip=''
 if(!plan.length)tip='Choose an imbuement and press + Add.'
 else if(missing)tip='Enter the missing unit prices to calculate the total.'
 else if(!alternatives)tip=strategy==='best'?'Showing the lowest known cost. Enter all prices to confirm the cheapest mix.':'Enter all prices to compare with Gold Token exchanges.'
 else if(plan.some(e=>eligible(e.name)))tip='Cheapest mix saves '+money(savings)+' vs. market only.'+(strategy==='tokens'?' Market only: '+money(market+fee)+'.':'')
 else tip='Gold Tokens apply only to Void, Vampirism and Strike.'
 $('#advice').textContent=tip
}
function renderPlan(){
 const box=$('#plan'),fields=$('#prices'),base=new Map()
 box.replaceChildren();fields.replaceChildren()
 plan.forEach((e,i)=>{
 combine(base,ingredients(e),e.q)
 const div=el('div','','line row'),heading=el('div',tiers[e.t]+' '+e.name),sub=el('small','')
 sub.id='subtotal'+i;heading.append(document.createElement('br'),sub)
 const controls=el('div','','qty')
 for(const delta of [-1,1]){
 const btn=el('button',delta<0?'−':'+')
 btn.setAttribute('aria-label',(delta<0?'Decrease ':'Increase ')+heading.textContent)
 btn.disabled=e.q===99&&delta===1
 btn.onclick=()=>{e.q+=delta;if(!e.q)plan.splice(i,1);renderPlan()}
 if(delta===1)controls.append(el('b',e.q))
 controls.append(btn)
 }
 div.append(heading,controls);box.append(div)
 })
 if(plan.some(e=>eligible(e.name)))base.set(token,null)
 for(const [name,q] of base){
 const label=el('label',title(name),'priceRow'),input=document.createElement('input')
 input.type='number';input.min='0';input.max='999999999';input.step='1';input.placeholder='GP';input.value=prices[name]??''
 input.setAttribute('aria-label',title(name)+' unit price')
 input.oninput=()=>{
 if(input.value===''||!input.validity.valid)delete prices[name]
 else prices[name]=input.valueAsNumber
 save();totals()
 }
 label.append(el('span',q===null?'each':'×'+q),input);fields.append(label)
 }
 $('#strategy').value=strategy;$('#emptyPlan').disabled=!plan.length
 totals();save()
}
function add(name,t){
 const existing=plan.find(e=>e.name===name&&e.t===t)
 if(existing)existing.q=Math.min(99,existing.q+1)
 else plan.push({name,t,q:1})
}
$('#addRecipe').onclick=()=>{add($('#recipe').value,$('#tier').selectedIndex);renderPlan()}
$('#preset').onclick=()=>{for(const name of ['Void','Vampirism','Strike'])add(name,2);renderPlan()}
$('#emptyPlan').onclick=()=>{plan=[];renderPlan()}
$('#strategy').onchange=e=>{strategy=e.target.value;totals();save()}
$('#copyList').onclick=async()=>{
 try{await navigator.clipboard.writeText(copy);$('#copyList').textContent='Copied';setTimeout(()=>$('#copyList').textContent='Copy list',1500)}
 catch{prompt('Copy your shopping list',copy)}
}
$('#openImb').onclick=()=>{renderPlan();$('#imb').showModal()}
$('#imbBack').onclick=()=>$('#imb').close()
})()
