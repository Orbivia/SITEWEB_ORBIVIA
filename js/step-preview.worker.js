/* STEP preview only. Never transmits a document. OCCT is loaded in this disposable worker. */
'use strict';
const maxBytes=20*1024*1024, maxTriangles=100000;
const reasonAssembly='Assemblage ou plusieurs corps : vérification nécessaire avant chiffrage.';
const reasonUnits='Unités ou type de solide à vérifier avant chiffrage.';
function convertPreview(result, raw){
 if(!result?.success||!Array.isArray(result.meshes)||!result.meshes.length)throw Error('Modèle STEP non analysable.');
 let count=0; const arrays=[];
 for(const mesh of result.meshes){
  const pos=mesh?.attributes?.position?.array, indices=mesh?.index?.array;
  if(!Array.isArray(pos)||!Array.isArray(indices)||!pos.length||pos.length%3||!indices.length||indices.length%3)throw Error('Maillage STEP incomplet.');
  if(pos.length>maxTriangles*9||indices.length>maxTriangles*3)throw Error('Maillage STEP trop complexe.');
  count+=indices.length/3;if(count>maxTriangles)throw Error('Maillage STEP trop complexe.');
  for(const n of pos)if(!Number.isFinite(n)||Math.abs(n)>=1e8)throw Error('Coordonnées STEP invalides.');
  for(const n of indices)if(!Number.isInteger(n)||n<0||3*n+2>=pos.length)throw Error('Indices STEP invalides.');
  arrays.push({pos,indices});
 }
 const triangles=new Float64Array(count*9);let offset=0;
 for(const {pos,indices} of arrays)for(const n of indices){triangles[offset++]=pos[3*n];triangles[offset++]=pos[3*n+1];triangles[offset++]=pos[3*n+2];}
 // The text check is deliberately conservative; ambiguity never yields a numeric price.
 const clean=raw.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/'(?:''|[^'])*'/g,"''").toUpperCase();
 const solidCount=(clean.match(/\bMANIFOLD_SOLID_BREP\s*\(/g)||[]).length;
 const knownUnit=/\bLENGTH_UNIT\s*\(/.test(clean)&&/\bSI_UNIT\s*\(\s*(?:\$|\.[A-Z]+\.)\s*,\s*\.METRE\.\s*\)/.test(clean);
 const assembly=result.meshes.length!==1||solidCount>1||/\b(?:NEXT_ASSEMBLY_USAGE_OCCURRENCE|ASSEMBLY_COMPONENT_USAGE|BREP_WITH_VOIDS)\s*\(/.test(clean);
 const manualReasonCode=assembly?'assembly':solidCount!==1||!knownUnit?'units':'';
 return {triangles,manualReason:manualReasonCode==='assembly'?reasonAssembly:manualReasonCode==='units'?reasonUnits:'',manualReasonCode};
}
if(typeof module!=='undefined')module.exports={convertPreview};else{
 self.onmessage=async e=>{
  try{
   const bytes=e.data;
   if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<1||bytes.byteLength>maxBytes)throw Error('Fichier STEP trop volumineux pour l’analyse automatique.');
   const raw=new TextDecoder('utf-8').decode(bytes);
   if(!/^\s*ISO-10303-21\s*;/i.test(raw)||!/END-ISO-10303-21\s*;/i.test(raw))throw Error('Fichier STEP illisible.');
   importScripts('./vendor/occt-0.0.23/occt-import-js.js');
   const occt=await occtimportjs({locateFile:path=>new URL('./vendor/occt-0.0.23/'+path,self.location.href).href,print(){},printErr(){}});
   const result=occt.ReadStepFile(new Uint8Array(bytes),{linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:bytes.byteLength>5_000_000?0.35:0.1,angularDeflection:bytes.byteLength>5_000_000?0.7:0.5});
   const preview=convertPreview(result,raw);
   self.postMessage({success:true,triangles:preview.triangles.buffer,manualReason:preview.manualReason,manualReasonCode:preview.manualReasonCode},[preview.triangles.buffer]);
  }catch{self.postMessage({success:false});}
 };
}
