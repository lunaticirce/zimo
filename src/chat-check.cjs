'use strict'
// Exercise the actual host and guest logic with a paired in-memory transport.
// No account, network, real room or MCP registration is required.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { EventEmitter } = require('node:events')
const { webcrypto } = require('node:crypto')
const source = ['bag.js', 'round.js', 'net.js']
  .map(name => fs.readFileSync(__dirname + '/' + name, 'utf8')).join('\n;\n')
const peers = new Map()
let now = Date.now()
class Peer extends EventEmitter {
  constructor(id) {
    super()
    this.id = id
    peers.set(id, this)
    queueMicrotask(() => this.emit('open'))
  }
  connect(id) {
    const a = new EventEmitter(), b = new EventEmitter()
    for (const [from,to] of [[a,b],[b,a]]) {
      from.open = true
      from.send = msg => {
        assert(Buffer.byteLength(JSON.stringify(msg)) < 22500)
        const data = structuredClone(msg)
        queueMicrotask(() => to.emit('data',data))
      }
      from.close = () => {
        from.open = to.open = false
        from.emit('close')
        to.emit('close')
      }
    }
    peers.get(id).emit('connection',b)
    queueMicrotask(() => a.emit('open'))
    return a
  }
  destroy() { peers.delete(this.id) }
}
const settle = () => new Promise(resolve => setImmediate(resolve))
function client(name,owner=false,storage=new Map()){
  const ctx = { Peer,window:{RTCPeerConnection:true},crypto:webcrypto,
    setTimeout,clearTimeout,Date:{now:()=>now},EXTRA:[],PACKS:[],
    sessionStorage:{getItem:key=>storage.get(key),setItem:(key,v)=>storage.set(key,v),removeItem:key=>storage.delete(key)} }
  const net = vm.runInNewContext(source+'\nTeaLink',ctx)
  const c = {storage,net}
  c.join = async code => {
    c.link = net.connect({owner,code,name,update:s=>{c.state=s},
      problem:reason=>{throw Error(reason)},ended:()=>{c.left=true}})
    await settle()
    assert(c.state.ready)
    return c
  }
  return c
}
async function run(){
  const host = await client('房主',true).join()
  const code = host.state.code
  host.link.chat('第一条')
  assert.throws(()=>host.link.chat('太快了'))
  const guest = await client('来宾').join(code)
  assert.equal(guest.state.chat.length,0)
  for (const invalid of ['  ','换\n行','双向\u202e','字'.repeat(121)]) {
    assert.throws(()=>guest.link.chat(invalid))
  }
  guest.link.chat('收到🍵')
  await settle()
  assert(host.state.chatOnly)
  assert.equal(host.state.chat.length,2)
  assert.equal(host.state.chat[1].seat,1)
  assert.equal(host.state.chat[1].name,'来宾')
  const late = await client('迟到').join(code)
  assert.equal(late.state.chat.length,0)
  host.link.start()
  await settle()
  const before = JSON.stringify(guest.state.round)
  const msg = '🍵'.repeat(120)
  for(let i=0;i<43;i++){
    now+=1100
    host.link.chat(msg)
    await settle()
  }
  assert.equal(JSON.stringify(guest.state.round),before)
  assert.equal(guest.state.chat.length,40)
  assert.equal(guest.state.chat[0].id,6)
  assert.equal(late.state.chat.at(-1).id,45)
  assert.equal(guest.state.chat.at(-1).text,msg)
  const back = await client('来宾',false,guest.storage).join(code)
  assert.equal(JSON.stringify(back.state.chat),JSON.stringify(guest.state.chat))
  assert.equal(JSON.stringify(back.state.round),before)
  back.link.sync()
  await settle()
  assert.equal(back.state.chat.length,40)
  host.link.act({type:'draw'})
  await settle()
  assert.equal(host.state.round.hand.length,14)
  assert.equal(back.state.round.hand.length,13)
  host.link.stop()
  await settle()
  assert.equal(host.net.saved(),null)
  assert(back.left && late.left)
  console.log('PASS: table chat, join boundary, length, cooldown, replay, game isolation and closure')
}
run().catch(error=>{console.error(error);process.exitCode=1})
