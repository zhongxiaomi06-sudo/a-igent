import fs from 'node:fs'
import {isAbsolute, join, dirname} from 'node:path'
import {createHash, randomUUID} from 'node:crypto'

const MANIFEST = '.a-igent/install.json'
const digest = text => createHash('sha256').update(text).digest('hex')
const urls = {html:'./a-igent.js',vite:'/a-igent.js',cra:'%PUBLIC_URL%/a-igent.js',next:'/a-igent.js'}

// All relative names are local constants, never paths read from a manifest.
function stat(root, name) {
  let path = root
  let info
  for (const part of name.split('/')) {
    path = join(path,part)
    info = fs.lstatSync(path,{throwIfNoEntry:false})
    if (!info) return
    if (info.isSymbolicLink()) throw Error(name+' 含符号链接，无法安全接入。')
  }
  return info
}

function read(root,name) {
  const info = stat(root,name)
  if (!info) return null
  // Some development worktrees and snapshots use hard links. change() always
  // replaces a directory entry, never truncates or chmods the shared inode.
  if (!info.isFile()) throw Error(name+' 必须是普通文件。')
  const buf = fs.readFileSync(join(root,name))
  const text = buf.toString('utf8')
  if (!Buffer.from(text).equals(buf) || text.includes('\0')) throw Error(name+' 不是 UTF-8 文本。')
  return text
}

function parse(text,name) {
  try {
    const value = JSON.parse(text.replace(/^\uFEFF/,''))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
  throw Error(name+' 不是有效的 JSON 对象，请先检查该文件。')
}

function detect(root) {
  const pkg = parse(read(root,'package.json') ?? '{}','package.json')
  const deps = {...pkg.dependencies,...pkg.devDependencies,...pkg.optionalDependencies}
  const exists = name => !!stat(root,name)
  function config(prefix, keys) {
    const paths = ['js','ts','mjs','mts','cjs','cts'].map(ext=>prefix+'.config.'+ext).filter(exists)
    // Never evaluate site configs, scripts or plugins during inspection.
    if (paths.length > 1 || paths.some(name => keys.test(read(root,name)))) {
      throw Error(prefix+' 配置存在多个入口或自定义资源路径，请手动接入。')
    }
    return paths.length > 0
  }
  const next = config('next',/\b(basePath|assetPrefix|pageExtensions)\b/) || !!deps.next
  const vite = config('vite',/\b(publicDir|root)\b\s*['"]?\s*:/) || !!deps.vite
  const cra = !!deps['react-scripts']
  const html = exists('index.html'), pub = exists('public/index.html')
  if ([next,vite,cra].filter(Boolean).length > 1 || (html && pub) || (next && (html || pub))) {
    throw Error('检测到多个项目入口，请在单一站点的根目录接入。')
  }
  if (next) {
    const layouts = ['app','src/app'].flatMap(dir=>
      ['tsx','jsx','js'].map(ext=>dir+'/layout.'+ext)).filter(exists)
    if (layouts.length !== 1) throw Error('需要唯一的 Next.js App Router 根 layout.tsx、layout.jsx 或 layout.js。')
    return {kind:'next', entry:layouts[0], asset:'public/a-igent.js'}
  }
  if (cra && pub) return {kind:'cra', entry:'public/index.html', asset:'public/a-igent.js'}
  if (html && !cra) return {kind:vite?'vite':'html',entry:'index.html',asset:vite?'public/a-igent.js':'a-igent.js'}
  throw Error('未找到支持的入口。请在静态 HTML、Vite、Create React App 或 Next.js App Router 项目根目录运行。')
}

// Exact, deterministic insertions. Removing them does not restore a stale
// backup over changes the author made elsewhere in the file.
function blocks(kind, eol) {
  if (kind === 'next') return [
    '/* a-igent:import */ import AigentGuideScript from "next/script"; /* /a-igent:import */'+eol,
    '{/* a-igent:start */}<AigentGuideScript src="/a-igent.js" strategy="afterInteractive" />{/* a-igent:end */}'
  ]
  return ['<!-- a-igent:start --><script defer src="'+urls[kind]+'"></script><!-- a-igent:end -->']
}

function patch(text,kind,eol) {
  if (/a-igent\.js|a-igent:(?:start|end|import)|\bAigentGuideScript\b/i.test(text)) {
    throw Error('入口已有 a-igent 引用或标记，不能重复接入。')
  }
  const fragments = blocks(kind,eol)
  const endings = [...text.matchAll(/<\/body\s*>/gi)]
  if (endings.length !== 1 || (text.match(/<body(?=[\s>])/gi) || []).length !== 1) {
    throw Error('需要唯一的 <body> 和 </body>，未改动入口。')
  }
  const end = endings[0].index
  const before = text.slice(0,end), after = text.slice(end)
  if (!/<body(?:\s[^>]*)?>/i.test(before) ||
      before.lastIndexOf('<!--') > before.lastIndexOf('-->')) {
    throw Error('无法确认页面 body 的位置。')
  }
  if (kind === 'next') {
    const exports = [...before.matchAll(/\bexport\s+default\b/g)]
    if (exports.length !== 1 || !/\breturn\s*(?:\(\s*)?<html[\s>][\s\S]*<body[\s>]/.test(before) ||
        !/^<\/body>\s*<\/html>/.test(after)) {
      throw Error('无法确认根 layout 的结构，需要标准的 export default 和 html、body 标签。')
    }
    const start = exports[0].index
    if (start > before.search(/<html[\s>]/) || !/(?:^|[;\n])[\t \uFEFF]*$/.test(before.slice(0,start))) {
      throw Error('无法安全插入 next/script 导入。')
    }
    return before.slice(0,start)+fragments[0]+before.slice(start)+fragments[1]+after
  }
  const tail = after.replace(/<!--[\s\S]*?-->/g,'')
  if (!/^<\/body\s*>\s*(?:<\/html\s*>\s*)?$/i.test(tail) || /<base[\s>]/i.test(before)) {
    throw Error('页面有自定义基址或非标准结束标签，请手动接入。')
  }
  return before+fragments[0]+after
}

function prepare(root) {
  if (!isAbsolute(root) || !fs.lstatSync(root).isDirectory()) throw Error('请提供真实项目目录的绝对路径。')
  const plan = detect(root)
  const {entry,asset,kind} = plan
  const source = read(root,entry)
  const script = read(root,asset)
  const raw = read(root,MANIFEST)
  const installed = raw !== null
  const status = {...plan,installed}
  if (!installed) {
    if (script !== null) throw Error(asset+' 已存在且不属于本次接入，未覆盖。')
    const eol = source.includes('\r\n') ? '\r\n' : '\n'
    const dirs = ['.a-igent',...(asset.startsWith('public/') ? ['public'] : [])].filter(name=>!stat(root,name))
    const ownership = {version:1, ...plan, eol, dirs}
    return {status,ownership,source,script,raw,edited:patch(source,kind,eol)}
  }
  const ownership = parse(raw,MANIFEST)
  const {version,eol,dirs,sha256} = ownership
  if (version !== 1 || !['\r\n','\n'].includes(eol) || !Array.isArray(dirs) ||
      !dirs.every(d=>d==='.a-igent' || (d==='public' && kind!=='html')) ||
      ownership.entry !== entry || ownership.asset !== asset || ownership.kind !== kind ||
      Object.keys(ownership).length !== 7 || JSON.stringify(ownership,null,2)+'\n' !== raw) {
    throw Error('接入清单与当前项目不匹配，未更改文件。')
  }
  if (script === null || digest(script)!==sha256) throw Error(asset+' 已被修改或移除，请先核对并恢复。')
  let edited = source
  const parts = blocks(kind,eol)
  for (const part of parts) {
    if (edited.split(part).length !== 2) throw Error(entry+' 的受管片段已改变，请先核对并恢复。')
    edited = edited.replace(part,'')
  }
  // The author may have added more scripts after our block. Preserve them.
  patch(edited,kind,eol)
  const position = source.indexOf(parts.at(-1))
  if (position < source.search(/<body[\s>]/i) || position > source.search(/<\/body\s*>/i) ||
      (kind==='next' && source.indexOf(parts[0]) > source.search(/\bexport\s+default\b/))) {
    throw Error(entry+' 的受管片段已移动，请先核对。')
  }
  return {status,ownership,source,script,raw,edited}
}

export async function inspect(root) {
  return prepare(root).status
}

// Write a complete sibling first. For a new path use a hard link to publish
// without overwriting a file created by someone else between checks.
function change(root,name,from,to,mode) {
  const path = join(root,name)
  const verify = () => {
    if (read(root,name)!==from) throw Error(name+' 在操作期间被修改，已停止。')
  }
  verify()
  if (to===from) return
  if (to===null) return fs.unlinkSync(path)
  const temp = join(dirname(path),'.a-igent-'+randomUUID()+'.tmp')
  const fd = fs.openSync(temp,'wx',mode)
  try {
    try {
      fs.writeFileSync(fd,to,'utf8')
      if (mode!=null) fs.fchmodSync(fd,mode)
    } finally { fs.closeSync(fd) }
    verify()
    if (from===null) fs.linkSync(temp,path)
    else fs.renameSync(temp,path)
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp)
  }
}

function clearEmpty(root,dirs) {
  for (const name of dirs) {
    try {
      if (stat(root,name)?.isDirectory()) fs.rmdirSync(join(root,name))
    } catch {
      // New files (including author guides) and nonempty directories stay.
    }
  }
}

async function commit(root,dirs,changes,verify) {
  const created = [], done = []
  try {
    for (const name of dirs) {
      fs.mkdirSync(join(root,name))
      created.push(name)
    }
    for (const [name,from,to] of changes) {
      const mode = from===null ? undefined : stat(root,name)?.mode & 0o777
      change(root,name,from,to,mode)
      if (from!==to) done.push([name,to,from,mode])
    }
    if (verify) await verify()
  } catch (error) {
    const conflicts = []
    for (const undo of done.reverse()) {
      try { change(root,...undo) } catch { conflicts.push(undo[0]) }
    }
    clearEmpty(root,created)
    if (conflicts.length) throw Error(error.message+' 回滚时发生冲突，请核对 '+conflicts.join('、'))
    throw error
  }
}

export async function install(root,js,verify) {
  if (typeof js!=='string' || !js.trim() || js.includes('\0') || !js.isWellFormed()) {
    throw Error('播放器脚本为空或无效。')
  }
  const {status,ownership,source,script,raw,edited} = prepare(root)
  const next = JSON.stringify({...ownership,sha256:digest(js)},null,2)+'\n'
  await commit(root,status.installed ? [] : ownership.dirs,[
    [status.asset,script,js], [MANIFEST,raw,next],
    [status.entry,source,status.installed ? source : edited]
  ],verify)
  return {...status,installed:true}
}

export async function uninstall(root) {
  const {status,ownership,source,script,raw,edited} = prepare(root)
  if (status.installed) {
    await commit(root,[],[
      [status.entry,source,edited], [status.asset,script,null], [MANIFEST,raw,null]
    ])
    clearEmpty(root,ownership.dirs)
  }
  return {...status,installed:false}
}
