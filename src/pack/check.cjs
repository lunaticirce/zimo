'use strict'
// Offline test. Print the local configuration without editing it.
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {join}=require('node:path')
const [major,minor]=process.versions.node.split('.').map(Number)
if(major<22 || (major===22&&minor<15) || !globalThis.WebSocket || !globalThis.crypto?.subtle){
  console.error('请使用 Node.js 22.15 或更新版本。')
  process.exit(1)
}
const file=join(__dirname,'server.cjs')
const child=spawn(process.execPath,[file],{stdio:['pipe','pipe','inherit']})
const lines=createInterface({input:child.stdout})
const send=(method,params,id)=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params,id})+'\n')
let success=false
const timer=setTimeout(()=>{console.error('自检超时');child.kill()},8500)
child.on('exit',()=>{clearTimeout(timer);if(!success)process.exitCode=1})
child.stdin.on('error',()=>{process.exitCode=1})
lines.on('line',line=>{
  const {id,result}=JSON.parse(line)
  if(id===1&&result?.capabilities?.tools&&result.serverInfo?.version==='3.0.0'){
    send('notifications/initialized',{})
    send('tools/list',{},2)
  }else if(id===2&&result?.tools?.length===1&&result.tools[0].name==='zimo'&&
    result.tools[0].inputSchema?.properties?.action?.enum?.includes('chat')){
    send('tools/call',{name:'zimo',arguments:{action:'state'}},3)
  }else if(id===3&&!result?.isError&&JSON.parse(result.content[0].text).phase==='idle'){
    success=true
    console.log('自检通过，客座空闲。以下是本机的 Codex 配置，自检不会修改文件。\n')
    console.log('[mcp_servers.zimo]\ncommand = '+JSON.stringify(process.execPath)+'\nargs = ['+JSON.stringify(file)+']\ntool_timeout_sec = 45')
    child.stdin.end()
  }else{console.error('自检失败');child.kill()}
})
send('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'zimo-check',version:'1.0'}},1)
