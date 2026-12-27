import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash,verify as verifySignature} from 'node:crypto';
import {createHandler} from '../services/formulaires/handler.mjs';
import {mime} from '../services/formulaires/smtp.mjs';
import {signedIntake} from '../services/formulaires/intake.mjs';
import {readFile} from 'node:fs/promises';

const kp=generateKeyPairSync('ed25519');
const rawPublic=kp.publicKey.export({format:'der',type:'spki'}).subarray(-32);
const env={ORBIVIA_INTAKE_ED25519_PKCS8:kp.privateKey.export({format:'der',type:'pkcs8'}).toString('base64url'),ORBIVIA_INTAKE_ED25519_PUBLIC:rawPublic.toString('base64url')};
const base={kind:'fdm',material:'pla',color:'noir',quantity:'2',risk:'0',email:'recette@example.invalid',message:'Recette synthétique.', 'cf-turnstile-response':'fixture'};
async function req(fields,duplicate){
 const f=new FormData();for(const [k,v] of Object.entries({...base,...fields}))f.set(k,v);
 if(duplicate)f.append(...duplicate);
 const init=new Request('https://mock.invalid/demande',{method:'POST',headers:{origin:'https://orbivia.fr'},body:f});
 const body=await init.arrayBuffer();
 return new Request(init.url,{method:'POST',headers:{origin:'https://orbivia.fr','content-type':init.headers.get('content-type'),'content-length':String(body.byteLength)},body});
}
function unpack(m){
 const {envelope,signature,keyId}=m.intake;
 assert.equal(keyId,createHash('sha256').update(rawPublic).digest('hex'));
 assert.ok(verifySignature(null,Buffer.from(envelope,'ascii'),kp.publicKey,Buffer.from(signature.slice(8),'base64url')));
 return JSON.parse(Buffer.from(envelope.slice(3),'base64url'));
}
test('v2 historique inchangé ; v3 signé pour chacun des trois modes',async()=>{
 const messages=[];const h=createHandler({verify:async()=>true,send:async(_,m)=>messages.push(m)});
 for(const [fields,version,method,cp] of [
  [{},'v2.',undefined,undefined],
  [{shipping_method:'pickup',shipping_postcode:''},'v3.','pickup',null],
  [{shipping_method:'relay',shipping_postcode:'59000'},'v3.','relay','59000'],
  [{shipping_method:'home',shipping_postcode:'75001'},'v3.','home','75001'],
 ]){
  assert.equal((await h(await req(fields),env)).status,200);
  const m=messages.at(-1),d=unpack(m);assert.ok(m.intake.envelope.startsWith(version));
  assert.equal(d.shipping_method,method);assert.equal(d.shipping_postcode,cp);
  assert.equal('price' in d,false);assert.equal('address' in d,false);
  let raw='';for await(const s of mime({...m,from:'formulaires@orbivia.fr'}))raw+=s;
  assert.ok(raw.includes('X-Orbivia-Intake: '+m.intake.envelope+'\r\n'));
  if(version==='v3.'){
   const changed='v3.'+Buffer.from(JSON.stringify({...d,shipping_method:method==='pickup'?'home':'pickup'})).toString('base64url');
   assert.equal(verifySignature(null,Buffer.from(changed,'ascii'),kp.publicKey,Buffer.from(m.intake.signature.slice(8),'base64url')),false);
  }
 }
});
test('refus avant émission en cas de champ absent, invalide ou dupliqué',async()=>{
 let sends=0;const h=createHandler({verify:async()=>true,send:async()=>{sends++}});
 for(const fields of [
  {shipping_method:'relay'},
  {shipping_postcode:'59000'},
  {shipping_method:'pickup',shipping_postcode:'75001'},
  {shipping_method:'home',shipping_postcode:''},
  {shipping_method:'home',shipping_postcode:'97400'},
  {shipping_method:'home',shipping_postcode:'00000'},
  {shipping_method:'home',shipping_postcode:' 75001'},
  {shipping_method:'home',shipping_postcode:'750010'},
  {shipping_method:'unknown',shipping_postcode:'59000'},
  {shipping_method:'',shipping_postcode:''}
 ])assert.equal((await h(await req(fields),env)).status,400);
 assert.equal((await h(await req({shipping_method:'relay',shipping_postcode:'75001'},['shipping_method','home']),env)).status,400);
 assert.equal((await h(await req({shipping_method:'relay',shipping_postcode:'75001'},['shipping_postcode','59000']),env)).status,400);
 assert.equal(sends,0);
});
test('enveloppe v3 maximale respecte le seuil SMTP et contient la pièce originale',async()=>{
 const input={ref:'12345678-1234-4234-8234-123456789abc',ts:1798286400,email:'a'.repeat(242)+'@example.com',
  fdm:{material:'petgMatte',color:'blanc',filament_ref:'35100',quantity:9999,risk:true,shipping_method:'relay',shipping_postcode:'59000'},attachment:new File([new Uint8Array(5_000_000)],'a'.repeat(96)+'.stl')};
 const intake=await signedIntake(env.ORBIVIA_INTAKE_ED25519_PKCS8,env.ORBIVIA_INTAKE_ED25519_PUBLIC,input);
 assert.ok(('X-Orbivia-Intake: '+intake.envelope).length<=998);
 const d=unpack({intake});assert.equal(d.attachment_size,5_000_000);assert.equal(d.shipping_postcode,'59000');
});
test('formulaire sans adresse, trois choix obligatoires et estimation hors livraison',async()=>{
 const src=await readFile(new URL('../impression-3d-lille.html',import.meta.url),'utf8');
 assert.match(src,/name="shipping_method" required/);
 assert.match(src,/value="pickup">Retrait gratuit à Wattignies/);
 assert.match(src,/value="relay">Livraison en point relais/);
 assert.match(src,/value="home">Livraison à domicile/);
 assert.match(src,/name="shipping_postcode"/);
 assert.match(src,/Estimation du lot · Hors livraison/);
});
