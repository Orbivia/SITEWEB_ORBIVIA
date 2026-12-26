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
// Candidate V3, explicitly gated by Worker env. Legacy v2 has no delivery
// preference and stays pickup. Invalid/partial/new fields never downgrade to v2.
export function validatedFulfilment(form,enabled=false){
 const supplied=form.has('fulfilment_mode')||form.has('shipping_preference');
 if(!supplied)return {version:2};
 if(enabled!==true)return null;
 const mode=field(form,'fulfilment_mode'),preference=field(form,'shipping_preference');
 if(mode==='pickup'&&preference==='pickup')return {version:3,fulfilment_mode:mode,shipping_preference:preference};
 if(mode==='delivery'&&['relay','home','undecided'].includes(preference))return {version:3,fulfilment_mode:mode,shipping_preference:preference};
 return null;
}
function exactFulfilment(f){
 if(f?.version===2&&Object.keys(f).length===1)return {};
 if(f?.version!==3||Object.keys(f).length!==3)throw Error('intake_fulfilment');
 const {fulfilment_mode:m,shipping_preference:p}=f;
 if(!(m==='pickup'&&p==='pickup'||m==='delivery'&&['relay','home','undecided'].includes(p)))throw Error('intake_fulfilment');
 return {fulfilment_mode:m,shipping_preference:p};
}
function decodeKey(text,size){
  if(typeof text!=='string'||! /^[A-Za-z0-9_-]+$/.test(text)||text.length!==Math.ceil(size*8/6))throw Error('intake_config');
  const padding='='.repeat((4-text.length%4)%4);
  const bytes=Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')+padding),c=>c.charCodeAt(0));
  if(bytes.length!==size||b64url(bytes)!==text)throw Error('intake_config');
  return bytes;
}
export async function signedIntake(privateText,publicText,{ref,ts,email,fdm,attachment,fulfilment={version:2}}){
  // RFC 8410: Ed25519 PKCS#8 DER (48 bytes), raw public key (32 bytes).
  const privateBytes=decodeKey(privateText,48),publicBytes=decodeKey(publicText,32);
  const json=JSON.stringify({
    ref,ts,email,material:fdm.material,color:fdm.color,filament_ref:fdm.filament_ref,quantity:fdm.quantity,risk:fdm.risk,
    attachment_name:attachment?attachmentName(attachment.name):null,
    attachment_sha256:attachment?hex(await crypto.subtle.digest('SHA-256',await attachment.arrayBuffer())):null,
    attachment_size:attachment?.size??0,
    ...exactFulfilment(fulfilment)
  });
  const envelope='v'+fulfilment.version+'.'+b64url(enc.encode(json));
  if(('X-Orbivia-Intake: '+envelope).length>998)throw Error('intake_header_size');
  const key=await crypto.subtle.importKey('pkcs8',privateBytes,{name:'Ed25519'},false,['sign']);
  const verifier=await crypto.subtle.importKey('raw',publicBytes,{name:'Ed25519'},false,['verify']);
  const data=enc.encode(envelope);
  const signed=new Uint8Array(await crypto.subtle.sign('Ed25519',key,data));
  // A misconfigured public key must never label a signed message incorrectly.
  if(signed.length!==64||!await crypto.subtle.verify('Ed25519',verifier,signed,data))throw Error('intake_config');
  const keyId=hex(await crypto.subtle.digest('SHA-256',publicBytes));
  return {envelope,signature:'ed25519='+b64url(signed),keyId};
}
