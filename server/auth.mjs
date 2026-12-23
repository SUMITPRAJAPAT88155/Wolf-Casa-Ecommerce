import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt=promisify(scryptCallback);
const SESSION_SECONDS=24*60*60;
export const normalizeEmail=email=>String(email||'').trim().toLowerCase();
const validEmail=email=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=200;
function validatePassword(password){if(typeof password!=='string'||password.length<12||Buffer.byteLength(password)>128||password.includes('CHANGE_THIS'))throw Error('Use a unique password of 12–128 characters (maximum 128 bytes).');}
async function derive(password,salt){return Buffer.from(await scrypt(password,Buffer.from(salt,'hex'),64,{N:32768,r:8,p:1,maxmem:64*1024*1024}));}
async function hashPassword(password){validatePassword(password);const salt=randomBytes(16).toString('hex');return {salt,hash:(await derive(password,salt)).toString('hex')};}
const tokenHash=t=>createHash('sha256').update(t).digest('hex');
export async function initializeAdmin(db,email,password,name='Wolf Casa Administrator',reset=false){
  email=normalizeEmail(email);if(!validEmail(email)||email.endsWith('@yourcompany.example'))throw Error('Set your real ADMIN_EMAIL in .env.');
  const row=db.prepare('SELECT id,role FROM local_accounts WHERE email=?').get(email);
  if(row){if(row.role!=='admin')throw Error('Configured admin email belongs to a customer account. Choose a different email.');if(reset){const h=await hashPassword(password);db.prepare('UPDATE local_accounts SET salt=?,password_hash=? WHERE id=?').run(h.salt,h.hash,row.id);db.prepare('DELETE FROM local_sessions WHERE account_id=?').run(row.id);}return row.id;}
  if(reset)throw Error('Admin account not found. Start the store once first.');
  const h=await hashPassword(password),id=randomUUID();db.prepare('INSERT INTO local_accounts(id,email,name,salt,password_hash,role) VALUES(?,?,?,?,?,?)').run(id,email,String(name).trim().slice(0,120)||'Wolf Casa Administrator',h.salt,h.hash,'admin');return id;
}
export async function register(db,email,name,password){
  email=normalizeEmail(email);name=String(name||'').trim().slice(0,120);if(!validEmail(email)||!name)throw Error('Enter a valid name and email.');
  const h=await hashPassword(password);const id=randomUUID();
  try{db.prepare('INSERT INTO local_accounts(id,email,name,salt,password_hash,role) VALUES(?,?,?,?,?,?)').run(id,email,name,h.salt,h.hash,'customer');}
  catch{throw Error('Registration unsuccessful. If you already have an account, sign in.');}
  return {id,email,name,role:'customer'};
}
const dummySalt=randomBytes(16).toString('hex');
export async function login(db,email,password){
  email=normalizeEmail(email);if(typeof password!=='string'||Buffer.byteLength(password)>128)return null;
  const row=db.prepare('SELECT * FROM local_accounts WHERE email=?').get(email);
  const computed=await derive(password,row?.salt||dummySalt);
  const expected=row?Buffer.from(row.password_hash,'hex'):Buffer.alloc(64);
  if(!timingSafeEqual(computed,expected)||!row)return null;
  return {id:row.id,email:row.email,name:row.name,role:row.role};
}
function cookieValue(header){for(const part of String(header||'').split(';')){const [k,v]=part.trim().split('=');if(k==='wc_session'&&/^[a-f0-9]{64}$/.test(v||''))return v;}return null;}
export function session(db,header){const t=cookieValue(header);if(!t)return null;return db.prepare('SELECT a.id,a.email,a.name,a.role FROM local_sessions s JOIN local_accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires>?').get(tokenHash(t),Date.now())||null;}
export function newSession(db,accountId,secure){const token=randomBytes(32).toString('hex');db.prepare('DELETE FROM local_sessions WHERE expires<=?').run(Date.now());db.prepare('INSERT INTO local_sessions(token_hash,account_id,expires) VALUES(?,?,?)').run(tokenHash(token),accountId,Date.now()+SESSION_SECONDS*1000);return 'wc_session='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+SESSION_SECONDS+(secure?'; Secure':'');}
export function clearSession(db,header,secure){const t=cookieValue(header);if(t)db.prepare('DELETE FROM local_sessions WHERE token_hash=?').run(tokenHash(t));return 'wc_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+(secure?'; Secure':'');}
