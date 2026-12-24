import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../services/formulaires/handler.mjs';
import {mime,sendSMTP} from '../services/formulaires/smtp.mjs';
const URL='https://mock.invalid/demande', ORIGIN='https://orbivia.fr';
const makeRequest=(kind,values={},origin=ORIGIN)=>{
 const f=new FormData();
 for(const [k,v] of Object.entries({kind,email:'boite-test@example.com',message:'Exemple synthétique sans donnée réelle.','cf-turnstile-response':'unit',...values}))f.set(k,v);
 const tmp=new Request(URL,{method:'POST',headers:{origin},body:f});
 return tmp.arrayBuffer().then(body=>new Request(URL,{method:'POST',headers:{origin,'content-type':tmp.headers.get('content-type'),'content-length':String(body.byteLength)},body}));
};
test('les trois entrées produisent trois objets distincts ; STL transmis intact',async()=>{
 const messages=[];
 const h=createHandler({verify:async(_,token,host)=>token==='unit'&&host==='orbivia.fr',send:async(_,m)=>messages.push(m)});
 const stl=new File(['solid test\nendsolid test\n'],'essai.stl');
 for(const k of ['contact','projet','fdm']){
  const r=await h(await makeRequest(k,k==='fdm'?{attachment:stl}:k==='projet'?{message:'',recapitulatif:'Estimation transférée'}:{}),{});
  assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
 }
 assert.equal(new Set(messages.map(x=>x.subject)).size,3);
 assert.match(messages[1].body,/Estimation transférée/);
 let raw='';for await(const s of mime({...messages[2],from:'formulaires@orbivia.fr'}))raw+=s;
 assert.match(raw,/Reply-To: boite-test@example.com/);
 assert.match(raw,/filename="essai.stl"/);
 assert.ok(raw.includes(Buffer.from(await stl.arrayBuffer()).toString('base64')));
});
test('anti-spam, fichier non autorisé, origine et réception SMTP sont bloquants',async()=>{
 let sent=0;
 const h=createHandler({verify:async(_,token)=>token==='unit',send:async()=>{sent++;throw Error('relais indisponible');}});
 for(const [data,origin,status] of [
  [{_honey:'spam'},ORIGIN,400],
  [{'cf-turnstile-response':'invalide'},ORIGIN,403],
  [{},'https://unknown.invalid',403],
  [{email:'test@example.com\r\nBcc: other@example.com'},ORIGIN,400],
  [{attachment:new File(['test'],'test.exe')},ORIGIN,400],
  [{attachment:new File([new Uint8Array(5_000_001)],'grand.stl')},ORIGIN,413],
  [{},ORIGIN,502],
 ]){
  const r=await h(await makeRequest('fdm',data,origin),{});
  assert.equal(r.status,status);assert.equal((await r.json()).ok,false);
 }
 assert.equal(sent,1);
});
test('SMTP : la demande n’est acceptée qu’après le 250 final',async()=>{
 const commands=[]; const enc=new TextEncoder(),dec=new TextDecoder();
 const scripted=['220 service ready','250-server.example\r\n250 AUTH LOGIN','334 username','334 password','235 authenticated','250 accepted','250 accepted','354 send data','250 message queued'];
 const fakeConnect=(address,opts)=>{
  assert.deepEqual(address,{hostname:'smtp.ionos.fr',port:465});assert.equal(opts.secureTransport,'on');
  let stream;
  return {readable:new ReadableStream({start(c){stream=c;c.enqueue(enc.encode(scripted.shift()+'\r\n'));}}),
   writable:new WritableStream({write(bytes){const payload=dec.decode(bytes);commands.push(payload);if(scripted.length)stream.enqueue(enc.encode(scripted.shift()+'\r\n'));}}),close:async()=>{}};
 };
 await sendSMTP(fakeConnect,{SMTP_USER:'formulaires@orbivia.fr',SMTP_PASSWORD:'secret-de-test'},{reply:'test@example.com',subject:'Orbivia | test',body:'aucun envoi réseau',ref:'synthetic'});
 assert.equal(commands[1],'AUTH LOGIN\r\n');
 assert.equal(commands[5],'RCPT TO:<pierre.charlier@orbivia.fr>\r\n');
 assert.match(commands.at(-1),/\.\r\n$/);
});

test('le relais reçoit le champ du devis de contact.html avec ou sans précision', async () => {
 const {readFile}=await import('node:fs/promises');
 const page=await readFile(new globalThis.URL('../contact.html',import.meta.url),'utf8');
 const field=page.match(/<textarea[^>]*id="quote-report"[^>]*name="([^"]+)"/)?.[1];
 assert.ok(field);
 const messages=[];
 const handler=createHandler({verify:async()=>true,send:async(_,m)=>messages.push(m)});
 const report='Projet autonome\n'+'Détail technique '.repeat(350).trim();
 for(const message of ['', 'Livraison en janvier']){
  const response=await handler(await makeRequest('projet',{message,[field]:report}),{});
  assert.equal(response.status,200);
  assert.ok(messages.at(-1).body.replace(/\r\n/g,'\n').includes(report));
  if(message)assert.ok(messages.at(-1).body.includes(message));
 }
});

test('confirmation client uniquement après transmission acceptée ; erreur SMTP ambiguë', async()=>{
  const tasks=[], acknowledgements=[], messages=[];
  const h=createHandler({verify:async()=>true,send:async(_,m)=>{messages.push(m);if(m.body.includes('REFUS'))throw Error('smtp final timeout');},acknowledge:async(_,m)=>acknowledgements.push(m)});
  const ctx={waitUntil:p=>tasks.push(p)};
  let r=await h(await makeRequest('projet',{message:'REFUS'}),{},ctx);
  assert.equal(r.status,502);assert.equal((await r.json()).error,'incertain');assert.equal(tasks.length,0);
  r=await h(await makeRequest('fdm',{attachment:new File(['test synthétique'],'test.stl')}),{},ctx);
  const ok=await r.json(); assert.equal(ok.ok,true);
  await Promise.all(tasks);assert.equal(acknowledgements.length,1);assert.equal(acknowledgements[0].ref,ok.ref);
  assert.deepEqual(Object.keys(acknowledgements[0]).sort(),['ip','kind','ref','reply']);
});
test('SMTP accusé : destinataire, référence et texte fixe, aucun fichier ni contenu client',async()=>{
 const {sendAcknowledgement}=await import('../services/formulaires/smtp.mjs');
 const commands=[],enc=new TextEncoder(),dec=new TextDecoder();
 const scripted=['220 ready','250 AUTH LOGIN','334 username','334 password','235 authenticated','250 accepted','250 accepted','354 send data','250 message queued'];
 const fakeConnect=()=>{let stream;return {readable:new ReadableStream({start(c){stream=c;c.enqueue(enc.encode(scripted.shift()+'\r\n'));}}),writable:new WritableStream({write(bytes){commands.push(dec.decode(bytes));if(scripted.length)stream.enqueue(enc.encode(scripted.shift()+'\r\n'));}}),close:async()=>{}};};
 const env={SMTP_USER:'formulaires@orbivia.fr',SMTP_PASSWORD:'secret-de-test'};
 const ref='db2fd234-1c9a-4f4e-9f7d-be9b1b8e3fc3';
 await sendAcknowledgement(fakeConnect,env,{reply:'test@example.com',kind:'fdm',ref,body:'NE_PAS_INCLURE',attachment:new File(['NE_PAS_INCLURE'],'a.stl')});
 assert.equal(commands[5],'RCPT TO:<test@example.com>\r\n');
 const raw=commands.at(-1);assert.match(raw,/Reply-To: pierre.charlier@orbivia.fr/);assert.match(raw,/Auto-Submitted: auto-replied/);assert.doesNotMatch(raw,/multipart|attachment|NE_PAS_INCLURE/);assert.match(raw,/-ack@orbivia.fr>/);
 const encoded=raw.split('\r\n\r\n')[1].replace(/\r\n\.\r\n$/,'').replace(/\s/g,'');const body=Buffer.from(encoded,'base64').toString('utf8');
 assert.match(body,/demande de devis impression 3D/);assert.ok(body.includes(ref));assert.doesNotMatch(body,/NE_PAS_INCLURE/);
 await assert.rejects(async()=>sendAcknowledgement(fakeConnect,env,{reply:'x@example.com\r\nBcc: spam@example.com',kind:'fdm',ref}));
});

test('accusé : activation explicite et trois limiteurs obligatoires, adresses hachées',async()=>{
 const {acknowledge}=await import('../services/formulaires/ack.mjs');
 const calls=[],sent=[]; const limiter=(success=true)=>({limit:async v=>{calls.push(v.key);return {success};}});
 const enabled={ACKNOWLEDGEMENTS_ENABLED:'1',ACK_GLOBAL:limiter(),ACK_IP:limiter(),ACK_EMAIL:limiter()};
 const msg={reply:'client@example.com',kind:'contact',ref:'db2fd234-1c9a-4f4e-9f7d-be9b1b8e3fc3',ip:'192.0.2.1'};
 const send=async(_,m)=>sent.push(m);
 await acknowledge({...enabled,ACKNOWLEDGEMENTS_ENABLED:'0'},msg,send);assert.equal(calls.length,0);
 await acknowledge({...enabled,ACK_EMAIL:undefined},msg,send);assert.equal(calls.length,0);
 await acknowledge({...enabled,ACK_IP:limiter(false)},msg,send);assert.equal(sent.length,0);
 await acknowledge(enabled,msg,send);assert.equal(sent.length,1);assert.equal(calls[0],'ack');assert.match(calls.at(-1),/^[a-f0-9]{64}$/);assert.notEqual(calls.at(-2),msg.ip);
});
