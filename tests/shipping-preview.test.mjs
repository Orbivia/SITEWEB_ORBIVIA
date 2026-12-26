import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SHIPPING_PREVIEW_ENABLED,shippingSelection} from '../js/shipping-preview-config.mjs';
const page=readFileSync(new URL('../impression-3d-lille.html',import.meta.url),'utf8');
test('Livraison : brouillon OFF, ancien parcours retrait inchangé même si manipulation DOM',()=>{
 assert.equal(SHIPPING_PREVIEW_ENABLED,false);
 for(const v of ['delivery','pickup','other',null]){
  assert.deepEqual(shippingSelection(false,v,'home'),{mode:'pickup',preference:'pickup',directEligible:true,summary:''});
 }
 assert.match(page,/<fieldset id="shipping-box" hidden disabled>/);
 assert.doesNotMatch(page,/<input[^>]+(?:name="address"|name="postal_code"|name="shipping_cents")/);
 assert.doesNotMatch(page,/<input[^>]+name="fulfilment_mode"[^>]+form="fdm-send"/);
});
test('Livraison brouillon ON : préférence validée, aucun prix de port et envoi signé v2 fermé',()=>{
 for(const pref of ['relay','home','undecided','adversary','<x>']){
  const s=shippingSelection(true,'delivery',pref);
  assert.equal(s.mode,'delivery');assert.equal(s.directEligible,false);
  assert.match(s.summary,/Livraison en France métropolitaine \(sur devis\)/);
  assert.doesNotMatch(s.summary,/<x>|adversary|\d+\s*€/);
 }
 assert.equal(shippingSelection(true,'pickup','home').directEligible,true);
 assert.match(page,/ready&&directDeliveryEnabled&&shipping.directEligible/);
 assert.match(page,/Estimation fabrication · Hors livraison/);
 assert.match(page,/Frais de livraison et d’emballage calculés au devis/);
});
