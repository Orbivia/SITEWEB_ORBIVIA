// Same-origin lazy worker. Input file remains intact for the manual quote route.
export function stepPreview(buffer, signal, timeout=25000){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(Error('Analyse annulée.'));
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<1||buffer.byteLength>20*1024*1024)return reject(Error('Fichier STEP trop volumineux pour l’analyse locale.'));
  let worker,timer,settled=false;
  const finish=(error,value)=>{
   if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);worker?.terminate();
   if(error)reject(error);else resolve(value);
  };
  const cancel=()=>finish(Error('Analyse annulée.'));
  try{
   worker=new Worker(new URL('./step-preview.worker.js?v=20261230-preview20',import.meta.url));
   signal?.addEventListener('abort',cancel,{once:true});
   timer=setTimeout(()=>finish(Error('Analyse STEP trop longue.')),timeout);
   worker.onmessage=e=>{
    const d=e.data;
    if(!d?.success||!(d.triangles instanceof ArrayBuffer)||d.triangles.byteLength===0||d.triangles.byteLength%72||d.triangles.byteLength>7200000)return finish(Error('Aperçu STEP indisponible.'));
    finish(null,{triangles:new Float64Array(d.triangles),manualReason:typeof d.manualReason==='string'?d.manualReason:'',manualReasonCode:['','assembly','units'].includes(d.manualReasonCode)?d.manualReasonCode:'unknown'});
   };
   worker.onerror=()=>finish(Error('Aperçu STEP indisponible.'));
   worker.postMessage(buffer,[buffer]);
  }catch{finish(Error('Aperçu STEP indisponible.'));}
 });
}
