// Compteurs limités à la page ouverte. Aucune persistance ni requête réseau.
(()=>{
 const counts=Object.create(null);
 function count(action){
  counts[action]=(counts[action]||0)+1;
  window.dispatchEvent(new CustomEvent('orbivia:conversion',{detail:{action,total:counts[action]}}));
 }
 document.addEventListener('click',e=>{
  const a=e.target.closest('a[href]');if(!a)return;
  if(a.protocol==='mailto:')return count('courriel');
  if(a.origin!==location.origin)return;
  if(a.pathname==='/estimer-mon-projet.html')count('ouvrir_estimateur');
  else if(a.pathname==='/contact.html')count(a.textContent.toLowerCase().includes('devis')?'devis':'contact');
 },true);
 const result=document.getElementById('result');
 if(result&&document.getElementById('estimate-form')){
  let shown=!result.hidden;
  new MutationObserver(()=>{if(!result.hidden&&!shown)count('estimation_affichee');shown=!result.hidden}).observe(result,{attributes:true,attributeFilter:['hidden']});
 }
 document.addEventListener('orbivia:transmis',()=>count('demande_transmise'));
})();
