import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = new URL('../dist/', import.meta.url)
await mkdir(out, { recursive: true })
const bundles = await Promise.all(['author', 'observe', 'player', 'a-igent-sdk'].map(async name => {
  const standalone = name === 'a-igent-sdk'
  const { outputFiles, metafile } = await build({
    absWorkingDir: root,
    entryPoints: [standalone ? 'src/sdk/player.js' : 'src/browser/' + name + '.js'],
    target: 'es2021', bundle: true, format: standalone ? 'esm' : 'iife', platform: 'browser',
    minify: true, charset: 'utf8', legalComments: 'none', write: false, metafile: true
  })
  const js = outputFiles[0].text
  if (standalone || name === 'player') {
    if (Object.keys(metafile.inputs).some(p => /recorder|author|playwright|tokenizer|legacy/.test(p))) {
      throw Error('生产包含开发模块')
    }
    if (js.split('__AIGENT_GUIDE__').length !== (standalone ? 1 : 2)) throw Error('教程数据入口异常')
  }
  return { name, js }
}))
for (const { name, js } of bundles) {
  await writeFile(new URL(name + '.js', out), js)
  console.log(name, Buffer.byteLength(js), 'bytes, gzip', gzipSync(js).length)
}
