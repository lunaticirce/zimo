// 每行为一个抽签池。先列常用字，再列其他字。每行的常用字按三份进池。
// 分类是发牌用的提示，不限制一张牌在句子里的用法。
const pools=[["有谁","我你他她人男女老哥姐妈爸王","弟爷娘儿妹叔师公婆狗鸡牛猫鬼谁它咱友姨猴鱼爹娃龟神夫客咩郎父"],
 ["干嘛","是有给说要看想爱去来把做让叫打吃上会能在","摸听送卖买走跑拿当见问找穿睡笑哭搞怕变死装还干跟抱生过坐算回开喝认亲追接吹偷等以带好站藏猜欠出换杀骂忘嫁救玩发拉拐求骗活该懂被抢谈醒讲照信写学丢到喊借退翻揍滚陪躺洗梦捡娶修办夸疼知为掏放选躲电拔迷觉散倒叼摇断缺吻结起拍捉晕背输赢"],
 ["怎么接","我你他了的是有不在给吗没就也都个说把还又和去来要想","怎别可着让到过才但下上为对跟只那这再能被啊呢吧从先却真因太里多得快很后向如通与而比完非么之中啥哎干出叫连好她呀嘛啦哪们"],
 ["什么样","大好小老真白光一新天太想多不没","傻野少冷纯美明黑黄几香早晚错远怪红难狠两半更蓝穷疯平亲万毒反长双坏三慢急高强笨空久热乱气直偏全快刚正每最后笑足臭软低百第够爱色像对深完开二假苦甜醉重很"],
 ["在哪儿","人家天门夜心手钱饭花月头床里风王下","店牙房茶水田草海字脚脸后时地前马命身日路工桌纸灯课梦书锅外眼烟酒火山包礼边把口毛班车事星年世界城球肉衣香宝场亲东南西北气刀情耳瓜嘴鞋皮网条病春局次回村过道菜糖奶底话"],
 ["搅局","鬼狗屁奶神牛鸡比槽妖","魔坟盆驴哥葱仙雷秃猪狂渣龙皇帝愁绿戏土尸佛鸟蛋偷猫王怪喂骚帅猴蛇鞋呆毛羊鸭宠毒婚贼醋葬魂精臭血鱼穷邪虎疯草娘奸"]]
const twins=["嘉豪","老王","前任","老板","公主","少爷","霸总","发疯","保安","太后","神仙","老公","富婆","大师","同事","纯爱","上班","辞职","祖坟","财神","算命","假发","西天","教授","出轨","恋爱","前夫","电子","外卖","小丑","美女","闺蜜","男模","领导","和尚","失忆","香菜","抽象","恋人","王子","上岸","离婚","社畜","相亲","尾巴","警察","研究","美颜","床底","捉奸","金牙"]
const pairs=[
 ['我说嘉豪给了我钱，没说他是给啊！','我说嘉豪是给，没说他给了我钱啊！'],
 ["我说你家猫昨天偷了隔壁的鱼啊！", "你家猫说，我昨天偷了隔壁的鱼啊！"],
 ['我说老王命里缺金，他拔了我金牙！','老王说我命里缺金，我拔了他金牙。'],
 ...EXTRA
]
const han=s=>Array.from(s).filter(c=>/\p{Script=Han}/u.test(c))
function mix(a,rand=Math.random){
 let b=Array.from(a)
 for(let i=b.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[b[i],b[j]]=[b[j],b[i]]}
 return b
}
const unique=a=>Array.from(new Set(a))
const lexicon=unique(han(pools.flatMap(a=>a.slice(1)).join('')+twins.join('')))
function customIssue(words){
 if(words.length>7||words.some(w=>han(w).length!==2||han(w).join('')!==w))
  return '每个梗要两个汉字，空格隔开，最多七对。'
 const seen=new Set()
 for(const c of words.join('')){
  if(seen.has(c))return '「'+c+'」只有一张。换个梗，别让两个位置抢它。'
  seen.add(c)
 }
 return ''
}
// 一手一次抽一个位置，全桌同时配牌。先分最紧俏的接话字和称呼。
// 每池即使扣光之前几池的重叠字，再扣满 14 个梗字，仍足够整副的配额。
const order=[2,0,5,3,4,1]
const anchors=new Set(pools[2][1]+'别对跟只着让过才啊被')
const lists=pools.map(([,common,rest])=>unique(common+rest).map(c=>[c,common.includes(c)?3:1]))
function buildBag({spice=1,words=[]}={},rand=Math.random){
 const issue=customIssue(words)
 if(issue)throw Error(issue)
 if(![0,1,2].includes(spice))throw Error('搅局张数只支持 0、1、2')
 const names=words.slice(), used=new Set(words.join(''))
 if(!names.length&&rand()<.45){names.push('嘉豪');used.add('嘉');used.add('豪')}
 for(const w of mix(twins,rand)){
  if(names.length===7)break
  const [a,b]=Array.from(w)
  if(a===b||used.has(a)||used.has(b))continue
  names.push(w);used.add(a);used.add(b)
 }
 if(names.length!==7)throw Error('不重字的双字梗不足七对')
 const hands=names.concat(Array(7).fill('')).map(pair=>({
  pair,chars:Array.from(pair),count:[pair?1:2,3,4,2,3-spice-(pair?1:0),spice]
 }))
 for(const k of order){
  const pool=lists[k].filter(([c])=>!used.has(c))
  for(let pass=0;pass<4;pass++){
   const rows=hands.filter(h=>h.count[k]>pass)
   if(!rows.length)break
   // 每手至少分到一个好接话的字。嘉豪可以先试抽唯一的「给」。
   if(k===2&&pass===0)rows.sort((a,b)=>Number(b.pair==='嘉豪')-Number(a.pair==='嘉豪'))
   for(const h of rows){
    const weights=pool.map(([c,w])=>{
     if(k===2&&!pass&&!anchors.has(c))return 0
     return c==='给'&&h.pair==='嘉豪'?6*w:w
    })
    let total=weights.reduce((sum,n)=>sum+n,0)
    if(!total)throw Error('字库不足：'+pools[k][0])
    let t=rand()*total
    const index=weights.findIndex(w=>(t-=w)<0)
    const [[c]]=pool.splice(index,1)
    h.chars.push(c);used.add(c)
   }
  }
 }
 if(used.size!==196)throw Error('发牌错误，整副需 196 个不同的字')
 return mix(hands,rand).map(({pair,chars})=>({tiles:mix(chars,rand).join(''),pair}))
}
// 旧题的编号不能动，旧版存档靠它翻出原题。
const classicCount=pairs.length
const packIds=PACKS.map(pack=>pack.map(p=>pairs.push(p)-1))
function dealIds(ids,rand){
 return ids.map(id=>({id,tiles:mix(han(pairs[id][0]),rand).join('')}))
}
function dreamBag(first=false,rand=Math.random,last=-1){
 const choices=packIds.filter(ids=>!ids.includes(last))
 const pack=first?packIds[0]:mix(choices.length?choices:packIds,rand)[0]
 const ids=first?[pack[0],...mix(pack.slice(1),rand)]:mix(pack,rand)
 return dealIds(ids,rand)
}
function oldBag(rand=Math.random){
 return dealIds(mix(Array.from({length:classicCount},(_,i)=>i),rand).slice(0,14),rand)
}
