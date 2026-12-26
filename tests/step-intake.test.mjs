import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createPublicKey,verify,createHash} from 'node:crypto';

// Dedicated fixtures. Optional isolated historical Worker source enables a test of the active version.
const dir=process.env.ORBIVIA_TEST_WORKER_DIR?pathToFileURL(resolve(process.env.ORBIVIA_TEST_WORKER_DIR)+'/'):new URL('../services/formulaires/',import.meta.url);
const {createHandler,MAX_FILE}=await import(new URL('handler.mjs',dir));
const {mime}=await import(new URL('smtp.mjs',dir));
// RFC 8032 public vector; not a production key.
const key='MC4CAQAwBQYDK2VwBCIEIJ1hsZ3v_VpguoRK9JLsLMREScVpezJpGXA7rAMcrn9g';
const rawPublic='11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo';
const env={ORBIVIA_INTAKE_ED25519_PKCS8:key,ORBIVIA_INTAKE_ED25519_PUBLIC:rawPublic};
const publicKey=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(rawPublic,'base64url')]),format:'der',type:'spki'});
const origin='https://orbivia.fr',endpoint='https://mock.invalid/demande',email='fixture@example.invalid';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function request(attachment,patch={},duplicate=null){
 const f=new FormData();
 for(const [k,v] of Object.entries({kind:'fdm',material:'pla',color:'noir',quantity:'30',risk:'0',email,recapitulatif:'TEST SYNTHÉTIQUE – estimation indicative 1 €, non autoritative.','cf-turnstile-response':'fixture',...patch}))f.set(k,v);
 if(attachment)f.set('attachment',attachment);
 if(duplicate)f.append(duplicate,'1');
 const initial=new Request(endpoint,{method:'POST',body:f}),body=await initial.arrayBuffer();
 return new Request(endpoint,{method:'POST',headers:{origin,'content-type':initial.headers.get('content-type'),'content-length':String(body.byteLength)},body});
}
const original=await readFile(new URL('./fixtures/step/cube-300mm.stp',import.meta.url));
test('STEP/STP v2 : original exact, 30 exemplaires, risque non déclaré, MIME 5 Mo sans conversion',async()=>{
 assert.equal(MAX_FILE,5000000);
 const max=Buffer.concat([original,Buffer.alloc(MAX_FILE-original.length,0x20)]);
 const sent=[],handler=createHandler({verify:async(_,token,host)=>token==='fixture'&&host==='orbivia.fr',send:async(_,msg)=>sent.push(msg)});
 for(const [name,bytes] of [['fixture.stp',original],['fixture-5mo.STEP',max]]){
  const reply=await handler(await request(new File([bytes],name,{type:'application/step'})),env);assert.equal(reply.status,200);
  const {ref}=await reply.json(),msg=sent.at(-1),envelope=msg.intake.envelope;
  const parsed=JSON.parse(Buffer.from(envelope.slice(3),'base64url'));
  assert.equal(parsed.ref,ref);assert.equal(parsed.email,email);assert.equal(parsed.quantity,30);assert.equal(parsed.risk,false);
  assert.equal(parsed.attachment_name,name);assert.equal(parsed.attachment_size,bytes.length);assert.equal(parsed.attachment_sha256,digest(bytes));
  assert.equal(Object.hasOwn(parsed,'price'),false);assert.equal(Object.hasOwn(parsed,'prix'),false);
  assert.ok(verify(null,Buffer.from(envelope,'ascii'),publicKey,Buffer.from(msg.intake.signature.slice(8),'base64url')));
  let raw='';for await(const s of mime({...msg,from:'fixture@example.invalid'}))raw+=s;
  assert.match(raw,/^To: print@orbivia\.fr\r?$/m);
  assert.match(raw,/^Reply-To: fixture@example\.invalid\r?$/m);
  assert.equal((raw.match(/^X-Orbivia-Intake:/gm)||[]).length,1);assert.equal((raw.match(/^X-Orbivia-Signature:/gm)||[]).length,1);assert.equal((raw.match(/^X-Orbivia-Key-Id:/gm)||[]).length,1);
  assert.equal((raw.match(/^Content-Disposition: attachment;/gm)||[]).length,1);
  const marker='Content-Type: application/octet-stream\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="'+name+'"\r\n\r\n';
  assert.ok(raw.includes(marker));const payload=raw.split(marker)[1].split('\r\n--orbivia-')[0].replace(/\s/g,'');
  assert.deepEqual(Buffer.from(payload,'base64'),bytes);
 }
 assert.equal(sent.length,2);
});
test('STEP v2 : refus au-delà de 5 Mo, extension interdite, quantité invalide ou champs risk ambigus',async()=>{
 let sends=0;const h=createHandler({verify:async()=>true,send:async()=>sends++});
 const valid=new File([original],'fixture.step');
 for(const [file,patch,duplicate,status] of [
  [new File([new Uint8Array(MAX_FILE+1)],'too-large.step'),{},null,413],
  [new File([original],'wrong.exe'),{},null,400],
  [valid,{quantity:'0'},null,400],
  [valid,{quantity:'10000'},null,400],
  [valid,{risk:'unknown'},null,400],
  [valid,{},'risk',400]
 ]){const r=await h(await request(file,patch,duplicate),env);assert.equal(r.status,status);}
 assert.equal(sends,0);
});
