import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicKey,verify,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createHandler,MAX_FILE} from '../services/formulaires/handler.mjs';
import {mime} from '../services/formulaires/smtp.mjs';
import {validatedFulfilment,signedIntake} from '../services/formulaires/intake.mjs';
const key='MC4CAQAwBQYDK2VwBCIEIJ1hsZ3v_VpguoRK9JLsLMREScVpezJpGXA7rAMcrn9g';
const rawPublic='11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo';
const env={ORBIVIA_INTAKE_ED25519_PKCS8:key,ORBIVIA_INTAKE_ED25519_PUBLIC:rawPublic};
const pub=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(rawPublic,'base64url')]),format:'der',type:'spki'});
const endpoint='https://mock.invalid/demande',origin='https://orbivia.fr';
const fdm={material:'pla',color:'noir',filament_ref:'10101',quantity:1,risk:false};
const attachment=new File(['synthetic geometry only'],'fixture.step');
async function req(patch={},dup=false){
 const f=new FormData();
 for(const [k,v] of Object.entries({kind:'fdm',material:'pla',color:'noir',quantity:'1',risk:'0',email:'fixture@example.invalid',recapitulatif:'fixture','cf-turnstile-response':'fixture',...patch}))f.set(k,v);
 f.set('attachment',attachment);if(dup)f.append('shipping_preference','home');
 const a=new Request(endpoint,{method:'POST',body:f}),body=await a.arrayBuffer();
 return new Request(endpoint,{method:'POST',headers:{origin,'content-type':a.headers.get('content-type'),'content-length':String(body.byteLength)},body});
}
const V3=(mode,pref)=>({fulfilment_mode:mode,shipping_preference:pref});
const enabled={...env,ORBIVIA_SHIPPING_V3_ENABLED:'1'};
const decode=x=>JSON.parse(Buffer.from(x.envelope.slice(3),'base64url'));
const signatureValid=x=>verify(null,Buffer.from(x.envelope),pub,Buffer.from(x.signature.slice(8),'base64url'));
test('V3 OFF rejects supplied delivery or pickup rather than silently dropping; V2 remains pickup legacy',async()=>{
 const sent=[],h=createHandler({verify:async()=>true,send:async(_,x)=>sent.push(x)});
 for(const p of [V3('delivery','relay'),V3('pickup','pickup'),{fulfilment_mode:'delivery'},{shipping_preference:'home'},{shipping_address:'no'}]){
  assert.equal((await h(await req(p),env)).status,400);
 }
 assert.equal(sent.length,0);
 assert.equal((await h(await req(),env)).status,200);
 assert.equal(sent[0].intake.envelope.slice(0,3),'v2.');assert.equal(signatureValid(sent[0].intake),true);
 assert.equal('fulfilment_mode' in decode(sent[0].intake),false);
});
test('V3 ON validates exact choices and blocks partial, duplicate, unknown and private/shipping fee fields',async()=>{
 const sent=[],h=createHandler({verify:async()=>true,send:async(_,x)=>sent.push(x)});
 for(const p of [V3('delivery','pickup'),V3('pickup','relay'),V3('other','home'),V3('delivery','unknown'),{fulfilment_mode:'delivery'},{...V3('delivery','home'),shipping_address:'synthetic'},{...V3('delivery','relay'),shipping_cents:'5'}]){
  assert.equal((await h(await req(p),enabled)).status,400);
 }
 assert.equal((await h(await req(V3('delivery','relay'),true),enabled)).status,400);
 assert.equal(sent.length,0);
 for(const [mode,pref] of [['pickup','pickup'],['delivery','relay'],['delivery','home'],['delivery','undecided']]){
  assert.equal((await h(await req(V3(mode,pref)),enabled)).status,200);
  const x=sent.at(-1),v=decode(x.intake);
  assert.match(x.intake.envelope,/^v3\./);assert.equal(signatureValid(x.intake),true);
  assert.equal(v.fulfilment_mode,mode);assert.equal(v.shipping_preference,pref);assert.equal(v.attachment_name,'fixture.step');
  assert.equal(v.attachment_sha256,createHash('sha256').update('synthetic geometry only').digest('hex'));
  assert.doesNotMatch(JSON.stringify(v),/shipping_cents|shipping_address|price|quote/);
  const chunks=[];for await(const chunk of mime({...x,from:'forms@orbivia.fr'}))chunks.push(chunk);
  const eml=chunks.join('');assert.match(eml,/To: print@orbivia\.fr/);assert.match(eml,/X-Orbivia-Intake: v3\./);assert.ok(eml.includes(x.intake.signature));
  // Existing signed V2 & V3 use exact prefix as signature input.
  assert.equal(signatureValid({...x.intake,envelope:'v2.'+x.intake.envelope.slice(3)}),false);
  // Python shadow gate classifies exact already-verified fields only; no runtime installation here.
  const py=spawnSync('python3',['-c',
    'import sys,json;sys.path.insert(0,"services/formulaires/candidates/shipping-v3");from receiver_shadow import classify_verified;print(json.dumps(classify_verified(3,json.loads(sys.stdin.read()))))'
  ],{input:JSON.stringify(v),encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
  assert.equal(py.status,0,py.stderr);assert.deepEqual(JSON.parse(py.stdout),{fulfilment_mode:mode,shipping_preference:pref,review_required:mode==='delivery',legacy:false});
 }
 assert.equal((await h(await req(),enabled)).status,200);assert.match(sent.at(-1).intake.envelope,/^v2\./);
});
test('V3 max valid header stays <=998 including 5MB original',async()=>{
 const x=await signedIntake(key,rawPublic,{ref:'01234567-0123-4123-a123-0123456789ab',ts:1798320000,email:'a'.repeat(242)+'@example.com',fdm:{...fdm,material:'petgMatte',color:'blanc',filament_ref:'35100',quantity:9999,risk:true},attachment:new File([new Uint8Array(MAX_FILE)],'x'.repeat(96)+'.stl'),fulfilment:{version:3,...V3('delivery','undecided')}});
 assert.ok(('X-Orbivia-Intake: '+x.envelope).length<=998);
 assert.equal(signatureValid(x),true);assert.equal(decode(x).attachment_size,MAX_FILE);
});
test('V2 original fixture still signs identical envelope, no V3 fields',async()=>{
 const i={ref:'01234567-0123-4123-a123-0123456789ab',ts:1798320000,email:'fixture@example.invalid',fdm,attachment};
 const a=await signedIntake(key,rawPublic,i),b=await signedIntake(key,rawPublic,{...i,fulfilment:{version:2}});
 assert.deepEqual(a,b);assert.match(a.envelope,/^v2\./);
});
test('Receiver shadow: strict legacy pickup, V3 unknown/partial/malformed never downgrades',()=>{
 const py=spawnSync('python3',['-c',
 `import sys
sys.path.insert(0,"services/formulaires/candidates/shipping-v3")
from receiver_shadow import classify_verified,BASE
base={k:None for k in BASE}
assert classify_verified(2,base)==dict(fulfilment_mode="pickup",shipping_preference="pickup",review_required=False,legacy=True)
bad=[(2,dict(base,fulfilment_mode="delivery",shipping_preference="relay")),(3,base),(3,dict(base,fulfilment_mode="delivery",shipping_preference="pickup")),(4,base),(3,dict(base,fulfilment_mode="pickup",shipping_preference="home")),(3,dict(base,fulfilment_mode="unknown",shipping_preference="home"))]
for v,j in bad:
 try: classify_verified(v,j)
 except ValueError: pass
 else: raise AssertionError("incorrect downgrade")
`],{encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
 assert.equal(py.status,0,py.stderr);
});
