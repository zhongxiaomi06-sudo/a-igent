import { chmod, lstat, mkdir, readFile, rename, unlink, writeFile, realpath } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export const source = '.a-igent/guide.json'
export const copyFile = '.a-igent/copy.json'
export const skillFile = '.agents/skills/a-igent/SKILL.md'
export const previous = '.a-igent/guide.previous.json'

export async function project(path) {
  const root = await realpath(path)
  if (!(await lstat(root)).isDirectory()) throw Error('目标必须是项目目录。')
  return root
}
export async function file(root, name, create=false) {
  // All names come from the fixed paths above, never from a page, patch or selector.
  let path = root
  for (const part of name.split('/')) {
    path = join(path, part)
    const meta = await lstat(path).catch(e => { if (e.code !== 'ENOENT') throw e })
    const final = path === join(root,name)
    if (meta && (meta.isSymbolicLink() || (final ? !meta.isFile() : !meta.isDirectory())))
      throw Error('路径类型异常或含符号链接，已停止：' + name)
    if (!meta && !final && create) await mkdir(path)
    if (final && meta && meta.size > 4_194_304) throw Error(name + ' 超过 4 MB。')
  }
  return path
}
export async function read(root,name) {
  const path = await file(root,name)
  return readFile(path,'utf8').catch(e => { if(e.code==='ENOENT')return null; throw e })
}
export function parse(text, name) {
  try { return JSON.parse(text) } catch { throw Error(name+' 不是有效的 JSON。') }
}

export async function writeFresh(root,name,text) {
  await writeFile(await file(root,name,true),text,{flag:'wx',mode:0o600})
}
async function replace(root,name,text,mode) {
  const path = await file(root,name,true)
  if (text===null) return unlink(path)
  const tmp=join(dirname(path),'.aigent-'+randomUUID()+'.tmp')
  await writeFile(tmp,text,{flag:'wx',mode:0o600})
  try {
    if (mode != null) await chmod(tmp,mode)
    await rename(tmp,path)
  }
  catch (err) { await unlink(tmp).catch(()=>{}); throw err }
}

// A late edit must not be silently overwritten. Roll back only content we wrote.
export async function stage(root, changes, action) {
  const done = []
  try {
    for (const [name,before,after] of changes) {
      if (await read(root,name)!==before) throw Error(name+' 已被其他进程修改，请重试。')
      if (before===after) continue
      const mode = before === null ? null : (await lstat(await file(root,name))).mode & 0o777
      if (before===null) await writeFresh(root,name,after)
      else await replace(root,name,after,mode)
      done.push([name,before,after,mode])
    }
    return await action()
  } catch (err) {
    for (const [name,before,after,mode] of done.reverse()) {
      if (await read(root,name)===after) await replace(root,name,before,mode)
    }
    throw err
  }
}
