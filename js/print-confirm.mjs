import {PORTAL_ENDPOINT,PRINT_CONFIRM_PROD_ENABLED,WITHDRAWAL_ENABLED,RELAY_ENABLED,HOME_ENABLED} from './print-private-config.mjs?v=20261228-shipping';
const $=id=>document.getElementById(id),show=t=>$('state').textContent=t;
const money=c=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(c/100);
const match=location.hash.match(/^#([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/([A-Za-z0-9_-]{43})$/);
history.replaceState(null,'',location.pathname); // fragment never sent with initial HTTP request; no storage/telemetry
let quote=null,busy=false,closed=false,pending=false,decisionUnverified=false;
const retryStatus=document.createElement('button');retryStatus.type='button';retryStatus.className='secondary';retryStatus.textContent='Actualiser le statut';retryStatus.hidden=true;$('state').after(retryStatus);
const termsHash='492ce915472a318a18dcba8a6113aaa87c38ebc7fa186297bf9c6e9e0b016924';
const dateFr=value=>{let d=typeof value==='number'?new Date(value*1000):new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'Europe/Paris'}).format(d):''};
const ZERO_REVIEW_STAGES=new Set(['CLIENT_REVIEW','REFUSED','EXPIRED']);
const ZERO_CONFIRMED_STAGES=new Set(['NO_PAYMENT_REQUIRED','FABRICATION_MANDATE','FABRICATION_STARTED','QC_REQUIRED','PICKUP_READY','PICKUP_COLLECTED']);
const zeroCheckoutFields=['checkout_url','checkout_expires','checkout_session_id','payment_pending_reconciliation'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function request(op,body={},maxPolls=30){
 const requestId=crypto.randomUUID(),payload=JSON.stringify({uuid:match[1],...body});
 for(let i=0;i<maxPolls;i++){
 let response;try{response=await fetch(new URL('/print/'+op,PORTAL_ENDPOINT),{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','Authorization':'Bearer '+match[2],'X-Orbivia-Request-ID':requestId},body:payload,signal:AbortSignal.timeout(op==='review'?8000:15000)})}catch(e){if(!['review','asset'].includes(op)||i>=2)throw e;await sleep(1000*(i+1));continue}
 if(['review','asset'].includes(op)&&[429,502,503,504].includes(response.status)&&i<3){await sleep(1000*(i+1));continue;}
 if(response.status===202){let p=await response.json();if(p.test!==false||p.pending!==true)throw Error('response');await sleep(2000);continue;}
 if(!response.ok)throw Error('rejected');
 return op==='asset'?response.blob():response.json();
 }
 throw Error('uncertain');
}
function update(){
 $('primary').disabled=busy||closed||pending||!$('destination').checked||!$('accept').checked;
 $('refuse').disabled=busy||closed||pending;$('quote').disabled=busy;$('terms').disabled=busy;retryStatus.disabled=busy;
}
function setMode(mode){$('acceptance').hidden=mode!=='review';$('primary').hidden=mode!=='review';$('refuse').hidden=mode!=='review';$('pay').hidden=mode!=='pay';retryStatus.hidden=mode!=='pending';closed=mode!=='review';update()}
function verify(q){
 if(q?.test===true){
  if(q.uuid!==match[1]||q.amount_cents!==0||q.delivery_mode!=='pickup'||q.destination?.country!=='FR'||q.destination.city!=='Wattignies'||!dateFr(q.expiry)||(!dateFr(q.lead_time)&&q.lead_time!=='Recette sans engagement')||!['TEST_CLIENT_REVIEW','TEST_ZERO_ACCEPTED','TEST_REFUSED','TEST_EXPIRED','TEST_PERSONAL_READY'].includes(q.stage)||!['quote_fingerprint','quote_sha256','terms_sha256','destination_sha256'].every(k=>/^[a-f0-9]{64}$/.test(q[k]??'')))throw Error('test response');
  if(quote&&(quote.test!==true||['quote_fingerprint','quote_sha256','terms_sha256','destination_sha256','amount_cents'].some(k=>q[k]!==quote[k])))throw Error('new quote');
  return q;
 }
 if(quote?.test===true)throw Error('mode changed');
 if(!q||q.test!==false||q.uuid!==match[1]||!Number.isSafeInteger(q.amount_cents)||q.amount_cents<0||q.terms_sha256!==termsHash||!['pickup',...(RELAY_ENABLED?['relay']:[]),...(HOME_ENABLED?['home']:[])].includes(q.delivery_mode)||!q.destination||q.destination.country!=='FR'||(q.delivery_mode==='pickup'&&q.destination.city!=='Wattignies')||!dateFr(q.expiry)||!dateFr(q.lead_time))throw Error('response');
 if(q.amount_cents===0){const yes=ZERO_CONFIRMED_STAGES.has(q.stage);if(q.delivery_mode!=='pickup'||zeroCheckoutFields.some(k=>k in q)||(!ZERO_REVIEW_STAGES.has(q.stage)&&!yes)||(yes?(q.funding_kind!=='NO_PAYMENT_REQUIRED'||q.order_confirmed!==true):(q.funding_kind!==undefined||q.order_confirmed===true)))throw Error('zero response');}else if(q.stage==='NO_PAYMENT_REQUIRED'||q.funding_kind==='NO_PAYMENT_REQUIRED')throw Error('response');
 if(q.delivery_mode!=='pickup'&&(!['manufacturing_cents','transport_cents','packaging_cents','shipping_cents'].every(k=>Number.isSafeInteger(q[k])&&q[k]>=0)||q.manufacturing_cents<1||q.transport_cents<1||q.shipping_cents!==q.transport_cents+q.packaging_cents||q.amount_cents!==q.manufacturing_cents+q.shipping_cents))throw Error('response');
 if(quote&&(q.quote_fingerprint!==quote.quote_fingerprint||q.quote_sha256!==quote.quote_sha256||q.terms_sha256!==quote.terms_sha256||q.destination_sha256!==quote.destination_sha256||q.amount_cents!==quote.amount_cents))throw Error('new quote');
 return q
}
function render(q){
 quote=verify(q);const ref=typeof q.reference==='string'?q.reference.replace(/^PRINT-/,'').slice(0,8):'';
 $('reference').textContent='Devis '+ref+' · v'+q.version;$('price').textContent=money(q.amount_cents);
 const d=q.destination,mode=q.delivery_mode;
 $('shipping-included').hidden=$('shipping-breakdown').hidden=mode==='pickup';
 if(mode!=='pickup'){
  $('shipping-included').textContent='Livraison et emballage inclus (prix fixe) : '+money(q.shipping_cents);
  $('shipping-breakdown').textContent='Fabrication '+money(q.manufacturing_cents)+' · Frais de transport '+money(q.transport_cents)+' · Emballage '+money(q.packaging_cents)+' · Aucun supplément de transport après acceptation du devis.';
 }
 $('delivery-title').textContent=mode==='pickup'?'Retrait gratuit à Wattignies':mode==='relay'?'Point relais':'Livraison à domicile';
 $('delivery').textContent=[mode==='relay'?d.relay_name:mode==='home'?d.recipient:'',d.address,mode==='home'?d.complement:'',d.postcode+' '+d.city,mode==='pickup'?'Sur rendez-vous':''].filter(Boolean).join(' · ');
 $('deadline').textContent=q.test===true&&q.lead_time==='Recette sans engagement'?q.lead_time:(mode==='pickup'?'Disponible au plus tard le ':'Livraison prévue au plus tard le ')+dateFr(q.lead_time);$('expiry').textContent='Devis valable jusqu’au '+dateFr(q.expiry);$('notice').textContent=q.notice;$('review').hidden=false;
 if(q.test===true){
  $('reference').textContent='TEST · '+ref+' · v'+q.version;
  $('primary').textContent='Accepter le devis TEST · '+money(0);
  $('withdrawal').hidden=true;
  $('terms').textContent='Télécharger les conditions TEST';
  $('accept').parentElement.lastChild.textContent=' J’accepte ce devis et les conditions de recette TEST.';
  $('notice').textContent='Recette gratuite non contractuelle. Aucun paiement, facture ou lancement automatique. '+q.notice;
  if(q.stage==='TEST_CLIENT_REVIEW'){setMode('review');show('Vérifiez votre devis de recette à 0 €.');return}
  setMode('closed');show(q.stage==='TEST_ZERO_ACCEPTED'||q.stage==='TEST_PERSONAL_READY'?'Devis TEST accepté. Aucun paiement effectué.':q.stage==='TEST_REFUSED'?'Devis TEST refusé.':'Devis TEST expiré.');return;
 }
 const priceLabel=$('price-label');if(priceLabel)priceLabel.textContent=q.amount_cents===0?'Montant total':'Montant total à payer';$('primary').textContent=(q.amount_cents===0?'Confirmer la commande · ':'Commander avec obligation de paiement · ')+money(q.amount_cents);$('withdrawal').hidden=!WITHDRAWAL_ENABLED;
 if(q.stage==='CLIENT_REVIEW'){setMode('review');show('Vérifiez votre devis et confirmez votre commande.');return}
 if(q.amount_cents===0&&ZERO_CONFIRMED_STAGES.has(q.stage)){pending=false;setMode('closed');show(q.stage==='PICKUP_COLLECTED'?'Commande retirée. Aucun paiement requis.':q.stage==='PICKUP_READY'?'Commande prête au retrait. Aucun paiement requis.':q.stage==='QC_REQUIRED'?'Fabrication terminée, contrôle qualité en cours. Aucun paiement requis.':'Commande confirmée. Aucun paiement requis.');return}
 if(q.stage==='CONSENT_RECORDED'){pending=true;setMode('pending');show('Devis accepté. Préparation du paiement en cours…');return}
 if(q.stage==='CHECKOUT_OPEN'&&q.payment_pending_reconciliation===true){pending=true;setMode('pending');show('Vérification du paiement en cours…');return}
 if(q.stage==='CHECKOUT_OPEN'){
  let u;try{u=new URL(q.checkout_url)}catch{}if(!u||u.protocol!=='https:'||u.hostname!=='checkout.stripe.com'||!/^\/[cg]\/pay\/cs_live_[A-Za-z0-9_]+$/.test(u.pathname)||u.username||u.password||u.port||u.search||!Number.isFinite(q.checkout_expires)||q.checkout_expires<=Date.now()/1000){pending=true;setMode('pending');show('Vérification du lien de paiement en cours. Aucun paiement ne doit être effectué pour le moment.');return}
  $('pay').href=u.href;$('pay').textContent='Payer '+money(q.amount_cents)+' en toute sécurité';setMode('pay');show('Devis accepté. Le paiement peut être effectué.');return
 }
 setMode('closed');show(q.stage==='REFUSED'?'Devis refusé. Aucun paiement.':q.stage==='EXPIRED'?'Ce devis a expiré. Contactez Orbivia.':q.stage==='PAYMENT_REVIEW'?'Paiement en cours de vérification. Ne payez pas une seconde fois.':q.stage==='QC_REQUIRED'?'Fabrication terminée, contrôle qualité en cours.':q.stage==='DELIVERED'?'Livraison confirmée par le transporteur.':q.stage==='SHIPPED'?'Commande remise au transporteur. Consultez votre messagerie pour le suivi.':['PACKING_REVIEW','LABEL_READY','LABEL_PENDING_REVIEW'].includes(q.stage)?'Commande en préparation pour l’expédition.':'Commande enregistrée. Consultez votre messagerie pour la suite.');
}
const common=()=>({quote_fingerprint:quote.quote_fingerprint,terms_sha256:quote.terms_sha256,destination_sha256:quote.destination_sha256});
async function asset(kind){
 if(!quote||busy)return;busy=true;update();
 try{const blob=await request('asset',{kind});if(blob.type!=='application/pdf')throw Error('asset');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==(kind==='quote'?quote.quote_sha256:quote.terms_sha256))throw Error('asset');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=quote.test===true?(kind==='quote'?'TEST-Devis-Orbivia.pdf':'TEST-Conditions-Orbivia.pdf'):(kind==='quote'?'Devis-Orbivia.pdf':'CGV-Orbivia-V02.pdf');a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);show('Document disponible.')}
 catch{show('Document indisponible. Contactez Orbivia si nécessaire.')}finally{busy=false;update()}
}
const checkoutPending=q=>q.stage==='CONSENT_RECORDED'||q.stage==='CHECKOUT_OPEN'&&(q.payment_pending_reconciliation===true||$('pay').hidden);
async function readStatus(){const q=verify(await request('review',{},3));
 if(decisionUnverified&&(q.stage==='CLIENT_REVIEW'||q.stage==='TEST_CLIENT_REVIEW')){pending=true;setMode('pending');show('Vérification de votre demande en cours. Ne la confirmez pas de nouveau.');return false}
 decisionUnverified=false;pending=false;render(q);return !checkoutPending(q);}
async function waitCheckout(){const deadline=Date.now()+65000;while(Date.now()<deadline){await sleep(5000);try{if(await readStatus())return}catch{}}
 pending=true;setMode('pending');show(decisionUnverified?'Vérification de votre demande en cours. Actualisez le statut sans confirmer à nouveau.':'Devis accepté. Le paiement est en préparation. Actualisez le statut pour récupérer le lien.');}
async function reconcileDecision(){decisionUnverified=true;pending=true;setMode('pending');show('Vérification de votre demande en cours…');try{if(await readStatus())return}catch{}await waitCheckout()}
retryStatus.addEventListener('click',async()=>{if(busy||!match)return;busy=true;update();try{if(!await readStatus())await waitCheckout()}catch{setMode('pending');show(decisionUnverified?'Vérification de votre demande en cours. Actualisez ultérieurement, sans confirmer à nouveau.':'Statut momentanément indisponible. Actualisez dans quelques instants.')}finally{busy=false;update()}});
for(const k of ['quote','terms'])$(k).addEventListener('click',()=>asset(k));
for(const k of ['destination','accept'])$(k).addEventListener('change',update);
$('primary').addEventListener('click',async()=>{
 if(!quote||$('primary').disabled)return;busy=true;pending=true;setMode('pending');show('Enregistrement de votre accord…');
 try{const r=await request('confirm',{...common(),confirm_destination:true,accept_terms:true,confirm_amount_cents:quote.amount_cents});if(quote.test===true){if(r.test!==true||r.state!=='TEST_ZERO_ACCEPTED'||r.amount_cents!==0||r.recorded!==true||r.no_charge!==true)throw Error('response');pending=false;render(await request('review'));return}
 if(quote.amount_cents===0){if(r.test!==false||r.state!=='NO_PAYMENT_REQUIRED'||r.checkout_pending!==false||r.amount_cents!==0||r.order_confirmed!==true||zeroCheckoutFields.some(k=>k in r))throw Error('response');pending=false;setMode('closed');show('Commande confirmée. Aucun paiement requis.');return}
 if(r.test!==false||r.state!=='CONSENT_RECORDED'||r.checkout_pending!==true||r.amount_cents!==quote.amount_cents)throw Error('response');decisionUnverified=true;show('Devis accepté. Préparation du paiement…');await waitCheckout()}
 catch{await reconcileDecision()}finally{busy=false;update()}
});
$('refuse').addEventListener('click',async()=>{
 if(!quote||busy||closed||!confirm('Refuser cette version du devis ?'))return;busy=true;setMode('closed');
 try{const r=await request('refuse',{...common(),confirm_refusal:true});if(quote.test===true){if(r.test!==true||r.state!=='TEST_REFUSED'||r.recorded!==true)throw Error('response');show('Devis TEST refusé. Aucun paiement.');return}if(r.test!==false||r.state!=='REFUSED'||r.recorded!==true)throw Error('response');show('Devis refusé. Aucun paiement.')}
 catch{await reconcileDecision()}finally{busy=false;update()}
});
if(PRINT_CONFIRM_PROD_ENABLED&&match){busy=true;update();try{if(!await readStatus())await waitCheckout()}catch{setMode('pending');show('Devis momentanément indisponible. Actualisez le statut ou vérifiez le lien reçu par e-mail.')}finally{busy=false;update()}}else show('Lien de devis indisponible.');
