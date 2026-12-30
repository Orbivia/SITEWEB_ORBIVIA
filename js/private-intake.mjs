import {DELIVERY} from './print-private-config.mjs?v=20261228-shipping';
let loading;
const url='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
export function deliveryEnabled(){
  try{return Boolean(DELIVERY.siteKey&&new URL(DELIVERY.endpoint).protocol==='https:');}catch{return false;}
}
function api(){
  if(window.turnstile)return Promise.resolve(window.turnstile);
  return loading??=new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=url;s.async=true;
    const timeout=setTimeout(()=>{s.remove();reject(Error('antispam'));},8000);
    s.onload=()=>{clearTimeout(timeout);window.turnstile?resolve(window.turnstile):reject(Error('antispam'));};
    s.onerror=()=>{clearTimeout(timeout);s.remove();reject(Error('antispam'));};document.head.append(s);
  }).catch(e=>{loading=null;throw e;});
}
const WIRE_LIMIT=5_000_000, SOURCE_LIMIT=20*1024*1024;
export async function preparePrivateAttachment(data){
  const file=data.get('attachment');
  for(const name of ['transport_encoding','original_size','original_sha256'])data.delete(name);
  if(!file||typeof file==='string'||file.size<=WIRE_LIMIT)return;
  if(file.size>SOURCE_LIMIT)throw Error('source-taille');
  if(!/\.(?:stl|step|stp)$/i.test(file.name))throw Error('compression-format');
  if(typeof CompressionStream!=='function'||!crypto.subtle)throw Error('compression-indisponible');
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
  let bytes=0;
  const bound=new TransformStream({transform(chunk,controller){bytes+=chunk.byteLength;if(bytes>WIRE_LIMIT)throw Error('compression-taille');controller.enqueue(chunk);}});
  let compressed;
  try{compressed=await new Response(file.stream().pipeThrough(new CompressionStream('gzip')).pipeThrough(bound)).blob();}
  catch(e){throw Error(bytes>WIRE_LIMIT?'compression-taille':'compression-indisponible');}
  if(!compressed.size||compressed.size>WIRE_LIMIT||compressed.size>=file.size)throw Error('compression-taille');
  data.set('attachment',new File([compressed],file.name+'.gz',{type:'application/gzip'}));
  data.set('transport_encoding','gzip');data.set('original_size',String(file.size));data.set('original_sha256',hash);
}
export async function sendRequest(form,kind,{details=false,capability=null}={}){
  if(!deliveryEnabled())throw Error('relais');
  if(kind==='fdm'&&!/^[A-Za-z0-9_-]{43}$/.test(capability??''))throw Error('invitation');
  const data=new FormData(form);
  if(data.get('_honey'))throw Error('verification');
  data.set('kind',kind);
  if(kind==='fdm')await preparePrivateAttachment(data);
  const el=document.createElement('div');
  el.setAttribute('aria-label','Contrôle anti-spam');
  form.append(el);
  let widget,guard;
  try {
    const ts=await api();
    const token=await new Promise((resolve,reject)=>{
      const fail=()=>reject(Error('verification'));
      guard=setTimeout(fail,40000);
      widget=ts.render(el,{sitekey:DELIVERY.siteKey,action:'orbivia_form',appearance:'interaction-only',
        callback:resolve,'error-callback':fail,'expired-callback':fail,'timeout-callback':fail});
    });
    data.set('cf-turnstile-response',token);
    let response,result;
    try {
      response=await fetch(DELIVERY.endpoint,{method:'POST',body:data,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:kind==='fdm'?{'Authorization':'Bearer '+capability}:{},signal:AbortSignal.timeout(kind==='fdm'?90000:kind==='retractation'?30000:24000)});
      result=await response.json();
    }catch{throw Error('incertain');}
    if(result?.error==='incertain')throw Error('incertain');
    if(result?.error==='invitation')throw Error('invitation');
    if(!response.ok||result?.ok!==true)throw Error(result?.error==='verification'?'verification':'relais');
    if(typeof result.ref!=='string'||!result.ref.trim())throw Error('incertain');
    return details?result:result.ref.trim();
  } finally {clearTimeout(guard); if(widget!==undefined)window.turnstile?.remove(widget);el.remove();}
}
export function failure(e) {
  if(e?.message==='compression-taille')return 'Ce fichier ne se compresse pas sous 5 Mo. Réduisez sa taille ou exportez une version simplifiée.';
  if(e?.message==='compression-format')return 'Le 3MF est déjà compressé : limitez-le à 5 Mo.';
  if(e?.message==='compression-indisponible')return 'Compression indisponible sur ce navigateur. Utilisez un navigateur récent ou un fichier de 5 Mo maximum.';
  if(e?.message==='source-taille')return 'Fichier supérieur à 20 Mio : réduisez sa taille.';
  if(e?.message==='invitation')return 'Invitation expirée, déjà utilisée ou incorrecte. Contactez Orbivia.';
  if(e?.message==='incertain')return 'Envoi non confirmé. Pour éviter un nouvel essai incertain, utilisez votre messagerie.';
  if(e?.message==='verification')return 'Le contrôle anti-spam a échoué. Réessayez ou utilisez votre messagerie.';
  return 'Envoi non confirmé. Vous pouvez envoyer votre demande depuis votre messagerie.';
}

