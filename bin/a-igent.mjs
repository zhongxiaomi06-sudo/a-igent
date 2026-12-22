#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {realpathSync} from 'node:fs'
import {project,parse} from '../src/files.mjs'
import {init,detach,run,accept,record,build,brief,apply,status} from '../src/workflow.mjs'
import {uninstall} from '../src/install.mjs'
import {formatBrief} from '../src/copy.mjs'

const help=`a-igent · Web 验收通过后自动生成并嵌入新手引导

  a-igent init [--script 名称]  一次接入已有的 npm 验收命令和项目说明
  a-igent run -- 原命令    由接入后的 npm 脚本调用，整套通过后复验引导
  a-igent accept           兼容 0.3 的 tests/acceptance.mjs
  a-igent detach           解除自动验收配置，保留已嵌入引导
  a-igent status           查看接入情况、步数和可润色项
  a-igent build            从 .a-igent/guide.json 重建并接入
  a-igent brief [--json]   仅输出待润色的动作与控件名，默认逐行
  a-igent apply [文件|-]   从文件或标准输入应用文案并重建，部分更新用 --json
  a-igent remove           移除播放器和受管入口，保留教程源稿
  a-igent record URL       可选的人工演示入口

全部命令可用 --root 指定项目，默认当前目录。record 和 build 可传 --title 和 --intro。
用 --wait-for "#receipt" 指定最后一步的新成功标志，传空串清除。
重录使用 --replace，保留上一版。录制只支持本机开发地址。不会部署或调用模型。`

async function readPatch(path,jsonMode){
  const decode=text=>jsonMode?parse(text,'文案补丁'):text
  if(path&&path!=='-')return decode(await readFile(path,'utf8'))
  if(process.stdin.isTTY)throw Error('请指定补丁文件或通过管道传入 JSON。')
  process.stdin.setEncoding('utf8')
  let json=''
  for await(const chunk of process.stdin){
    json+=chunk
    if(json.length>256000)throw Error('文案补丁超过限制。')
  }
  return decode(json)
}

export async function main(args, driver={}) {
  const {values:flags,positionals}=parseArgs({
    args,allowPositionals:true,options:{
      help:{type:'boolean',short:'h'},root:{type:'string'},title:{type:'string'},script:{type:'string'},
      intro:{type:'string'},'wait-for':{type:'string'},replace:{type:'boolean'},version:{type:'boolean',short:'v'},json:{type:'boolean'}
    }
  })
  const [cmd,param]=positionals
  if(flags.version)return JSON.parse(await readFile(new URL('../package.json',import.meta.url))).version
  if(!cmd||cmd==='help'||flags.help)return help
  if(cmd!=='run' && positionals.length>(['record','apply'].includes(cmd)?2:1))throw Error('多余参数，使用 --help 查看用法。')
  if('script' in flags && cmd!=='init')throw Error('--script 仅供 init 接入验收命令。')
  if(flags.replace&&cmd!=='record')throw Error('--replace 仅供 record 重录。')
  if(flags.json&&!['brief','apply'].includes(cmd))throw Error('--json 仅供 brief 或 apply。')
  if(['title','intro','wait-for'].some(key=>key in flags)&&!['record','build'].includes(cmd))throw Error('标题、介绍与成功条件只适用于 record 或 build。')
  const root=await project(flags.root||process.cwd())
  let result
  switch(cmd){
    case 'init':return '项目验收已接入 · '+await init(root,{script:flags.script})
    case 'run':result=await run(root,positionals.slice(1),driver);break
    case 'detach':return detach(root)
    case 'accept':result=await accept(root,driver);break
    case 'brief':return (flags.json?JSON.stringify:formatBrief)(await brief(root))
    case 'status':return JSON.stringify(await status(root))
    case 'remove':
      await uninstall(root)
      return '已解除页面接入。保留本地教程与文案。'
    case 'apply':result=await apply(root,await readPatch(param,flags.json));break
    case 'build':result=await build(root,flags);break
    case 'record':
      if(!param)throw Error('请提供开发地址，例如 a-igent record http://localhost:5173/')
      console.error('在独立浏览器内用测试数据演示，点击「开始录制」和「结束并嵌入」，或按 Alt+Shift+R。取消不会写入。')
      result=await record(root,param,flags,driver)
      if(!result)return '本次未录制，没有写入项目。'
      break
    default:throw Error('未知命令，请运行 a-igent --help。')
  }
  const count=result.steps+' 步'+(result.reveal?'（折叠时多 1 步）':'')
  const verified=cmd==='run'?'整套验收和逐步引导复验通过 · ':cmd==='accept'?'业务验收和新访客首步通过 · ':''
  return verified+'已嵌入 '+count+' · '+result.entry+' → '+result.asset+' · gzip '+result.gzip+' B · CLI 模型调用 0 次'
}

if(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url){
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  process.once('SIGINT',cancel)
  process.once('SIGTERM',cancel)
  try {
    const output=await main(process.argv.slice(2),{signal:controller.signal})
    if(output)console.log(output)
  }
  catch (error) {console.error('a-igent · '+error.message);process.exitCode=1}
}
