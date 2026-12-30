const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const {convertPreview}=require('../js/step-preview.worker.js');
const vendor=path.join(root,'js/vendor/occt-0.0.23');
const runtime=require(path.join(vendor,'occt-import-js.js'));
const src=fs.readFileSync(path.join(root,'impression-3d-lille.html'),'utf8');
const {bounds,compute,eligibleStepTransport,packedStepMesh}=require('node:vm').runInNewContext(src.slice(src.indexOf('const colors='),src.indexOf('const limitBytes='))+src.slice(src.indexOf('const machineRate='),src.indexOf('function stl('))+'({bounds,compute,eligibleStepTransport,packedStepMesh})',{Float64Array,Float32Array});
const params={linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:0.1,angularDeflection:0.5};
function meshFrom(p){const mesh=packedStepMesh(p.triangles);if(p.manualReason)mesh.manualReason=p.manualReason;mesh.stepReview=p.manualReasonCode;mesh.cadPreview=true;return mesh;}
function estimate(mesh){return compute({mesh,dims:mesh.dims,qty:1,material:'pla',color:'noir',geo:'simple'});}
test('STEP: vendor exact, signatures SHA-256 du runtime vérifiées',()=>{
 for(const [name,sha] of Object.entries({'occt-import-js.js':'3fb44ce11d00611f9b3f3c5775d520ebab48930c1f08279b7b1316f05f0d3379','occt-import-js.wasm':'33391fc9d94ea5c869a6718488bf0a9a464222bac9bdc764dfe1690cef281952','sources/occt-source.tar.gz':'2715d89a1bc44dfd34dab88f729c445ea93f6b57d6539b0c89614a80ae144a6c','sources/wrapper-source.tar.gz':'2bd3799b2ac56cbf3f0df6300a51c8890e137bd001462702b356f621e33ff192'}))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(vendor,name))).digest('hex'),sha);
});
test('STEP: moteur réel, équivalents mm/pouce/mètre; gabarit et modèle original préservés',async()=>{
 const occt=await runtime();
 for(const file of ['cube-mm.step','cube-in.step','cube-m.step','cube-300mm.stp']){
  const bytes=fs.readFileSync(path.join(__dirname,'fixtures/step',file)),raw=bytes.toString('utf8');
  const before=crypto.createHash('sha256').update(bytes).digest('hex');
  const result=occt.ReadStepFile(bytes,params);const p=convertPreview(result,raw);
  const expected=file==='cube-300mm.stp'?300:1000,mesh=meshFrom(p);
  if(expected===300){assert.equal(p.manualReason,'');assert.equal(p.manualReasonCode,'');}else{assert.match(p.manualReason,/Assemblage/);assert.equal(p.manualReasonCode,'assembly');}
  for(const d of mesh.dims)assert.ok(Math.abs(d-expected)<1e-5);
  assert.ok(Math.abs(mesh.volume-expected**3)<expected**3*1e-6);
  assert.equal(estimate(mesh).kind,expected===300?'price':'contact');
  assert.equal(eligibleStepTransport(mesh,{status:'ok',blocking:false},false),expected===300);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),before);
  // A second occurrence must not get an automatic price, even if a parser coalesces meshes.
  const ambiguous=meshFrom(convertPreview(result,raw+'\n#99999=NEXT_ASSEMBLY_USAGE_OCCURRENCE();'));
  assert.equal(estimate(ambiguous).kind,'contact');
  assert.match(ambiguous.manualReason,/Assemblage/);
  const missingUnit=meshFrom(convertPreview(result,raw.replace(/SI_UNIT/gi,'UNKNOWN_UNIT')));
  assert.equal(estimate(missingUnit).kind,'contact');
 }
});
test('STEP: sortie vide, indices corrompus et maillage complexe refusés',()=>{
 assert.throws(()=>convertPreview({success:true,meshes:[]},''),/non analysable/);
 const m={attributes:{position:{array:[0,0,0,1,1,1,0,0,1]}},index:{array:[0,1,4]}};
 assert.throws(()=>convertPreview({success:true,meshes:[m]},''),/Indices/);
 m.index.array=new Array(300003).fill(0);assert.throws(()=>convertPreview({success:true,meshes:[m]},''),/complexe/);
});
test('STEP: pas de tiers, envoi direct derrière verrou OFF, chargement à la demande et limites contextuelles',()=>{
 assert.match(src,/isStep\?import\('\.\/js\/step-preview\.mjs\?v=/);
 assert.match(src,/stepPreview\(data,controller\.signal\)/);
 assert.match(src,/STEP_DIRECT_ENABLED&&\(serverOnly\|\|eligibleStepTransport\(mesh,diagnostic,fileError\)\)/);
 const config=fs.readFileSync(path.join(root,'js/delivery-config.mjs'),'utf8');assert.match(config,/export const STEP_DIRECT_ENABLED=(true|false);/);
 assert.match(src,/name="attachment" accept="\.stl,\.3mf,\.step,\.stp"/);
 const worker=fs.readFileSync(path.join(root,'js/step-preview.worker.js'),'utf8');
 assert.doesNotMatch(worker,/https?:\/\/|fetch\(/);
});

test('STEP : assemblage analysable dans le gabarit reste sur devis mais peut être transféré après activation',async()=>{const occt=await runtime();const raw=fs.readFileSync(path.join(__dirname,'fixtures/step/cube-mm.step'),'utf8').replaceAll('.MILLI.,.METRE.','.MICRO.,.METRE.');const p=convertPreview(occt.ReadStepFile(Buffer.from(raw),params),raw),mesh=meshFrom(p);assert.equal(mesh.stepReview,'assembly');assert.equal(estimate(mesh).kind,'contact');assert.equal(eligibleStepTransport(mesh,{status:'ok',blocking:false},false),true);assert.equal(eligibleStepTransport(mesh,{status:'blocked',blocking:true},false),true,'défaut de tessellation de prévisualisation non assimilé à un défaut CAO');assert.equal(eligibleStepTransport({...mesh,stepReview:'units'},{status:'ok',blocking:false},false),false);assert.equal(eligibleStepTransport(mesh,{status:'not_executed',blocking:false},false),true);assert.equal(eligibleStepTransport({...mesh,cadPreview:false},{status:'ok',blocking:false},false),false);assert.equal(eligibleStepTransport(mesh,{status:'ok',blocking:false},true),false);});
