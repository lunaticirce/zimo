// The host owns the full state. Only view(state, seat) may leave the host.
const TileRound = (() => {
  function requireRule(ok, message) {
    if (!ok) throw new Error(message)
  }
  const validSeat = (players, i) => Number.isInteger(i) && i >= 0 && i < players.length
  const copy = item => item ? {...item} : null

  function create(names, options = {}, dealer = 0, rand = Math.random) {
    requireRule(Array.isArray(names) && names.length >= 2 && names.length <= 4, '一桌需要二到四人。')
    requireRule(validSeat(names, dealer), '庄家座位不对。')
    const players = Array.from(names, name => {
      requireRule(typeof name === 'string' && name.trim() && Array.from(name.trim()).length <= 24 &&
        !/[<>\u0000-\u001f\u007f]/u.test(name), '请换一个简短的名字。')
      return {name: name.trim(), hand: [], rank: null}
    })
    // buildBag chooses which characters appear. Shuffle all 196 together
    // before dealing, so no prearranged 14-character set is a player's hand.
    const pool = buildBag(options, rand).flatMap(h => Array.from(h.tiles))
    requireRule(pool.length === 196 && new Set(pool).size === 196, '牌堆要有 196 个不同的字。')
    const wall = mix(pool, rand)
    for (let i = 0; i < players.length * 13; i++) {
      players[(dealer + i) % players.length].hand.push(wall.pop())
    }
    return {
      rev: 0, phase: 'draw', dealer, turn: dealer, players, wall,
      river: [], last: null, claim: null, votes: names.map(() => null),
      winners: [], reveal: null, blocked: false, notice: '庄家先摸一张。'
    }
  }

  function canReveal(s, seat) {
    return s.phase === 'end' && !s.reveal && s.winners.length === s.players.length - 1 &&
      validSeat(s.players, seat) && s.players[seat].rank === null && s.players[seat].hand.length === 13
  }

  function view(s, seat = -1) {
    return {
      rev: s.rev, phase: s.phase, dealer: s.dealer, turn: s.turn,
      hand: validSeat(s.players, seat) ? s.players[seat].hand.slice() : [],
      players: s.players.map(p => ({name: p.name, count: p.hand.length, rank: p.rank})),
      remaining: s.wall.length,
      river: s.river.map(copy), last: copy(s.last),
      claim: copy(s.claim), votes: s.votes.slice(), winners: s.winners.map(copy),
      reveal: copy(s.reveal), canReveal: canReveal(s, seat),
      notice: s.notice,
      canClaim: seat === s.turn && s.phase === 'discard' && !s.blocked
    }
  }

  function advance(s) {
    do { s.turn = (s.turn + 1) % s.players.length } while (s.players[s.turn].rank !== null)
    s.phase = 'draw'
    s.blocked = false
  }

  function finish(s, notice) {
    s.phase = 'end'
    s.last = null
    s.blocked = false
    s.notice = notice
  }

  function validateText(hand, text, count) {
    const size = count === 13 ? '十三' : '十四'
    requireRule(typeof text === 'string' && text.length <= 96, '请用全部' + size + '张牌组句。')
    const chars = Array.from(text.replace(/[\s，。！？、；：…—～“”‘’「」『』（）,.!?'":~]/gu, ''))
    requireRule(chars.length === count && hand.length === count &&
      chars.every(c => /\p{Script=Han}/u.test(c)) && chars.sort().join('') === hand.slice().sort().join(''),
      size + '张牌各用一次，只能另加标点。')
    return text.trim()
  }

  function validateNote(note = '') {
    requireRule(typeof note === 'string' && Array.from(note).length <= 60 &&
      !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(note),
      '狡辩请写在一行内，最多 60 个字。')
    return note.trim()
  }

  function resolve(s) {
    const claim = s.claim
    const ballots = s.votes.filter((v, i) => i !== claim.seat && v !== 'out')
    const accepted = ballots.filter(v => v === true).length > ballots.length / 2
    s.claim = null
    s.votes.fill(null)
    if (!accepted) {
      s.phase = 'discard'
      s.blocked = true
      s.notice = '这句没通过，请打出一张。'
      return
    }
    s.winners.push(claim)
    s.players[claim.seat].rank = s.winners.length
    if (s.winners.length === s.players.length - 1) {
      finish(s, '只剩一位牌友，本局结束。')
    } else if (!s.wall.length) {
      finish(s, '牌堆摸完，本局结束。')
    } else {
      advance(s)
      s.notice = '胡牌通过，下一位继续摸牌。'
    }
  }

  // Only a host that knows a previous winner is absent may waive their pending
  // vote. Never revoke an existing ballot or excuse a player still taking turns.
  function skipAbsent(s, seat) {
    if (s.phase !== 'vote' || !validSeat(s.players, seat) ||
        s.players[seat].rank === null || s.votes[seat] !== null) return false
    s.votes[seat] = 'out'
    if (!s.votes.includes(null)) resolve(s)
    s.rev++
    return true
  }

  // Every check comes before the first mutation for an action. The seat is
  // supplied by the host, never taken from the action sent by a guest.
  function act(s, seat, a) {
    requireRule(validSeat(s.players, seat), '这个座位不在桌上。')
    requireRule(a && typeof a === 'object', '没收到操作。')
    requireRule(a.rev == null || a.rev === s.rev, '牌桌已更新，请再试一次。')
    const p = s.players[seat]
    if (s.phase === 'end') {
      requireRule(a.type === 'reveal' && canReveal(s, seat), '这一局已经结束。')
      const original = a.text === undefined || a.text === ''
      const text = validateText(p.hand, original ? p.hand.join('') : a.text, 13)
      s.reveal = {seat, text, note: validateNote(a.note)}
    } else if (s.phase === 'vote') {
      requireRule(a.type === 'vote' && typeof a.yes === 'boolean', '请先完成这轮投票。')
      requireRule(seat !== s.turn && s.votes[seat] === null, '这轮不用再投了。')
      s.votes[seat] = a.yes
      if (!s.votes.includes(null)) resolve(s)
    } else {
      requireRule(seat === s.turn && p.rank === null, '还没轮到你。')
      if (s.phase === 'draw') {
        requireRule(p.hand.length === 13, '摸牌前应有十三张。')
        if (!s.wall.length && (a.type === 'draw' || a.type === 'pass')) {
          finish(s, '牌堆摸完，本局结束。')
        } else if (a.type === 'draw') {
          p.hand.push(s.wall.pop())
          s.notice = '摸了一张，等出牌。'
        } else {
          requireRule(a.type === 'eat', '请先摸一张，或吃上家打出的字。')
          const last = s.river[s.river.length - 1]
          requireRule(s.last && last && s.last.seat === last.seat && s.last.tile === last.tile &&
            last.seat !== seat && (a.tile == null || a.tile === last.tile), '只能吃上家刚打出的字。')
          p.hand.push(s.river.pop().tile)
          s.notice = '吃了「' + last.tile + '」。'
        }
        if (s.phase !== 'end') {
          s.last = null
          s.phase = 'discard'
        }
      } else {
        requireRule(s.phase === 'discard' && p.hand.length === 14, '当前无法出牌。')
        if (a.type === 'discard') {
          const i = p.hand.indexOf(a.tile)
          requireRule(i >= 0, '你的手里没有这个字。')
          p.hand.splice(i, 1)
          s.last = {seat, tile: a.tile}
          s.river.push(s.last)
          advance(s)
          s.notice = '上家打出「' + a.tile + '」。' + (s.wall.length ? '' : '牌堆空了，可吃或结束本局。')
        } else {
          requireRule(a.type === 'claim', '请打一张，或者亮牌。')
          requireRule(!s.blocked, '这手已经投过票，请先打一张。')
          const text = validateText(p.hand, a.text, 14)
          s.claim = {seat, text, note: validateNote(a.note), id: s.rev + 1}
          s.phase = 'vote'
          s.votes.fill(null)
          s.votes[seat] = true
          s.notice = '有人报胡，请其他牌友投票。胡过也能投。'
        }
      }
    }
    s.rev++
    return s
  }

  return {create, act, view, skipAbsent}
})()
