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
export async function sendRequest(form,kind,{details=false,capability=null}={}){
  if(!deliveryEnabled())throw Error('relais');
  if(kind==='fdm'&&!/^[A-Za-z0-9_-]{43}$/.test(capability??''))throw Error('invitation');
  const data=new FormData(form);
  if(data.get('_honey'))throw Error('verification');
  data.set('kind',kind);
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
  if(e?.message==='invitation')return 'Invitation expirée, déjà utilisée ou incorrecte. Contactez Orbivia.';
  if(e?.message==='incertain')return 'Envoi non confirmé. Pour éviter un nouvel essai incertain, utilisez votre messagerie.';
  if(e?.message==='verification')return 'Le contrôle anti-spam a échoué. Réessayez ou utilisez votre messagerie.';
  return 'Envoi non confirmé. Vous pouvez envoyer votre demande depuis votre messagerie.';
}

