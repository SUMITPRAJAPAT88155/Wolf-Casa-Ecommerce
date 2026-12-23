import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';

class Statement {
  constructor(db, sql, params=[]) { this.db=db; this.sql=sql; this.params=params; }
  bind(...params) { return new Statement(this.db,this.sql,params); }
  first(column) { const row=this.db.prepare(this.sql).get(...this.params);return row?(column?row[column]:row):null; }
  all() { return {results:this.db.prepare(this.sql).all(...this.params)}; }
  run() { const result=this.db.prepare(this.sql).run(...this.params);return {success:true,meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid)}}; }
}
export function openStorage(dataDir, migrationsDir) {
  const root=resolve(dataDir), uploads=join(root,'uploads');
  mkdirSync(root,{recursive:true,mode:0o700});mkdirSync(uploads,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(root,'wolf-casa.sqlite'),{timeout:5000});
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP);');
  for (const name of readdirSync(migrationsDir).filter(n=>n.endsWith('.sql')).sort()) {
    if(db.prepare('SELECT name FROM schema_migrations WHERE name=?').get(name))continue;
    db.exec('BEGIN IMMEDIATE');
    try {db.exec(readFileSync(join(migrationsDir,name),'utf8').replaceAll('--> statement-breakpoint',''));db.prepare('INSERT INTO schema_migrations(name) VALUES(?)').run(name);db.exec('COMMIT');}
    catch (e) {db.exec('ROLLBACK');throw e;}
  }
  db.exec(`CREATE TABLE IF NOT EXISTS local_accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
    salt TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','customer')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ); CREATE TABLE IF NOT EXISTS local_sessions (
    token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES local_accounts(id) ON DELETE CASCADE, expires INTEGER NOT NULL
  ); CREATE INDEX IF NOT EXISTS local_sessions_expiry ON local_sessions(expires);`);
  const binding={prepare:sql=>new Statement(db,sql),batch:async statements=>{db.exec('BEGIN IMMEDIATE');try{const result=statements.map(s=>s.run());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}};
  const validateKey=key=>{if(!/^[a-zA-Z0-9-]{1,90}$/.test(key))throw Error('Invalid media key');return key;};
  const bucket={
    async put(key,contents,opts={}){key=validateKey(key);const type=opts.httpMetadata?.contentType; if(!['image/jpeg','image/png','image/webp'].includes(type))throw Error('Invalid image type');const temp=join(uploads,key+'-'+randomUUID()+'.tmp');writeFileSync(temp,Buffer.from(contents),{mode:0o600});renameSync(temp,join(uploads,key+'.bin'));writeFileSync(join(uploads,key+'.json'),JSON.stringify({contentType:type}),{mode:0o600});},
    async get(key){key=validateKey(key);const media=join(uploads,key+'.bin'),meta=join(uploads,key+'.json');if(!existsSync(media)||!existsSync(meta))return null;return {body:readFileSync(media),httpMetadata:JSON.parse(readFileSync(meta,'utf8'))};}
  };
  return {db,binding,bucket,root};
}
