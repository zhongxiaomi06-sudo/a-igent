// Verify the *installed* package, including files that a browser scenario might not execute.
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pkg,root} from '../scripts/release.mjs'

export function checkInstalled(dir) {
  const read = name => readFileSync(join(dir,name))
  const manifest = JSON.parse(read('package.json'))
  for (const key of ['version','name','bin','exports','dependencies','type','engines']) {
    assert.deepEqual(manifest[key],pkg[key],'Stale package metadata: '+key)
  }
  const deps = readdirSync(join(dir,'node_modules')).filter(n=>!n.startsWith('.'))
  assert.deepEqual(deps,['playwright-core'])
  assert.equal(JSON.parse(read('node_modules/playwright-core/package.json')).version,
    pkg.dependencies['playwright-core'])
  const expected = ['README.md','bin/a-igent.mjs','skills/a-igent/SKILL.md',
    'python/aigent.py','src/playwright.d.mts',
    'dist/a-igent-sdk.js','dist/author.js','dist/observe.js','dist/player.js']
  for (const [folder,ext] of [['src','.mjs'],['src/sdk','.js']]) {
    for (const name of readdirSync(join(root,folder))) {
      if(name.endsWith(ext)) expected.push(folder+'/'+name)
    }
  }
  for(const name of expected) {
    assert.ok(read(name).equals(readFileSync(join(root,name))),'Stale packaged file: '+name)
  }
  function contents(path='') {
    return readdirSync(join(dir,path),{withFileTypes:true}).flatMap(entry=>{
      const name = path+entry.name
      if(name==='node_modules') return []
      return entry.isDirectory() ? contents(name+'/') : [name]
    })
  }
  assert.deepEqual(contents().sort(),[...expected,'package.json'].sort(),'Unexpected package contents')
  console.log('PASS installed '+pkg.name+'@'+pkg.version+' matches source, bundles and dependency boundary')
}
