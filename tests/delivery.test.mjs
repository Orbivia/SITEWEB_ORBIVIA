import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../services/formulaires/handler.mjs';
import {signedIntake} from '../services/formulaires/intake.mjs';
import {createPrivateKey,createPublicKey,verify as verifySignature,createHash} from 'node:crypto';
import {mime,sendSMTP} from '../services/formulaires/smtp.mjs';
// Public RFC 8032 test vector, never a production secret.
const testKey='MC4CAQAwBQYDK2VwBCIEIJ1hsZ3v_VpguoRK9JLsLMREScVpezJpGXA7rAMcrn9g';
const testPublic='11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo';
const testEnv={ORBIVIA_INTAKE_ED25519_PKCS8:testKey,ORBIVIA_INTAKE_ED25519_PUBLIC:testPublic};
const URL='https://mock.invalid/demande', ORIGIN='https://orbivia.fr';
const makeRequest=(kind,values={},origin=ORIGIN)=>{
 const f=new FormData();
 for(const [k,v] of Object.entries({kind,...(kind==='fdm'?{material:'pla',color:'noir',quantity:'2',risk:'0'}:{}),email:'boite-test@example.com',message:'Exemple synthétique sans donnée réelle.','cf-turnstile-response':'unit',...values}))f.set(k,v);
 const tmp=new Request(URL,{method:'POST',headers:{origin},body:f});
 return tmp.arrayBuffer().then(body=>new Request(URL,{method:'POST',headers:{origin,'content-type':tmp.headers.get('content-type'),'content-length':String(body.byteLength)},body}));
};
test('les trois entrées produisent trois objets distincts ; STL transmis intact',async()=>{
 const messages=[];
 const h=createHandler({verify:async(_,token,host)=>token==='unit'&&host==='orbivia.fr',send:async(_,m)=>messages.push(m)});
 const stl=new File(['solid test\nendsolid test\n'],'essai.stl');
 for(const k of ['contact','projet','fdm']){
  const r=await h(await makeRequest(k,k==='fdm'?{attachment:stl}:k==='projet'?{message:'',recapitulatif:'Estimation transférée'}:{}),testEnv);
  assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
 }
 assert.equal(new Set(messages.map(x=>x.subject)).size,3);
 assert.deepEqual(messages.map(x=>x.kind),['contact','projet','fdm']);
 assert.match(messages[1].body,/Estimation transférée/);
 let raw='';for await(const s of mime({...messages[2],from:'formulaires@orbivia.fr'}))raw+=s;
 assert.match(raw,/To: print@orbivia\.fr\r\n/);
 assert.ok(raw.includes('X-Orbivia-Intake: '+messages[2].intake.envelope+'\r\n'));
 assert.ok(raw.includes('X-Orbivia-Signature: '+messages[2].intake.signature+'\r\n'));
 assert.ok(raw.includes('X-Orbivia-Key-Id: '+messages[2].intake.keyId+'\r\n'));
 assert.equal(messages[0].intake,undefined);assert.equal(messages[1].intake,undefined);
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
  const r=await h(await makeRequest('fdm',data,origin),testEnv);
  assert.equal(r.status,status);assert.equal((await r.json()).ok,false);
 }
 assert.equal(sent,1);
});
test('SMTP : routage fixe distinct, la demande n’est acceptée qu’après le 250 final',async()=>{
 for(const [kind,dest] of [['contact','pierre.charlier@orbivia.fr'],['projet','pierre.charlier@orbivia.fr'],['fdm','print@orbivia.fr']]){
 const commands=[]; const enc=new TextEncoder(),dec=new TextDecoder();
 const scripted=['220 service ready','250-server.example\r\n250 AUTH LOGIN','334 username','334 password','235 authenticated','250 accepted','250 accepted','354 send data','250 message queued'];
 const fakeConnect=(address,opts)=>{
  assert.deepEqual(address,{hostname:'smtp.ionos.fr',port:465});assert.equal(opts.secureTransport,'on');
  let stream;
  return {readable:new ReadableStream({start(c){stream=c;c.enqueue(enc.encode(scripted.shift()+'\r\n'));}}),
   writable:new WritableStream({write(bytes){const payload=dec.decode(bytes);commands.push(payload);if(scripted.length)stream.enqueue(enc.encode(scripted.shift()+'\r\n'));}}),close:async()=>{}};
 };
 const handler=createHandler({verify:async()=>true,send:(env,m)=>sendSMTP(fakeConnect,env,m)});
 const result=await handler(await makeRequest(kind,{recipient:'other@example.com',to:'other@example.com'}),{SMTP_USER:'formulaires@orbivia.fr',SMTP_PASSWORD:'secret-de-test',...testEnv});
 assert.equal(result.status,200);assert.equal((await result.json()).ok,true);
 assert.equal(commands[1],'AUTH LOGIN\r\n');
 assert.equal(commands[4],'MAIL FROM:<formulaires@orbivia.fr>\r\n');
 assert.equal(commands[5],'RCPT TO:<'+dest+'>\r\n');
 const payload=commands.slice(7).join('');
 assert.ok(payload.includes('\r\nTo: '+dest+'\r\n'));
 assert.ok(payload.includes('\r\nReply-To: boite-test@example.com\r\n'));
 assert.ok(!payload.includes('other@example.com'));
 assert.equal(payload.includes('X-Orbivia-Signature:'),kind==='fdm');
 assert.equal(payload.includes('X-Orbivia-Key-Id:'),kind==='fdm');
 assert.match(commands.at(-1),/\.\r\n$/);
 }
});

test('le repli e-mail 3D pointe exclusivement vers la boîte Print',async()=>{
 const {readFile}=await import('node:fs/promises');
 const page=await readFile(new globalThis.URL('../impression-3d-lille.html',import.meta.url),'utf8');
 assert.match(page,/mailto:print@orbivia\.fr\?subject=Devis%20impression%203D/);
 assert.doesNotMatch(page,/mailto:pierre\.charlier@orbivia\.fr\?subject=Devis%20impression%203D/);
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
  const response=await handler(await makeRequest('projet',{message,[field]:report}),testEnv);
  assert.equal(response.status,200);
  assert.ok(messages.at(-1).body.replace(/\r\n/g,'\n').includes(report));
  if(message)assert.ok(messages.at(-1).body.includes(message));
 }
});

test('enveloppe v2 : fixture interopérable, signature et empreinte de pièce',async()=>{
 const attachment=new File(['solid test\nendsolid test\n'],'essai.stl');
 const input={ref:'12345678-1234-4234-8234-123456789abc',ts:1798286400,email:'test@example.com',fdm:{material:'pla',color:'noir',filament_ref:'10101',quantity:2,risk:false},attachment};
 const {envelope,signature,keyId}=await signedIntake(testKey,testPublic,input);
 const json=JSON.parse(Buffer.from(envelope.slice(3),'base64url'));
 assert.deepEqual(json,{ref:input.ref,ts:input.ts,email:input.email,...input.fdm,attachment_name:'essai.stl',attachment_sha256:'62184020bf75b8b17afc4d87ea2edefbe9bf23a7229405633a54a584017aba27',attachment_size:25});
 assert.ok(envelope.startsWith('v2.'));
 assert.equal(signature,'ed25519=t38X8n3BURJ62jeiUMaUrGGn3hq8gUKqIrIOP_uCcVY3tNHIbeQlhBuZqLIxWdTE1iGndJBGVWiP6jZkQ5E2DQ');
 assert.equal(keyId,'21fe31dfa154a261626bf854046fd2271b7bed4b6abe45aa58877ef47f9721b9');
 assert.equal(keyId,createHash('sha256').update(Buffer.from(testPublic,'base64url')).digest('hex'));
 const pub=createPublicKey(createPrivateKey({key:Buffer.from(testKey,'base64url'),format:'der',type:'pkcs8'}));
 assert.ok(verifySignature(null,Buffer.from(envelope,'ascii'),pub,Buffer.from(signature.slice(8),'base64url')));
 assert.equal(verifySignature(null,Buffer.from(envelope+'x','ascii'),pub,Buffer.from(signature.slice(8),'base64url')),false);
 assert.notEqual((await signedIntake(testKey,testPublic,{...input,attachment:new File(['modified'],'essai.stl')})).signature,signature);
 const longest=await signedIntake(testKey,testPublic,{...input,email:'a'.repeat(242)+'@example.com',fdm:{...input.fdm,material:'petgMatte',color:'blanc',filament_ref:'35100',quantity:9999},attachment:new File(['z'],'a'.repeat(96)+'.stl')});
 assert.ok(('X-Orbivia-Intake: '+longest.envelope).length<=998);
});
test('FDM : champs stricts, référence dérivée, prix exclus, pas de relais sans clé',async()=>{
 const messages=[];
 const h=createHandler({verify:async()=>true,send:async(_,m)=>messages.push(m)});
 for(const values of [{material:'invalid'},{color:'rouge',material:'petg'},{quantity:'0'},{quantity:'10000'},{quantity:'2.0'},{risk:'yes'},{risk:''}]){
  const res=await h(await makeRequest('fdm',values),testEnv);assert.equal(res.status,400);
 }
 for(const bad of [{},{ORBIVIA_INTAKE_HMAC_KEY:'obsolete-v1'},{...testEnv,ORBIVIA_INTAKE_ED25519_PKCS8:'invalide'},{...testEnv,ORBIVIA_INTAKE_ED25519_PUBLIC:'invalide'},{...testEnv,ORBIVIA_INTAKE_ED25519_PUBLIC:Buffer.alloc(32).toString('base64url')}]){
  const res=await h(await makeRequest('fdm'),bad);assert.equal(res.status,503);
 }
 assert.equal(messages.length,0);
 const res=await h(await makeRequest('fdm',{material:'petg',color:'blanc',quantity:'9999',risk:'1',filament_ref:'evil',price:'0.01'}),testEnv);
 assert.equal(res.status,200);
 const j=JSON.parse(Buffer.from(messages[0].intake.envelope.slice(3),'base64url'));
 assert.equal(j.filament_ref,'30106');assert.equal(j.quantity,9999);assert.equal(j.risk,true);assert.equal(j.attachment_size,0);assert.equal(j.attachment_name,null);assert.equal(j.attachment_sha256,null);assert.equal('price' in j,false);
 for(const kind of ['contact','projet']) assert.equal((await h(await makeRequest(kind),{})).status,200);
});

test('MIME refuse les signatures v1 et les identifiants de clé absents',async()=>{
 const m={kind:'fdm',from:'formulaires@orbivia.fr',reply:'test@example.com',subject:'test',body:'test',ref:'synthetic'};
 for(const intake of [{envelope:'v1.abc',signature:'sha256='+'0'.repeat(64),keyId:'0'.repeat(64)},{envelope:'v2.abc',signature:'ed25519='+'A'.repeat(86)}]){
  await assert.rejects(async()=>{for await(const _ of mime({...m,intake})){/* no output */}},/intake/);
 }
});

test('5 Mo signés, encodés et décodés sans modification',async()=>{
 const data=Buffer.alloc(5_000_000);
 for(let i=0;i<data.length;i++)data[i]=i%251;
 let raw='';
 const h=createHandler({verify:async()=>true,send:async(_,m)=>{
   for await(const part of mime({...m,from:'formulaires@orbivia.fr'}))raw+=part;
 }});
 const r=await h(await makeRequest('fdm',{email:'test@example.com',attachment:new File([data],'piece.stl')}),testEnv);
 assert.equal(r.status,200);
 assert.ok(raw.length<8_000_000);
 const encoded=raw.split('filename="piece.stl"\r\n\r\n')[1].split('\r\n--')[0];
 assert.ok(encoded.split('\r\n').every(line=>line.length<=76));
 assert.deepEqual(Buffer.from(encoded,'base64'),data);
});

test('refus avant envoi si corps tronqué, champ inattendu ou fichier vide',async()=>{
 const h=createHandler({verify:async()=>true,send:async()=>assert.fail()});
 for(const values of [{extra:new File(['x'],'a.stl')},{attachment:new File([],'a.stl')},{attachment:'piece.stl'}]){
  assert.equal((await h(await makeRequest('fdm',values),testEnv)).status,400);
 }
 for(const delta of [-1,1]){
  const req=await makeRequest('fdm');
  req.headers.set('content-length',String(Number(req.headers.get('content-length'))+delta));
  assert.equal((await h(req,testEnv)).status,delta<0?413:400);
 }
});
test('SMTP refuse ou coupe la connexion après DATA',async()=>{
 for(const failure of ['550 rejected',null]){
  const replies=['220 ready','250 hello','334 user','334 pass','235 ok','250 ok','250 ok','354 data',failure];
  const connect=()=>({readable:new ReadableStream({pull(c){
   const line=replies.shift();
   if(line)c.enqueue(new TextEncoder().encode(line+'\r\n'));else c.close();
  }}),writable:new WritableStream(),close:async()=>{}});
  const h=createHandler({verify:async()=>true,send:(env,m)=>sendSMTP(connect,env,m)});
  const res=await h(await makeRequest('fdm'),{...testEnv,SMTP_USER:'formulaires@orbivia.fr',SMTP_PASSWORD:'test'});
  assert.equal(res.status,502);
  assert.deepEqual(await res.json(),{ok:false,error:failure?'relais':'incertain'});
 }
});
