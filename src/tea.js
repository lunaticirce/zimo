const Zimo=(()=>{
 const board=$('mah'),solo=$('soloBoard')
 const homeKey='zimotea:local-round1',pickKey='zimotea:mode-v5'
 const esc=escapeText,book=$('collection').onclick,oldTips=$('guide').onclick,oldBird=$('bird').onclick
 const labels=['春笋','桃酥','乌龙','桂花']
 const short=(name)=>Array.from(String(name)).slice(0,10).join('')
 const control=(id,t,hot=false,off=false)=>'<button class="key'+(hot?' punch':'')+'" id="'+id+'"'+(off?' disabled':'')+'>'+t+'</button>'
 const tiny=(id,t)=>'<button class="chip" id="'+id+'">'+t+'</button>'
 const star=t=>'<div class="divider"><i></i>'+t+'<i></i></div>'
 const title=(a,b)=>'<div class="teatitle"><h1>'+a+'</h1><p>'+b+'</p></div>'
 const fancy=txt=>'<div class="samples" aria-hidden="true">'+Array.from(txt,(x,i)=>'<b class="'+(i%3===1?'rouge':'')+'">'+x+'</b>').join('')+'</div>'
 const msg=txt=>notify(String(txt||'出了点小差错').slice(0,90))
 const ruleText='<p><em>开桌</em>　共用一副 196 张，每字仅一张。每人 13 张暗牌，庄家先摸。</p><p><em>吃或摸</em>　只有下家能吃刚打出的字。吃代替摸，不扣牌堆。手里有 14 张时，打一张，或用完所有字报胡。末张打出后，下家还能吃。</p><p><em>理牌</em>　拖动字牌排顺序。点一下选牌，再点「打出」。报胡时可以调序、添标点，在「容我狡辩」里解释谐音。狡辩不占字牌。</p><p><em>投票</em>　除报胡者外，每人一票，胡过也能投。过半同意才算胡，没通过就打一张。已经胡牌的玩家不再摸打，掉线时跳过其待投的票。</p><p><em>收牌</em>　只剩一人或流局时结算。最后一人不补牌，可以选择亮出十三张，大家一起猜还差哪个字。下一局换庄。</p>'
 let room=null,link=null,desk=null,local=null,orders={},picked='',dragging=null,shield=true,lastSeen='',draft=null,viewing='home',networkBusy=false
 // Keep chat separate from board.innerHTML and the claim editor. It lives only
 // in this room, never in the local deck, handoff, saved game or favourites.
 const chat=(()=>{
  const open=$('chatOpen'),panel=$('chatPanel'),log=$('chatLog'),badge=$('chatBadge')
  const input=$('chatInput'),send=$('chatSend'),status=$('chatStatus')
  let lines=[],read=0,pending=null,timeout,cooldown,error=''
  const mine=line=>line.seat===room.seat&&line.name===room.people[room.seat]?.name
  const latest=()=>lines.at(-1)?.id||0
  const nearEnd=()=>log.scrollHeight-log.clientHeight-log.scrollTop<24
  function unread(){
   if(!panel.hidden&&!document.hidden&&nearEnd())read=latest()
   const n=lines.filter(m=>m.id>read&&!mine(m)).length
   badge.hidden=!n;badge.textContent=n||''
   open.setAttribute('aria-label',n?'桌聊，'+n+' 条未读':'桌聊')
  }
  function controls(){
   const text=input.value.trim(),n=Array.from(text).length
   const invalid=n>120?'最多 120 个字。':/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text)?'请写在一行里。':''
   send.disabled=!room?.online||!text||!!invalid||!!pending||!!cooldown
   $('chatCount').textContent=n+' / 120'
   $('chatCount').classList.toggle('over',n>120)
   status.textContent=invalid||error||(pending?'等房主确认…':'')
  }
  function receive(next){
   open.hidden=!Array.isArray(next.chat)||!next.ready
   if(open.hidden){panel.hidden=true;open.setAttribute('aria-expanded','false');return}
   const t=next.round
   $('chatTurn').textContent=!next.online?'已掉线，先回桌重连':!t?'等候发牌':t.phase==='end'?'本局已结束':
    t.phase==='vote'?(t.votes[next.seat]===null?'等你投票':'投票中'):t.turn===next.seat?'轮到你了':'等 '+short(t.players[t.turn].name)+(t.phase==='draw'?' 摸牌':' 出牌')
   const incoming=next.chat
   if(pending&&incoming.some(m=>m.id>pending.after&&mine(m)&&m.text===pending.text)){
    if(input.value.trim()===pending.text)input.value=''
    clearTimeout(timeout);pending=null;error=''
   }
   controls()
   if(lines===incoming||latest()===incoming.at(-1)?.id&&lines.length===incoming.length)return
   const follow=nearEnd()||(incoming.length&&mine(incoming.at(-1)))
   const tail=latest()
   if((incoming.at(-1)?.id||0)<read)read=0
   // Retain the existing bubbles while someone scrolls back through the log.
   const from=incoming.findIndex(m=>m.id===tail)+1
   while(log.childElementCount>from)log.firstElementChild.remove()
   lines=incoming
   log.insertAdjacentHTML('beforeend',lines.slice(from).map(m=>'<div class="chatLine'+(mine(m)?' mine':'')+'"><bdi>'+
    esc(m.name)+'</bdi><div dir="auto">'+esc(m.text)+'</div></div>').join(''))
   if(follow)log.scrollTop=log.scrollHeight
   unread()
  }
  function submit(){
   if(send.disabled||!room?.online||!link)return
   const text=input.value.trim()
   error='';pending={text,after:latest()}
   timeout=setTimeout(()=>{pending=null;error='发送未确认，先看看桌聊。';controls()},8000)
   try{
    link.chat(text)
    cooldown=setTimeout(()=>{cooldown=null;controls()},1000)
   }catch(e){clearTimeout(timeout);pending=null;error=e.message}
   controls()
  }
  function fit(){
   if(panel.hidden)return
   const follow=nearEnd()
   const viewport=window.visualViewport
   panel.style.setProperty('--chatY',(viewport?.offsetTop||0)+'px')
   panel.style.setProperty('--chatH',(viewport?.height||innerHeight)+'px')
   if(follow)log.scrollTop=log.scrollHeight
  }
  function close(){
   panel.hidden=true;open.setAttribute('aria-expanded','false')
  }
  function clear(){
   close();open.hidden=true;lines=[];read=0;pending=null;error='';input.value=''
   clearTimeout(timeout);clearTimeout(cooldown);cooldown=null
   log.replaceChildren();$('chatTurn').textContent='';unread();controls()
  }
  open.onclick=()=>{
   if(!panel.hidden)return close()
   panel.hidden=false;open.setAttribute('aria-expanded','true')
   fit();log.scrollTop=log.scrollHeight;unread()
   const target=matchMedia('(pointer:coarse)').matches?panel:input
   target.focus({preventScroll:true})
  }
  $('chatClose').onclick=()=>{close();open.focus({preventScroll:true})}
  const outside=e=>{
   if(!panel.hidden&&!panel.contains(e.target)&&!open.contains(e.target))close()
  }
  document.addEventListener('pointerdown',outside)
  document.addEventListener('focusin',outside)
  document.addEventListener('keydown',e=>{
   if(!panel.hidden&&e.key==='Escape'&&!e.isComposing)$('chatClose').click()
  })
  input.oninput=()=>{error='';controls()}
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat){e.preventDefault();submit()}}
  send.onclick=submit
  log.onscroll=unread
  document.addEventListener('visibilitychange',unread)
  window.visualViewport?.addEventListener('resize',fit)
  window.visualViewport?.addEventListener('scroll',fit)
  return {clear,receive}
 })()
 const codeFromHash=()=>location.hash.startsWith('#room=')?location.hash.slice(6,156).split('.')[0].toUpperCase():''
 function keep(t){write(pickKey,t)}
 function surface(name){
  viewing=name;solo.hidden=name!=='solo';board.hidden=!solo.hidden
  document.body.classList.toggle('matchplay',name==='match')
  board.className='mah '+name
  if(name==='solo'){
   board.innerHTML='';keep('solo')
   if(!s.hand)start();else{render();if(s.phase==='pass')pass();if(s.phase==='result')result()}
   return
  }
  keep('home')
 }
 function home(keepLink=false){
  release();closeSheet();chat.clear()
  if(link){link.stop(false);link=null}
  if(keepLink!==true&&location.hash.startsWith('#room='))history.replaceState(null,'',location.pathname+location.search)
  room=null;desk=null;local=null;orders={};picked='';draft=null;networkBusy=false;lastSeen=''
  surface('home')
  const host=TeaLink.saved(),localDesk=load(homeKey,null)
  board.innerHTML='<section class="welcome">'+fancy('字摸茶馆')+star('十四个字，胡说八道')+
   '<div class="entrance">'+control('netHost','开张牌桌',true)+control('netJoin','加入牌桌')+'</div>'+
   '<div class="after">'+tiny('localPlay','传手机玩')+tiny('soloPlay','同牌异梦')+tiny('seatHelp','邀请小机')+tiny('mahHelp','玩法')+'</div>'+
   (host||localDesk?'<div class="resume">'+(host?tiny('backRoom','恢复联机桌'):'')+(localDesk?tiny('backLocal','继续同机桌'):'')+'</div>':'')+
   '<p class="flavor">2–4 人文字麻将　·　没有倒计时</p></section>'
  bind('netHost',()=>setup(true));bind('netJoin',()=>setup(false))
  bind('seatHelp',seatGuide);bind('mahHelp',guide);bind('soloPlay',()=>surface('solo'));bind('localPlay',localSetup)
  bind('backRoom',()=>setup(true,host.code,true));bind('backLocal',()=>resumeLocal(localDesk))
 }
 function seatGuide(){
  const url='https://lunaticirce.github.io/zimo/zimo-mcp-v3.zip'
  const digest='@SEAT_SHA256@'
  const line='请给当前项目安装或更新「字摸茶馆」的 zimo 客座。用 Node.js 22.15 或更高版本，从 '+url+' 下载发布包，核对 SHA-256 为 '+digest+' 后解压到固定目录，检查文件并运行 node check.cjs 自检。按输出的本机路径配置项目级 stdio MCP，保留其他设置，用 zimo 的 state 检查是否空闲。先别入座，等我给你房间邀请。'
  sheet('邀请小机','<div class="seatGuide"><p><em>先装客座</em>　把下面这段话发给电脑上的 Codex。只需要装一次，旧版客座也能这样更新。</p>'+
   '<textarea readonly id="installText" rows="3" aria-label="给 Codex 的安装说明" spellcheck="false">'+esc(line)+'</textarea>'+
   group(btn('copySetup','复制安装说明',true))+
   '<small id="copyStatus" role="status">只含通用安装说明，不含房间邀请。</small>'+
   '<hr><p><em>再请入座</em>　开桌时勾选「加密转发试用」。点「复制邀请」，把完整链接私发给小机。它和你各拿一手牌。</p>'+
   '<small>需要支持本地 MCP 的客户端和 Node.js 22.15 以上版本。小机自己的手牌和桌聊会进入它的会话。房主保管牌局，EMQX 公共测试服务转发密文。</small>'+
   '<a class="seatDownload" href="'+url+'" download="zimo-mcp-v3.zip">手动下载客座 · v3</a></div>','seatGuide')
  const field=$('installText'),status=$('copyStatus')
  bind('installText',()=>field.select())
  bind('copySetup',async()=>{
   try{await navigator.clipboard.writeText(line)}
   catch{
    field.focus();field.select()
    let copied=false
    try{copied=document.execCommand('copy')}catch{}
    if(!copied){status.textContent='已选中，长按文字复制。';return}
   }
   status.textContent='复制好了，发给自己的 Codex 吧。'
  })
 }
 function guide(){
  sheet('文字麻将',ruleText+
   '<p><em>桌聊</em>　联机时点右上角「桌聊」。房主、牌友和小机都能读到入座后的消息。房主标签页暂存最近 40 条，散桌清空，不进名句簿。旧版仍能打牌，看不到桌聊。</p>'+
   '<p><em>网络</em>　默认由 PeerJS 牵线。直连不通，可以请房主重开桌，勾选加密转发，发新邀请。转发需双方同意，使用 EMQX 公共测试服务。房主保管所有手牌，请与熟人开桌，保留原标签页。</p><small>也可以在茶馆选「同牌异梦」，一人猜句或两人玩同一手牌。</small>'+group(btn('guideBack','懂了',true)))
  bind('guideBack',closeSheet)
 }
 $('guide').onclick=()=>viewing==='solo'?oldTips():guide()
 $('bird').onclick=()=>{if(viewing==='solo')oldBird();else say(viewing==='match'?'牌码好了再胡，别漏一个字。':'我只看牌，不告密。')}
 $('collection').onclick=()=>book()
 function options(){
  return '<details class="hostopts"><summary>自选字库</summary><small>最多七对双字梗，空格隔开，字不能重。整副洗开，可能分到不同人手中。</small><input id="playWords" aria-label="自选字库" maxlength="80" placeholder="嘉豪 老王 祖坟"><label>搅局字　<select id="playSpice">'+['少一点','刚刚好','多一点'].map((v,i)=>'<option value="'+i+'"'+(i===s.spice?' selected':'')+'>'+v+'</option>').join('')+'</select></label></details>'
 }
 function opts(){
  const words=$('playWords').value.split(/[\s,，、。/；;]+/).filter(Boolean)
  const issue=customIssue(words)
  if(issue)throw Error(issue)
  return {words,spice:Number($('playSpice').value)}
 }
 function setup(owner,code='',resume=false){
  const savedHost=TeaLink.saved()
  const fragment=location.hash.slice(6).split('.')[1]||''
  const fromInvite=!owner&&!!code&&!!fragment
  const relayOpt=owner&&!resume?'<label class="relayOpt"><input type="checkbox" id="altRoute">换条线路 · 加密转发试用</label><small>勾选后，邀请会改用 EMQX 公共测试服务。手牌和昵称按座位加密。服务可见网络地址、频道和流量。限好友试玩，请用昵称。</small>':''
  const usingRelay=fromInvite||resume&&savedHost?.relay
  const oldName=resume?savedHost.seats[0].name:code?TeaLink.lastName(code,fromInvite?fragment:''):''
  sheet(owner?(resume?'恢复牌桌':'开张牌桌'):'加入牌桌',
   (!owner&&!fromInvite?'<label>房间码<input id="joinCode" maxlength="18" spellcheck="false" autocomplete="off" value="'+esc(code)+'" placeholder="输入房主给的十二位房间码"></label>':'')+
   '<label>桌上怎么称呼你？<input id="myName" autocomplete="off" maxlength="10" value="'+esc(oldName||load('tea:nick',''))+'" placeholder="'+(owner?'房主':'牌友')+'" '+(resume?'readonly':'')+'></label>'+
   (owner&&!resume?options():'')+relayOpt+
   (owner&&savedHost&&!resume?'<p><em>开新桌会替换这个标签页的旧房间。</em></p>':'')+
   (usingRelay?'<p><em>这桌用加密转发</em></p><small>点击同意后，牌局用 EMQX 公共测试服务转发。手牌和昵称按座位加密。服务可见网络地址、频道和流量。房主设备保管所有手牌。只和熟人玩，用昵称即可。</small>':'<small>默认由 PeerJS 牵线，牌友与服务方可能看到网络地址。房主设备掌握所有手牌。请只邀请熟人。</small>')+
   '<small>桌聊对房主、牌友和小机可见，消息可能进入小机的会话。</small>'+
   group(btn('startNet',usingRelay?'同意并入座':owner?'坐下开桌':'入座',true)),'setup')
  const enter=$('startNet')
  if($('altRoute'))$('altRoute').onchange=e=>{enter.textContent=e.target.checked?'同意并开桌':'坐下开桌'}
  bind('startNet',async()=>{
    if(enter.disabled)return
    enter.disabled=true
    try{
     const name=$('myName').value.trim()||(owner?'房主':'牌友'+Math.floor(Math.random()*90+10))
     const pin=owner||fromInvite?code:$('joinCode').value.replace(/[\s-]/g,'').toUpperCase()
     if(!TeaLink.cleanName(name))throw Error('请换个简短的昵称。')
     if(!owner&&!TeaLink.validCode(pin))throw Error('请填写房主发来的十二位房间码。')
     const config=owner&&!resume?opts():{}
     if(fromInvite&&!TeaRelay.pubOk(fragment))throw Error('邀请不完整，请复制完整链接。')
     const relay=resume?savedHost.relay:fromInvite?{pub:fragment}:$('altRoute')?.checked?await TeaRelay.make():null
     if(!$('sheet').open||$('startNet')!==enter)return
     if(location.protocol!=='file:'){
      const h=owner?'':'#room='+pin+(relay?'.'+relay.pub:'')
      history.replaceState(null,'',location.pathname+location.search+h)
     }
     write('tea:nick',name);closeSheet()
     link=TeaLink.connect({owner,code:pin,name,resume,relay,options:config,update:incoming,problem:msg,ended:t=>{link=null;home();msg(t)}})
    }catch(e){enter.disabled=false;if(!$('sheet').open)home();msg(e.message)}
  })
 }
 function lobby(){
  surface('lobby')
  const host=room.owner,can=room.people.length>=2&&room.people.every(x=>x.online)&&room.online
  const showInvite=host&&room.ready
  board.innerHTML='<section class="welcome">'+title(room.connecting?'沏茶中…':!room.online?'没连上':host?'牌桌摆好了':'已经入座',esc(room.status||(host?'复制邀请发给朋友，坐满两人就能开。':'等房主发牌。别让页面睡着啦。')))+
   (showInvite?'<div class="invite"><label>'+(room.relayPub?'加密转发 · 请复制完整链接':'房间码')+'　<b id="roomCode">'+(room.relayPub?'':esc(room.code))+'</b></label><input type="text" readonly aria-label="邀请链接" id="inviteLink" value="'+esc(inviteURL())+'">'+tiny('copyInvite','复制邀请')+'</div>':'')+
   '<div class="roster">'+room.people.map((p,i)=>'<div><span>'+esc(short(p.name))+(i===room.seat?' · 我':'')+'</span><small>'+(p.online?(i?'已入座':'房主'):'掉线')+'</small>'+(host&&i?'<button data-kick="'+i+'">移出</button>':'')+'</div>').join('')+'</div>'+
   '<div class="entrance">'+control('roomLeave','回茶馆')+(!room.online&&!room.connecting?control('retry','重连',true):host?control('startMatch','发牌',true,!can):'')+'</div>'+
   (showInvite&&room.relayPub?tiny('seatHelp','邀请小机'):'')+
   '<p class="flavor">'+(!room.online&&!room.connecting&&!room.relayPub?'直连不通时，请房主重开桌，勾选「加密转发试用」并发新邀请。':'房主请保留此页。切到后台可能中断连接。')+'</p></section>'
  bind('roomLeave',leave);bind('retry',()=>link.retry());bind('copyInvite',()=>copyInvite())
  bind('startMatch',()=>{try{link.start()}catch(e){msg(e.message)}})
  bind('inviteLink',e=>e.target.select());bind('seatHelp',seatGuide)
  board.querySelectorAll('[data-kick]').forEach(b=>b.onclick=()=>link.kick(+b.dataset.kick))
 }
 function inviteURL(){
  const base=location.protocol==='file:'?'https://lunaticirce.github.io/zimo/':location.origin+location.pathname
  return base+'#room='+room.code+(room.relayPub?'.'+room.relayPub:'')
 }
 async function copyInvite(){
  const el=$('inviteLink')
  try{await navigator.clipboard.writeText(el.value);msg('邀请已复制，发给牌友吧。')}
  catch{el.focus();el.select();try{if(document.execCommand('copy'))return msg('已复制。')}catch{}msg('请长按所选链接复制。')}
 }
 function leave(){
  const host=room?.owner,online=!!room
  if(!online){persistLocal();home();return}
  const stop=()=>{const l=link;link=null;l?.stop();home()}
  if(!room.ready&&!room.connecting)return stop()
  sheet(host?'要散桌吗？':'要离桌吗？','<p>'+(host?'房主离桌会结束所有人的牌局。':'开局后请留在桌上，轮到你时别人需要等你。')+'</p>'+group(btn('stay','留下'),btn('leaveNow',host?'散桌':'离开',true)))
  bind('stay',closeSheet);bind('leaveNow',stop)
 }
 function incoming(next){
  const previous=room
  room=next;chat.receive(next)
  if(next.chatOnly)return
  if(!next.round){
   if(previous?.round){closeSheet();desk=null;draft=null;orders={};networkBusy=false}
   lobby();return
  }
  const changed=!previous||previous.count!==next.count
  const before=previous?.round
  networkBusy=false
  if(changed){picked='';orders={};draft=null;closeSheet()}
  if(before&&next.round.rev!==before.rev&&next.round.turn===room.seat&&before.turn!==room.seat)clack(1)
  if(before&&next.round.winners.length>before.winners.length)clack(2)
  desk=next.round
  if((sheetName==='claim'&&desk.phase!=='discard')||(sheetName==='reveal'&&!desk.canReveal))closeSheet()
  if(dragging&&before?.rev===desk.rev)return
  drawBoard()
 }
 function localSetup(){
  sheet('传手机玩','<p>每人一手暗牌。交接时先收好牌，拿到手机再翻开。</p>'+
   '<div id="numbers" class="smallrow">'+[2,3,4].map(n=>'<button class="tag '+(n===2?'active':'')+'" data-n="'+n+'">'+n+' 人</button>').join('')+'</div>'+
   '<div class="localnames">'+labels.map((n,i)=>'<input id="local'+i+'" aria-label="座位 '+(i+1)+'" placeholder="'+n+'" maxlength="10" '+(i>=2?'hidden':'')+'>').join('')+'</div>'+options()+
   (load(homeKey,null)?'<small>开始新桌会替换之前的同机进度。</small>':'')+group(btn('startLocal','洗牌入座',true)))
  let n=2
  $('numbers').onclick=e=>{if(!e.target.dataset.n)return;n=+e.target.dataset.n;for(const a of $('numbers').children)a.classList.toggle('active',+a.dataset.n===n);labels.forEach((x,i)=>$('local'+i).hidden=i>=n)}
  bind('startLocal',()=>{
   try{
    const names=labels.slice(0,n).map((x,i)=>$('local'+i).value.trim()||x)
    if(new Set(names).size!==n||!names.every(TeaLink.cleanName))throw Error('用不同的简短昵称，交接才不会认错。')
    const options=opts()
    resumeLocal({match:TileRound.create(names,options),count:1,options,orders:{}})
   }catch(e){msg(e.message)}
  })
 }
 function mySeat(){
  if(room)return room.seat
  const t=local.match
  if(t.phase==='vote')return t.votes.indexOf(null)
  if(t.phase==='end'&&t.winners.length===t.players.length-1)return t.players.findIndex(p=>!p.rank)
  return t.turn
 }
 function persistLocal(){if(local)write(homeKey,{...local,orders})}
 function resumeLocal(stored){
  closeSheet();local=stored;orders=stored.orders||{};shield=true;draft=null;showLocal()
 }
 function showLocal(){
  const i=mySeat();desk=TileRound.view(local.match,shield&&local.match.phase!=='end'?-1:i);persistLocal()
  if(desk.phase==='end'){shield=false;drawBoard();return}
  if(!shield)return drawBoard()
  surface('handover')
  board.innerHTML='<section class="welcome">'+fancy('暗牌')+title('请交给 '+esc(desk.players[i].name),desk.phase==='vote'?'等你来投票。':'轮到你了，接稳再翻牌。')+
   '<div class="entrance">'+control('sitOut','回茶馆')+control('revealSeat',desk.phase==='vote'?'看句子':'看手牌',true)+'</div></section>'
  bind('sitOut',leave);bind('revealSeat',()=>{shield=false;showLocal()})
 }
 function act(action){
  if(networkBusy)return
  try{
   picked=''
   if(room){
    if(!room.owner){networkBusy=true;setTimeout(()=>{if(networkBusy){networkBusy=false;link?.sync()}},2500)}
    link.act(action)
   }else{
    const seat=mySeat()
    TileRound.act(local.match,seat,action)
    shield=seat!==mySeat()||action.type==='vote'||action.type==='claim'
    showLocal()
   }
   clack()
  }catch(e){networkBusy=false;msg(e.message)}
 }
 function closeDrag(){
  if(!dragging)return
  dragging.floating?.remove();dragging.el.classList.remove('innerdrag');dragging.cell?.classList.remove('aim');dragging=null
 }
 function arrange(){
  const i=mySeat(),prev=orders[i]||[]
  const available=desk.hand
  const kept=prev.filter(c=>available.includes(c))
  orders[i]=kept.concat(available.filter(c=>!kept.includes(c)))
  return orders[i]
 }
 const myName=i=>esc(short(desk.players[i]?.name||'牌友'))
 function showTiles(){
  const tiles=arrange(),latest=desk.phase==='discard'&&mySeat()===desk.turn&&desk.hand[13]
  $('mahHand').innerHTML=Array.from({length:14},(_,i)=>{
   const c=tiles[i]
   return '<div class="cell" data-pos="'+i+'">'+(!c?'':('<button class="tile '+(picked===c?'picked ':'')+(/[给钱鬼牛老风香摸笑爱床狗女猫人美花谁]/.test(c)?'red':/[说嘉光喜你他妈王看做天来不哥去奶男师饭]/.test(c)?'jade':'')+(c===latest?' latest':'')+'" data-char="'+esc(c)+'">'+esc(c)+'</button>'))+'</div>'
  }).join('')
  const b=$('throwTile')
  if(b){b.disabled=!picked;b.textContent=picked?'打出「'+picked+'」':'打出'}
  persistLocal()
 }
 function selectTile(c){
  picked=picked===c?'':c;clack();showTiles()
 }
 board.addEventListener('pointerdown',e=>{
  const el=e.target.closest('#mahHand .tile')
  if(!el||dragging||e.button!==0||!e.isPrimary)return
  e.preventDefault()
  const box=el.getBoundingClientRect()
  dragging={id:e.pointerId,el,from:+el.parentNode.dataset.pos,box,x:e.clientX,y:e.clientY}
  el.setPointerCapture?.(e.pointerId)
 })
 board.addEventListener('pointermove',e=>{
  const d=dragging
  if(!d||d.id!==e.pointerId)return
  const dx=e.clientX-d.x,dy=e.clientY-d.y
  if(!d.floating&&Math.hypot(dx,dy)<6)return
  if(!d.floating){
   d.floating=d.el.cloneNode(true);d.floating.classList.add('ghost');d.floating.classList.remove('picked')
   d.el.classList.add('innerdrag')
   Object.assign(d.floating.style,{width:d.box.width+'px',height:d.box.height+'px'})
   document.body.append(d.floating)
  }
  d.floating.style.left=d.box.x+dx+'px';d.floating.style.top=d.box.y+dy+'px'
  d.cell?.classList.remove('aim');d.cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('#mahHand .cell');d.cell?.classList.add('aim')
 })
 board.addEventListener('pointerup',e=>{
  const d=dragging;if(!d||e.pointerId!==d.id)return;closeDrag()
  if(!d.floating)return selectTile(d.el.dataset.char)
  if(!d.cell)return
  const a=arrange();a.splice(+d.cell.dataset.pos,0,...a.splice(d.from,1));picked='';clack();showTiles()
 })
 board.addEventListener('click',e=>{const t=e.target.closest('#mahHand .tile');if(t&&e.detail===0)selectTile(t.dataset.char)})
 board.addEventListener('pointercancel',closeDrag);window.addEventListener('blur',closeDrag)
 function claimEditor(final=false){
  if(final&&!desk.canReveal)return
  const order=arrange(),v=order.join('')
  const key=mySeat()+'|'+v
  const prior=draft?.key===key?draft:{key,text:v,note:''}
  sheet(final?'最后的十三张':'亮出十四字',
   '<small>'+(final?'原样亮出或自己排一排。点「亮给大家」才公开，不计名次。':'可以改顺序、加标点。谐音按牌面写。')+'</small>'+
   '<textarea id="wording" maxlength="96" rows="2" aria-label="'+(final?'未完成的牌':'胡牌组句')+'" spellcheck="false">'+esc(prior.text)+'</textarea>'+
   '<div id="miniHand"></div><div id="editorTools">'+fine('redoLine','点牌重组')+fine('undoLine','退一字')+fine('restoreLine','还原手牌')+'</div>'+
   '<label class="defenseLabel" for="defense"><span>'+(final?'还差一张':'容我狡辩')+' <small>选填</small></span><small id="noteCount"></small></label>'+
   '<input id="defense" type="text" maxlength="120" autocomplete="off" placeholder="'+(final?'就差一个「给」了……':'谐音怎么读？给大家解释一句')+'" value="'+esc(prior.note)+'">'+
   group(btn('notyet',final?'先不亮':'再想想'),btn('declare',final?'亮给大家':'请大家投票',true)),final?'reveal':'claim')
  const input=$('wording'),defense=$('defense')
  function remember(){
   draft={key,text:input.value,note:defense.value}
   const n=Array.from(defense.value).length
   $('body').querySelector('.error').textContent=''
   $('noteCount').textContent=n+' / 60'
   $('noteCount').classList.toggle('over',n>60)
  }
  function paint(){
   remember()
   const used=han(input.value)
   $('miniHand').innerHTML=order.map(c=>'<button data-pick="'+esc(c)+'" '+(used.includes(c)?'disabled':'')+'>'+esc(c)+'</button>').join('')
  }
  input.oninput=paint;defense.oninput=remember;paint()
  bind('redoLine',()=>{input.value='';paint()});bind('undoLine',()=>{input.value=Array.from(input.value).slice(0,-1).join('');paint()});bind('restoreLine',()=>{input.value=v;paint()})
  bind('miniHand',e=>{if(e.target.dataset.pick){input.value+=e.target.dataset.pick;paint();clack()}})
  bind('notyet',closeSheet)
  bind('declare',()=>{
   const text=input.value.trim(),note=defense.value
   if(Array.from(clean(text)).sort().join('')!==order.slice().sort().join(''))return msg('每张牌都要用一次，另外只能加标点。')
   if(Array.from(note).length>60||/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(note))return msg('请写在一行内，最多 60 个字。')
   closeSheet();act({type:final?'reveal':'claim',text,note:note.trim()})
  })
 }
 const noteLine=(entry,final=false)=>entry?.note?'<aside class="defenseText"><b>'+(final?'差一点':'狡辩')+'</b><bdi>'+esc(entry.note)+'</bdi></aside>':''
 function tableInfo(){
  const history=desk.river.map(c=>esc(c.tile)).join(' ')
  sheet('这一桌','<p>牌堆还剩 <b>'+Number(desk.remaining)+'</b> 张。已打出的字里，只有上家刚打的那张能吃。</p>'+
   '<div class="writing">'+(history||'还没有人出牌。')+'</div>'+
   desk.winners.map((w,i)=>readout('第 '+(i+1)+' 位 · '+myName(w.seat),w.text)+noteLine(w)).join('')+
   (room?'<small>'+(room.relayPub?'加密转发 · 重连请用原标签页':'房间码　'+esc(room.code))+' · 请保持页面打开</small>':'')+group(btn('backMatch','回牌桌',true)))
  bind('backMatch',closeSheet)
 }
 function center(){
  const t=desk,me=mySeat(),turn=t.turn===me
  if(t.phase==='vote'){
   const eligible=t.votes[me]===null
   return '<div class="voteBox"><small>'+myName(t.claim.seat)+' 报胡 · 还差 '+t.votes.filter(x=>x===null).length+' 票</small><div>'+esc(t.claim.text)+'</div>'+noteLine(t.claim)+
   (eligible?'<div class="ballots">'+control('rejectVote','不通过')+control('approve','通过',true)+'</div>':'<small>等其他牌友投票…</small>')+'</div>'
  }
  const last=t.last
  return '<div class="publicFocus">'+(last?'<span class="lastTile">'+esc(last.tile)+'</span>':'<div class="tileBack"><i>✿</i></div>')+
   '<div><strong>'+(last?myName(last.seat)+' 打出「'+esc(last.tile)+'」':esc(t.notice))+'</strong>'+
   '<p>'+(turn?(t.phase==='draw'?(last?'吃这张，还是自己摸？':'从牌堆摸一张。'):(t.canClaim?'选一张打出，或用十四个字胡牌。':'未通过，请打出一张。')):'等 '+myName(t.turn)+(t.phase==='discard'?' 出牌':' 摸牌'))+'</p></div></div>'
 }
 function tools(){
  const me=mySeat(),t=desk
  if(t.phase==='vote')return '<small>胡过也能投。除报胡者外，过半同意才算胡。</small>'
  if(t.players[me].rank)return '<small>你已经胡了，留在桌边当评委吧。'+(room?.owner?'请留在这页帮大家发牌。':'')+'</small>'
  const helper=control('handShuffle','洗牌')
  if(me!==t.turn)return helper+'<span class="waiting">轮到 '+myName(t.turn)+' 了</span>'
  if(t.phase==='draw')return helper+(t.last?control('eat','吃「'+esc(t.last.tile)+'」'):'')+control('take',t.remaining?'摸一张':'结束本局',true)
  return control('throwTile','打出',false,true)+control('callWin','胡牌',true,!t.canClaim)
 }
 function summary(){
  const {winners,reveal,canReveal,players}=desk,host=!room||room.owner
  const last=winners.length===players.length-1?players.findIndex(p=>!p.rank):-1
  const hint=last<0?esc(desk.notice):reveal?'最后一手也亮出来啦。':canReveal?(room?'要给大家看看你的十三张吗？':'把手机交给 '+myName(last)+'，由本人决定是否亮牌。'):myName(last)+' 还可以亮出最后十三张。'
  const lines=winners.map((w,i)=>'<div><small>第 '+(i+1)+' 位 · '+myName(w.seat)+'</small><p>'+esc(w.text)+'</p>'+noteLine(w)+'</div>').join('')
  const lastLine=reveal?'<div id="lastLine"><small>未胡 · '+myName(reveal.seat)+' 的十三张</small><p>'+esc(reveal.text)+'</p>'+noteLine(reveal,true)+'</div>':''
  board.innerHTML='<section id="summary" class="welcome">'+title(winners.length?'收牌啦！':'流局',hint)+
    (room&&!room.online?'<div class="warn">已断线'+tiny('retry','重连')+'</div>':'')+
    (lines?'<div class="winScroll">'+lines+'</div>':'')+lastLine+
    (canReveal?control('showLast',room?'看看我的十三张':'交给末家看牌',true):'')+
    '<div class="after">'+(winners.length?tiny('keepLines','收进名句簿'):'')+tiny('roomLeave','回茶馆')+(room?.owner?tiny('chairs','重新入座'):'')+'</div>'+
    (host?control('againRoom','换庄再来',!canReveal):'<p>等房主开下一局。</p>')+'</section>'
  bind('retry',()=>link.retry())
  bind('showLast',()=>{
   if(room)return claimEditor(true)
   sheet('请交给 '+myName(last),'<p>只有最后一位牌友能看这十三张。看完再决定要不要亮给大家。</p>'+group(btn('backToResult','先不看'),btn('seeMine','我接好了',true)))
   bind('backToResult',closeSheet);bind('seeMine',()=>claimEditor(true))
  })
  bind('keepLines',()=>{
   for(const w of [...winners,...(reveal?[reveal]:[])]){
    const text=w.text+(w.note?'\n'+(w===reveal?'差一点':'狡辩')+' · '+w.note:'')
    if(!favorites.includes(text))favorites.unshift(text)
   }
   if(write(listKey,favorites))msg('收好啦。')
  })
  bind('chairs',()=>link.reset())
  bind('roomLeave',leave)
  bind('againRoom',()=>{
   try{
    if(room){link.start();return}
    resumeLocal({options:local.options,count:local.count+1,orders:{},match:TileRound.create(desk.players.map(x=>x.name),local.options,(desk.dealer+1)%desk.players.length)})
   }catch(e){msg(e.message)}
  })
 }
 function drawBoard(){
  closeDrag();surface('match')
  if(desk.phase==='end')return summary()
  const me=mySeat(),t=desk,active=t.phase==='vote'?null:t.turn,turn=active===me
  const head=(room?.count||local?.count||1)
  const part=t.players.map((p,i)=>'<div class="player '+(i===active?'acting':'')+' '+(i===me?'myself':'')+'"><b>'+(i===t.dealer?'<em>庄</em>':'')+myName(i)+'</b><small>'+(i===me?'我 · ':'')+(p.rank?'已胡 '+Number(p.rank):room&&!room.people[i]?.online?'暂离':Number(p.count)+' 张')+'</small></div>').join('')
  const offline=room?.people.filter((p,i)=>!p.online&&!t.players[i]?.rank).map(p=>esc(p.name)).join('、')
  const trouble=room&&(room.status||offline)
  if(lastSeen!==head+'-'+t.rev){lastSeen=head+'-'+t.rev;picked=''}
  board.innerHTML='<div class="inner matchinner">'+
   '<div class="boardbar">'+tiny('roomLeave',room?.owner?'散桌':room?'离桌':'回茶馆')+
    '<span class="round">第 '+Number(head)+' 局</span>'+tiny('pileInfo','牌堆 <b id="stockLeft">'+Number(t.remaining)+'</b> 张')+'</div>'+
    '<div class="players">'+part+'</div>'+
    (trouble?'<div class="warn">'+(room.status?esc(room.status):offline+' 掉线，等牌友重连。')+(!room.online?tiny('retry','重连'):'')+'</div>':'')+
    '<section class="focus">'+center()+'</section>'+
    '<div class="tileIntro"><b>'+myName(me)+' · '+t.hand.length+' 张</b><span>'+((turn&&t.phase==='discard')?'点选出牌 · 拖动理牌':'拖动理牌')+'</span></div>'+
    '<div class="rack"><div class="zone" id="mahHand"></div></div>'+
    '<div class="turnTools">'+tools()+'</div></div>'
  bind('retry',()=>link.retry());bind('roomLeave',leave);bind('pileInfo',tableInfo)
  bind('handShuffle',()=>{orders[me]=mix(orders[me]);picked='';clack(1);showTiles()})
  bind('take',()=>act({type:'draw'}));bind('eat',()=>act({type:'eat',tile:desk.last.tile}))
  bind('throwTile',()=>{if(picked)act({type:'discard',tile:picked})})
  bind('callWin',()=>claimEditor());bind('approve',()=>act({type:'vote',yes:true}));bind('rejectVote',()=>act({type:'vote',yes:false}))
  showTiles()
 }
 $('goHome').onclick=()=>home()
 window.addEventListener('pagehide',()=>{closeDrag();if(link)link.stop(false)})
 window.addEventListener('pageshow',e=>{if(e.persisted&&link)location.reload()})
 document.addEventListener('visibilitychange',()=>{
  if(local&&document.hidden&&sheetName==='reveal'){closeSheet();$('body').replaceChildren()}
  else if(local&&viewing==='match'&&document.hidden&&desk.phase!=='end'){closeSheet();shield=true;showLocal()}
  else if(!document.hidden&&room?.online)link?.sync()
 })
 window.addEventListener('hashchange',()=>{if(!link&&location.hash==='#mcp'){home();seatGuide()}else if(!link&&codeFromHash()){closeSheet();setup(false,codeFromHash())}})
 $('audio').innerHTML=icon(s.sound?'sound':'mute')
 $('sheet').addEventListener('close',()=>{
  if(!$('sheet').open&&location.hash==='#mcp'&&location.protocol!=='file:')history.replaceState(null,'',location.pathname+location.search)
 })
 const code=codeFromHash()
 if(code){home(true);setup(false,code)}
 else if(location.hash==='#mcp'){home();seatGuide()}
 else if(load(pickKey,null)==='solo'||(s.hand&&!load(pickKey,null)))surface('solo')
 else home()
 return {home}
})()
