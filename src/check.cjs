const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const packs=['a','b','c'].map(s=>require('./solo-'+s+'.json'))
const a={EXTRA:require('./extra.json'),PACKS:packs}
vm.runInNewContext(fs.readFileSync(__dirname+'/bag.js','utf8')+'\nObject.assign(this,{lexicon,pools,twins,pairs,classicCount,buildBag,dreamBag,oldBag,anchors,han})',a)
const {lexicon,pools,twins,pairs,classicCount,buildBag,dreamBag,oldBag,anchors,han}=a
assert.equal(lexicon.length,480);assert.equal(twins.length,51)
assert.equal(classicCount,20)
// Fixed puzzles can also use characters outside the random tile pool.
const fixed = new Set(han(pairs.slice(0,classicCount).flat().join('')))
assert.deepEqual([...fixed].filter(c=>!lexicon.includes(c)).sort(),[...'昨隔壁'].sort())
for(const [x,y] of pairs){assert.equal(han(x).length,14,x);assert.equal(han(x).sort().join(''),han(y).sort().join(''),x);assert.notEqual(han(x).join(''),han(y).join(''),x)}
for(const pack of packs){
 assert.equal(pack.length,14)
 assert.equal(new Set(han(pack.map(p=>p[0]).join(''))).size,196)
}
for(const words of [['嘻嘻'],['老王','老李'],['给我','给你'],['嘉豪','豪嘉'],['星星'],['有','字']])assert.throws(()=>buildBag({words}))
function checkWall(wall){
 assert.equal(wall.length,14)
 for(const h of wall)assert.equal(han(h.tiles).length,14)
 assert.equal(new Set(han(wall.map(h=>h.tiles).join(''))).size,196)
}
let state=1218,rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
let last=-1, hands=0, notes=0
for(let i=0;i<300;i++){
 const words=[[],['嘉豪','老李','新梗'],['我你','他她','了的','是有','不在','给吗','没就'],['𠀀火','甲乙','丙丁','戊己','庚辛','壬癸','子丑'],['老王','爷孙','姑妈','兄弟','姐夫','鸡狗','牛猫']][i%5]
 const wall=buildBag({spice:i%3,words},rand)
 checkWall(wall);assert.equal(wall.filter(h=>h.pair).length,7)
 for(const w of words)assert(wall.some(o=>o.pair===w))
 for(const h of wall){
  assert(han(h.tiles).some(c=>anchors.has(c)));hands++
  for(const c of h.pair)assert(h.tiles.includes(c))
 }
 const d=dreamBag(!i,rand,last)
 checkWall(d)
 assert(!d.some(h=>h.id===last));last=d[0].id
 for(const {tiles,id} of d){
   assert(id>=classicCount)
   assert.equal(han(tiles).sort().join(''),han(pairs[id][1]).sort().join(''));notes++
 }
 assert(oldBag(rand).every(h=>h.id<classicCount))
}
console.log({hard:pairs.length-classicCount,classicCount,randomHands:hands,dreamHands:notes,uniquePerWall:196})
