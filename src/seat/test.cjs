'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {generateKeyPairSync}=require('node:crypto')
const {Player,PlayerError,parseInvite,project,actionFor}=require('./player.cjs')
const {publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
const pub=publicKey.export({format:'der',type:'spki'}).subarray(-65).toString('base64url')
const prefix='https://lunaticirce.github.io/zimo/'
// Mock transport only. No invites, tickets or stored games are needed.
const room=prefix+'#room='+'A'.repeat(12)
const invite=room+'.'+pub
const name='小茶'
const text='请问自助餐厅允许烤全羊带顾客？'
const hand=Array.from(text).slice(0,14)
function table(){
  return {ready:true,online:true,people:[{name:'小花',online:true},{name,online:true}],
    count:2,seat:1,ticket:'hidden',relayPub:'hidden',
    round:{hand,phase:'discard',turn:1,dealer:0,rev:7,remaining:159,river:[],last:null,
      players:[{count:13,rank:null,hand:'hidden'},{count:14,rank:null}],
      winners:[],votes:[null,null],canClaim:true,wall:'hidden'}}
}
test('Only the exact published encrypted invitation format is accepted',()=>{
  assert.equal(parseInvite(invite).pub,pub)
  for(const v of [null,'',invite.split('.')[0],invite.split('#')[0],invite.slice(0,-1),
    invite.replace('https','http'),invite.replace('io/','io.evil/'),invite+'?q','file:/zimo/',
    room])assert.throws(()=>parseInvite(v),PlayerError)
})
test('No hidden or free-form host data crosses the local tool boundary',()=>{
  const p=table(), v=project(p,'x')
  assert.deepEqual(v.hand,hand)
  assert.ok(!JSON.stringify(v).includes('hidden'))
  assert.equal(v.you,2)
  assert.deepEqual(v.actions,['discard','claim'])
  p.round.hand=['<img>']
  assert.throws(()=>project(p,'x'),PlayerError)
})
test('Actions need a live turn and version, and all fourteen characters',()=>{
  const v=project(table(),'v')
  const a={action:'claim',version:v.version,text}
  assert.equal(actionFor(a,v).text,text)
  for(const change of [{version:'old'},{action:'vote',yes:true},{text:'今天不胡'},{text:text+'A'},
    {text:text.replace('问','请')},{action:'discard',tile:'错'}]){
    assert.throws(()=>actionFor({...a,...change},v),PlayerError)
  }
  assert.equal(actionFor({...a,action:'discard',tile:hand[0]},v).tile,hand[0])
})
test('Empty wall, rejected claim, standing down and voting',()=>{
  const p=table(), r=p.round
  r.phase='draw';r.remaining=0;r.last={seat:0,tile:'丢'};r.hand=hand.slice(1)
  let v=project(p,'v')
  assert.deepEqual(v.actions,['eat','draw'])
  assert.ok(v.drawEndsGame)
  assert.equal(actionFor({action:'eat',version:v.version},v).tile,'丢')
  r.phase='discard';r.hand=hand;r.canClaim=false;r.last=null
  assert.deepEqual(project(p,'v').actions,['discard'])
  r.phase='vote';r.turn=0;r.claim={seat:0,text}
  v=project(p,'v')
  assert.deepEqual(v.actions,['vote'])
  assert.throws(()=>actionFor({action:'vote',version:v.version,yes:'false'},v),PlayerError)
  r.votes[1]=false;assert.deepEqual(project(p,'v').actions,[])
  r.votes[1]='out';r.players[1].rank=1;assert.deepEqual(project(p,'v').actions,[])
})
test('Guest only, idle until invited, wait can be cancelled; leaving clears the view',async()=>{
  let options,stopped=false
  const player=new Player({cleanName:()=>true,connect:o=>{
    options=o
    o.update({...table(),round:null})
    return {stop(){stopped=true}}
  }})
  assert.deepEqual(await player.call({action:'state'}),{phase:'idle',actions:[]})
  await assert.rejects(player.call({action:'join',invite:'not a link'}),PlayerError)
  assert.equal(options,undefined)
  assert.equal((await player.call({action:'join',invite,name})).phase,'lobby')
  assert.equal(options.owner,false)
  const controller=new AbortController()
  const waiting=player.call({action:'wait'},controller.signal)
  controller.abort()
  assert.equal((await waiting).phase,'lobby')
  const ready=player.call({action:'wait'})
  options.update(table())
  assert.equal((await ready).phase,'discard')
  await assert.rejects(player.call({action:'leave'}),PlayerError)
  const left=await player.call({action:'leave',confirm:true})
  assert.ok(stopped);assert.equal(left.phase,'idle')
  options.update(table())
  assert.equal((await player.call({action:'state'})).phase,'idle')
})
test('Winners still vote, even when someone else voted while they were thinking',()=>{
  const p=table(),r=p.round
  p.people.push({name:'小杏',online:true})
  r.players.push({count:13,rank:null})
  r.players[1].rank=1
  r.players[0].count=14
  r.winners=[{seat:1,text,note:'上一句'}]
  r.phase='vote';r.turn=0;r.votes=['done',null,null]
  r.claim={id:7,seat:0,text,note:'这句读「烤全羊」',key:'hidden'}
  const v=project(p,'x')
  assert.deepEqual(v.actions,['vote'])
  assert.deepEqual(v.claim,{id:7,seat:1,text,note:r.claim.note})
  assert.equal(v.winners[0].note,'上一句')
  assert.throws(()=>actionFor({action:'draw',version:v.version},v),PlayerError)
  r.votes[2]='done';r.rev++
  const a={action:'vote',yes:true,version:v.version}
  assert.deepEqual(actionFor(a,project(p,'x')),{type:'vote',yes:true})
  r.votes[1]=true;r.rev++
  assert.notEqual(project(p,'x').version,a.version)
  assert.throws(()=>actionFor(a,project(p,'x')),PlayerError)
  r.votes=['done',null,null];r.rev+=5;r.claim.id=r.rev
  assert.throws(()=>actionFor(a,project(p,'x')),PlayerError)
  delete r.claim.id
  const old=project(p,'x')
  r.votes[2]='done';r.rev++
  assert.equal(old.version,project(p,'x').version)
  r.phase='draw';r.turn=1
  assert.deepEqual(project(p,'x').actions,[])
})
test('Short public notes are data, never additional hand characters or instructions',()=>{
  const p=table(),v=project(p,'x'),a={action:'claim',version:v.version,text}
  assert.deepEqual(actionFor({...a,note:'  '},v),{type:'claim',text})
  for(const note of ['<羊>&😺','🫖'.repeat(60),'👨‍👩‍👦']){
    assert.equal(actionFor({...a,note},v).note,note)
    p.round.winners=[{seat:0,text,note}]
    assert.equal(project(p,'x').winners[0].note,note)
  }
  for(const note of [12,null,'猫'.repeat(61),'😺'.repeat(61),'一\n二','\t','\u0000','\u2028','\u2029','\u202e','\u2067']){
    assert.throws(()=>actionFor({...a,note},v),PlayerError)
    p.round.winners=[{seat:0,text,note}]
    assert.throws(()=>project(p,'x'),PlayerError)
  }
})
test('The last player may reveal exactly thirteen tiles once, without ranking or voting',()=>{
  const p=table(),r=p.round
  r.phase='end';r.turn=0;r.players[0]={rank:1,count:14};r.players[1].count=13
  r.winners=[{seat:0,text}];r.hand=['𠀀',...hand.slice(2)]
  assert.deepEqual(project(p,'x').actions,[])
  r.canReveal=true
  const v=project(p,'x')
  assert.deepEqual(v.actions,['reveal'])
  assert.equal(v.reveal,undefined)
  const a={action:'reveal',version:v.version}
  assert.deepEqual(actionFor(a,v),{type:'reveal',text:r.hand.join('')})
  const line=r.hand.slice().reverse().join('')+'……'
  assert.deepEqual(actionFor({...a,text:line,note:'差一个字。'},v),{type:'reveal',text:line,note:'差一个字。'})
  for(const changes of [{action:'claim',text},{text},{text:'问'.repeat(13)},{note:'a\tb'},{version:'bad'}])
    assert.throws(()=>actionFor({...a,...changes},v),PlayerError)
  r.reveal={text:line,note:'差一个字。',seat:1,raw:'hidden'};r.rev++
  const after=project(p,'x')
  assert.deepEqual(after.actions,[])
  assert.deepEqual(after.reveal,{seat:2,text:line,note:'差一个字。'})
  assert.equal(after.winners.length,1)
  assert.equal(after.players[1].rank,null)
  assert.throws(()=>actionFor({...a,version:after.version},after),PlayerError)
})
test('Voting acknowledgement need not wait for every voter',async()=>{
  const p=table(),r=p.round
  p.people.push({name:'小杏',online:true})
  r.players.push({count:13,rank:null})
  r.players[1].rank=1
  r.phase='vote';r.turn=0;r.votes=['done',null,null]
  r.claim={seat:0,id:7,text}
  const player=new Player({cleanName:()=>true,connect:o=>{
    o.update(p)
    return {stop(){},act(a){
      assert.deepEqual(a,{type:'vote',yes:true})
      r.votes[1]=true;r.rev++;o.update(p)
    }}
  }})
  const v=await player.call({action:'join',invite,name})
  const response=await player.call({action:'vote',yes:true,version:v.version})
  assert.deepEqual(response.actions,[])
  assert.equal(response.phase,'vote')
  player.close()
})
