const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const js = path => fs.readFileSync(__dirname + '/' + path, 'utf8')
const round = vm.runInNewContext(js('bag.js') + '\n' + js('round.js') + '\nTileRound', { EXTRA: [], PACKS: [] })
const clone = x => JSON.parse(JSON.stringify(x))
const label = ['东家', '南家', '西家', '北家']
let seed = 20261218
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const start = (n, d = 0) => round.create(label.slice(0,n), {words:['嘉豪','𠀀火']}, d, random)
const charline = s => {
  const h = s.players[s.turn].hand
  return h.slice(0,7).join('') + '，' + h.slice(7).join('') + '。'
}
const inventory = s => [...s.wall, ...s.players.flatMap(p => p.hand), ...s.river.map(x => x.tile)].sort().join('')
let moves = 0
function audit(s) {
  const seen = Array.from(inventory(s))
  assert.equal(seen.length, 196)
  assert.equal(new Set(seen).size, 196)
  assert.ok(seen.includes('𠀀'))
  const publicView = clone(round.view(s,-1))
  assert.deepEqual(publicView.hand, [])
  assert.equal(publicView.remaining, s.wall.length)
  assert.equal(publicView.rev, s.rev)
  assert.equal(publicView.players.length,s.players.length)
  assert.equal(publicView.votes.length,s.players.length)
  assert.equal(Object.hasOwn(publicView, 'wall'),false)
  assert.equal(publicView.canReveal,false)
  assert.deepEqual(publicView.reveal,clone(s.reveal ?? null))
  assert.equal(s.phase === 'vote',!!s.claim)
  for (let seat = 0; seat < s.players.length; seat++) {
    const p = s.players[seat], v = clone(round.view(s,seat))
    if(s.phase==='vote') {
      if(v.votes[seat]==='out') assert.ok(p.rank)
      if(seat===s.turn)assert.equal(v.votes[seat],true)
    }
    assert.deepEqual(v.hand, [...p.hand])
    assert.equal(v.players[seat].count, p.hand.length)
    assert.equal(p.hand.length, p.rank || ((s.phase === 'discard'||s.phase === 'vote') && seat === s.turn) ? 14 : 13)
    assert.equal(v.canReveal,s.phase==='end'&&!s.reveal&&s.winners.length===s.players.length-1&&!p.rank)
    v.hand = []; v.canClaim = false; v.canReveal = false
    assert.deepEqual(v,publicView)
    assert.equal(Object.hasOwn(v.players[seat],'hand'),false)
  }
  if(s.last){
    assert.equal(s.phase,'draw')
    assert.deepEqual(clone(s.river.at(-1)),clone(s.last))
    assert.notEqual(s.turn,s.last.seat)
  }
}
function act(s, seat, a) {
  const tiles = inventory(s), rev = s.rev
  round.act(s,seat,a)
  assert.equal(s.rev,rev+1)
  assert.equal(inventory(s),tiles)
  audit(s)
  moves++
}
function bad(s, seat, a) {
  const before = JSON.stringify(s)
  assert.throws(() => round.act(s,seat,a))
  assert.equal(JSON.stringify(s),before)
}
function draw(s) {act(s,s.turn,{type:'draw'})}
function discard(s,tile) {act(s,s.turn,{type:'discard',tile})}
function request(s) {act(s,s.turn,{type:'claim',text:charline(s)})}
function vote(s,seat,yes=true) {act(s,seat,{type:'vote',yes})}
function approve(s) {
  const seats = s.votes.map((v,i)=>v===null?i:-1).filter(i=>i>=0)
  for(const seat of seats)vote(s,seat)
}
for(const names of [[],['一'],['一','二','三','四','五'],['甲',' ']])assert.throws(()=>round.create(names))
assert.throws(()=>start(2,2))
for (const n of [2,3,4]) {
  for(let d=0; d<n; d++){
    let s=start(n,d)
    audit(s)
    assert.equal(s.turn,d)
    assert.equal(s.wall.length,196-13*n)
    const next=(d+1)%n
    const before = JSON.stringify(s)
    bad(s,d,{type:'reveal'})
    for(const inv of [-1, '0', 1.5, n, null, undefined]){
      assert.equal(round.view(s,inv).hand.length,0)
      bad(s,inv,{type:'draw'})
    }
    bad(s,d,{type:'eat'});bad(s,d,{type:'pass'});bad(s,d,{type:'discard',tile:s.players[d].hand[0]})
    bad(s,next,{type:'draw'});bad(s,d,{type:'draw',rev:100})
    const v = round.view(s,d)
    v.players[0].name='changed';v.hand.pop();v.votes.fill(true);v.river.push({seat:3,tile:'啊'})
    assert.equal(JSON.stringify(s),before)
    draw(s)
    bad(s,d,{type:'draw'});bad(s,d,{type:'eat'});bad(s,d,{type:'discard',tile:s.wall[0]})
    bad(s,d,{type:'claim',text:charline(s)+'啊'})
    bad(s,d,{type:'claim',text:charline(s)+'<script>'})
    bad(s,d,{type:'claim',text:s.players[d].hand[0].repeat(14)})
    const tile=s.players[d].hand[2]
    discard(s,tile)
    assert.equal(s.turn,next)
    bad(s,next,{type:'eat',tile:s.wall[0]})
    const size=s.wall.length
    act(s,next,{type:'eat',tile})
    assert.equal(s.wall.length,size)
    assert.equal(s.players[next].hand.at(-1),tile)
    assert.equal(s.river.length,0)
    assert.equal(s.last,null)
    bad(s,next,{type:'eat'});bad(s,next,{type:'draw'})
    // The JSON copy is also playable after reloading from storage.
    s=clone(s)
    request(s)
    assert.equal(s.phase,'vote')
    bad(s,d,{type:'vote',yes:'yes'})
    bad(s,next,{type:'vote',yes:true});bad(s,next,{type:'discard',tile})
    for(let i=0;i<n;i++)if(i!==next){
      vote(s,i,false)
      if (s.phase==='vote')bad(s,i,{type:'vote',yes:false})
    }
    assert.equal(s.phase,'discard')
    assert.equal(round.view(s,next).canClaim,false)
    bad(s,next,{type:'claim',text:charline(s)})
    discard(s,s.players[next].hand[1])
    // A draw gives up any chance to eat an older discard.
    const old=s.last.tile
    draw(s);discard(s,s.players[s.turn].hand[3])
    bad(s,s.turn,{type:'eat',tile:old})
    assert.equal(s.river.length,2)
    let rank=1
    while(s.phase!=='end'){
      const winner=s.turn
      draw(s);request(s);approve(s)
      assert.equal(s.players[winner].rank,rank++)
      assert.equal(s.last,null)
      if(s.phase!=='end'){
        assert.equal(s.players[s.turn].rank,null)
        bad(s,winner,{type:'draw'})
      }
    }
    assert.equal(s.winners.length,n-1)
    bad(s,d,{type:'draw'})
    const last=s.players.findIndex(p=>!p.rank)
    assert.equal(s.players[last].hand.length,13)
    const original=s.players[last].hand.join('')
    for(let i=0;i<n;i++){
      const v=round.view(s,i)
      assert.equal(v.reveal,null)
      assert.equal(v.canReveal,i===last)
      if(i!==last){
        assert.ok(!JSON.stringify(v).includes(original))
        bad(s,i,{type:'reveal',text:original})
      }
    }
    bad(s,last,{type:'draw'})
    bad(s,last,{type:'reveal',text:original+'啊'})
    bad(s,last,{type:'reveal',text:s.players[last].hand[0].repeat(13)})
    bad(s,last,{type:'reveal',text:original+'<br>'})
    bad(s,last,{type:'reveal',note:'\n'})
    bad(s,last,{type:'reveal',note:'😈'.repeat(61)})
    // Legacy saves lack the optional field. Reveal does not draw or rerank.
    const oldEnd=clone(s)
    delete oldEnd.reveal
    act(oldEnd,last,{type:'reveal'})
    assert.equal(oldEnd.reveal.text,original)
    assert.equal(oldEnd.reveal.note,'')
    const unchanged=clone(s), text=[...original].reverse().join('，')+'！'
    act(s,last,{type:'reveal',text,note:'  还缺一个字！  '})
    assert.deepEqual(clone(s),{...unchanged,rev:unchanged.rev+1,reveal:{seat:last,text,note:'还缺一个字！'}})
    const visible=round.view(s)
    assert.equal(visible.reveal.text,text)
    visible.reveal.text='x'
    assert.equal(s.reveal.text,text)
    bad(s,last,{type:'reveal'})
  }
  // Empty wall after the last draw should still let that player discard or win.
  for (const win of [false,true]) {
    const s=start(n)
    while(s.wall.length){
      draw(s)
      if(s.wall.length || !win) discard(s,s.players[s.turn].hand[0])
      else {request(s);approve(s)}
    }
    if (!win) {
      assert.equal(s.phase,'draw')
      const tile=s.last.tile
      const endByDraw=clone(s)
      draw(endByDraw)
      assert.equal(endByDraw.phase,'end')
      act(s,s.turn,{type:'eat',tile})
      const lastWin=clone(s)
      request(lastWin);approve(lastWin)
      assert.equal(lastWin.winners.length,1)
      assert.equal(lastWin.phase,'end')
      discard(s,tile)
      assert.equal(s.last.tile,tile)
      act(s,s.turn,{type:'pass'})
    }
    assert.equal(s.phase,'end')
    assert.equal(s.winners.length,+win)
    if(s.winners.length<n-1)for(let i=0;i<n;i++)bad(s,i,{type:'reveal'})
  }
}
// Winners still vote, but drop out of the draw/discard rotation.
const table=start(4,2)
draw(table);request(table);vote(table,0,false);vote(table,1,true);vote(table,3,true)
assert.equal(table.players[2].rank,1)
assert.equal(table.turn,3)
for(const pos of [3,0,1]){
  assert.equal(table.turn,pos)
  draw(table);discard(table,table.players[pos].hand[5])
}
assert.equal(table.turn,3)
act(table,3,{type:'eat'})
const line=charline(table)
for(const note of [false,[],null,'🙃'.repeat(61),'a\nb','\t','\u0085','\u2028','\u2029','\u202e','\u2069']){
  bad(table,3,{type:'claim',text:line,note})
}
bad(table,3,{type:'claim',text:'少字',note:line})
const note='😏'.repeat(60)
act(table,3,{type:'claim',text:line,note})
const id=table.rev
assert.deepEqual(clone(table.votes),[null,null,null,true])
assert.deepEqual(clone(round.view(table).claim),{seat:3,text:line,note,id})
bad(table,2,{type:'reveal'})
bad(table,2,{type:'draw'})
bad(table,2,{type:'discard',tile:table.players[2].hand[0]})
// Old games already voting with 'out' still resolve under their original rules.
const legacy=clone(table)
delete legacy.claim.id
delete legacy.claim.note
delete legacy.reveal
legacy.votes[2]='out'
vote(legacy,0,false);vote(legacy,1,true)
assert.equal(legacy.phase,'discard')
discard(legacy,legacy.players[3].hand[0])
draw(legacy);request(legacy)
assert.equal(legacy.votes[2],null)
vote(table,0,false);vote(table,1,true)
assert.equal(table.phase,'vote')
assert.equal(table.claim.id,id)
const decisive=clone(table)
vote(decisive,2,true)
assert.equal(decisive.players[3].rank,2)
assert.equal(decisive.winners[1].note,note)
const absent=clone(table)
assert.equal(round.skipAbsent(absent,2),true)
assert.equal(absent.rev,table.rev+1)
assert.equal(absent.phase,'discard')
assert.equal(round.skipAbsent(absent,2),false)
vote(table,2,false)
assert.equal(table.phase,'discard')
assert.equal(table.turn,3)
discard(table,table.players[3].hand[1])
draw(table)
act(table,0,{type:'claim',text:charline(table),note:' A<B & C>D 🐏 '})
assert.ok(table.claim.id>id)
const away=clone(table)
assert.equal(round.skipAbsent(away,2),true)
assert.deepEqual(away.votes,[true,null,'out',null])
assert.equal(round.skipAbsent(away,2),false)
bad(away,2,{type:'vote',yes:true})
approve(away)
assert.equal(away.players[0].rank,2)
vote(table,2,true)
bad(table,2,{type:'vote',yes:false})
const beforeSkip=clone(table)
for(const i of [0,1,2,3,4,-1,'2'])assert.equal(round.skipAbsent(table,i),false)
assert.deepEqual(clone(table),beforeSkip)
vote(table,1,false);vote(table,3,true)
assert.equal(table.winners[1].note,'A<B & C>D 🐏')
assert.equal(table.players[0].rank,2)
draw(table);request(table)
assert.deepEqual(clone(table.votes),[null,true,null,null])
vote(table,2,true);vote(table,0,true)
assert.equal(table.phase,'vote')
vote(table,3,false)
assert.equal(table.phase,'end')
assert.equal(table.players[1].rank,3)
console.log({ok:true,moves,counts:[2,3,4]})
