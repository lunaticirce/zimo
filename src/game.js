const $=id=>document.getElementById(id), one=sel=>document.querySelector(sel)
const icon=s=>'<svg class="ic"><use href="#'+s+'"/></svg>'
const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const listKey='zimotea:collection1', key='zimotea:table3'
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch{return d}}
let saved=true
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{if(saved)notify('浏览器未开放本地存储，本次进度只留到关页。');saved=false;return false}}
const first=()=>({v:4,bag:dreamBag(true),n:0,mode:'dream',duo:false,spice:1,words:[],sound:true})
const s=load(key,null)||first()
// 只标记旧桌，不重洗已摸、已扣、已收藏或等朋友回牌的字。
if(s.v===3){
 s.wasV3=true
 if(s.mode==='dream')s.mode='retro'
 s.v=4
}
const uniqueTable=()=>s.mode!=='retro'&&!s.wasV3
const modeTitle=()=>s.mode==='retro'?'旧题回放':s.mode==='dream'?'同牌异梦':'散牌局'
let replacing=false
let favorites=load(listKey,[]),ac,timer,bub,drag=null,sheetName='',petCount=0
const current=()=>s.bag[s.n], word=i=>Array.from(current().tiles)[i], textOf=a=>a.map(word).join(''), more=()=>s.bag.length>s.n+1, leftCount=()=>14*(s.bag.length-1-s.n)+(s.reserve?.length||0), progress=()=>s.discards?.length||s.line.length||s.phase!=='play'||s.p1
const save=()=>write(key,s)
function fresh(mode=s.mode,duo=s.duo){
 if(mode==='random'&&customIssue(s.words)){
  dictionary();showConflict(customIssue(s.words));return
 }
 const wall=mode==='dream'?dreamBag(false,Math.random,s.lastPackId??s.bag[0]?.id):
   mode==='retro'?oldBag():buildBag(s)
 if(mode==='dream')s.lastPackId=wall[0].id
 else if(s.mode==='dream')s.lastPackId=s.bag[0].id
 s.mode=mode;s.duo=duo;s.n=0;s.reserve=[];s.discards=[];s.wasV3=false
 s.bag=wall
 start()
}
function start(second=false){
 replacing=false
 if(!second){s.p1=null;s.p2=null;s.peer=null}
 s.phase='play';s.line=[];s.undo=[];s.hand=Array.from({length:14},(_,i)=>i)
 if(second)s.hand=mix(s.hand)
 render()
}
function clack(type=0){
 if(!s.sound)return
 try{
  const A=window.AudioContext||window.webkitAudioContext
  ac=ac||new A(); if(ac.state==='suspended')ac.resume()
  const notes=type===2?[523,659,784,1046]:type===1?[670,883]:[485+Math.random()*80,1010]
  notes.forEach((freq,index)=>{
   const t=ac.currentTime+index*(type===2?.095:type===1?.055:.014),o=ac.createOscillator(),g=ac.createGain()
   o.type=type===2?'sine':'triangle';o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(freq*(type===2?1:.63),t+.075)
   g.gain.setValueAtTime(.00001,t);g.gain.exponentialRampToValueAtTime(type===2?.072:.062,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+(type===2?.44:.088))
   o.connect(g);g.connect(ac.destination);o.start(t);o.stop(t+.5)
  })
 }catch{}
}
function notify(t){
 if($('sheet').open){const a=$('body').querySelector('.error');if(a){a.textContent=t;return}}
 clearTimeout(timer);$('toast').textContent=t;$('toast').classList.add('on');timer=setTimeout(()=>$('toast').classList.remove('on'),2200)
}
function say(t){
 clearTimeout(bub);$('bubble').textContent=t;$('bubble').classList.add('on')
 one('.host').classList.add('happy')
 bub=setTimeout(()=>{$('bubble').classList.remove('on');one('.host').classList.remove('happy')},2450)
}
const jokes=['今天不计时，茶还烫呢。','再摸就算你自摸了。','打「槽」之前，再想想。','我没看牌。我在看你。','先把「给」念两遍。','替我留一张「狗」。']
$('pet').onclick=()=>{clack(1);say(jokes[petCount++%jokes.length])}
$('bird').onclick=()=>{
 const t=current(),seed=t.id!=null?han(pairs[t.id][0])[0]:null
 say(t.pair?'这手藏了一对「'+t.pair+'」。':seed?'我瞄到有个读法以「'+seed+'」开头。':'不如先挑一个倒霉蛋当主角。')
}
if(!matchMedia('(prefers-reduced-motion: reduce)').matches)setInterval(()=>{one('.host').classList.add('blink');setTimeout(()=>one('.host').classList.remove('blink'),145)},4800)
function render(flash=-1){
 const done=s.phase!=='play'
 for(const target of ['sentence','hand']){
  const arr=target==='sentence'?s.line:s.hand
  $(target).innerHTML=Array.from({length:14},(_,i)=>{
    const a=arr[i],c=word(a),t=c&&s.phase!=='pass'&&s.phase!=='result'?
     '<button type="button" class="tile '+(/[给钱鬼牛老风香摸笑爱床狗女猫人美花谁]/.test(c)?'red':/[说嘉光喜你他妈王看做天来不哥去奶男师饭]/.test(c)?'jade':'')+(a===flash?' fresh':'')+'" data-id="'+a+'" aria-label="'+(target==='hand'?'选':'退')+c+'">'+c+'</button>':''
    return '<div class="cell" data-i="'+i+'">'+t+'</div>'
  }).join('')
 }
 $('left').textContent=leftCount()
 one('#mode span').textContent=modeTitle()
 $('goHome').title='第 '+String(s.n+1).padStart(2,'0')+' 手 · 回茶馆'
 $('swap').style.display=s.mode==='random'&&!s.duo?'inline-flex':'none'
 $('swap').disabled=done||!leftCount()
 $('swap').classList.toggle('armed',replacing)
 $('swap').textContent=replacing?'取消':'换一张'
 $('used').style.display=replacing?'none':''
 $('hint').textContent=replacing?'点一张要丢的牌':s.duo?(s.p1?'后手组句':'先手组句'):s.line.length===14?'可以胡啦':s.line.length?'拖动调序，点字退回':'点手牌组一句'
 $('used').textContent=s.line.length+' / 14'
 $('undoBtn').disabled=!s.undo.length||done||replacing
 $('clear').disabled=!s.line.length||done||replacing
 $('shuffleBtn').disabled=s.hand.filter(i=>i!=null).length<2||done||replacing
 $('win').classList.toggle('ready',s.line.length===14)
 one('#win span').textContent=s.duo&&!s.p1?'扣牌':'胡牌'
 $('audio').innerHTML=icon(s.sound?'sound':'mute');$('audio').setAttribute('aria-pressed',String(s.sound))
 one('#change span').textContent=!more()?'新一副':s.p1?'后手中':'换一手'
 $('change').disabled=Boolean(s.p1)&&s.phase==='play'
 save()
}
function step(){s.undo.push([s.line.slice(),s.hand.slice()]);if(s.undo.length>50)s.undo.shift()}
function insert(a,to,idx){
 if(a<0||a>13||s.phase!=='play')return
 const l=s.line.indexOf(a),h=s.hand.indexOf(a)
 if(l<0&&h<0)return
 step()
 if(to==='sentence'){
   if(h!==-1)s.hand[h]=null
   else s.line.splice(l,1)
   s.line.splice(Math.min(idx??s.line.length,s.line.length),0,a)
 }else if(l!==-1){
   s.line.splice(l,1)
   const hole=s.hand.indexOf(null)
   if(idx!=null){s.hand[hole]=s.hand[idx];s.hand[idx]=a}else s.hand[hole]=a
 }else if(idx!=null){
   ;[s.hand[h],s.hand[idx]]=[s.hand[idx],s.hand[h]]
 }
 clack();render(a)
}
// 散牌单人桌从末手补字，未动过的整手仍会按原顺序发出。
function replaceOne(a){
 if(!leftCount()||s.duo||s.mode!=='random')return
 const rest=Array.from(current().tiles),old=rest[a]
 const permitted=c=>uniqueTable()?!rest.includes(c):c!==old&&rest.filter(x=>x===c).length<2
 let pile=s.reserve||[]
 if(!pile.some(permitted)){
  if(!more())return notify('剩余的字都重复了，先留着这张吧。')
  pile=pile.concat(Array.from(s.bag.pop().tiles))
 }
 const k=pile.findIndex(permitted)
 if(k===-1)return
 const replacement=pile.splice(k,1)[0];s.reserve=pile
 if(!s.discards)s.discards=[]
 s.discards.push(old);rest[a]=replacement
 current().tiles=rest.join('')
 if(current().pair&&Array.from(current().pair).includes(old))current().pair=''
 const l=s.line.indexOf(a)
 if(l!==-1){s.line.splice(l,1);s.hand[s.hand.indexOf(null)]=a}
 s.undo=[];replacing=false;clack(1);render(a)
 notify('打出「'+old+'」，摸到「'+replacement+'」')
}
$('swap').onclick=()=>{replacing=!replacing;render()}
const tap=a=>replacing?replaceOne(a):insert(a,s.hand.includes(a)?'sentence':'hand')
function release(){if(!drag)return;drag.ghost?.remove();drag.cell?.classList.remove('aim');drag.el.classList.remove('innerdrag');drag=null}
document.addEventListener('pointerdown',e=>{
 let el=e.target.closest('#soloBoard .tile')
 if(!el||!e.isPrimary||e.button!==0||drag)return
 e.preventDefault()
 const {left,top,width,height}=el.getBoundingClientRect()
 drag={id:e.pointerId,el,a:Number(el.dataset.id),x:e.clientX,y:e.clientY,left,top,width,height}
 el.setPointerCapture?.(e.pointerId)
})
document.addEventListener('pointermove',e=>{
 if(!drag||e.pointerId!==drag.id||replacing)return
 const d=drag,x=e.clientX-d.x,y=e.clientY-d.y
 if(!d.ghost&&Math.hypot(x,y)<7)return
 if(!d.ghost){
   const g=d.ghost=d.el.cloneNode(true);g.classList.remove('fresh');g.classList.add('ghost');g.setAttribute('aria-hidden','true')
   Object.assign(g.style,{width:d.width+'px',height:d.height+'px'});document.body.append(g);d.el.classList.add('innerdrag')
 }
 d.ghost.style.left=d.left+x+'px';d.ghost.style.top=d.top+y+'px'
 d.cell?.classList.remove('aim');d.cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('.cell');d.cell?.classList.add('aim')
})
document.addEventListener('pointerup',e=>{
 if(!drag||e.pointerId!==drag.id)return
 const {a,ghost,cell}=drag;release()
 if(!ghost)tap(a)
 else if(cell)insert(a,cell.parentNode.id,+cell.dataset.i)
})
document.addEventListener('pointercancel',release)
window.addEventListener('blur',release)
document.addEventListener('click',e=>{const el=e.target.closest('#soloBoard .tile');if(el&&e.detail===0)tap(+el.dataset.id)})
$('undoBtn').onclick=()=>{if(!s.undo.length)return;[s.line,s.hand]=s.undo.pop();clack();render()}
$('clear').onclick=()=>{step();s.hand=s.hand.map(c=>c==null?s.line.shift():c);clack(1);render()}
$('shuffleBtn').onclick=()=>{step();const available=mix(s.hand.filter(a=>a!=null));s.hand=s.hand.map(a=>a==null?null:available.pop());clack(1);render()}
$('audio').onclick=()=>{s.sound=!s.sound;clack(1);$('audio').innerHTML=icon(s.sound?'sound':'mute');$('audio').setAttribute('aria-pressed',String(s.sound));save();notify(s.sound?'牌声已开':'牌声已关')}
document.addEventListener('keydown',e=>{
 if($('soloBoard').hidden||$('sheet').open||e.repeat||e.ctrlKey||e.metaKey||e.altKey)return
 if(e.key==='Backspace'){e.preventDefault();$('undoBtn').click()}
 if(e.key==='Escape'){release();if(replacing){replacing=false;render()}}
})
const btn=(id,label,main=false)=>'<button class="pill'+(main?' primary':'')+'" id="'+id+'">'+label+'</button>'
const group=(...a)=>'<div class="sheetbtns">'+a.join('')+'</div>'
const opt=(id,title,text,active=false)=>'<button class="option'+(active?' current':'')+'" id="'+id+'">'+title+'<small>'+text+'</small></button>'
const fine=(id,text)=>'<button class="fine" id="'+id+'">'+text+'</button>'
const bind=(id,fn)=>{if($(id))$(id).onclick=fn}
const must=()=>!$('soloBoard').hidden&&(s.phase==='pass'||s.phase==='result')
function sheet(title,html,name=''){
 clearTimeout(timer);$('toast').classList.remove('on')
 release();sheetName=name
 $('body').innerHTML='<h2 id="dialogTitle">'+title+'</h2>'+html+'<div class="error" role="status"></div>'
 $('close').hidden=must();$('close').style.display=must()?'none':''
 if(!$('sheet').open)$('sheet').showModal()
 $('sheet').scrollTop=0
}
function closeSheet(){$('sheet').close();sheetName=''}
$('close').onclick=closeSheet
$('sheet').oncancel=e=>{if(must())e.preventDefault()}
$('sheet').onclick=e=>{if(!must()&&e.target===$('sheet'))closeSheet()}
function ask(title,p,fn){
 sheet(title,'<p>'+p+'</p>'+group(btn('no','先不换'),btn('yes','确定',true)))
 bind('no',closeSheet);bind('yes',()=>{closeSheet();fn()})
}
function next(){
 closeSheet();clack(1)
 if(s.n+1>=s.bag.length)fresh()
 else{s.n++;start()}
}
$('change').onclick=()=>{
 if(s.p1)return
 if(!more())ask('另开一副？','不够再发一手了。重新洗 196 张，这一手会收起来。',next)
 else if(s.line.length)ask('换一手？','当前排好的字会收起来，牌堆再减去 14 张。',next)
 else next()
}
const readout=(who,t,cls='')=>'<div class="writing '+cls+'"><small>'+who+'</small>'+escapeText(t)+'</div>'
function finalText(){
 let lines=[[s.duo?'先手':'你的读法',s.p1]]
 if(s.duo)lines.push(['后手',s.p2])
 else if(s.peer)lines.push(['远方的回牌',s.peer])
 else if(current().id!=null){
  const [a,b]=pairs[current().id],same=han(a).join('')===han(s.p1).join('')
  lines.push([same?'撞词啦！再翻一种读法':'茶馆的底牌 · 预先写好',same?b:a])
 }
 return lines
}
function quote(lines){return lines.map(a=>a[1]).join('\n')}
async function copy(t){
 try{await navigator.clipboard.writeText(t)}
 catch{
  const input=document.createElement('textarea');input.value=t;$('body').appendChild(input);input.select()
  try{if(!document.execCommand('copy'))throw Error()}catch{notify('请长按选中文字复制。');return}
  input.remove()
 }
 notify('抄好了。')
}
function result(){
 const lines=finalText(),raw=quote(lines),fav=()=>favorites.includes(raw)
 sheet(s.duo?'一起翻牌！':'胡啦！',lines.map(([who,t],i)=>readout(who,t,i?'other':'')).join('')+
 (s.mode!=='random'&&!s.duo&&!s.peer?'<div id="more"></div>':'')+
 (!s.duo&&!s.peer?'<div id="post">'+fine('mail','和远方的朋友对句')+'</div>':'')+
 group(btn('pin',fav()?'已收藏':'收进名句簿'),btn('copyLine','抄走'),btn('again',more()?'下一手':'再开一副',true))+
 '<small>牌堆还有 '+leftCount()+' 张 · '+(more()?'下一手再摸 14 张':'已到最后一手')+'</small>'+
 (s.wasV3?fine('uniqueNext','另开一副 · 196 张不重字'):''),'result')
 bind('uniqueNext',()=>{closeSheet();fresh(s.mode==='random'?'random':'dream');clack(1)})
 if($('more')){
  const other=pairs[current().id].find(x=>!lines.some(([w,t])=>han(t).join('')===han(x).join('')))
  if(other){$('more').innerHTML=fine('other','还有一种读法');bind('other',()=>{$('more').innerHTML=readout('又一种胡法',other)})}
 }
 bind('mail',()=>{
   const tiles=Array.from(current().tiles).join(' ')
   $('post').innerHTML='<hr><small>只抄原牌，不带你的句子。自己发给朋友，等对方回一句，再粘到这里。关页重开也能接着等。</small>'+
    '<p style="user-select:text">'+tiles+'</p>'+group(btn('mailcopy','复制十四张牌'))+
    '<textarea id="incoming" maxlength="96" placeholder="粘贴对方的句子，可带标点" aria-label="朋友的回牌"></textarea>'+
    '<div id="mismatch" role="status"></div>'+group(btn('mailcancel','收起'),btn('confirmpeer','一起翻牌',true))
   $('post').scrollIntoView({block:'nearest'})
   bind('mailcancel',result)
   bind('mailcopy',()=>copy(tiles))
   bind('confirmpeer',()=>{
     const text=$('incoming').value.trim(),needed=Array.from(current().tiles),extra=[]
     for(const c of han(text)){const j=needed.indexOf(c);if(j<0)extra.push(c);else needed.splice(j,1)}
     const status=$('mismatch')
     if(needed.length||extra.length){
       status.textContent=[needed.length?'少了「'+needed.join('')+'」':'',extra.length?'多了「'+extra.join('')+'」':''].filter(Boolean).join('，')
       return
     }
     if(/[^\p{Script=Han}\p{P}\p{Z}\s～]/u.test(text)){status.textContent='只留原牌和标点，其他说明先拿掉。';return}
     s.peer=text;save();clack(2);result()
   })
 })
 bind('again',next);bind('copyLine',()=>copy(raw))
 bind('pin',()=>{if(fav())return;favorites.unshift(raw);if(write(listKey,favorites))$('pin').textContent='已收藏'})
}
function pass(){
 sheet('先手已扣牌','<p>把手机交给下一位。两手牌一字不差，顺序重新洗过，先手的句子已经藏好。</p>'+group(btn('second','我是后手，开始',true)),'pass')
 bind('second',()=>{closeSheet();start(true)})
}
const clean=t=>t.replace(/[\s，。！？、；：…—～“”‘’「」『』（）,.!?'":~]/g,'')
$('win').onclick=()=>{
 if(replacing){replacing=false;render()}
 if(s.line.length!==14){say('还差 '+(14-s.line.length)+' 张。先把字都摆上来。');return}
 const t=textOf(s.line)
 sheet('断个句？','<p>可以直接交，也可以给这十四个字加点标点。</p><textarea aria-label="断句" id="speak" maxlength="64" spellcheck="false">'+t+'</textarea>'+group(btn('revise','再想想'),btn('submit',s.duo&&!s.p1?'扣好传给下家':'亮牌',true)),'submit')
 bind('revise',closeSheet)
 bind('submit',()=>{
  const sentence=$('speak').value.trim()
  if(clean(sentence)!==t)return notify('这里能加标点。想换字序，先回桌上拖动牌。')
  if(s.p1)s.p2=sentence;else s.p1=sentence
  s.phase=(s.duo&&!s.p2)?'pass':'result';clack(s.phase==='result'?2:1);render()
  s.phase==='pass'?pass():result()
 })
}
$('collection').onclick=()=>{
 sheet('名句簿',favorites.length?'<small>只收藏在当前浏览器里。点句子下方可以抄走。</small>'+favorites.map((q,i)=>'<div class="writing" style="white-space:pre-line">'+escapeText(q)+fine('c'+i,'复制')+'</div>').join(''):'<p>还空着呢。等你胡了牌，记得把最离谱的那句留下来。</p>')
 favorites.forEach((q,i)=>bind('c'+i,()=>copy(q)))
}
$('guide').onclick=()=>{
 sheet('字摸怎么玩','<p><em>十四张，一字不落。</em> 点下面的牌上桌，点上桌的牌退回。拖动可以插入或调序。标点免费，谐音随意，不限时。</p><p><em>一副一字一张。</em> 同牌异梦和散牌局各发 196 个不同的字。打掉「我」，这副就再也没有「我」了。想重温有重字的题，点左上角选「旧题回放」。</p><p><em>同牌异梦</em> 揭晓时翻开事先写好的另一种读法。没有标准答案，敢念出来就算胡。</p><p><em>散牌局</em> 按字库现配牌，不预设句子。单人可以点「换一张」再丢牌，每次从牌堆末尾摸一张，不可撤回。点牌堆可以改梗。两种玩法都能选双人传手机。</p><p>边牧可以摸，小鸟可以问。亮牌后点「和远方的朋友对句」，复制原牌发给朋友，再粘回对方排的句子。</p><small>加赛进度留在本浏览器。点「回茶馆」可开联机桌。</small>'+group(btn('go','回桌',true)))
 bind('go',closeSheet)
}
function modeMenu(){
 const info=s.duo?'两人传手机':'单人玩'
 sheet('开哪一桌？',opt('dream','同牌异梦','整副 196 字不重。每手都有两种读法。',s.mode==='dream')+
 opt('random','散牌局','随机抽 196 个不同的字，半数手牌带梗。',s.mode==='random'&&!s.wasV3)+
 '<hr>'+opt('together',s.duo?'双人传手机 ✓':'双人传手机','先手扣牌，后手拿到同样的十四字。两人一起揭晓。',s.duo)+
 '<small>当前'+info+'。点上面的玩法会重开一副。点「双人传手机」可切换人数，保留这手牌。</small>'+fine('dictionary','看看字库')+fine('retro','旧题回放 · 允许重字'))
 for(const m of ['dream','random','retro'])bind(m,()=>{
   const go=()=>{closeSheet();fresh(m);clack(1)}
   if(s.n||progress())ask('重开一副？','会收起本桌，按新玩法摸 196 张。',go)
   else go()
 })
 bind('together',()=>{
  const go=()=>{s.duo=!s.duo;closeSheet();start();notify(s.duo?'先手请组句，别给后手看到哦。':'已回到单人桌。')}
  if(progress())ask('切换人数？','这一手会从头排，两个人都拿相同的字。',go);else go()
 })
 bind('dictionary',dictionary)
}
$('mode').onclick=modeMenu
function deck(){
 const d=s.mode!=='random'
 sheet('牌堆','<div><b class="big">'+leftCount()+'</b> / 196 张</div><div class="meter"><i style="width:'+leftCount()/1.96+'%"></i></div>'+
 '<p>已发 '+(s.n+1)+' 手，还能再发 '+Math.floor(leftCount()/14)+' 手。每手共用 14 张，洗牌和重排不扣牌。</p>'+
 (!d&&!s.duo?'<p>已换 '+(s.discards?.length||0)+' 张'+(s.discards?.length?'，打过「'+s.discards.join(' ')+'」':'')+'。换字从牌堆末尾摸，不可撤回。</p>':'')+
 '<small>'+(uniqueTable()?modeTitle()+' · 一字一张，整副不重。':s.wasV3?'这副保留了旧版进度，允许重字。点左上角可另开一副。':'旧题回放 · 这副允许重字。')+'</small>'+
 group(btn('toFriend','抄走这手'),btn('dictionary','看字库 · 加梗',true))+
 '<hr><small>把这手的十四个字发给朋友，等两边都排好再对答案。</small>')
 bind('toFriend',()=>copy(Array.from(current().tiles).join(' ')));bind('dictionary',dictionary)
}
$('deck').onclick=deck
function showConflict(reason){
 const el=$('wordIssue')
 el.textContent=reason
 if(reason)el.scrollIntoView({block:'center'})
}
function dictionary(){
 sheet('字库 · 散牌局','<p><em>'+lexicon.length+' 个不同的字</em>，每副取 196 张。整副一字一张，换掉的字也不回来。点开每一类看字。</p>'+
 pools.map(([n,a,b],i)=>'<details><summary>'+n+' · '+['2 张','3 张','4 张','2 张','1–3 张','0–2 张'][i]+'</summary>'+unique(a+b).join(' ')+'</details>').join('')+
 '<details><summary>一起进手的梗</summary>'+unique(twins).join('　')+'</details><hr>'+
 '<p><em>加几对自己的梗</em></p><small>每副七手带梗，各用一对。占一个称呼位和一个场景位，入手后随便拆。自选优先，最多七对，字不能重。</small>'+
 '<input id="custom" placeholder="嘉豪 老王 霸总" aria-label="双字梗" maxlength="100" value="'+escapeText(s.words.join(' '))+'">'+
 '<div id="wordIssue" class="error" role="status"></div>'+
 '<div id="tags" class="smallrow">'+['嘉豪','老王','祖坟','前夫','神仙','男模','假发'].map(w=>'<button class="tag">'+w+'</button>').join('')+'</div>'+
 '<b>每手几张搅局字？</b><div class="smallrow" id="spice">'+[0,1,2].map(n=>'<button class="tag '+(n===s.spice?'active':'')+'" data-value="'+n+'">'+['0 · 收敛','1 · 刚好','2 · 发疯'][n]+'</button>').join('')+'</div>'+
 '<small>搅局字多一张，地点或物件就少一张。每个字都可以跨类用。</small>'+group(btn('baggo','配一副散牌',true)))
 $('custom').oninput=()=>showConflict('')
 let chosen=s.spice
 const tokens=()=>$('custom').value.split(/[\s,，、。/；;]+/).filter(Boolean)
 $('tags').onclick=e=>{if(e.target.tagName!=='BUTTON')return;showConflict('');const w=e.target.textContent,ws=tokens();$('custom').value=(ws.includes(w)?ws.filter(x=>x!==w):ws.concat(w)).join(' ')}
 $('spice').onclick=e=>{if(e.target.tagName!=='BUTTON')return;chosen=+e.target.dataset.value;for(const c of $('spice').children)c.classList.toggle('active',c===e.target)}
 bind('baggo',()=>{
   const list=tokens()
   if(customIssue(list))return showConflict(customIssue(list))
   const go=()=>{s.spice=chosen;s.words=list;closeSheet();fresh('random');clack(1)}
   if(s.n||progress())ask('换成散牌局？','会收起本桌，按这份字库重新发牌。',go);else go()
 })
}
