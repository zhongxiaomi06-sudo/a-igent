// Test the public bytes, independent of npm's platform-specific archive metadata.
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {archive,pkg,root} from './release.mjs'

const tag='v'+pkg.version
if(process.env.GITHUB_EVENT_NAME==='release') assert.equal(process.env.GITHUB_REF_NAME,tag)
const url='https://github.com/zhongxiaomi06-sudo/a-igent/releases/download/'+tag+'/'
const dir=mkdtempSync(join(tmpdir(),'a-igent-published-'))
const sdk='a-igent-sdk.js'
try {
  const files=[archive,sdk]
  for(const file of [...files,'SHA256SUMS']) {
    execFileSync('curl',['--fail','--silent','--show-error','--location','--proto','=https',
      '--max-time','90','--retry','3','--retry-all-errors',url+file,'-o',join(dir,file)])
  }
  const expected=files.map(file=>{
    const digest=createHash('sha256').update(readFileSync(join(dir,file))).digest('hex')
    return digest+'  '+file+'\n'
  }).join('')
  assert.equal(readFileSync(join(dir,'SHA256SUMS'),'utf8'),expected,'Incorrect release checksums')
  assert.ok(readFileSync(join(root,'dist',sdk)).equals(readFileSync(join(dir,sdk))),'Published SDK differs from build')
  console.log('PASS published files',tag,'\n'+expected)
  for(const suite of ['acceptance','playwright','maoe','e2e','products']) {
    execFileSync(process.execPath,[join(root,'test',suite+'.mjs'),join(dir,archive)],{cwd:root,stdio:'inherit'})
  }
} finally {
  rmSync(dir,{recursive:true,force:true})
}
