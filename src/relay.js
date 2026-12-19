// Optional, non-persistent test transport. MQTT 3.1.1 over WSS, clean session,
// one exact topic, no retained messages. A unique ECDH key per visitor, not a
// shared group key. The host public key is pinned by the URL fragment.
const TeaRelay=(()=>{
 const enc=new TextEncoder(),dec=new TextDecoder(),toBytes=x=>enc.encode(x)
 const rand=n=>crypto.getRandomValues(new Uint8Array(n))
 const cat=(...ar)=>{const b=new Uint8Array(ar.reduce((s,a)=>s+a.length,0));let i=0;for(const a of ar){b.set(a,i);i+=a.length}return b}
 const u16=n=>[n>>8,n&255]
 const str=x=>{const b=toBytes(x);return cat(u16(b.length),b)}
 const b64=a=>btoa(String.fromCharCode(...a)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
 const raw=x=>Uint8Array.from(atob(x.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
 const alg={name:'ECDH',namedCurve:'P-256'}
 const pubOk=x=>typeof x==='string'&&/^B[A-Za-z0-9_-]{86}$/.test(x)
 const encode=async key=>b64(new Uint8Array(await crypto.subtle.exportKey('raw',key)))
 const make=async()=>{const keys=await crypto.subtle.generateKey(alg,true,['deriveKey']);return{pub:await encode(keys.publicKey),secret:await crypto.subtle.exportKey('jwk',keys.privateKey)}}
 async function keyFor(own,other){
  const pub=await crypto.subtle.importKey('raw',raw(other),alg,false,[])
  return crypto.subtle.deriveKey({name:'ECDH',public:pub},own,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 }
 function bus(){
  const callbacks=new Map()
  return {on(name,cb){if(!callbacks.has(name))callbacks.set(name,[]);callbacks.get(name).push(cb);return this},
   fire(name,...args){for(const f of callbacks.get(name)||[])f(...args)}}
 }
 function mqtt(topic,onReady,onPayload,onLost){
  const ws=new WebSocket('wss://broker.emqx.io:8084/mqtt','mqtt')
  let buf=new Uint8Array(),last=Date.now(),closed=false
  ws.binaryType='arraybuffer'
  const send=(op,data=[])=>{
   if(ws.readyState!==1)return
   const header=[op];let n=data.length
   do{const k=n%128;n=Math.floor(n/128);header.push(k+(n?128:0))}while(n)
   ws.send(cat(header,data))
  }
  const fail=()=>{if(!closed){closed=true;clearInterval(ping);ws.close();onLost()}}
  const ping=setInterval(()=>{if(Date.now()-last>55000)fail();else send(192)},19000)
  ws.onopen=()=>send(16,cat(str('MQTT'),[4,2,0,55],str('zt'+b64(rand(14)))))
  ws.onclose=ws.onerror=fail
  ws.onmessage=e=>{
   if(closed||!(e.data instanceof ArrayBuffer))return
   last=Date.now();buf=cat(buf,new Uint8Array(e.data))
   while(buf.length>1){
    let pos=1,n=0,factor=1
    for(;;){
     if(pos>=buf.length)return
     const d=buf[pos++];n+=(d&127)*factor
     if(n>65536||pos>5)return fail()
     if(!(d&128))break
     factor*=128
    }
    if(buf.length<pos+n)return
    const op=buf[0],data=buf.slice(pos,pos+n);buf=buf.slice(pos+n)
    if(op===32){if(data[1]!==0)return fail();send(130,cat([0,1],str(topic),[0]))}
    else if(op===144){if(data[2]!==0)return fail();onReady()}
    else if(op===48){const end=2+data[0]*256+data[1];if(dec.decode(data.slice(2,end))===topic)onPayload(data.slice(end))}
   }
  }
  return {publish:b=>send(48,cat(str(topic),b)),close(){closed=true;clearInterval(ping);if(ws.readyState===1)send(224);ws.close()}}
 }
 function connect(owner,code,identity){
  const peer=bus(),clients=new Map(),topic='zimotea/v1/'+code
  let transport,own,me,closed=false,inbox=Promise.resolve(),rate=0,host
  function lost(){
   if(closed)return
   peer.disconnected=true
   for(const c of clients.values())c.close(false)
   peer.fire('error',{type:'network'});peer.fire('disconnected')
  }
  function channel(id,key){
   const ch=bus()
   let sent=0,received=-1,out=Promise.resolve()
   ch.open=false;ch.last=Date.now();ch.nonce=b64(rand(16))
   function aad(role){return toBytes(topic+'|'+id+'|'+role)}
   function enqueue(kind,payload){
    const clear=toBytes(JSON.stringify([sent++,kind,payload])),dir=owner?1:0
    if(clear.length>23000)return
    out=out.then(async()=>{
     const iv=rand(12),data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(dir)},key,clear)
     if(!closed)transport.publish(cat([dir],toBytes(id),iv,new Uint8Array(data)))
    }).catch(()=>ch.close(false))
   }
   ch.send=m=>{if(ch.open)enqueue('data',m)}
   ch.start=()=>enqueue('hello',ch.nonce)
   ch.ping=()=>enqueue('ping',null)
   ch.close=(notify=true)=>{
    if(ch.open&&notify)enqueue('bye',null)
    ch.open=false;clients.delete(id);ch.fire('close')
   }
   ch.read=async data=>{
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(88,100),additionalData:aad(data[0])},key,data.slice(100))
    const [seq,kind,payload]=JSON.parse(dec.decode(plain))
    if(!Number.isSafeInteger(seq)||seq<=received)return
    if(owner&&!clients.has(id)){
     if(kind!=='hello'||seq!==0||clients.size>=8)return
     clients.set(id,ch)
    }
    received=seq;ch.last=Date.now()
    if(kind==='hello'&&owner&&!ch.open)enqueue('ack',[payload,ch.nonce])
    if(kind==='ack'&&!owner&&!ch.open&&payload?.[0]===ch.nonce){enqueue('confirm',payload[1]);ch.open=true;ch.fire('open')}
    if(kind==='confirm'&&owner&&!ch.open&&payload===ch.nonce){ch.open=true;peer.fire('connection',ch)}
    if(kind==='bye')ch.close(false)
    if(kind==='data'&&ch.open)ch.fire('data',payload)
   }
   return ch
  }
  async function receive(b){
   if(closed||b.length<116||b.length>24576||b[0]!==Number(!owner))return
   const id=dec.decode(b.slice(1,88))
   if(!pubOk(id)||(!owner&&id!==me.pub))return
   let c=clients.get(id)
   if(!c){
    if(!owner||clients.size>=8||++rate>24)return
    c=channel(id,await keyFor(own,id))
   }
   await c.read(b)
  }
  async function init(){
   me=owner?identity:await make()
   own=await crypto.subtle.importKey('jwk',me.secret,alg,false,['deriveKey'])
   if(!owner){host=channel(me.pub,await keyFor(own,identity.pub));clients.set(me.pub,host)}
   if(!closed)transport=mqtt(topic,()=>peer.fire('open'),b=>{inbox=inbox.then(()=>receive(b)).catch(()=>{})},lost)
  }
  const tick=setInterval(()=>{
   rate=0
   for(const c of clients.values()){
    if(Date.now()-c.last>(c.open?52000:19500))c.close(false)
    else if(c.open)c.ping()
   }
  },15000)
  peer.connect=()=>{host.start();return host}
  peer.destroy=()=>{closed=true;peer.destroyed=true;clearInterval(tick);transport?.close();clients.clear()}
  init().catch(lost);return peer
 }
 return {make,pubOk,connect}
})()
