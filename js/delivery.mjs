import {DELIVERY} from './delivery-config.mjs';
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
export async function sendRequest(form,kind){
  if(!deliveryEnabled())throw Error('relais');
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
      response=await fetch(DELIVERY.endpoint,{method:'POST',body:data,credentials:'omit',signal:AbortSignal.timeout(24000)});
      result=await response.json();
    }catch{throw Error('incertain');}
    if(!response.ok||result?.ok!==true){
      if(result?.error==='verification')throw Error('verification');
      if(result?.error==='incertain'||response.status>=500)throw Error('incertain');
      throw Error('relais');
    }
    if(typeof result.ref!=='string'||!result.ref.trim())throw Error('incertain');
    return result.ref.trim();
  } finally {clearTimeout(guard); if(widget!==undefined)window.turnstile?.remove(widget);el.remove();}
}
export function failure(e) {
  if(e?.message==='incertain')return 'Envoi non confirmé. Contactez Orbivia avant de renouveler votre demande.';
  if(e?.message==='verification')return 'Le contrôle anti-spam a échoué. Réessayez ou utilisez votre messagerie.';
  return 'Envoi non confirmé. Vous pouvez envoyer votre demande depuis votre messagerie.';
}
