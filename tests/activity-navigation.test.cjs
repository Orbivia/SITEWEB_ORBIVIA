const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const expectedProject=['/conception-electronique.html','/systemes-embarques.html','/prototypage-produit.html'];
const expectedDirect=['/accompagnement-reglementaire-ce.html','/impression-3d-lille.html','/realisations.html','/outils/','/contact.html'];
const navigationPages=[
 'index.html','404.html','contact.html','plan-du-site.html','realisations.html',
 'estimer-mon-projet.html','conditions-prestations.html','confidentialite.html','mentions-legales.html',
 ...expectedProject.map(p=>p.slice(1)),'accompagnement-reglementaire-ce.html','impression-3d-lille.html',
 'outils/index.html','outils/analyseur-3d/index.html','outils/classification/index.html','outils/connectivite/index.html','outils/etiquettes-tracabilite/index.html','outils/normes/index.html',
 ...['aegisrf','capsule','la-suite','luxohm','orbi','panoptes','photobooth','printleft','sensorforge','videobook','wombly'].map(p=>'projets/'+p+'.html')
];
test('menus segmentés: 3 sous-liens Project; Lab et Print directs; accès Réalisations/Outils/Contact préservés',()=>{
 for(const page of navigationPages){
  const nav=read(page).match(/<nav id="navigation"[^>]*>([\s\S]*?)<\/nav>/)?.[1];assert.ok(nav,page);
  const project=nav.match(/<details class="services-menu"[^>]*>([\s\S]*?)<\/details>/)?.[1];
  assert.match(project,/<summary class="nav-service" aria-label="Project : conception et développement">/,page);
  assert.match(project,/<strong class="nav-label">Project<\/strong><small class="nav-subtitle">Conception<\/small>/,page);
  assert.deepEqual([...project.matchAll(/href="([^"]+)"/g)].map(m=>m[1]),expectedProject,page);
  const direct=nav.slice(nav.indexOf('</details>')+10);
  assert.deepEqual([...direct.matchAll(/href="([^"]+)"/g)].map(m=>m[1]),expectedDirect,page);
  assert.match(direct,/<a href="\/accompagnement-reglementaire-ce.html" class="nav-service" aria-label="Lab : essais et conformité">/,page);
  assert.match(direct,/<strong class="nav-label">Lab<\/strong><small class="nav-subtitle">Essais et CE<\/small>/,page);
  assert.match(direct,/<a href="\/impression-3d-lille.html" class="nav-service" aria-label="Print : impression 3D">/,page);
  assert.match(direct,/<strong class="nav-label">Print<\/strong><small class="nav-subtitle">Impression 3D<\/small>/,page);
  assert.doesNotMatch(nav,/Orbivia Laser|>Laser</,page);
  assert.equal((nav.match(/class="nav-icon"[^>]+aria-hidden="true"/g)||[]).length,3,page);
 }
});
test('accueil: trois activités avec sous-titres FR et trois raccourcis mobiles',()=>{
 const home=read('index.html');
 const cards=home.match(/<section id="expertises"[^>]*>([\s\S]*?)<\/section>/)[1];
 assert.deepEqual([...cards.matchAll(/<h3><a href="([^"]+)">Orbivia ([^<]+)<\/a><\/h3>/g)].map(m=>[m[2],m[1]]),[
  ['Project','conception-electronique.html'],['Lab','accompagnement-reglementaire-ce.html'],['Print','impression-3d-lille.html']]);
 for(const text of ['Conception électronique, systèmes embarqués et développement produit','essais de préconformité','Impression 3D à la demande'])assert.ok(cards.includes(text),text);
 const shortcuts=home.match(/<nav class="home-universe-nav wrap"[^>]*>([\s\S]*?)<\/nav>/)[1];
 assert.deepEqual([...shortcuts.matchAll(/<strong>([^<]+)<\/strong>/g)].map(m=>m[1]),['Project','Lab','Print']);
 assert.doesNotMatch(cards+shortcuts,/Laser/);
});
test('les pages de prestation gardent leurs titres descriptifs et canoniques; Lab renvoie à l’audit existant',()=>{
 for(const [page,h1,brand] of [
  ['conception-electronique.html','Conception électronique','Project'],
  ['systemes-embarques.html','Systèmes embarqués','Project'],
  ['prototypage-produit.html','Prototypage produit','Project'],
  ['accompagnement-reglementaire-ce.html','Essais et marquage CE','Lab']]){
  const html=read(page);assert.ok(html.includes('https://orbivia.fr/'+page),page);
  assert.ok(html.includes('<p class="service-universe">Orbivia '+brand+'</p><h1 id="titre">'+h1),page);
 }
 const lab=read('accompagnement-reglementaire-ce.html');
 assert.match(lab,/href="conception-electronique.html#audit-pcb"/);
 assert.match(read('conception-electronique.html'),/id="audit-pcb"/);
 assert.match(lab,/Le laboratoire réalise les essais prévus/);
});
