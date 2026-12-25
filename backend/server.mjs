import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { openDatabase } from './database.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
export async function startServer({dataDir=join(root,'data'),port=0,dev=false}={}){
  await mkdir(dataDir,{recursive:true});const store=openDatabase(join(dataDir,'quincena.sqlite'));const token=randomBytes(24).toString('hex');let vite;
  if(dev){const {createServer}=await import('vite');vite=await createServer({root,server:{middlewareMode:true},appType:'spa'});}
  const server=createServer(async(req,res)=>{try{
    const url=new URL(req.url,'http://localhost');const origin=req.headers.origin;const allowed=`http://127.0.0.1:${server.address().port}`;
    if(req.headers.host!==`127.0.0.1:${server.address().port}`){res.writeHead(403);return res.end();}
    if(origin&&origin!==allowed){res.writeHead(403);return res.end();}
    const json=(x,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(x));};
    if(url.pathname==='/api/session'&&req.method==='GET')return json({token});
    if(url.pathname.startsWith('/api/')){
      if(req.headers['x-quincena-token']!==token)return json({error:'Sesión local inválida.'},403);
      if(url.pathname==='/api/state'&&req.method==='GET')return json(store.snapshot());
      if(url.pathname==='/api/backup'&&req.method==='POST'){const dir=join(dataDir,'backups');await mkdir(dir,{recursive:true});const path=join(dir,`quincena-${new Date().toISOString().replace(/[:.]/g,'-')}.sqlite`);store.db.prepare('VACUUM INTO ?').run(path);return json({path});}
      if(url.pathname==='/api/mutate'&&req.method==='POST'){let body='';for await(const chunk of req){body+=chunk;if(body.length>100000)return json({error:'Petición demasiado grande.'},413);}const {action,payload}=JSON.parse(body);return json(store.mutate(action,payload));}
      return json({error:'Ruta no encontrada.'},404);
    }
    if(dev)return vite.middlewares(req,res);
    const base=resolve(root,'dist'), path=resolve(base,'.'+decodeURIComponent(url.pathname));if(path!==base&&!path.startsWith(base+'/')&&!path.startsWith(base+'\\')){res.writeHead(403);return res.end();}
    const target=extname(path)?path:join(base,'index.html');const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
    const bytes=await readFile(target);res.writeHead(200,{'Content-Type':types[extname(target)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; script-src 'self'"});res.end(bytes);
  }catch(e){if(!res.headersSent)res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}});
  await new Promise((r,j)=>{server.once('error',j);server.listen(port,'127.0.0.1',r);});return {url:`http://127.0.0.1:${server.address().port}`,close:async()=>{await vite?.close();await new Promise(r=>server.close(r));store.close();}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const app=await startServer({port:4317,dev:process.argv.includes('--dev'),dataDir:process.env.QUINCENA_DATA_DIR||join(root,'data')});console.log(`Quincena: ${app.url}`);}
