const fs=require('fs'),dir='./',read=f=>fs.readFileSync(dir+f,'utf8')
const code=read('finder.js').replace("img.src='maps/'+z+'.png'","img.src=mapFiles[z]")
const images=Array.from({length:16},(_,i)=>'data:image/png;base64,'+fs.readFileSync(dir+'maps/'+i+'.png').toString('base64'))
const licenses=['maps/LICENSE.txt','Canary-GPL.txt'].map(f=>'<details><summary>'+f+'</summary><pre style="white-space:pre-wrap">'+read(f).replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre></details>').join('')
const html=read('index.html').replace('</footer>',()=>licenses+'</footer>').replace('<script src="icons.js"></script><script src="spawns.js"></script><script src="finder.js"></script><script src="catalog.js"></script><script src="book.js"></script><script src="recipes.js"></script><script src="calculator.js"></script><script src="routes.js"></script>',()=>'<script>const mapFiles='+JSON.stringify(images)+';\n'+read('icons.js')+read('spawns.js')+';\n'+code+';\n'+read('catalog.js')+';\n'+read('book.js')+';\n'+read('recipes.js')+read('calculator.js')+';\n'+read('routes.js')+'</script>')
new Function(html.split('<script>')[1].split('</script>')[0])
fs.writeFileSync('desktop/FiendFinder.html',html)
console.log(html.length)

