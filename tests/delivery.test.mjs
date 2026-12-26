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
 assert.deepEqual(messages.map(x=>x.kind),['contact','projet','fdm']);
 assert.match(messages[1].body,/Estimation transférée/);
 let raw='';for await(const s of mime({...messages[2],from:'formulaires@orbivia.fr'}))raw+=s;
 assert.match(raw,/To: print@orbivia\.fr\r\n/);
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
 const result=await handler(await makeRequest(kind,{recipient:'other@example.com',to:'other@example.com'}),{SMTP_USER:'formulaires@orbivia.fr',SMTP_PASSWORD:'secret-de-test'});
 assert.equal(result.status,200);assert.equal((await result.json()).ok,true);
 assert.equal(commands[1],'AUTH LOGIN\r\n');
 assert.equal(commands[4],'MAIL FROM:<formulaires@orbivia.fr>\r\n');
 assert.equal(commands[5],'RCPT TO:<'+dest+'>\r\n');
 const payload=commands.slice(7).join('');
 assert.ok(payload.includes('\r\nTo: '+dest+'\r\n'));
 assert.ok(payload.includes('\r\nReply-To: boite-test@example.com\r\n'));
 assert.ok(!payload.includes('other@example.com'));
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
  const response=await handler(await makeRequest('projet',{message,[field]:report}),{});
  assert.equal(response.status,200);
  assert.ok(messages.at(-1).body.replace(/\r\n/g,'\n').includes(report));
  if(message)assert.ok(messages.at(-1).body.includes(message));
 }
});
