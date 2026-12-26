import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHandler} from '../services/formulaires/handler.mjs';
import {mime} from '../services/formulaires/smtp.mjs';
const origin='https://orbivia.fr',enabled={ORBIVIA_WITHDRAWAL_ENABLED:'true'};
async function req(fields, requestOrigin=origin, duplicate=null){
 const data=new FormData();for(const [k,v] of Object.entries(fields))data.set(k,v);
 if(duplicate)data.append(duplicate,'duplicate');
 const original=new Request('https://worker.example/demande',{method:'POST',body:data});
 const bytes=await original.arrayBuffer();return new Request(original.url,{method:'POST',body:bytes,headers:{'origin':requestOrigin,'content-type':original.headers.get('content-type'),'content-length':String(bytes.byteLength)}});
}
const valid={kind:'retractation',name:'Client fictif',commande:'TEST-001',email:'client@example.invalid',confirmation:'oui','cf-turnstile-response':'fake'};
test('Rétractation : verrou serveur par défaut et conservation du parcours contact',async()=>{
 const sent=[],h=createHandler({verify:async()=>true,send:async(_,x)=>sent.push(x)});
 assert.equal((await h(await req(valid),{})).status,503);
 assert.equal(sent.length,0);
 const contact={kind:'contact',email:'contact-test@example.invalid',message:'TEST - aucun envoi','cf-turnstile-response':'fake'};
 assert.equal((await h(await req(contact),{})).status,200);
 assert.equal(sent[0].kind,'contact');
});
test('Rétractation : accusé horodaté cohérent et modèle de réponse manuelle sur support durable',async()=>{
 const sent=[],h=createHandler({verify:async()=>true,send:async(_,x)=>sent.push(x)});
 const r=await h(await req(valid),enabled),data=await r.json();assert.equal(r.status,200);assert.equal(sent.length,1);
 const item=sent[0],receipt=data.receipt;
 assert.equal(item.kind,'retractation');assert.equal(item.subject,'Orbivia | Rétractation à traiter');assert.equal(receipt.ref,data.ref);assert.equal(receipt.contract,'TEST-001');assert.match(receipt.submittedAt,/Z$/);assert.equal(item.attachment,undefined);assert.equal(item.intake,undefined);assert.equal(item.to,undefined);
 for(const v of [receipt.ref,receipt.submittedAt,receipt.name,receipt.contract,receipt.email,receipt.declaration])assert.ok(item.body.includes(v));
 assert.match(item.body,/confirme la réception.*sans préjuger/);
 const parts=[];for await(const part of mime({from:'sender@example.invalid',...item}))parts.push(part);
 const encoded=parts.map(x=>typeof x==='string'?x:new TextDecoder().decode(x)).join('');
 assert.match(encoded,/Reply-To: client@example\.invalid/);
 assert.doesNotMatch(encoded,/^To: client@example\.invalid/m);
 assert.doesNotMatch(encoded,/^To: print@orbivia\.fr/m);
 const body=encoded.slice(encoded.indexOf('\r\n\r\n')+4);assert.equal(Buffer.from(body.replace(/\s/g,''),'base64').toString('utf8'),item.body);
 // Simulation hors réseau de l'opérateur qui répond par un support e-mail durable.
 const start=item.body.indexOf('Objet : Accusé'),ackText=item.body.slice(start);
 const durable='To: '+receipt.email+'\r\nDate: '+new Date(receipt.submittedAt).toUTCString()+'\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n'+ackText;
 for(const v of [receipt.ref,receipt.submittedAt,receipt.declaration,receipt.email])assert.ok(durable.includes(v));
});
test('Rétractation : refus, aucun SMTP, aucune signature ou pièce jointe',async()=>{
 let count=0;const h=createHandler({verify:async()=>true,send:async()=>count++});
 for(const patch of [{confirmation:''},{commande:''},{name:''},{name:'a'.repeat(101)},{commande:'a'.repeat(151)},{name:'faux\nclient'},{name:'faux\u0000client'},{kind:'retractation-other'},{email:'invalid'},{message:'unexpected'},{attachment:new Blob(['fake'])}]){
  assert.equal((await h(await req({...valid,...patch}),enabled)).status,400);
 }
 assert.equal((await h(await req(valid,origin,'email'),enabled)).status,400);
 assert.equal((await h(await req(valid,'https://evil.example'),enabled)).status,403);
 assert.equal((await h(await req({...valid,'cf-turnstile-response':''}),enabled)).status,403);
 const rejected=createHandler({verify:async()=>false,send:async()=>count++});
 assert.equal((await rejected(await req(valid),enabled)).status,403);assert.equal(count,0);
});
test('Rétractation : échec ou livraison SMTP incertaine sans faux reçu',async()=>{
 for(const error of ['failure','incertain']){
  const h=createHandler({verify:async()=>true,send:async()=>{throw Error(error)}}),r=await h(await req(valid),enabled),d=await r.json();
  assert.equal(r.status,502);assert.equal(d.receipt,undefined);assert.equal(d.error,error==='incertain'?'incertain':'relais');
 }
});
function frontend(enabledFlag,sendRequest){
 const events={},elements=new Map();const get=id=>{if(!elements.has(id))elements.set(id,{hidden: ['#review','#received'].includes(id),disabled:false,textContent:'',focus(){},addEventListener(e,fn){events[id+':'+e]=fn;}});return elements.get(id);};
 const form=get('#withdrawal-form');form.elements={name:{value:valid.name},commande:{value:valid.commande},email:{value:valid.email},confirmation:{value:''}};form.reportValidity=()=>true;
 const source=readFileSync(new URL('../js/retractation.mjs',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
 const ctx={document:{querySelector:get,createElement(){return {click(){}}}},deliveryEnabled:()=>true,WITHDRAWAL_ENABLED:enabledFlag,sendRequest,failure:e=>e.message,URL,Blob,setTimeout};
 vm.runInNewContext(source,ctx);return{events,get,form};
}
test('Rétractation : navigateur à deux étapes, refus en mode désactivé, aucune répétition d’un envoi incertain',async()=>{
 let count=0,resolve;
 const h=frontend(false,async()=>count++);
 assert.equal(h.form.hidden,true);
 h.events['#withdrawal-form:submit']({preventDefault(){}});await h.events['#confirm:click']();assert.equal(count,0);
 const f=frontend(true,()=>{count++;return new Promise(r=>resolve=r);});
 f.events['#withdrawal-form:submit']({preventDefault(){}});assert.equal(f.get('#review').hidden,false);assert.equal(f.form.elements.name.readOnly,true);
 const p=f.events['#confirm:click']();await f.events['#confirm:click']();assert.equal(count,1);
 resolve({ref:'fake',receipt:{ref:'fake'}});await p;
 assert.equal(f.get('#received').hidden,true);assert.equal(f.get('#confirm').disabled,true);
 await f.events['#confirm:click']();assert.equal(count,1);
});
test('Rétractation : navigateur affiche le reçu uniquement après réponse concordante',async()=>{
 const ref='fixture-id',submittedAt='2026-12-26T12:00:00.000Z',declaration='Je vous notifie par la présente ma rétractation du contrat indiqué ci-dessous.';
 const f=frontend(true,async()=>({ref,receipt:{ref,submittedAt,name:valid.name,contract:valid.commande,email:valid.email,declaration}}));
 f.events['#withdrawal-form:submit']({preventDefault(){}});await f.events['#confirm:click']();
 assert.equal(f.get('#received').hidden,false);for(const v of [ref,submittedAt,declaration,valid.email])assert.ok(f.get('#receipt').textContent.includes(v));
 assert.match(f.get('#feedback').textContent,/séparément/);
 assert.equal(f.get('#confirm').disabled,true);
});
