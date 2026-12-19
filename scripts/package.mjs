import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {archive,output,pkg,root} from './release.mjs'

const read = path => readFileSync(join(root,path),'utf8')
const lock = JSON.parse(read('package-lock.json'))
assert.equal(lock.version,pkg.version,'lockfile version differs from package.json')
assert.equal(lock.packages[''].version,pkg.version,'root package in lockfile is stale')
const link = '/releases/download/v'+pkg.version+'/'+archive
assert.ok(read('README.md').includes(link),'Update the README release URL to '+link)

// Build the currently checked out source every time. Never reuse an existing archive.
mkdirSync(output,{recursive:true})
const npm = (...args) => execFileSync(process.execPath,[process.env.npm_execpath,...args],{
  cwd:root,stdio:'inherit'
})
npm('run','build')
npm('pack','--ignore-scripts','--silent','--pack-destination',output)
const sdk = 'a-igent-sdk.js'
copyFileSync(join(root,'dist',sdk),join(output,sdk))
const checksums = [archive,sdk].map(file => {
  const digest = createHash('sha256').update(readFileSync(join(output,file))).digest('hex')
  return digest+'  '+file+'\n'
}).join('')
writeFileSync(join(output,'SHA256SUMS'),checksums)
process.stdout.write(checksums)
