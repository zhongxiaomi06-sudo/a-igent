import {createServer} from 'node:http'
import {once} from 'node:events'
import {resolve, sep} from 'node:path'
import {pathToFileURL} from 'node:url'

// Same prefix, static-file handler, CSP and MIME checks as MAOE. No provider,
// account, plugins, local chat, POST handlers or external service is needed.
export async function serveMaoe(root, port = 0) {
  const base = pathToFileURL(resolve(root)+sep)
  const {assets,createHandler} = await import(new URL('http.mjs',base))
  assets.set('/a-igent.js','text/javascript')
  const prefix = '/maoe'
  let handler
  const server = createServer((req,res) => {
    if (req.method !== 'GET' || !req.url.startsWith(prefix+'/')) return res.writeHead(404).end()
    handler(req,res).catch(() => res.destroy())
  })
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  const url = new URL('http://127.0.0.1:'+server.address().port+prefix+'/')
  handler = createHandler({host:'node',local:false},url,base,null,null,{},prefix)
  return {server,url:url.href}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {url} = await serveMaoe(process.argv[2],Number(process.argv[3] || 0))
  console.log(url)
}
