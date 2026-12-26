import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanContext} from '../js/contact-core.mjs';
import {failure} from '../js/delivery.mjs';

test('le contexte du projet est nettoyé et limité', () => {
  assert.equal(cleanContext(' test\n ',4),'test');
  assert.equal(cleanContext(null),'');
  assert.equal(cleanContext('A\x00B\x7fC'),'ABC');
});

test('une erreur propose la messagerie sans confirmer la transmission', () => {
  for (const reason of ['verification','incertain','relais']) {
    const message = failure(new Error(reason));
    assert.match(message,/messagerie/);
    assert.doesNotMatch(message,/Demande transmise/);
  }
});

test('la vitrine utilise le contact public Orbivia, sans modifier la livraison technique', async () => {
  const {readFileSync,readdirSync}=await import('node:fs');
  const root=new URL('../',import.meta.url);
  const pages=['index.html','contact.html','confidentialite.html','mentions-legales.html','conditions-prestations.html',
    ...readdirSync(new URL('projets/',root)).filter(n=>n.endsWith('.html')).map(n=>'projets/'+n)];
  for(const name of pages){
    const html=readFileSync(new URL(name,root),'utf8');
    assert.doesNotMatch(html,/pierre\.charlier@orbivia\.fr/i,name);
  }
  const home=readFileSync(new URL('index.html',root),'utf8');
  assert.match(home,/"email":"contact@orbivia\.fr"/);
  const contact=readFileSync(new URL('contact.html',root),'utf8');
  assert.match(contact,/action="mailto:contact@orbivia\.fr"/);
  assert.match(contact,/const basic='mailto:contact@orbivia\.fr\?subject=/);
  assert.match(contact,/href="mailto:contact@orbivia\.fr"/);
});
