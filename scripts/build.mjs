import fs from 'node:fs/promises';import path from 'node:path';
const web='web';const assets={};for(const file of ['index.html','app.js','style.css','commerce.js',...((await fs.readdir('web/assets')).map(n=>'assets/'+n))]){const b=await fs.readFile(path.join(web,file));const mime=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'image/webp';assets['/'+file]={mime,b64:b.toString('base64')}}
const seed=JSON.parse(await fs.readFile('worker/seed.json','utf8'));
const code='const STATIC = '+JSON.stringify(assets)+';\nconst SEED = '+JSON.stringify(seed)+';\n'+await fs.readFile('worker/index.mjs','utf8');
await fs.rm('dist',{recursive:true,force:true});await fs.mkdir('dist/server',{recursive:true});await fs.writeFile('dist/server/index.js',code);
console.log('Worker bundle',Buffer.byteLength(code),'bytes');
