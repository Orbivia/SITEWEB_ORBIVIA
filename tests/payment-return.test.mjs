import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const paths=['paiement-retour.html','paiement-annule.html','paiement-test-retour.html','paiement-test-annule.html'];
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Retours Stripe statiques : aucun paiement confirmé par URL, noindex et aucun traitement de données',()=>{
 const sitemap=read('sitemap.xml'),plan=read('plan-du-site.html');
 for(const path of paths){
  const html=read(path);
  const isTest=path.includes('-test-'),cancel=path.includes('annule');
  assert.match(html,/<meta name="robots" content="noindex,nofollow,noarchive">/);
  assert.match(html,/<meta name="referrer" content="no-referrer">/);
  assert.match(html,/default-src 'none'/);
  assert.doesNotMatch(html,/<script\b|<form\b|https?:\/\/|session_id|checkout_session_id|data-client|analytics|tracking|localStorage|sessionStorage/i);
  assert.equal((html.match(/<h1 /g)||[]).length,1);
  assert.match(html,/mailto:print@orbivia\.fr/);
  assert.doesNotMatch(html,/paiement (?:réussi|accepté|effectué avec succès|confirmé)|commande confirmée|aucun paiement n’a été effectué/i);
  assert.equal(html.includes('Recette TEST · Aucun débit réel'),isTest);
  assert.equal(html.includes('Reprendre votre commande'),cancel);
  if(cancel){assert.match(html,/lien de paiement dans l’e-mail de votre devis/);assert.match(html,/contactez-nous avant de réessayer/);}
  else{assert.match(html,/Cette page ne confirme pas le paiement/);assert.match(html,/e-mail après vérification/);}
  assert.ok(!sitemap.includes(path)&&!plan.includes(path),'hors index');
 }
});
