const enc = new TextEncoder();
const stock = {
  pla:{noir:'10101',blanc:'10100',rouge:'10200',orange:'10300',jaune:'10400',vert:'10501',bleu:'10601',cyan:'10603',violet:'10700'},
  petg:{noir:'30105',blanc:'30106'},
  plaPure:{noir:'17101',blanc:'17100',abricot:'17300'},
  petgMatte:{blanc:'35100'},plaSilk:{or:'13405'},
  abs:{},asa:{},tpu:{},pa:{},pc:{},cf:{},other:{}
};
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const hex = bytes => [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
export const attachmentName = name => name.normalize('NFKD').replace(/[^A-Za-z0-9._ -]/g,'_').slice(-100);
const field = (form,key) => {
  const values=form.getAll(key);
  return values.length===1&&typeof values[0]==='string'?values[0]:null;
};
export function validatedFdm(form){
  const material=field(form,'material'),color=field(form,'color'),qty=field(form,'quantity'),r=field(form,'risk');
  if(!Object.hasOwn(stock,material)||color!=='perso'&&!Object.hasOwn(stock[material],color)||!qty||! /^[1-9][0-9]{0,3}$/.test(qty)||!['0','1'].includes(r))return null;
  return {material,color,filament_ref:color==='perso'?null:stock[material][color],quantity:Number(qty),risk:r==='1'};
}
export async function signedIntake(keyText,{ref,ts,email,fdm,attachment}){
  if(typeof keyText!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(keyText))throw Error('intake_config');
  const bytes=Uint8Array.from(atob(keyText.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
  if(bytes.length!==32||b64url(bytes)!==keyText)throw Error('intake_config');
  const json=JSON.stringify({
    ref,ts,email,material:fdm.material,color:fdm.color,filament_ref:fdm.filament_ref,quantity:fdm.quantity,risk:fdm.risk,
    attachment_name:attachment?attachmentName(attachment.name):null,
    attachment_sha256:attachment?hex(await crypto.subtle.digest('SHA-256',await attachment.arrayBuffer())):null,
    attachment_size:attachment?.size??0
  });
  const envelope='v1.'+b64url(enc.encode(json));
  if(('X-Orbivia-Intake: '+envelope).length>998)throw Error('intake_header_size');
  const key=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature='sha256='+hex(await crypto.subtle.sign('HMAC',key,enc.encode(envelope)));
  return {envelope,signature};
}
