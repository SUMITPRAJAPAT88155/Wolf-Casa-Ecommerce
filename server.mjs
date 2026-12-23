import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStorage } from './server/storage.mjs';
import { initializeAdmin, normalizeEmail, login, register, session, newSession, clearSession } from './server/auth.mjs';
import worker from './dist/server/index.js';

const root=dirname(fileURLToPath(import.meta.url));
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nextPath=s=>['/','/account','/admin'].includes(s)?s:'/';
const MAX_BODY=5*1024*1024;
const secureHeaders={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin'};
function readBody(req,limit=MAX_BODY){return new Promise((resolve,reject)=>{const chunks=[];let size=0,tooLarge=false;req.on('data',chunk=>{size+=chunk.length;if(size>limit){tooLarge=true;chunks.length=0;}else if(!tooLarge)chunks.push(chunk);});req.on('end',()=>tooLarge?reject(Object.assign(Error('Request is too large'),{status:413})):resolve(Buffer.concat(chunks)));req.on('error',reject);});}
function response(res,status,body,type='text/html; charset=utf-8',extra={}){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store',...secureHeaders,...extra});res.end(body);}
function redirect(res,loc,cookie){res.writeHead(303,{'Location':loc,'Cache-Control':'no-store',...secureHeaders,...(cookie?{'Set-Cookie':cookie}:{})});res.end();}
function authPage(kind,next,message=''){const register=kind==='register',logout=kind==='logout',title=logout?'Sign out':register?'Create an account':'Sign in';return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Wolf Casa</title><link rel="stylesheet" href="/style.css"><style>body{background:#f4f2eb}.auth{min-height:100vh;display:grid;place-items:center;padding:24px}.auth-card{width:min(480px,100%);background:#fff;padding:35px;border:1px solid #deded5}.auth-card h1{font:38px Georgia,serif;letter-spacing:-.025em;margin:24px 0 12px}.auth-card p{color:#667168;font-size:15px;line-height:1.6}.auth-card label{display:block;font-size:14px;font-weight:600;margin:15px 0}.auth-card input{display:block;width:100%;padding:13px;border:1px solid #cbd1c7;margin-top:7px}.auth-card .primary{width:100%;margin-top:12px}.auth-card a:not(.brand){text-decoration:underline;text-underline-offset:4px}.auth-card .error{padding:12px;background:#fff1eb;color:#8e3525;border:1px solid #e4c7b9}.auth-card .small{font-size:12px}</style></head><body><main class="auth"><section class="auth-card"><a href="/" class="brand">WOLF CASA<small>FURNITURE &amp; INTERIORS</small></a><h1>${title}</h1>${message?'<p class="error">'+escape(message)+'</p>':''}${logout?'<p>End your current Wolf Casa session?</p><form method="post" action="/logout"><button class="primary">Sign out</button></form>':'<p>'+ (register?'Create a customer account to save your details and track orders.':'Access your Wolf Casa profile and orders.')+'</p><form method="post" action="/'+kind+'"><input type="hidden" name="next" value="'+escape(next)+'">'+(register?'<label>Full name<input name="name" required maxlength="120" autocomplete="name"></label>':'')+'<label>Email<input name="email" type="email" required autocomplete="username" maxlength="200"></label><label>Password<input name="password" type="password" required autocomplete="'+(register?'new-password':'current-password')+'" '+(register?'minlength="12"':'')+' maxlength="128"></label>'+(register?'<p class="small">Choose a unique password of at least 12 characters.</p>':'')+'<button class="primary">'+title+'</button></form><p>'+(register?'Already registered? <a href="/login?next='+encodeURIComponent(next)+'">Sign in</a>':'New to Wolf Casa? <a href="/register?next='+encodeURIComponent(next)+'">Create a customer account</a>')+'</p>'}<p><a href="/">Back to store</a></p></section></main></body></html>`;}
export async function createStoreServer(options={}){
  const cfg={...process.env,...options.config};
  const port=options.port??Number(cfg.PORT||3000),host=options.host||cfg.HOST||'127.0.0.1';
  const storage=openStorage(resolve(root,cfg.DATA_DIR||'data'),resolve(root,'drizzle'));
  const adminEmail=normalizeEmail(cfg.ADMIN_EMAIL);
  await initializeAdmin(storage.db,adminEmail,cfg.ADMIN_PASSWORD,cfg.ADMIN_NAME);
  const env={DB:storage.binding,BUCKET:storage.bucket,WOLF_ADMIN_EMAIL:adminEmail,RAZORPAY_KEY_ID:cfg.RAZORPAY_KEY_ID||'',RAZORPAY_KEY_SECRET:cfg.RAZORPAY_KEY_SECRET||'',RAZORPAY_ALLOW_LIVE:cfg.RAZORPAY_ALLOW_LIVE||'false'};
  let origin=cfg.PUBLIC_ORIGIN?new URL(cfg.PUBLIC_ORIGIN):null;
  if(origin&&(origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password||!['http:','https:'].includes(origin.protocol)))throw Error('PUBLIC_ORIGIN must be an origin, e.g. https://shop.example.com');
  if(origin?.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(origin.hostname))throw Error('Public deployments require HTTPS in PUBLIC_ORIGIN.');
  if((!origin||origin.protocol==='http:')&&!['127.0.0.1','localhost','::1'].includes(host))throw Error('HTTP dev server must bind only to loopback.');
  const limits=new Map();
  function exceeded(key,max,ms){const now=Date.now();if(limits.size>5000)for(const [k,v] of limits)if(v.until<now)limits.delete(k);if(limits.size>10000&&!limits.has(key))return true;let v=limits.get(key);if(!v||v.until<now){v={until:now+ms,n:0};limits.set(key,v);}v.n++;return v.n>max;}
  const server=createServer({requestTimeout:30000,headersTimeout:15000},async(req,res)=>{
    try{
      if(!req.url?.startsWith('/')||req.url.startsWith('//'))return response(res,400,'Invalid URL','text/plain');
      const url=new URL(req.url,origin),secure=origin.protocol==='https:';
      const account=session(storage.db,req.headers.cookie);
      if(['login','register','logout'].includes(url.pathname.slice(1))){
        const kind=url.pathname.slice(1),next=nextPath(url.searchParams.get('next'));
        if(req.method==='GET')return response(res,200,authPage(kind,next));
        if(req.method!=='POST')return response(res,405,'Method not allowed','text/plain',{Allow:'GET, POST'});
        if(req.headers.origin!==origin.origin)return response(res,403,'Invalid request origin','text/plain');
        if(kind==='logout')return redirect(res,'/',clearSession(storage.db,req.headers.cookie,secure));
        const form=new URLSearchParams((await readBody(req,16*1024)).toString('utf8')),dest=nextPath(form.get('next')),email=normalizeEmail(form.get('email')),ip=req.socket.remoteAddress||'unknown';
        if(exceeded('ip:'+ip,40,10*60*1000)||exceeded('email:'+email,10,10*60*1000))return response(res,429,authPage(kind,dest,'Too many attempts. Try again in ten minutes.'));
        let authenticated;
        if(kind==='login'){authenticated=await login(storage.db,email,form.get('password'));if(!authenticated)return response(res,401,authPage(kind,dest,'Email or password is incorrect.'));}
        else{try{authenticated=await register(storage.db,email,form.get('name'),form.get('password'));}catch(e){return response(res,400,authPage(kind,dest,e.message));}}
        if(dest==='/admin'&&(authenticated.role!=='admin'||authenticated.email!==adminEmail))return redirect(res,'/account',newSession(storage.db,authenticated.id,secure));
        return redirect(res,dest,newSession(storage.db,authenticated.id,secure));
      }
      if(url.pathname==='/admin'&&!account)return redirect(res,'/login?next=%2Fadmin');
      if(url.pathname==='/account'&&!account)return redirect(res,'/login?next=%2Faccount');
      // The original worker expects trusted identity headers. Never trust such headers from a browser.
      const headers=new Headers();for(const [key,value] of Object.entries(req.headers)){if(key.toLowerCase().startsWith('oai-')||key.toLowerCase()==='host'||key.toLowerCase()==='content-length')continue;if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(', '):value);}
      if(account){headers.set('oai-authenticated-user-id',account.id);headers.set('oai-authenticated-user-email',account.email);headers.set('oai-authenticated-user-full-name',encodeURIComponent(account.name));headers.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8');}
      const init={method:req.method,headers};if(!['GET','HEAD'].includes(req.method)){init.body=await readBody(req);init.duplex='half';}
      const result=await worker.fetch(new Request(url.href,init),env);
      const outputHeaders={...secureHeaders};for(const [k,v] of result.headers)outputHeaders[k]=v;
      if(secure)outputHeaders['Strict-Transport-Security']='max-age=31536000';
      res.writeHead(result.status,outputHeaders);if(req.method==='HEAD')return res.end();res.end(Buffer.from(await result.arrayBuffer()));
    }catch(e){if(!res.headersSent)response(res,e.status||500,JSON.stringify({error:e.status===413?'Request is too large':'The store could not complete this request.'}),'application/json; charset=utf-8');else res.end();console.error('Store request failed:',e.message);}
  });
  await new Promise((r,j)=>{server.once('error',j);server.listen(port,host,r);});
  if(!origin)origin=new URL('http://localhost:'+server.address().port);
  return {server,storage,origin:origin.origin,close:()=>new Promise(r=>server.close(()=>{storage.db.close();r();}))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{const app=await createStoreServer();console.log('WOLF CASA server running at '+app.origin);console.log('Admin: '+app.origin+'/admin');for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>app.close().then(()=>process.exit(0)));}
  catch(e){console.error('Cannot start:',e.message);process.exit(1);}
}
