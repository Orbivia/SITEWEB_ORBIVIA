importScripts('occt-import-js.js');
onmessage=async e=>{
 try{
  const lib=await occtimportjs(), result=lib.ReadStepFile(new Uint8Array(e.data),null);
  const n=result.meshes.reduce((s,m)=>s+m.index.array.length,0);
  if(!result.success||!n||n>600000)throw Error();
  const a=new Float32Array(n*3);
  let k=0;
  for(const m of result.meshes)for(const i of m.index.array)for(let j=0;j<3;j++)a[k++]=m.attributes.position.array[3*i+j];
  postMessage(a,[a.buffer])
 }catch{postMessage(null)}
}
