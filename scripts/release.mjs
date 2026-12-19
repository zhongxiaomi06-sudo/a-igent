import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

export const root = fileURLToPath(new URL('../',import.meta.url))
export const pkg = JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
export const archive = pkg.name+'-'+pkg.version+'.tgz'
export const output = join(root,'releases')
export const tarball = arg => arg ? resolve(arg) : join(output,archive)
