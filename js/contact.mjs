import { readQuote } from './quote-transfer.mjs?v=20261021-devis';
import { cleanContext } from './contact-core.mjs?v=20261214';
const form = document.querySelector('#contact-form');
const params = new URLSearchParams(location.search);
const project = cleanContext(params.get('projet'));
if (project) {
  document.querySelector('#project-reference').value = project;
  const context = document.querySelector('#project-context');
  context.textContent = 'Votre demande fait référence au projet : ' + project;
  context.hidden = false;
}
document.querySelector('#contact-source').value = project ? 'Fiche projet : ' + project : 'Page contact Orbivia';
if (params.get('estimation') === '1') {
  let quote = '';
  try { quote = readQuote(sessionStorage); } catch {}
  if (quote) {
    const reportField = document.querySelector('#quote-report');
    reportField.value = quote; reportField.disabled = false;
    document.querySelector('#quote-context').hidden = false;
    document.querySelector('#contact-source').value = 'Estimateur Orbivia';
    document.querySelector('label[for="contact-message"]').textContent = 'Une précision à ajouter ? (facultatif)';
    const message = document.querySelector('#contact-message');
    message.required = false; message.minLength = 0;
    message.placeholder = 'Une contrainte, une question ou un détail supplémentaire…';
    document.querySelector('#message-help').textContent = 'Votre projet est déjà décrit dans le récapitulatif joint.';
  } else {
    const notice = document.querySelector('#quote-transfer-feedback');
    notice.textContent = 'Le récapitulatif n’est plus disponible dans cet onglet. Revenez à l’estimateur ou décrivez votre projet ci-dessous.';
    notice.hidden = false;
  }
}
function callbackUI() {
  const callback = form.elements.retour.value === 'rappel';
  document.querySelector('#contact-phone').required = callback;
  document.querySelector('#phone-optional').hidden = callback;
  document.querySelector('#callback-slot').hidden = !callback;
}
form.addEventListener('change', callbackUI);
callbackUI();

const draft=document.querySelector('#contact-draft');
const draftText=document.querySelector('#contact-draft-text');
const openMail=document.querySelector('#contact-open-mail');
const copyStatus=document.querySelector('#contact-copy-status');
const download=document.querySelector('#download-mail');
const guide=document.querySelector('#draft-guide');
function invalidateDraft(){
 draft.hidden=true;
 if(download.hasAttribute('href'))URL.revokeObjectURL(download.href);
 download.removeAttribute('href');
 openMail.removeAttribute('href');
 draftText.value='';
 copyStatus.textContent='';
 document.querySelector('#contact-message').setCustomValidity('');
}
form.addEventListener('input',invalidateDraft);
form.addEventListener('change',invalidateDraft);
form.hidden=false;
form.addEventListener('submit', event=>{
 event.preventDefault();
 if(!form.reportValidity())return;
 const v=Object.fromEntries(new FormData(form));
 if(!v.message.trim()&&!v.estimation?.trim()){
  const field=document.querySelector('#contact-message');
  field.setCustomValidity('Décrivez votre besoin ou complétez le récapitulatif.');
  field.reportValidity();return;
 }
 invalidateDraft();
 const lines=['Bonjour,',''];
 if(v.message?.trim()) lines.push(v.message.trim(),'');
 if(v.estimation?.trim())lines.push('Estimation indicative :',v.estimation.trim(),'');
 if(v.projet_reference)lines.push('Projet : '+cleanContext(v.projet_reference));
 if(v.name?.trim())lines.push('Prénom / entreprise : '+cleanContext(v.name,100));
 lines.push('E-mail : '+cleanContext(v.email,254));
 if(v.telephone?.trim())lines.push('Téléphone : '+cleanContext(v.telephone,40));
 if(v.retour==='rappel')lines.push('Je souhaite être rappelé.'+(v.disponibilites?.trim()?' Disponibilités : '+cleanContext(v.disponibilites,180):''));
 lines.push('','Merci.');
 const body=lines.join('\r\n');
 draftText.value=body;
 const basic='mailto:pierre.charlier@orbivia.fr?subject='+encodeURIComponent('Orbivia — Demande de devis');
 const encoded=basic+'&body='+encodeURIComponent(body.toWellFormed?body.toWellFormed():body);
 const long=encoded.length>1800;
 openMail.href=long?basic:encoded;
 openMail.textContent=long?'Ouvrir un e-mail vide ↗':'Ouvrir ma messagerie ↗';
 guide.textContent=long?'Message long. Téléchargez le brouillon complet ou copiez le texte avant d’ouvrir un e-mail vide.':'';
 guide.hidden=!long;
 const base64=btoa(String.fromCharCode(...new TextEncoder().encode(body)));
 const eml=['X-Unsent: 1','To: pierre.charlier@orbivia.fr','Subject: Orbivia - Demande de devis',
  'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
  ...base64.match(/.{1,76}/g),''].join('\r\n');
 download.href=URL.createObjectURL(new Blob([eml],{type:'message/rfc822'}));
 if(long)openMail.parentElement.prepend(download);
 else openMail.parentElement.append(download);
 draft.hidden=false;draft.focus();
});
document.querySelector('#contact-copy-draft').addEventListener('click',async()=>{
 try {await navigator.clipboard.writeText(draftText.value);copyStatus.textContent='Texte copié.';}
 catch{draftText.focus();draftText.select();copyStatus.textContent='Texte sélectionné. Choisissez « Copier » ou utilisez Ctrl+C ou Cmd+C.';}
});
