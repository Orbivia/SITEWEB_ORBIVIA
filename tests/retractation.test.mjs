import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../services/formulaires/handler.mjs';
const origin='https://orbivia.fr';
async function req(fields, requestOrigin=origin){
 const data=new FormData();for(const [k,v] of Object.entries(fields))data.set(k,v);
 const original=new Request('https://worker.example/demande',{method:'POST',body:data});
 const bytes=await original.arrayBuffer();return new Request(original.url,{method:'POST',body:bytes,headers:{'origin':requestOrigin,'content-type':original.headers.get('content-type'),'content-length':String(bytes.byteLength)}});
}
const valid={kind:'retractation',name:'Client fictif',commande:'TEST-001',email:'client@example.invalid',confirmation:'oui','cf-turnstile-response':'fake'};
test('notification dédiée et reçu horodaté serveur après succès SMTP',async()=>{
 const sent=[];const handler=createHandler({verify:async()=>true,send:async(_,x)=>sent.push(x)});
 const r=await handler(await req(valid),{}), data=await r.json();assert.equal(r.status,200);assert.equal(sent.length,1);assert.equal(sent[0].subject,'Orbivia | Rétractation à traiter');assert.equal(data.receipt.ref,data.ref);assert.equal(data.receipt.contract,'TEST-001');assert.match(data.receipt.submittedAt,/Z$/);assert.ok(sent[0].body.includes(data.receipt.submittedAt));assert.equal(sent[0].attachment,undefined);assert.equal(sent[0].to,undefined);
});
test('refus confirmation absente, référence absente, origine externe et antispam',async()=>{
 let count=0; const h=createHandler({verify:async()=>true,send:async()=>count++});
 for(const patch of [{confirmation:''},{commande:''},{name:''},{name:'a'.repeat(101)},{commande:'a'.repeat(151)},{name:'faux\nclient'}]) assert.equal((await h(await req({...valid,...patch}),{})).status,400);
 assert.equal((await h(await req(valid,'https://evil.example'),{})).status,403);
 assert.equal((await h(await req({...valid,'cf-turnstile-response':''}),{})).status,403);assert.equal(count,0);
});
test('échec SMTP ne fournit jamais d’accusé ni de faux succès',async()=>{const h=createHandler({verify:async()=>true,send:async()=>{throw Error('failure')}});const r=await h(await req(valid),{});assert.equal(r.status,502);assert.equal((await r.json()).receipt,undefined);});
