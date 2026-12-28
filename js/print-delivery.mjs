import {PORTAL_ENDPOINT,RELAY_ENABLED,HOME_ENABLED} from './print-private-config.mjs?v=20261228-shipping';
const $=id=>document.getElementById(id), show=t=>$('state').textContent=t;
const match=location.hash.match(/^#([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/([A-Za-z0-9_-]{43})$/);
history.replaceState(null,'',location.pathname);
let proposal=null,busy=false;
const hex=/^[0-9a-f]{64}$/,postal=/^(?:0[1-9]|[1-8][0-9]|9[0-5])[0-9]{3}$/, safe=(s,n,empty=false)=>typeof s==='string'&&s===s.trim()&&s.length<=n&&(empty||s.length)&&!/[\x00-\x1f\x7f]/.test(s);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function request(op,body={}){
 const rid=crypto.randomUUID(),json=JSON.stringify({uuid:match[1],...body});
 for(let i=0;i<30;i++){
 const response=await fetch(new URL('/print/'+op,PORTAL_ENDPOINT),{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','Authorization':'Bearer '+match[2],'X-Orbivia-Request-ID':rid},body:json,signal:AbortSignal.timeout(15000)});
 if(response.status===202){const p=await response.json();if(p.test!==false||p.pending!==true)throw Error('response');await pause(2000);continue}
 if(!response.ok)throw Error('response');return response.json();
 }throw Error('uncertain');
}
function render(q){
 if(q?.test!==false||q.uuid!==match[1]||!hex.test(q.proposal_fingerprint??'')||!postal.test(q.postcode??'')||!Number.isSafeInteger(q.expiry)||q.expiry<=Date.now()/1000||!Array.isArray(q.options)||!(q.method==='relay'&&RELAY_ENABLED||q.method==='home'&&HOME_ENABLED)||q.options.length>8||q.method==='relay'&&!q.options.length||q.method==='home'&&q.options.length)throw Error('response');
 for(const item of q.options){
  if(typeof item.relay_ref!=='string'||!/^[1-9][0-9]{0,19}$/.test(item.relay_ref)||!safe(item.relay_name,120)||!safe(item.carrier,40)||!safe(item.address,160)||!safe(item.city,100)||item.postcode!==q.postcode)throw Error('response');
  const label=document.createElement('label'),radio=document.createElement('input'),content=document.createElement('span'),name=document.createElement('strong'),desc=document.createElement('small');
  radio.type='radio';radio.name='relay';radio.required=true;radio.value=item.relay_ref;name.textContent=item.relay_name;desc.textContent=item.carrier+' · '+item.address+' · '+item.postcode+' '+item.city;
  content.append(name,desc);label.append(radio,content);$('relay-options').append(label);
 }
 $('relay-card').hidden=q.method!=='relay';$('postcode').value=q.postcode;$('postcode').readOnly=q.method==='home';
 $('recipient-info').textContent=q.method==='relay'?'Le transporteur demande aussi votre adresse réelle (distincte de celle du point relais).':'Adresse de livraison, utilisée uniquement pour ce dossier.';
 proposal=q;$('delivery-form').hidden=false;show('Indiquez votre destination. Vous recevrez ensuite un devis complet.');
}
const normalPhone=value=>{let v=value.trim().replace(/[\s.()-]/g,'');if(/^0[1-9][0-9]{8}$/.test(v))v='+33'+v.slice(1);return /^\+33[1-9][0-9]{8}$/.test(v)?v:''};
$('delivery-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!proposal||busy||!e.currentTarget.reportValidity())return;
 const value=id=>$(id).value.trim(),phone=normalPhone(value('phone'));
 if(!phone){$('phone').setCustomValidity('Numéro français valide, par exemple 06 12 34 56 78');$('phone').reportValidity();return}
 const b={proposal_fingerprint:proposal.proposal_fingerprint,recipient:value('recipient'),phone,recipient_address_line_1:value('street'),recipient_house_number:value('house'),recipient_postcode:value('postcode'),recipient_city:value('city'),recipient_complement:value('complement')};
 if(proposal.method==='relay')b.relay_ref=e.currentTarget.querySelector('input[name=relay]:checked')?.value;
 if(!safe(b.recipient,100)||!safe(b.recipient_address_line_1,130)||!safe(b.recipient_house_number,20)||!postal.test(b.recipient_postcode)||!safe(b.recipient_city,100)||!safe(b.recipient_complement,100,true)||proposal.method==='home'&&b.recipient_postcode!==proposal.postcode||proposal.method==='relay'&&!proposal.options.some(o=>o.relay_ref===b.relay_ref)){show('Vérifiez les coordonnées saisies.');return}
 busy=true;$('go').disabled=true;show('Enregistrement en cours…');
 try{const r=await request('delivery_choose',b);if(r?.test!==false||r.state!=='DESTINATION_RECORDED'||r.recorded!==true)throw Error('response');$('delivery-form').reset();$('delivery-form').hidden=true;show('Destination enregistrée. Orbivia vous enverra le devis avec le prix total de livraison fixe. Aucun paiement à ce stade.')}
 catch{$('delivery-form').hidden=true;show('Enregistrement non confirmé. Contactez Orbivia avant de recommencer.')}
});
$('phone').addEventListener('input',()=> $('phone').setCustomValidity(''));
if(match&&(RELAY_ENABLED||HOME_ENABLED)){try{render(await request('delivery_review'))}catch{show('Lien de livraison indisponible ou expiré. Contactez Orbivia.')}}else show('Lien de livraison indisponible.');
