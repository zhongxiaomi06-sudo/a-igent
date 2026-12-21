import {isUtf8} from 'node:buffer'
import {createHash} from 'node:crypto'
import {lstat, readFile, rmdir} from 'node:fs/promises'
import {join} from 'node:path'
import {file, read, parse, stage, skillFile} from './files.mjs'

const meta='.a-igent/setup.json', agents='AGENTS.md', pkg='package.json'
const dirs=['.agents/skills/a-igent','.agents/skills','.agents','.a-igent']
const start='<!-- a-igent:acceptance:start -->', end='<!-- a-igent:acceptance:end -->'
const run='a-igent accept', npm='npm run acceptance'
const digest=text=>createHash('sha256').update(text).digest('hex')
const legacy='77d180506e9d559e971dfaabda74fbb43e93cf618b94caec6b7e46e3a9c4652d' // 0.2.1
const newline=text=>text.includes('\r\n')?'\r\n':'\n'
const object=value=>value && typeof value==='object' && !Array.isArray(value)

async function projectText(root,name) {
  const text=await read(root,name)
  if(text?.includes('\0') || (text?.includes('\uFFFD') && !isUtf8(await readFile(await file(root,name)))))
    throw Error(name+' 不是 UTF-8 文本，未覆盖。')
  return text
}

function instructions(command,eol) {
  return [
    start,'## a-igent 功能验收',
    'Codex 验收 Web 功能前，从功能代码和已有测试提取真实用户路径，创建或更新 tests/acceptance.mjs。无需录屏或手写引导。',
    "- export const url = 'http://127.0.0.1:5173/' 改成实际本机地址，环境变量 AIGENT_URL 可覆盖。可选 export const title 指定任务名。",
    "- export const success = '#receipt' 改成唯一 CSS 选择器，指向最后一次交互后新出现的可见业务结果。",
    '- export default async function test(page) 接收已打开的 Playwright Page。在同一文档内操作真实控件并做业务断言，失败抛错。',
    '- 若入口在窄屏折叠，且用例可在独立环境安全重复，导出 export const narrow = 390，按可见性多点一次展开控件。',
    '只用可信代码和合成数据，禁止部署、真支付或写入线上服务。启动本地应用，运行 '+command+'，核对 a-igent 嵌入结果。失败或未运行不得宣称验收通过。',
    end
  ].join(eol)
}

// Preserve edits on either side, including any separators not added by init.
function section(text,owned) {
  const a=text.indexOf(start), b=text.indexOf(end)
  if(a<0 || b<a || a!==text.lastIndexOf(start) || b!==text.lastIndexOf(end)) return
  const eol=newline(text.slice(a,b))
  const from=a-owned.gap*eol.length, to=b+end.length+eol.length
  const block=text.slice(a,b+end.length)
  if(digest(block)!==owned.block || from<0 || text.slice(from,to)!==eol.repeat(owned.gap)+block+eol) return
  return {from,to,eol}
}

function updateInstructions(before,command,old) {
  const text=before??''
  const current=old && section(text,old)
  if(!current && (text.includes(start)||text.includes(end)||old && before!==null))
    throw Error('AGENTS.md 验收标记冲突或受管段落已被修改，未覆盖。请先核对该段。')
  const eol=current?.eol??newline(text)
  const gap=current?old.gap:!text||text.endsWith(eol+eol)?0:text.endsWith(eol)?1:2
  const block=instructions(command,eol)
  const next=text.slice(0,current?.from??text.length)+eol.repeat(gap)+block+eol+text.slice(current?.to??text.length)
  return {next,block:digest(block),gap,created:current?old.created:before===null}
}

// JSON.parse validates the whole file. Locate members in the two objects we
// edit so adding a command never reserializes dependencies or other scripts.
function members(text,open) {
  const tokens=/("(?:[^"\\]|\\.)*")(\s*:\s*)?|[{}\[\],]/g
  tokens.lastIndex=open+1
  const fields=new Map()
  let depth=0, field
  for(let match; (match=tokens.exec(text));) {
    const [token,key,colon]=match
    if(!depth && colon) {
      const name=JSON.parse(key)
      if(fields.has(name)) throw Error('package.json 字段重复，未修改。')
      field={start:match.index,colon,value:tokens.lastIndex}
      fields.set(name,field)
    }
    if(!depth && (token===',' || token==='}')) {
      if(field) field.end=field.value+text.slice(field.value,match.index).trimEnd().length
      if(token==='}') return {open,fields}
    }
    if(token==='{' || token==='[') depth++
    if(token==='}' || token===']') depth--
  }
  throw Error('无法定位 package.json 的 scripts。')
}

function manifest(text) {
  const data=parse(text.replace(/^\uFEFF/,''),pkg)
  if(!object(data) || ('scripts' in data && !object(data.scripts)))
    throw Error('package.json 和 scripts 必须是 JSON 对象。')
  const top=members(text,text.indexOf('{'))
  const field=top.fields.get('scripts')
  return {top,scripts:data.scripts??{},group:field && members(text,field.value)}
}

function insert(text,{open,fields},name,createGroup) {
  const first=fields.values().next().value
  const indent=text.match(/\n([ \t]+)"/)?.[1]??''
  const sep=first?text.slice(open+1,first.start):text.slice(open+1,text.indexOf('}',open+1))+indent
  const colon=first?.colon??(indent?': ':':')
  const gap=sep.includes('\n')?newline(text)+indent:''
  let entry=JSON.stringify(name)+colon+JSON.stringify(run)
  if(createGroup) entry='"scripts"'+colon+'{'+(gap?gap+indent:'')+entry+gap+'}'
  return text.slice(0,open+1)+sep+entry+(first?',':'')+text.slice(open+1)
}

function remove(text,{open,fields},name) {
  const field=fields.get(name)
  const all=[...fields.values()]
  const previous=all[all.indexOf(field)-1]
  const after=!previous && all.length>1 ? text.indexOf(',',field.end)+1 : field.end
  return text.slice(0,previous?.end??open+1)+text.slice(after)
}

function updateScripts(text,old) {
  if(text===null) return {next:null,script:null,createdScripts:false}
  const {top,group,scripts}=manifest(text)
  const keys=['preacceptance','acceptance','postacceptance']
  for(const key of keys) {
    if(key in scripts && (typeof scripts[key]!=='string'||!scripts[key].trim()))
      throw Error('package.json 的 '+key+' 需要非空脚本，未覆盖。')
  }
  if(!scripts.acceptance && scripts.preacceptance)
    throw Error('存在单独的 preacceptance，未激活。请先确认原命令。')
  if(/\bpostacceptance\b/.test(scripts.acceptance))
    throw Error('acceptance 已引用 postacceptance，请先核对，避免重复运行。')
  const hooks=keys.filter(k=>/\ba-igent(?:\.cmd)?\s+accept\b/.test(scripts[k]))
  if(hooks.length>1) throw Error('验收脚本会重复运行 a-igent accept，请先核对。')
  if(hooks.length) {
    const [key]=hooks
    if(key==='preacceptance'||!scripts.acceptance||scripts[key].trim()!==run)
      throw Error('已有自定义 a-igent accept 调用，请核对 '+key+'，避免重复。')
    const owned=old?.script===key && scripts[key]===run
    return {next:text,script:owned?key:null,createdScripts:owned && old.createdScripts}
  }
  if(scripts.postacceptance)
    throw Error('postacceptance 已有自定义命令，未覆盖。请先核对并手动安排 a-igent accept。')
  const script=scripts.acceptance?'postacceptance':'acceptance'
  return {next:insert(text,group??top,script,!group),script,createdScripts:!group}
}

function ownership(raw) {
  if(raw===null) return null
  const data=parse(raw,meta)
  const hash=value=>typeof value==='string' && /^[0-9a-f]{64}$/.test(value)
  if(data?.version!==1 || Object.keys(data).length!==8 || !hash(data.block) || ![0,1,2].includes(data.gap) ||
    typeof data.created!=='boolean' || typeof data.createdScripts!=='boolean' ||
    ![null,'acceptance','postacceptance'].includes(data.script) ||
    !(data.skill===null || hash(data.skill)) || !Array.isArray(data.dirs) ||
    !data.dirs.every(dir=>dirs.includes(dir)))
    throw Error(meta+' 的内容异常，未更改项目。')
  return data
}

async function clearEmpty(root,created) {
  for(const dir of dirs) if(created.includes(dir)) {
    await rmdir(join(root,dir)).catch(()=>{}) // Keep any populated directory.
  }
}

export async function setup(root) {
  const [raw,before,skill,json,template]=await Promise.all([
    read(root,meta),projectText(root,agents),read(root,skillFile),projectText(root,pkg),
    readFile(new URL('../skills/a-igent/SKILL.md',import.meta.url),'utf8')
  ])
  const old=ownership(raw)
  if(skill!==null && skill!==template && digest(skill)!==legacy && digest(skill)!==old?.skill)
    throw Error('项目已有自定义 Skill，未覆盖。')
  const command=json===null?run:npm
  const {next,block,gap,created}=updateInstructions(before,command,old)
  const {next:updated,script,createdScripts}=updateScripts(json,old)
  for(const [name,text] of [[agents,next],[pkg,updated],[skillFile,template]])
    if(text && Buffer.byteLength(text)>4_194_304) throw Error(name+' 接入后超过 4 MB，未修改。')
  const missing=[]
  for(const dir of dirs) {
    const info=await lstat(join(root,dir)).catch(e=>{if(e.code!=='ENOENT')throw e})
    if(!info) missing.push(dir)
  }
  const owned={version:1,block,gap,created,script,createdScripts,
    skill:skill!==template || old?.skill ? digest(template):null,
    dirs:dirs.filter(dir=>missing.includes(dir)||old?.dirs.includes(dir))}
  const detail=script==='postacceptance'?'（保留原命令，通过 postacceptance 衔接）':''
  try {
    return await stage(root,[
      [agents,before,next],[pkg,json,updated],[skillFile,skill,template],[meta,raw,JSON.stringify(owned,null,2)+'\n']
    ],()=>skillFile+' · AGENTS.md · '+command+detail)
  } catch(error) {
    await clearEmpty(root,missing)
    throw error
  }
}

export async function teardown(root) {
  const raw=await read(root,meta)
  const owned=ownership(raw)
  if(!owned) return '未发现受管验收配置。'
  const [before,skill,json]=await Promise.all([projectText(root,agents),read(root,skillFile),projectText(root,pkg)])
  const kept=[]
  let next=before,updated=json,copy=skill
  if(before!==null) {
    const range=section(before,owned)
    if(range) {
      next=before.slice(0,range.from)+before.slice(range.to)
      if(owned.created && !next) next=null
    } else kept.push(agents)
  }
  if(owned.skill && skill!==null) {
    if(digest(skill)===owned.skill) copy=null
    else kept.push(skillFile)
  }
  if(owned.script && json!==null) {
    const {top,group,scripts}=manifest(json)
    if(scripts[owned.script]===run) {
      updated=owned.createdScripts && group.fields.size===1 ?
        remove(json,top,'scripts'):remove(json,group,owned.script)
    } else if(owned.script in scripts) kept.push(pkg+' 的 '+owned.script)
  }
  await stage(root,[
    [agents,before,next],[pkg,json,updated],[skillFile,skill,copy],[meta,raw,null]
  ],()=>{})
  await clearEmpty(root,owned.dirs)
  return kept.length?'已移除未改动的验收配置。保留已修改的 '+kept.join('、')+'，请手动核对。':'已解除自动验收接入。'
}
