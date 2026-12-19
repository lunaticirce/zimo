'use strict'
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { compileFunction } = require('node:vm')
const { randomBytes } = require('node:crypto')

// The same locally bundled guest code as the browser. No downloaded JS, DOM,
// browser profile or server-side access. Only the seat's temporary ticket is kept.
const guestClient = compileFunction(
  ['relay.js','net.js'].map(f=>readFileSync(join(__dirname,'..',f),'utf8')).join('\n;\n')+
  '\n;return TeaLink', ['sessionStorage'], {filename:'zimo-guest.js'})
function client() {
  const data = new Map()
  return guestClient({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)})
}
class PlayerError extends Error {}
function check(ok,msg='牌桌数据不完整，请重连。') {if(!ok) throw new PlayerError(msg)}
const tile = t=>typeof t==='string' && /^\p{Script=Han}$/u.test(t)
const neat = s=>typeof s==='string' && !/[<>\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(s)
const letters = s=>Array.from(s.replace(/[\s，。！？、；：…—～“”‘’「」『』（）,.!?'":~]/gu,''))
const line = (s,count)=>typeof s==='string' && s.length<=96 && letters(s).length===count && letters(s).every(tile)
function noteFor(value){
  if(value===undefined)return {}
  check(typeof value==='string' && Array.from(value).length<=60 &&
    !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value),'狡辩请写在一行内，最多六十个字。')
  const note=value.trim()
  return note?{note}:{}
}
function chatText(value){
  check(typeof value==='string'&&value.length<=240&&Array.from(value).length<=120&&
    value.trim()&&!/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value),
    '桌聊请写一行，最多一百二十字。')
  return value.trim()
}
const same = (a,b)=>[...a].sort().join('')===[...b].sort().join('')
const integer = (x,hi)=>Number.isSafeInteger(x)&&x>=0&&x<=hi
const moves = ['eat','draw','discard','claim','vote','reveal']
function parseInvite(value) {
  // Parse the fragment only. Never fetch a URL supplied by an invite.
  check(typeof value==='string'&&value.length<=220,'需要加密转发桌的完整邀请链接。')
  const match=/^https:\/\/lunaticirce\.github\.io\/zimo\/(?:index\.html)?#room=([A-HJ-NP-Z2-9]{12})\.(B[\w-]{86})$/.exec(value.trim())
  check(match,'请让房主勾选「加密转发试用」，开桌后复制完整的字摸茶馆链接。直连桌和房间码不能使用。')
  const bytes=Buffer.from(match[2],'base64url')
  check(bytes.length===65&&bytes[0]===4&&bytes.toString('base64url')===match[2],'邀请不完整，请重新复制。')
  return {code:match[1],pub:match[2]}
}

// Project only known seat fields. Names, declarations and chat are untrusted game data.
function project(p, epoch) {
  if(!p?.online||!p.ready) return {phase:'offline',actions:[],status:p?.connecting?'连接中':'等候重连'}
  const size=p.people.length, seat=i=>integer(i,size-1)
  check(size>=2&&size<=4&&seat(p.seat)&&p.seat>0&&integer(p.count,1e9))
  const r=p.round
  const view={phase:r?r.phase:'lobby',game:p.count,you:p.seat+1,actions:[],
    players:p.people.map((q,i)=>{
      check(neat(q.name)&&Array.from(q.name).length<=10)
      return {seat:i+1,name:q.name,online:!!q.online}
    })}
  // Old hosts don't advertise chat. Chat is independent of turns and never
  // modifies the version of a hand or ballot, including during a redeal.
  if(Array.isArray(p.chat)){
    check(p.chat.length<=40)
    let latest=0
    view.chat=p.chat.map(m=>{
      // Seats in older messages may no longer be occupied in the lobby.
      check(Number.isSafeInteger(m?.id)&&m.id>latest&&integer(m.seat,3)&&
        neat(m.name)&&m.name.trim()&&Array.from(m.name).length<=10)
      latest=m.id
      return {id:m.id,seat:m.seat+1,name:m.name,text:chatText(m.text)}
    })
    view.chatId=latest
    view.canChat=true
  }
  if(!r)return view
  check(['draw','discard','vote','end'].includes(r.phase)&&seat(r.turn)&&seat(r.dealer)&&integer(r.rev,1e9))
  check(integer(r.remaining,196)&&[13,14].includes(r.hand.length)&&r.hand.every(tile)&&new Set(r.hand).size===r.hand.length)
  check(r.players.length===size&&Array.isArray(r.votes)&&r.votes.length===size)
  for(const [i,q] of r.players.entries()){
    check([13,14].includes(q.count)&&(q.rank===null||integer(q.rank,size)))
    Object.assign(view.players[i],{count:q.count,rank:q.rank})
  }
  const entry=(c,count)=>{
    check(seat(c?.seat)&&line(c.text,count))
    return {seat:c.seat+1,text:c.text,...noteFor(c.note)}
  }
  check(Array.isArray(r.winners)&&r.winners.length<size&&Array.isArray(r.river)&&r.river.length<=196)
  Object.assign(view,{version:epoch+'-'+p.count+'-'+r.rev,dealer:r.dealer+1,
    turn:r.phase==='end'?null:r.turn+1,remaining:r.remaining,hand:r.hand.slice(),
    discards:r.river.map(d=>{check(tile(d?.tile));return d.tile}).join(''),winners:r.winners.map(c=>entry(c,14))})
  if(r.last){check(seat(r.last.seat)&&tile(r.last.tile));view.last={seat:r.last.seat+1,tile:r.last.tile}}
  const mine=p.seat
  if(r.phase==='end'){
    if(r.reveal)view.reveal=entry(r.reveal,13)
    else if(r.canReveal===true&&!r.players[mine].rank&&r.hand.length===13)view.actions.push('reveal')
  }else if(r.phase==='vote'){
    view.claim=entry(r.claim,14)
    check(r.claim.seat===r.turn)
    if(r.claim.id!==undefined){
      check(Number.isSafeInteger(r.claim.id)&&r.claim.id>0)
      view.claim.id=r.claim.id
    }
    if(r.turn!==mine&&r.votes[mine]===null){
      // Our ballot remains valid across other players' votes, but not across
      // different claims. In old saves each recorded vote advanced rev once.
      const submitted=r.votes.filter((v,i)=>i!==r.turn&&(v==='done'||typeof v==='boolean')).length
      const ballot=r.claim.id??(r.rev-submitted)
      view.version=epoch+'-'+p.count+'-vote-'+r.turn+'-'+ballot
      view.actions.push('vote')
    }
  }else if(!r.players[mine].rank&&r.turn===mine){
    if(r.phase==='draw'){
      if(r.last)view.actions.push('eat')
      view.actions.push('draw')
      if(!r.remaining)view.drawEndsGame=true
    }else{
      view.actions.push('discard')
      if(r.canClaim)view.actions.push('claim')
    }
  }
  return view
}

function actionFor(arg,view){
  check(moves.includes(arg.action),'未知的动作。')
  check(view.version && arg.version===view.version,'牌桌已经变化，先用 state 重新看牌。')
  check(view.actions.includes(arg.action),'此刻不能这样打，请看 actions。')
  const a={type:arg.action}
  if(a.type==='eat') a.tile=view.last.tile
  if(a.type==='discard'){
    check(tile(arg.tile)&&view.hand.includes(arg.tile),'只能打出手里的一张牌。')
    a.tile=arg.tile
  }
  if(a.type==='claim'||a.type==='reveal'){
    const reveal=a.type==='reveal'
    const text=reveal&&(arg.text===undefined||arg.text==='')?view.hand.join(''):arg.text
    check(line(text,reveal?13:14)&&same(letters(text),view.hand),
      reveal?'请用齐最后十三张牌，可以加标点。':'用齐十四张手牌各一次。谐音按牌面写，可加标点。')
    a.text=text.trim()
    Object.assign(a,noteFor(arg.note))
  }
  if(a.type==='vote'){
    check(typeof arg.yes==='boolean','投票需要 yes 为 true 或 false。')
    a.yes=arg.yes
  }
  return a
}
const idle=()=>({phase:'idle',actions:[]})
class Player {
  constructor(transport=client()){
    this.transport=transport
    this.view=idle()
    this.waiters=new Set()
    this.serial=0
  }
  notify(){for(const f of [...this.waiters])f()}
  changed(until,ms,signal){
    if(until()||signal?.aborted)return Promise.resolve()
    return new Promise(resolve=>{
      const done=()=>{
        clearTimeout(timer)
        signal?.removeEventListener('abort',done)
        this.waiters.delete(watch)
        resolve()
      }
      const watch=()=>{if(until())done()}
      const timer=setTimeout(done,ms)
      this.waiters.add(watch)
      signal?.addEventListener('abort',done,{once:true})
    })
  }
  close(clear=true){
    this.serial++
    this.link?.stop(clear)
    this.link=null
    this.lastChatAt=undefined
    this.view=idle()
    this.notify()
  }
  async call(arg,signal){
    const op=arg?.action
    if(op==='state')return this.view
    if(op==='wait'){
      const seconds=arg.seconds??20
      check(integer(seconds,25),'一次可等 0 到 25 秒。')
      if(arg.afterChat!==undefined)check(integer(arg.afterChat,Number.MAX_SAFE_INTEGER),'请用上次收到的 chatId。')
      const before=this.view
      const cursor=arg.afterChat??before.chatId
      const ready=()=>['idle','offline'].includes(this.view.phase)||this.view.actions.length>0||
        (this.view.phase==='end'&&(before.phase!=='end'||arg.afterChat===undefined||!this.view.canChat))||
        (this.view.canChat&&this.view.chatId!==cursor)
      await this.changed(ready,seconds*1000,signal)
      return this.view
    }
    check(!this.busy,'有动作正在确认，请先看 state。')
    this.busy=true
    try{
      if(op==='leave'){
        check(['idle','lobby','end'].includes(this.view.phase)||this.view.players?.[this.view.you-1].rank||arg.confirm===true,
          '离开会让同桌等你。确实要离席请传 confirm=true。')
        this.close()
        return this.view
      }
      if(op==='join'||op==='retry'){
        if(op==='join'){
          check(!this.link,'已有一个座位。重连请用 retry，换桌前先离席。')
          const {code,pub}=parseInvite(arg.invite)
          const name=arg.name??'茶客'
          check(neat(name)&&this.transport.cleanName(name),'请用一到十个字的昵称。')
          try{
            await crypto.subtle.importKey('raw',Buffer.from(pub,'base64url'),{name:'ECDH',namedCurve:'P-256'},false,[])
          }catch{throw new PlayerError('邀请无效，请重新复制。')}
          const serial=++this.serial, epoch=randomBytes(6).toString('hex')
          this.failed=false
          this.link=this.transport.connect({owner:false,code,relay:{pub},name:name.trim(),
            update:p=>{
              if(serial!==this.serial)return
              try{this.view=project(p,epoch);this.failed=!!p.blocked}
              catch{this.failed=true;this.view={phase:'offline',actions:[],status:'收到无效牌桌数据'}}
              this.notify()
            },
            problem:()=>{if(serial===this.serial){this.failed=true;this.notify()}},
            ended:()=>{if(serial===this.serial){this.close(false);this.view.status='房主已结束连接或拒绝入座。'}}
          })
        }else{
          check(this.link,'尚未入座。')
          this.failed=false
          if(this.view.phase!=='offline'){this.link.sync();return this.view}
          this.link.retry()
        }
        await this.changed(()=>this.view.phase!=='offline'||this.failed,24000,signal)
        check(this.link,'房主拒绝入座或已散桌。')
        check(this.view.phase!=='offline','未连上房主，请用 retry 重试或 leave 退出。')
        return this.view
      }
      const before=this.view
      if(op==='chat'){
        check(this.link&&before.canChat&&typeof this.link.chat==='function',
          '这桌暂时不能聊天。请检查连接，或请房主用新版网页开桌。')
        const text=chatText(arg.text)
        const now=Date.now()
        check(this.lastChatAt===undefined||now-this.lastChatAt>=1000,'桌聊每秒最多一条，请稍后再说。')
        this.failed=false
        this.link.chat(text)
        this.lastChatAt=now
        // A change of turn, someone else's identical line or a stale copy of
        // an earlier message must not count as confirmation of this send.
        const echoed=()=>this.view.chat?.some(m=>m.id>before.chatId&&m.seat===this.view.you&&m.text===text)
        const done=()=>this.failed||!this.view.canChat||echoed()
        await this.changed(done,5500,signal)
        if(!done()&&!signal?.aborted){this.link.sync();await this.changed(done,3500,signal)}
        check(echoed(),'桌聊未确认。用 state 核对最近消息，避免重复发送。')
        return this.view
      }
      const action=actionFor(arg,before)
      this.failed=false
      this.link.act(action)
      const settled=()=>this.failed||this.view.phase==='offline'||this.view.phase==='idle'||
        (this.view.version!==before.version&&(op!=='vote'||!this.view.actions.includes('vote')))
      await this.changed(settled,5500,signal)
      if(!settled()&&!signal?.aborted){this.link.sync();await this.changed(settled,3500,signal)}
      check(!this.failed&&settled()&&!['idle','offline'].includes(this.view.phase),'动作未确认。用 state 查看最新手牌，不要重复出牌。')
      return this.view
    }finally{this.busy=false}
  }
}
module.exports={Player,PlayerError,actionFor,parseInvite,project}
