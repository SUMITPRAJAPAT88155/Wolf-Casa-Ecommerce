import assert from 'node:assert/strict';import fs from 'node:fs';import {DatabaseSync} from 'node:sqlite';import worker from '../dist/server/index.js';
const db=new DatabaseSync(':memory:');db.exec(fs.readFileSync('drizzle/0000_commerce.sql','utf8').replaceAll('--> statement-breakpoint',''));
class Statement{constructor(sql){this.sql=sql;this.params=[]}bind(...p){this.params=p;return this}first(){return db.prepare(this.sql).get(...this.params)||null}all(){return {results:db.prepare(this.sql).all(...this.params)}}run(){return {meta:{changes:Number(db.prepare(this.sql).run(...this.params).changes)}}}}
const env={WOLF_ADMIN_EMAIL:'owner@example.test',DB:{prepare:s=>new Statement(s),batch:async arr=>{db.exec('BEGIN');try{const out=arr.map(x=>x.run());db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}}};
async function request(path,body,who='owner',expect=200){const h={'Origin':'https://wolf.example','Content-Type':'application/json'};if(who){h['oai-authenticated-user-id']=who;h['oai-authenticated-user-email']=who+'@example.test'}const res=await worker.fetch(new Request('https://wolf.example/api/'+path,{headers:h,method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body)}),env);let data=await res.json();assert.equal(res.status,expect,JSON.stringify(data));return data}
let c=await request('catalogue',undefined,null);assert.equal(c.products.length,12);assert(c.products.every(x=>x.sample));
await request('admin/data',undefined,'buyer',403);await request('admin/data',undefined,null,401);
let a=await request('session',undefined,'owner');assert.equal(a.admin,true);await request('session',undefined,'buyer');
const details={name:'Test Buyer',phone:'9999999999',address:'Test Lane',city:'Indore',state:'Madhya Pradesh',pin:'452016',gstin:''};
await request('profile',details,'buyer');
let q={pin:'452016',lines:[{id:'WC-S01',qty:2,variant:'3 Seater',finish:'As pictured'}],coupon:'',details,method:'Quotation'};
let t=await request('quote',q,'buyer');assert(t.sample);assert.equal(t.total,13199800);
let testOrder=(await request('orders',q,'buyer')).order;assert(testOrder.sample);assert.equal((await request('orders',undefined,'other')).orders.length,0);
await request('payment/start',{id:testOrder.id},'buyer',503);
await request('admin/order',{id:testOrder.id,status:'Confirmed',courier:'',tracking:''});
await request('admin/coupon',{code:'TEST10',percent:10,active:true,expires:''});
await request('admin/delivery',{pin:'452016',city:'Indore',state:'Madhya Pradesh',fee:500,days:5,cod:true,active:true});
const p=c.products[0];await request('admin/product',{...p,id:'LIVE-TEST',name:'Test verified product',price:10000,warehouse:2,showroom:1,gst_rate:18,hsn:'9403',sample:false,custom:false,active:true});
await request('admin/settings',{legal_name:'Example test only',gstin:'23ABCDE1234F1Z5',seller_address:'Test address',seller_state:'Madhya Pradesh',seller_state_code:'23',sales_enabled:true,shipping_gst_rate:0});
q={...q,lines:[{id:'LIVE-TEST',qty:2,variant:'3 Seater',finish:'As pictured'}],coupon:'TEST10',method:'COD request'};
t=await request('quote',q,'buyer');assert.equal(t.sample,false);assert.equal(t.subtotal,2000000);assert.equal(t.discount,200000);assert.equal(t.tax,324000);assert.equal(t.shipping,50000);assert.equal(t.total,2174000);
let o=(await request('orders',q,'buyer')).order;assert(!o.sample);assert.equal(o.total,t.total);await request('admin/order',{id:o.id,status:'Confirmed',courier:'',tracking:''});
a=await request('admin/data');assert.equal(a.products.find(x=>x.id==='LIVE-TEST').warehouse,0);await request('quote',q,'buyer',409);
await request('admin/order',{id:o.id,status:'Cancelled',courier:'',tracking:''});a=await request('admin/data');assert.equal(a.products.find(x=>x.id==='LIVE-TEST').warehouse,2);
o=(await request('orders',q,'buyer')).order;await request('admin/order',{id:o.id,status:'Confirmed',courier:'',tracking:''});await request('admin/order',{id:o.id,status:'Processing',courier:'',tracking:''});await request('admin/order',{id:o.id,status:'Packed',courier:'',tracking:''});await request('admin/order',{id:o.id,status:'Shipped',courier:'',tracking:''},'owner',400);await request('admin/order',{id:o.id,status:'Shipped',courier:'Test Carrier',tracking:'TEST001'});o=(await request('admin/order',{id:o.id,status:'Delivered',courier:'Test Carrier',tracking:'TEST001',mark_cod_paid:true})).order;assert.equal(o.payment,'COD collected');
const forbidden=await worker.fetch(new Request('https://wolf.example/api/admin/settings',{method:'POST',body:'{}',headers:{Origin:'https://bad.example'}}),env);assert.equal(forbidden.status,403);
const html=await worker.fetch(new Request('https://wolf.example/'),env);assert((await html.text()).includes('commerce.js'));
console.log('PASS: seed, permissions, profile, test order, coupons, shipping, GST estimate, verified stock reserve/restore, lifecycle, COD, payment gate, CSRF, static assets');
