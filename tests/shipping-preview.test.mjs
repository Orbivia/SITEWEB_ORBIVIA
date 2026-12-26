import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SHIPPING_PREVIEW_ENABLED,SHIPPING_V3_DIRECT_ENABLED,shippingSelection} from '../js/shipping-preview-config.mjs';
const page=readFileSync(new URL('../impression-3d-lille.html',import.meta.url),'utf8');
test('Livraison : brouillon OFF, ancien parcours retrait inchangé même si manipulation DOM',()=>{
 assert.equal(SHIPPING_PREVIEW_ENABLED,false);assert.equal(SHIPPING_V3_DIRECT_ENABLED,false);
 for(const v of ['delivery','pickup','other',null]){
  assert.deepEqual(shippingSelection(false,v,'home'),{mode:'pickup',preference:'pickup',directEligible:true,summary:''});
 }
 assert.match(page,/<fieldset id="shipping-box" hidden disabled>/);
 assert.doesNotMatch(page,/<input[^>]+(?:name="address"|name="postal_code"|name="shipping_cents")/);
 assert.match(page,/<input type="hidden" name="fulfilment_mode" id="send-fulfilment" disabled>/);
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

test('V3 direct requires both flags and exact delivery preference; legacy pickup never emits fields',()=>{
 assert.equal(shippingSelection(false,'delivery','home',true).mode,'pickup');
 assert.equal(shippingSelection(true,'delivery','relay',true).directEligible,true);
 assert.equal(shippingSelection(true,'delivery','unknown',true).preference,'undecided');
 assert.equal(shippingSelection(true,'pickup','relay',true).mode,'pickup');
 assert.match(page,/shippingOn&&SHIPPING_V3_DIRECT_ENABLED&&directReady/);
 assert.match(page,/el\('send-fulfilment'\)\.disabled=el\('send-shipping-preference'\)\.disabled=!signedShipping/);
});
