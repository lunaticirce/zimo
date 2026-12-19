// A single PeerJS connection per visitor, with the room owner as referee.
// Keys are generated on the client. Never put a reconnect key in a link or a peer ID.
const TeaLink=(()=>{
 const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
 const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>chars[v%32]).join('')
 const validCode=c=>/^[A-HJ-NP-Z2-9]{12}$/.test(c)
 const cleanName=name=>typeof name==='string'&&!!name.trim()&&Array.from(name).length<=10&&!/[<>\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(name)
 const roomID=code=>'zimotea1-'+code.toLowerCase()
 // An older guest silently ignores votes after winning, stalling the table.
 const version=2
 // Table talk is optional on top of the same v2 rules. It never changes a
 // turn revision. Older guests can play without receiving the conversation.
 const chatText=value=>{
  if(typeof value!=='string'||value.length>240||!value.trim()||
     Array.from(value).length>120||/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069\p{Cs}]/u.test(value))
   throw Error('桌聊每次写一行，最多 120 字。')
  return value.trim()
 }
 function chatLine(entry){
  const {id,seat,name,text}=entry||{}
  if(!Number.isSafeInteger(id)||id<1||!Number.isInteger(seat)||seat<0||seat>3||!cleanName(name))throw Error('无效留言')
  return {id,seat,name,text:chatText(text)}
 }
 const remember=(key,data)=>{try{if(data===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,JSON.stringify(data))}catch{}}
 const recall=key=>{try{return JSON.parse(sessionStorage.getItem(key))}catch{return null}}
 const hostKey='tea:v1:owner'
 function connect({owner,code,name,resume=false,options={},relay=null,update,problem,ended}){
  let live=true,peer=null,links=new Map(),pipe=null,online=false,connecting=true
  let retry=null,wait=null,blocked=false,attempt=0,lastMove=0
  if(!relay&&(typeof Peer!=='function'||!window.RTCPeerConnection))throw Error('这个浏览器不支持联机，试试 Chrome 或 Safari。')
  const stored=owner&&resume?recall(hostKey):null
  if(owner)code=stored?.code||random(12)
  if(stored)relay=stored.relay||null
  if(!validCode(code)||!cleanName(name))throw Error('请检查昵称和房间码。')
  const myKey='tea:v1:join:'+code+(relay?'.'+relay.pub:'')
  const ticket=owner?'':(recall(myKey)?.ticket||random(28))
  if(!owner)remember(myKey,{ticket,name})
  const room=owner?(stored||{code,relay,seats:[{name,ticket:''}],round:null,count:0,options}):null
  let packet={code,owner,ready:false,people:[],seat:owner?0:-1,round:null,count:0}
  let status='正在找牌桌…'
  const safeSend=(c,m)=>{try{if(c?.open){c.send(m);return true}}catch{}return false}
  let chat=room?.chat||[],lastSent=0
  const chatPeers=new WeakSet(),sentAt=new WeakMap()
  function show(chatOnly=false){
   if(live)update({...packet,owner,code,relayPub:relay?.pub||'',connecting,status,online,blocked,
      chat:packet.hasChat===true?chat:undefined,chatOnly})
  }
  function historyFor(i,c){
   if(!chatPeers.has(c))return
   const after=room.seats[i].chatAfter||0
   // Separate history frames leave the entire transport budget for the game.
   const lines=chat.filter(item=>item.id>after)
   for(let j=0;j<lines.length;j+=20)safeSend(c,{kind:'talk',lines:lines.slice(j,j+20)})
  }
  function post(i,value){
   const sender=room.seats[i],now=Date.now()
   const text=chatText(value)
   if(now-(sentAt.get(sender)||0)<1000)throw Error('等一秒再发吧。')
   sentAt.set(sender,now)
   const line={id:(chat.at(-1)?.id||0)+1,seat:i,name:sender.name,text}
   chat=room.chat=[...chat.slice(-39),line]
   remember(hostKey,room)
   for(const c of links.values())if(chatPeers.has(c))safeSend(c,{kind:'talk',lines:[line]})
   show(true)
  }
  function receiveChat(lines){
   if(!packet.hasChat||!Array.isArray(lines)||lines.length>20)return
   const next=chat.slice()
   try{
    for(const raw of lines){
     const line=chatLine(raw)
     if(line.id>(next.at(-1)?.id||0))next.push(line)
    }
   }catch{return}
   if(next.length>chat.length){chat=next.slice(-40);show(true)}
  }
  function stateFor(i){
   const round=room.round?TileRound.view(room.round,i):null
   if(round)round.votes=round.votes.map((x,k)=>k!==i&&typeof x==='boolean'?'done':x)
   return {kind:'seat',version,code,seat:i,count:room.count,ready:true,hasChat:true,
    people:room.seats.map(({name},n)=>({name,online:!n||!!links.get(n)?.open})),
    round}
  }
  function publish(){
   if(!owner||!live)return
   // A disconnected winner can sit this ballot out. Don't touch the
   // votes of active players, or the ballots that were already cast.
   if(room.round?.phase==='vote'&&online){
    room.seats.forEach((_,i)=>{if(i&&!links.get(i)?.open)TileRound.skipAbsent(room.round,i)})
   }
   remember(hostKey,room)
   for(const [i,c] of links)safeSend(c,stateFor(i))
   packet=stateFor(0);show()
  }
  function move(i,m){
   const r=room.round,a=m?.action
   if(!r||m.count!==room.count||!a||typeof a!=='object')throw Error('请等新的一局发牌。')
   if(a.type==='vote'){
    if(r.phase!=='vote'||m.claim!==r.claim?.text||m.claimId!==r.claim?.id||m.actor!==r.turn)throw Error('此轮投票已结束。')
   }else if(m.rev!==r.rev)throw Error('牌桌已更新，请再试一次。')
   TileRound.act(r,i,{type:a.type,tile:a.tile,text:a.text,note:a.note,yes:a.yes})
   publish()
  }
  function remove(i){
   const c=links.get(i)
   if(c){links.delete(i);safeSend(c,{kind:'bye',msg:'房主已经收回这个座位。'});setTimeout(()=>c.close(),200)}
   room.seats.splice(i,1)
   const shifted=new Map()
   for(const [j,conn] of links)shifted.set(j>i?j-1:j,conn)
   links=shifted
  }
  function guestConnection(c){
   if(!owner||!live){c.close();return}
   let joined=false
   const drop=msg=>{safeSend(c,{kind:'bye',msg});setTimeout(()=>c.close(),220)}
   const find=()=>Array.from(links.keys()).find(i=>links.get(i)===c)
   const pending=setTimeout(()=>{if(!joined)c.close()},28000)
   const left=()=>{clearTimeout(pending);const i=find();if(i!==undefined){links.delete(i);publish()}}
   c.on('close',left);c.on('error',left)
   c.on('data',m=>{
    if(!live||!m||typeof m!=='object')return
    if(!joined){
     if(m.kind!=='sit'||m.version!==version||!cleanName(m.name)||typeof m.ticket!=='string'||!/^[A-HJ-NP-Z2-9]{28}$/.test(m.ticket))return drop('桌规更新啦，请刷新网页或更新小机客座再加入。')
     let i=room.seats.findIndex(s=>s.ticket===m.ticket)
     if(i<0){
      if(room.round)return drop('这一桌已经开局，请等房主重新开桌。')
      if(room.seats.length>=4)return drop('已经坐满四人啦。')
      room.seats.push({name:m.name.trim(),ticket:m.ticket,chatAfter:chat.at(-1)?.id||0});i=room.seats.length-1
     }else if(!room.round)room.seats[i].name=m.name.trim()
     const previous=links.get(i)
     joined=true;clearTimeout(pending);links.set(i,c)
     if(previous&&previous!==c){safeSend(previous,{kind:'bye',msg:'座位已在另一页恢复。'});setTimeout(()=>previous.close(),120)}
     if(m.hasChat===true)chatPeers.add(c)
     publish();historyFor(i,c);return
    }
    const i=find()
    if(i===undefined)return
    if(m.kind==='sync'){safeSend(c,stateFor(i));historyFor(i,c);return}
    if(m.kind==='talk'&&chatPeers.has(c)){
     try{post(i,m.text)}catch(e){safeSend(c,{kind:'err',msg:e.message})}
     return
    }
    if(m.kind==='leave'&&!room.round){remove(i);publish();return}
    if(m.kind!=='act')return
    try{move(i,m)}catch(e){safeSend(c,{kind:'err',msg:e.message});safeSend(c,stateFor(i))}
   })
  }
  function fail(msg){
    if(!live)return
    clearTimeout(wait);connecting=false;status=msg;blocked=true;show()
  }
  function schedule(){
   if(!live||blocked||retry)return
   if(attempt>=3)return fail('暂时没有连上。请检查房主是否在线，再点重连。')
   retry=setTimeout(()=>{retry=null;openPeer()},1500+attempt*1500)
  }
  function lost(c){
   if(!live||c!==pipe)return
   pipe=null;online=false;connecting=false;status='和房主断开了，座位会保留。';show();schedule()
  }
  function join(p){
   const c=pipe=p.connect(roomID(code),{reliable:true,serialization:'json'})
   c.on('open',()=>{if(c===pipe)safeSend(c,{kind:'sit',version,name,ticket,hasChat:true})})
   c.on('close',()=>lost(c));c.on('error',()=>lost(c))
   c.on('data',m=>{
    if(!live||c!==pipe||!m||typeof m!=='object')return
    if(m.kind==='bye'){stop(false);ended(String(m.msg||'本桌已散。'));return}
    if(m.kind==='err'){problem(String(m.msg||'请重试。'));return}
    if(m.kind==='talk'){receiveChat(m.lines);return}
    if(m.kind!=='seat'||m.version!==version||m.code!==code||!Array.isArray(m.people)||m.people.length>4||!m.people.every(x=>cleanName(x?.name))||!Number.isInteger(m.seat)||!m.people[m.seat])return
    if(m.round){
     const v=m.round
     if(!Array.isArray(v.hand)||v.hand.length>14||!v.hand.every(x=>typeof x==='string'&&/^\p{Script=Han}$/u.test(x))||!Array.isArray(v.players)||v.players.length!==m.people.length||!v.players.every(x=>cleanName(x?.name)))return
    }
    clearTimeout(wait);attempt=0;online=true;connecting=false;status='';blocked=false;packet=m;show()
   })
  }
  function openPeer(){
   if(!live)return
   attempt++;blocked=false;connecting=true;online=false
   clearTimeout(retry);retry=null;clearTimeout(wait)
   status=owner?'正在摆桌…':'正在找房主…';show()
   const prev=peer;peer=null;pipe=null;online=false
   if(prev){links.clear();prev.destroy()}
   const p=peer=relay?TeaRelay.connect(owner,code,relay):new Peer(owner?roomID(code):'zimoguest-'+random(22).toLowerCase(),{secure:true,debug:0})
   const current=()=>live&&peer===p
   wait=setTimeout(()=>{if(current()&&!online)fail('连不上牌桌。请确认房主仍在桌上，或换个网络重试。')},22000)
   p.on('connection',c=>{if(current()&&owner)guestConnection(c);else c.close()})
   p.on('open',()=>{
    if(!current())return
    if(owner){clearTimeout(wait);attempt=0;online=true;connecting=false;blocked=false;status='';publish()}
    else if(!pipe)join(p)
   })
   p.on('disconnected',()=>{
    if(!current())return
    if(relay){online=false;connecting=false;status='转发线路断开，正在尝试重连。';show();schedule();return}
    if(online){status='牵线服务断开，已连上的牌友还能继续。';show()}
    setTimeout(()=>{if(current()&&p.disconnected&&!p.destroyed)try{p.reconnect()}catch{}},2500)
   })
   p.on('error',e=>{
    if(!current())return
    if(relay){online=false;connecting=false;status='转发线路暂时不可用，请重连。';show();return}
    if(online){if(e.type==='peer-unavailable')return;status='连接有波动，请暂时留在页面。';show();return}
    if(e.type==='peer-unavailable'&&packet.ready&&attempt<3){schedule();return}
    fail(e.type==='unavailable-id'?'房号还在使用，请稍后重连。':e.type==='peer-unavailable'?'找不到房主，检查房间码或请房主回到桌边。':'没能连上。请用浏览器打开，或换个网络再试。')
   })
  }
  function stop(clear=true){
   if(!live)return
   live=false;clearTimeout(wait);clearTimeout(retry)
   if(owner){
    if(clear){for(const c of links.values())safeSend(c,{kind:'bye',msg:'房主散桌了。'});remember(hostKey,null)}
   }else if(clear)safeSend(pipe,{kind:'leave'})
   const oldPeer=peer
   if(oldPeer){if(clear)setTimeout(()=>oldPeer.destroy(),240);else oldPeer.destroy()}
  }
  const api={
    stop,
    chat(value){
     if(!live||!online||!packet.ready)throw Error('请先连上牌桌。')
     if(packet.hasChat!==true)throw Error('房主还没升级桌聊。')
     const text=chatText(value)
     if(owner){post(0,text);return}
     const now=Date.now()
     if(now-lastSent<1000)throw Error('等一秒再发吧。')
     if(!safeSend(pipe,{kind:'talk',text}))throw Error('已掉线，请重连。')
     lastSent=now
    },
    retry(){if(!live)return;if(online&&owner&&peer&&!peer.destroyed){if(peer.disconnected)peer.reconnect();else publish()}else openPeer()},
    start(){
     if(!owner||room.round&&room.round.phase!=='end')return
     if(!online||packet.people.length<2||!packet.people.every(p=>p.online))throw Error('牌友还没回来，等齐再开始。')
     const dealer=room.round?(room.round.dealer+1)%room.seats.length:0
     room.round=TileRound.create(room.seats.map(p=>p.name),room.options,dealer)
     room.count++;publish()
    },
    kick(i){if(owner&&!room.round&&i>0&&i<room.seats.length){remove(i);publish()}},
    reset(){if(owner&&room.round?.phase==='end'){room.round=null;publish()}},
    act(action){
     if(!packet.round)throw Error('请等发牌。')
     const m={kind:'act',action,count:packet.count,rev:packet.round.rev,actor:packet.round.turn,claim:packet.round.claim?.text,claimId:packet.round.claim?.id}
     if(owner){move(0,m);return}
     if(!online||!safeSend(pipe,m))throw Error('已掉线，请重连。')
     lastMove=Date.now()
    },
    sync(){if(online&&!owner)safeSend(pipe,{kind:'sync'})}
  }
  openPeer();return api
 }
 return {connect,validCode,cleanName,saved:()=>recall(hostKey),lastName:(code,pub='')=>recall('tea:v1:join:'+code+(pub?'.'+pub:''))?.name}
})()
