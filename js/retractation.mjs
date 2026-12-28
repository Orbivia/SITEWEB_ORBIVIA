import {deliveryEnabled,sendRequest,failure} from './private-intake.mjs';
import {WITHDRAWAL_ENABLED} from './print-private-config.mjs?v=20261228-invite';
const form=document.querySelector('#withdrawal-form'), review=document.querySelector('#review'), preview=document.querySelector('#preview'), confirm=document.querySelector('#confirm'), edit=document.querySelector('#edit'), feedback=document.querySelector('#feedback'), received=document.querySelector('#received'), download=document.querySelector('#download');
form.hidden=!(WITHDRAWAL_ENABLED&&deliveryEnabled());
let pending=false, uncertain=false, record='';
const declaration='Je vous notifie par la présente ma rétractation du contrat indiqué ci-dessous.';
const format=({name,contract,email})=>[declaration,'Nom : '+name,'Contrat : '+contract,'E-mail : '+email].join('\n');
const values=()=>({name:form.elements.name.value.trim(),contract:form.elements.commande.value.trim(),email:form.elements.email.value.trim()});
const lock=(v)=>{for(const n of ['name','commande','email'])form.elements[n].readOnly=v; preview.hidden=v;review.hidden=!v;};
form.addEventListener('submit',e=>{e.preventDefault();if(form.hidden||pending||uncertain||record||!form.reportValidity()||!review.hidden||!values().name||!values().contract)return;document.querySelector('#statement').textContent=format(values());lock(true);review.focus();});
edit.addEventListener('click',()=>{if(!pending&&!uncertain&&!record)lock(false);});
confirm.addEventListener('click',async()=>{if(form.hidden||pending||uncertain||record||review.hidden)return;pending=true;confirm.disabled=true;edit.disabled=true;form.elements.confirmation.value='oui';feedback.textContent='Transmission en cours…';
try{const result=await sendRequest(form,'retractation',{details:true});const r=result.receipt,v=values();
if(!r||r.ref!==result.ref||typeof r.submittedAt!=='string'||!Number.isFinite(Date.parse(r.submittedAt))||r.contract!==v.contract||r.email!==v.email||r.name!==v.name||r.declaration!==declaration)throw Error('incertain');
record=['Orbivia - Déclaration de rétractation','Référence : '+r.ref,'Date et heure UTC : '+r.submittedAt,'',format(r)].join('\n');
document.querySelector('#receipt').textContent=record;review.hidden=true;received.hidden=false;feedback.textContent='Déclaration transmise. Téléchargez votre preuve ; l’accusé vous sera adressé séparément.';received.focus();
}catch(e){uncertain=e?.message==='incertain';feedback.textContent=failure(e)+' Votre droit de transmettre la déclaration par e-mail demeure.';confirm.disabled=uncertain;edit.disabled=uncertain;}
finally{pending=false;form.elements.confirmation.value='';}
});
download.addEventListener('click',()=>{if(!record)return;const url=URL.createObjectURL(new Blob([record],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='orbivia-retractation.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);});

