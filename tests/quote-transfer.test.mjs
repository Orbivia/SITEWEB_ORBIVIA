import test from 'node:test';
import assert from 'node:assert/strict';
import { saveQuote, readQuote, clearQuote, QUOTE_KEY } from '../js/quote-transfer.mjs';
function storage() { const data = new Map(); return {getItem:k=>data.get(k) ?? null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}; }
test('le récapitulatif reste lisible jusqu’à sa suppression', () => {
 const s=storage(), report='Détail technique '.repeat(350);
 saveQuote(s,report,1000);
 assert.equal(readQuote(s,2000),report);
 assert.equal(readQuote(s,3000),report);
 clearQuote(s);
 assert.equal(readQuote(s,4000),'');
});
test('un récapitulatif expiré ou invalide ne préremplit pas une nouvelle demande',()=>{
 const s=storage();saveQuote(s,'Projet initial',1000);assert.equal(readQuote(s,1000+7200001),'');assert.equal(s.getItem(QUOTE_KEY),null);
 s.setItem(QUOTE_KEY,'invalid');assert.equal(readQuote(s),'');
 s.setItem(QUOTE_KEY,JSON.stringify({report:'Projet',created:'yesterday'}));assert.equal(readQuote(s),'');
});
test('un stockage bloqué déclenche le parcours de secours',()=>{
 assert.throws(()=>saveQuote({setItem(){throw new Error('blocked');}},'Projet'));
});
