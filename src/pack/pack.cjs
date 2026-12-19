const esbuild = require('esbuild')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const seat = path.join(root,'seat')
if (!process.argv[2]) throw Error('Run python3 src/pack/build.py')
const out = path.resolve(process.argv[2])
const read = p=>fs.readFileSync(p,'utf8')
fs.mkdirSync(out,{recursive:true})
async function pack(){
  const result = await esbuild.build({
    entryPoints:['server.cjs'], absWorkingDir:seat, outfile:path.join(out,'server.cjs'),
    bundle:true, format:'cjs',platform:'node',target:'node22', charset:'utf8',
    metafile:true, write:true, legalComments:'inline',preserveSymlinks:true,
    plugins:[{name:'embed-zimo',setup(build){
      build.onLoad({filter:/[/\\]player\.cjs$/},f=>{
        const src=read(f.path)
        const begin=src.indexOf('const guestClient = compileFunction(')
        const end=src.indexOf('function client()')
        if(begin<0||end<=begin)throw Error('Check guest client imports')
        const guest=['relay.js','net.js'].map(p=>read(path.join(root,p))).join('\n;\n')
        const contents="'use strict'\nconst { randomBytes } = require('node:crypto')\n"+
          'function guestClient(sessionStorage){\n'+guest+'\n;return TeaLink\n}\n'+src.slice(end)
        return {contents,loader:'js'}
      })
    }}]
  })
  const lock=JSON.parse(read(path.join(seat,'package-lock.json'))).packages
  const inputs=Object.keys(result.metafile.inputs)
  const imports=Object.values(result.metafile.outputs).flatMap(o=>o.imports).filter(m=>!require('node:module').isBuiltin(m.path))
  if(imports.length)throw Error('unbundled modules: '+JSON.stringify(imports))
  const providers=new Set()
  if(inputs.some(f=>f.includes('node_modules/')&&!f.startsWith('node_modules/')))
    throw Error('Install dependencies in src/seat before building')
  for(const file of inputs.filter(f=>f.startsWith('node_modules/'))){
    let dir=path.dirname(file)
    while(!lock[dir]&&dir!=='.')dir=path.dirname(dir)
    if(dir==='.')throw Error('Dependency not found '+file)
    providers.add(dir)
  }
  if(!providers.has('node_modules/@modelcontextprotocol/sdk'))throw Error('Missing SDK notice')
  const licenses=[]
  for(const pkg of [...providers].sort()){
    const folder=path.join(seat,pkg)
    const files=fs.readdirSync(folder).filter(f=>/^(license|licence|copying|notice)/i.test(f)).sort()
    if(!files.length)throw Error('Missing license '+pkg)
    const meta=JSON.parse(read(path.join(folder,'package.json')))
    licenses.push(meta.name+' '+meta.version+' ('+meta.license+')\n\n'+files.map(f=>read(path.join(folder,f)).trim()).join('\n\n'))
  }
  fs.writeFileSync(path.join(out,'THIRD-PARTY.txt'),licenses.join('\n\n--------------------\n\n')+'\n')
  console.log('Included notices',providers.size,'| external dependencies',imports.length)
}
pack().catch(e=>{console.error(e);process.exitCode=1})
