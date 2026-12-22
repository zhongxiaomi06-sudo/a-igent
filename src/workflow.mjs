import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { source, copyFile, previous, read, parse, stage } from './files.mjs'
import { validate } from './sdk/player.js'
import { applyCopy, reuseCopy, makeBrief, parseReply } from './copy.mjs'
import { inspect, install } from './install.mjs'
import { capture } from './capture.mjs'
import { runAcceptance } from './acceptance.mjs'
import { runSuite } from './runner.mjs'
export { setup as init, teardown as detach } from './setup.mjs'

function checked(guide) {
  validate(guide)
  if(Object.keys(guide).some(key=>!['version','title','intro','steps','reveal'].includes(key)))
    throw Error('教程含不支持的字段，已保留原文件。')
  const {version,title,intro,steps,reveal}=guide
  return {version,title,...(intro?{intro}:{}),steps,...(reveal && {reveal})}
}
function successCondition(steps,selector) {
  if(selector===undefined)return
  const last=steps.at(-1)
  if(selector==='')delete last.waitFor
  else last.waitFor=selector
}
const serialize = value => JSON.stringify(value,null,2)+'\n'
const digest = js => ({bytes:Buffer.byteLength(js),gzip:gzipSync(js).length})
async function load(root,required=true) {
  const raw = await read(root,source)
  if (raw===null && required) throw Error('还没有教程，请先运行 a-igent accept。')
  const guide = raw===null ? null : checked(parse(raw,source))
  const stored = await read(root,copyFile)
  const cache = stored===null ? {} : parse(stored,copyFile)
  return {raw,guide,stored,cache}
}
export async function status(root) {
  const {guide,cache}=await load(root,false)
  const {kind,entry,asset,installed}=await inspect(root)
  return {kind,entry,asset,installed,steps:guide?.steps.length??0,
    eligible:guide ? (makeBrief(guide,cache)?.items.length??0) : 0}
}
export async function brief(root) {
  const {guide,cache}=await load(root)
  return makeBrief(guide,cache)
}
async function ship(root,before,guide,extra=[],verify) {
  guide=checked(guide)
  const template=await readFile(new URL('../dist/player.js',import.meta.url),'utf8')
  const payload=JSON.stringify(guide).replaceAll('<','\\u003c')
  if(template.split('__AIGENT_GUIDE__').length!==2) throw Error('播放器模板损坏。')
  const js=template.replace('__AIGENT_GUIDE__',()=>payload)
  const result=await stage(root,[...extra,[source,before,serialize(guide)]],
    ()=>install(root,js,verify && (()=>verify(js))))
  return {...result,steps:guide.steps.length,...(guide.reveal && {reveal:true}),...digest(js)}
}
export async function run(root,argv,driver={}) {
  await inspect(root)
  const state=await load(root,false)
  return runSuite(root,argv,driver,({steps,title,reveal},verify)=>
    publish(root,state,steps,title,undefined,verify,reveal))
}
export async function accept(root,driver={}) {
  await inspect(root)
  const state=await load(root,false)
  return runAcceptance(root,driver,({steps,title,reveal},verify)=>
    publish(root,state,steps,title ?? state.guide?.title ?? '新手引导',undefined,verify,reveal))
}
export async function record(root,url,options={},driver={}) {
  await inspect(root)
  const {raw,guide:old,cache}=await load(root,false)
  if (old&&!options.replace) throw Error('已有引导。重录请指定 --replace，前一版保存在 guide.previous.json。')
  const title=options.title?.trim()||old?.title||'新手引导'
  if (title.length>160 || (options.intro?.length??0)>1000) throw Error('标题限 160 字，介绍限 1000 字。')
  const steps=await capture(url,driver)
  if (!steps?.length||driver.signal?.aborted) return null
  successCondition(steps,options['wait-for'])
  return publish(root,{raw,guide:old,cache},steps,title,options.intro)
}
async function publish(root,{raw,guide:old,cache},steps,title,description,verify,reveal) {
  const intro=description?.trim() ?? (reveal ? '跟随高亮完成操作。你可以随时退出。' : steps.length>1 ?
    '从「'+steps[0].label+'」开始，跟随提示完成 '+steps.length+' 步操作。' : steps[0].text)
  const guide=reuseCopy(checked({version:1,title,intro,steps,reveal}),cache)
  const backup=[]
  if(old && raw!==serialize(guide)){
    const existing=await read(root,previous)
    if(existing!==null) checked(parse(existing,previous))
    backup.push([previous,existing,raw])
  }
  return ship(root,raw,guide,backup,verify)
}
export async function build(root,opts={}) {
  const {raw,guide,cache}=await load(root)
  if (opts.title!=null) guide.title=opts.title.trim()
  if (opts.intro!=null) guide.intro=opts.intro.trim()
  successCondition(guide.steps,opts['wait-for'])
  return ship(root,raw,reuseCopy(guide,cache))
}
export async function apply(root,patch) {
  const {raw,guide,cache,stored}=await load(root)
  const data=applyCopy(guide,cache,typeof patch==='string' ? parseReply(makeBrief(guide,cache),patch) : patch)
  return ship(root,raw,data.guide,[[copyFile,stored,serialize(data.cache)]])
}
