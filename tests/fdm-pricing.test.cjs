const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync(require('node:path').join(__dirname,'../impression-3d-lille.html'),'utf8');
const {compute,bounds,colors,mats,paletteFor,defaultColor,colorDetails,hasStockBadge,displayColorName,displayColorRef}=require('node:vm').runInNewContext(
 src.slice(src.indexOf('const colors='),src.indexOf('const limitBytes='))+
 src.slice(src.indexOf('const machineRate='),src.indexOf('function stl('))+
 '({compute,bounds,colors,mats,paletteFor,defaultColor,colorDetails,hasStockBadge,displayColorName,displayColorRef})');
const sample={dims:[100,60,30],material:'pla',color:'noir',qty:1,geo:'simple'};
test('FDM : minimum par lot, tarifs matière et dégressivité',()=>{
 assert.equal(compute({...sample,dims:[10,10,10]}).total,12);
 for(const material of ['pla','petg']){
  let prev=0;
  for(let qty=1;qty<=30;qty++){
   const r=compute({...sample,material,qty});
   const cost=r.grams*(material==='pla'?.06:.08)+r.hours*3.5;
   assert.equal(r.total,Math.max(12,Math.ceil(qty*cost*(100-Math.min(20,qty-1))*90/10000)));
   assert.ok(r.total>=prev);prev=r.total;
  }
 }
 assert.ok(compute({...sample,material:'petg',qty:5}).total>compute({...sample,qty:5}).total);
});
test('FDM : boîte ouverte, pièce standard et bloc plein',()=>{
 const box=compute({...sample,geo:'box'});
 assert.ok(Math.abs(box.grams-(100*60*30-96*56*28)*1.24/1000)<.001);
 assert.ok(box.grams<compute(sample).grams);
 assert.ok(compute(sample).grams<compute({...sample,geo:'solid'}).grams);
});
test('FDM : sections successives d’un cube de 50 mm',()=>{
 const mesh=bounds(),v=Array.from({length:8},(_,i)=>[i&1,i>>1&1,i>>2&1].map(n=>n*50));
 for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]]){
  mesh.add(v[a],v[b],v[c]);mesh.add(v[a],v[c],v[d]);
 }
 const file=mesh.finish(),r=compute({...sample,dims:file.dims,mesh:file});
 assert.ok(Math.abs(r.grams-((200*50*1.2+5000*.8)*.85+125000*.15)*1.24/1000)<.001);
});
test('FDM : traitement manuel des demandes hors barème',()=>{
 for(const data of [{risk:true},{qty:31},{material:'abs'},{dims:[400,20,20]},{fileError:true}])
  assert.equal(compute({...sample,...data}).kind,'contact');
});


test('FDM : tarif noir/blanc −10 %, cumul multiplicatif, minimum officiel',()=>{
 for(const material of ['pla','petg']){
  let prev=0;
  for(let qty=1;qty<=30;qty++){
   for(const color of Object.keys(colors[material])){
    const r=compute({...sample,material,qty,color});
    const gross=qty*(r.grams*(material==='pla'?.06:.08)+r.hours*3.5);
    const isStock=['noir','blanc'].includes(color);
    assert.equal(r.kind,'price');
    assert.equal(r.stockDiscount,isStock?10:0);
    assert.equal(r.discount,Math.min(20,qty-1));
    assert.equal(r.total,Math.max(12,Math.ceil(gross*(100-r.discount)*(isStock?90:100)/10000)));
    if(isStock)assert.ok(r.total>=prev);
   }
   prev=compute({...sample,material,qty,color:'blanc'}).total;
  }
 }
 for(const color of ['noir','blanc']){
  const r=compute({...sample,color,dims:[10,10,10]});
  assert.equal(r.total,12);assert.equal(r.minimumApplied,true);
  for(const data of [{risk:true},{qty:31},{material:'abs'},{material:'tpu'},{material:'cf'},{dims:[400,20,20]},{fileError:true}])
   assert.equal(compute({...sample,color,...data}).kind,'contact');
 }
});
test('Catalogue : 16 références, couleurs valides selon matériau, aucun prix technique ni teinte non recensée',()=>{
 const expected={
  pla:['10101','10100','10200','10300','10400','10501','10601','10603','10700'],
  petg:['30105','30106'],plaPure:['17101','17100','17300'],petgMatte:['35100'],plaSilk:['13405']
 };
 const known=new Set(['noir','blanc','rouge','orange','jaune','vert','bleu','cyan','violet','abricot','or','gris','perso','inconnu']);
 for(const [material,codes] of Object.entries(expected)){
  assert.deepEqual(Array.from(Object.values(colors[material]),c=>c.code),codes);
  assert.equal(Object.keys(paletteFor(material)).length,codes.length+1);
  assert.equal(Object.values(colors[material]).every(c=>/^#[0-9a-f]{6}$/i.test(c.hex)),true);
  assert.match(mats[material].tds,/^https:\/\/store\.bblcdn\.(com|eu)\//);
  assert.match(mats[material].tds,/\.pdf$/);
  assert.ok(paletteFor(material)[defaultColor(material)]);
  assert.equal(colorDetails(material,'inconnu').code,'');
 }
 assert.equal(defaultColor('pla'),'noir');assert.equal(defaultColor('petg'),'noir');
 assert.equal(defaultColor('plaPure'),'noir');assert.equal(defaultColor('petgMatte'),'blanc');assert.equal(defaultColor('plaSilk'),'or');
 for(const material of Object.keys(mats)){
  if(!Object.hasOwn(colors,material)){assert.deepEqual(Object.keys(paletteFor(material)),['perso']);assert.equal(defaultColor(material),'perso');assert.equal(mats[material].tds,undefined);}
  for(const color of known){
   const r=compute({...sample,material,color});
   assert.equal(r.kind,(Boolean(mats[material].gram)&&Object.hasOwn(colors[material]??{},color))?'price':'contact',material+' '+color);
  }
  assert.equal(compute({...sample,material,color:undefined}).kind,'contact');
 }
 for(const color of ['perso','gris','rouge','jaune','vert','bleu','cyan','violet','orange','or','abricot'])assert.equal(compute({...sample,material:'petg',color}).kind,'contact');
 assert.equal(Object.values(colors).flatMap(Object.values).length,16);
});
test('Vue 3D : hexadécimal abrégé ou complet sans dérive rouge, blanc et noir neutres',()=>{
 const {colorToLinear,colors}=require('node:vm').runInNewContext(
  src.slice(src.indexOf('const colors='),src.indexOf('const mats='))+
  src.slice(src.indexOf('function colorToLinear('),src.indexOf('function createViewer('))+'({colorToLinear,colors})');
 assert.equal(colors.pla.blanc.hex,'#FFFFFF');
 assert.deepEqual(Array.from(colorToLinear('#fff')),[1,1,1]);
 assert.deepEqual(Array.from(colorToLinear(colors.pla.blanc.hex)),[1,1,1]);
 assert.deepEqual(Array.from(colorToLinear(colors.petg.blanc.hex)),[1,1,1]);
 assert.deepEqual(Array.from(colorToLinear('#000')),[0,0,0]);
 assert.deepEqual(Array.from(colorToLinear(colors.pla.noir.hex)),[0,0,0]);
 for(const palette of Object.values(colors))for(const color of Object.values(palette)){const c=Array.from(colorToLinear(color.hex));assert.equal(c.length,3);assert.ok(c.every(x=>Number.isFinite(x)&&x>=0&&x<=1));}
 const fallback=Array.from(colorToLinear('#badhex'));assert.ok(fallback[0]===fallback[1]&&fallback[1]===fallback[2]&&fallback[0]<.03);
 assert.match(src,/vec3\(rim\)/);
 assert.match(src,/toSrgb\(fill\.r\),toSrgb\(fill\.g\),toSrgb\(fill\.b\)/);
 assert.match(src,/const c=colorToLinear\(paintColor\)/);
});

test('Pastilles promotionnelles : uniquement noir/blanc des matières au barème',()=>{
 for(const material of Object.keys(mats)){
  for(const key of Object.keys(paletteFor(material))){
   const expected=(material==='pla'||material==='petg')&&['noir','blanc'].includes(key);
   assert.equal(hasStockBadge(material,key),expected,material+' '+key);
   if(expected)assert.equal(compute({...sample,material,color:key}).stockDiscount,10);
  }
 }
 assert.equal(hasStockBadge('petg','jaune'),false);
 assert.match(src,/badge\.textContent='−10 %'/);
 assert.match(src,/Tarif privilégié : −10 %/);
 assert.match(src,/class="upload-control"/);
 assert.match(src,/<input id="file" type="file" form="fdm-send" name="attachment"/);
 assert.match(src,/class="mobile-estimate"/);
 assert.match(src,/float reflection=dark\*\(\.016\+\.065\*diffuse\)/);
 assert.match(src,/\.stage\.dark-filament/);
});

test('Orbivia Print : aucun contrôle d’usage affiché, garde de prudence interne et badges ancrés à la tuile',()=>{
 assert.match(src,/<h1>Orbivia Print<\/h1>/);
 assert.doesNotMatch(src,/Support de démonstration|Glissez pour tourner|Usage particulier|Estimation immédiate en PLA et PETG/);
 assert.doesNotMatch(src,/id="risk-choice"|id="risk"|Pièce à usage réglementé ou critique/);
 assert.match(src,/<input type="hidden" name="risk" id="send-risk" value="0">/);
 assert.match(src,/aucune déclaration volontaire/);
 assert.match(src,/el\('send-risk'\)\.value='0'/);
 assert.equal(compute({...sample,risk:true}).kind,'contact');
 assert.match(src,/label\.append\(badge\)/);
 assert.doesNotMatch(src,/chip\.append\(badge\)/);
 assert.match(src,/color-option>\.color-discount\{position:absolute;z-index:1;right:3px;top:3px/);
});

test('Usage non déclaré : récapitulatif neutre, repli manuel et envoi simulé unique',async()=>{
 const stateProgram=`
 const handlers={};let released;const sent=[];
 const elements=new Proxy({}, {get(o,k){return o[k]??=({value:'',hidden:false,focus(){},scrollIntoView(){},reportValidity(){return true},addEventListener(type,fn){handlers[k+':'+type]=fn;}})}});
 const el=k=>k==='print-service-info'?null:elements[k];
 el('fdm-send').hidden=true;el('shape').value='simple';
 for(const [k,v] of [['x',100],['y',60],['z',30],['qty',5]])el(k).valueAsNumber=v;
 const tiers=[1,5,10,20,30];el('tierRows').rows=tiers.map(()=>({cells:[{firstChild:{setAttribute(){}}},{},{}]}));
 let state='editing',directReady=false,directDeliveryEnabled=true,mesh=null,loading=false,fileError=false,invalidStructure=false,serverOnly=false;
 const root={querySelector(){return {value:'noir'}}};
 let diagnostic=null; const renderDiagnostic=()=>{};
 let selectedMode='dims';el('file').files=[];
 const mode=()=> selectedMode,selectMaterial=()=> 'pla',populatePalette=()=>{},viewer={update(){}};
 const choose=()=> 'Standard',lotPrice=r=>fmt(r.total),eachFmt=v=>String(v),limitBytes=20*1024*1024,wireLimit=5000000,directLimit=limitBytes,STEP_DIRECT_ENABLED=false;
 const document={querySelector:k=>['.layout','.intro'].includes(k)?el(k):null};
 const sendRequest=(_,kind)=>{sent.push({kind,summary:el('send-summary').value,risk:el('send-risk').value,locked:root.inert&&el('send-message').readOnly});return new Promise(resolve=>released=resolve);};
 const failure=()=> 'Échec';
 `;
 const fixture=require('node:vm').runInNewContext(
 src.slice(src.indexOf('const colors='),src.indexOf('const limitBytes='))+
 src.slice(src.indexOf('const machineRate='),src.indexOf('function stl('))+stateProgram+
 src.slice(src.indexOf('function render()'),src.indexOf('async function parseFile()'))+
 '({el,render,handlers,sent,setDirect:v=>directDeliveryEnabled=v,setMode:v=>selectedMode=v,setServerOnly:v=>serverOnly=v,release:v=>released(v),state:()=>state})',{CompressionStream});
 const {el,render,handlers,sent}=fixture;
 render();assert.match(el('headline').textContent,/\s€$/);assert.match(el('send-summary').value,/Estimation affichée/);assert.equal(el('send-risk').value,'0');assert.doesNotMatch(el('send-summary').value,/usage réglementé|non critique|criticité : non/i);assert.match(el('send-summary').value,/Couleur : Noir · Réf\. 10101/);assert.doesNotMatch(el('send-summary').value,/Bambu|H2S|P1S|H2C/);
 handlers['contact:click']({preventDefault(){}});assert.equal(el('fdm-send').hidden,false);
 fixture.setDirect(false);render();assert.match(decodeURIComponent(el('contact').href),/Précisez l’usage ou les contraintes particulières/);assert.doesNotMatch(decodeURIComponent(el('contact').href),/usage réglementé|non critique|criticité : non/i);assert.match(decodeURIComponent(el('contact').href),/Estimation affichée/);
 // L'aide de taille reste invisible par défaut et ne remplace pas les protections.
 assert.match(src,/<p class="hint" id="file-help" hidden><\/p>/);
 assert.doesNotMatch(src,/5 Mo en direct · 20 Mo en local/);
 fixture.setMode('file');el('file').files=[];render();assert.equal(el('file-help').hidden,true);
 el('file').files=[{name:'pièce.STEP',size:5e6}];render();assert.equal(el('file-help').hidden,true);assert.match(el('contact').href,/^mailto:print@orbivia\.fr/);
 el('file').files=[{name:'pièce.stl',size:5e6+1}];render();assert.equal(el('file-help').hidden,true);assert.equal(el('contact').hidden,true);fixture.setServerOnly(true);fixture.setDirect(true);render();assert.equal(el('contact').hidden,false);assert.equal(el('contact').href,'#fdm-send');fixture.setServerOnly(false);
 el('file').files=[{name:'pièce.3mf',size:20*1024*1024+1}];fixture.setDirect(true);render();assert.equal(el('file-help').hidden,true);assert.equal(el('contact').hidden,true);assert.equal(el('fdm-send').hidden,true);assert.equal(el('message').textContent,'');assert.equal(el('quoteHelp').textContent,'');
 el('file').files=[{name:'invalide.exe',size:2e7+1}];render();assert.equal(el('contact').hidden,true);
 el('file').files=[{name:'vide.stl',size:0}];render();assert.equal(el('contact').hidden,true);
 el('file').files=[];render();assert.equal(el('file-help').hidden,true);assert.equal(el('file-help').textContent,'');
 fixture.setMode('dims');
 fixture.setDirect(true);render();handlers['contact:click']({preventDefault(){}});
 const evt={preventDefault(){},currentTarget:el('fdm-send')};const p=handlers['fdm-send:submit'](evt);
 await handlers['fdm-send:submit'](evt);assert.equal(sent.length,1);assert.equal(sent[0].locked,true);assert.equal(sent[0].risk,'0');assert.equal(sent[0].kind,'fdm');assert.equal(el('send-risk').value,'0');assert.equal(el('send-material').value,'pla');assert.equal(el('send-quantity').value,String(el('qty').valueAsNumber));assert.doesNotMatch(sent[0].summary,/usage réglementé|non critique|criticité : non/i);assert.match(sent[0].summary,/Estimation affichée/);
 fixture.release('TEST1234-abcd');await p;assert.equal(fixture.state(),'sent');assert.equal(el('receipt').hidden,false);
});

test('Libellés simples FR et référence entre parenthèses sans modifier le descriptif envoyé',()=>{
 const expected={noir:'Noir',blanc:'Blanc',rouge:'Rouge',orange:'Orange',jaune:'Jaune',vert:'Vert',bleu:'Bleu',cyan:'Cyan',violet:'Violet',abricot:'Abricot',or:'Or'};
 for(const [material,palette] of Object.entries(colors)){
  for(const [color,choice] of Object.entries(palette)){
   assert.equal(displayColorName(material,color),expected[color]);
   assert.equal(displayColorRef(material,color),expected[color]+' ('+choice.code+')');
  }
  assert.equal(displayColorName(material,'perso'),'Autre');
 }
 assert.equal(displayColorName('abs','perso'),'À préciser');
 assert.equal(displayColorRef('pla','blanc'),'Blanc (10100)');
 assert.equal(colorDetails('pla','blanc').label,'Blanc Jade (Jade White)');
 assert.equal(colorDetails('plaPure','noir').label,'Noir absolu (Absolute Black)');
 assert.equal(colorDetails('plaPure','blanc').label,'Blanc pur (Pure White)');
 assert.equal(colorDetails('pla','vert').label,'Vert Bambu');
 assert.match(src,/label\.title=displayColorRef\(material,key\)/);
 assert.match(src,/caption\.textContent=displayColorName\(material,key\)/);
 assert.match(src,/colorLabel\.textContent=displayColorName\(state\.material,color\)/);
 assert.match(src,/el\('tintName'\)\.textContent=displayColorRef\(material,color\)/);
 assert.match(src,/link\.textContent='Fiche technique '\+mats\[material\]\.label\+' · PDF ↗'/);
 assert.match(src,/'Couleur : '\+displayColorName\(material,color\)\+\(choice\.code\?' · Réf\. '\+choice\.code/);
});

test('Print unifiée : page canonique, ancien lien sans second formulaire, query et ancre conservées',()=>{
 const path=require('node:path'),vm=require('node:vm');
 const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
 const legacy=read('devis-impression-3d.html'),site=read('sitemap.xml');
 assert.match(src,/<link rel="canonical" href="https:\/\/orbivia\.fr\/impression-3d-lille\.html">/);
 assert.match(src,/<meta property="og:url" content="https:\/\/orbivia\.fr\/impression-3d-lille\.html">/);
 assert.equal((src.match(/id="fdm-send"/g)||[]).length,1);
 assert.match(src,/id="geometry-check"/);assert.doesNotMatch(src,/id="print-service-info"|id="cas"/);
 assert.match(legacy,/<meta name="robots" content="noindex,follow">/);
 assert.match(legacy,/<link rel="canonical" href="https:\/\/orbivia\.fr\/impression-3d-lille\.html">/);
 assert.doesNotMatch(legacy,/<form\b/);
 const script=legacy.match(/<script>([\s\S]*?)<\/script>/)[1];
 for(const search of ['','?x=1&y=abc%20def'])for(const hash of ['','#fichier','#dimensions','#panel']){
  let target;vm.runInNewContext(script,{location:{search,hash,replace:v=>target=v}});
  assert.equal(target,'/impression-3d-lille.html'+search+hash);
 }
 assert.match(legacy,/href="\/impression-3d-lille.html#fichier"/);
 assert.match(legacy,/href="\/impression-3d-lille.html#dimensions"/);
 assert.match(site,/<loc>https:\/\/orbivia\.fr\/impression-3d-lille\.html<\/loc>/);
 assert.doesNotMatch(site,/devis-impression-3d\.html/);
 for(const name of ['index.html','contact.html','outils/index.html','plan-du-site.html','test-estimateur-impression-3d.html'])assert.doesNotMatch(read(name),/devis-impression-3d\.html/,name);
});

test('Contrôles et estimation sans nom de logiciel ni modèle machine',()=>{assert.match(src,/<p id="geometry-note">Contrôle indicatif\. Validation technique avant devis\.<\/p>/);assert.doesNotMatch(src,/Bambu Studio/);assert.doesNotMatch(src,/manual\.add\([^\n]*(?:Bambu|H2S|P1S|H2C)/);});

test('Confirmation : délai de devis annoncé uniquement dans le reçu caché avant succès',()=>{assert.match(src,/<section id="receipt"[^>]*hidden>\s*<svg[^>]*>[\s\S]*?<h2 id="done-title">Demande envoyée<\/h2><p>Nous vous transmettrons votre devis sous 24 h\.<\/p>/);assert.equal((src.match(/Nous vous transmettrons votre devis sous 24 h\./g)||[]).length,1);});

test('PLA stock spécialités : même prix matière, débit effectif conservateur, pas de remise inventée',()=>{
 for(const material of ['plaPure','plaSilk']){
  assert.equal(mats[material].gram,.06);assert.equal(mats[material].flow,4.3);
  assert.equal(mats[material].density,material==='plaPure'?1.24:1.27);
  const color=defaultColor(material),r=compute({...sample,material,color,qty:5});
  assert.equal(r.kind,'price');assert.equal(r.stockDiscount,0);
  assert.equal(r.total,Math.max(12,Math.ceil(5*(r.grams*.06+r.hours*3.5)*.96)));
 }
 const matte=compute({...sample,material:'petgMatte',color:'blanc',qty:5});
 assert.equal(mats.petgMatte.gram,.08);assert.equal(mats.petgMatte.density,1.37);assert.equal(mats.petgMatte.flow,7);
 assert.equal(matte.kind,'price');assert.equal(matte.stockDiscount,0);
 assert.equal(matte.total,Math.max(12,Math.ceil(5*(matte.grams*.08+matte.hours*3.5)*.96)));
 assert.doesNotMatch(src,/Disponibilité au devis\.|Remises cumulables\.|aperçu STEP indicatif/);
 for(const material of ['pla','petg','plaPure','petgMatte','plaSilk']) assert.match(src,new RegExp('name="stock" value="'+material+'"'));
 assert.ok(src.indexOf('id="material-tds-row"')>src.indexOf('id="palette"'));
 assert.match(src,/href="\/js\/vendor\/occt-0\.0\.23\/notice\.html">Licences logicielles<\/a>/);
});


test('Cadrage 3D stable : échelle isotrope et limites de projection, sans zoom automatique',()=>{
 const {fitViewer}=require('node:vm').runInNewContext(src.slice(src.indexOf('function fitViewer('),src.indexOf('function createViewer('))+'({fitViewer})');
 for(const dims of [[36,22,6],[1,2000,1],[300,300,300],[20,0,10],[100,50,50]]) for(const [w,h] of [[640,500],[350,310],[500,850]]) for(const [yaw,pitch] of [[-.65,.59],[0,0],[1.3,1.4],[2.5,-1.2]]){
  const [sx,sy]=fitViewer(w,h),r=Math.hypot(...dims)/2;
  assert.ok(Math.abs(sx*w-sy*h)<1e-8,'aucun étirement des axes');
  let dx=0,dy=0;
  for(const a of [-1,1])for(const b of [-1,1])for(const c of [-1,1]){
   const [x,y,z]=dims.map((v,i)=>v/(2*r)*[a,b,c][i]);
   const xx=Math.cos(yaw)*x-Math.sin(yaw)*y,yy=Math.sin(yaw)*x+Math.cos(yaw)*y;
   dx=Math.max(dx,Math.abs(xx*sx));dy=Math.max(dy,Math.abs((Math.cos(pitch)*z-Math.sin(pitch)*yy)*sy));
  }
  assert.ok(dx<=.88000001&&dy<=.88000001,'aucun rognage automatique');
  assert.deepEqual(Array.from(fitViewer(w,h)),[sx,sy],'échelle constante à toute rotation');
  const z=fitViewer(w,h,1.2);assert.ok(Math.abs(z[0]/sx-1.2)<1e-9);
 }
 assert.match(src,/const scale=fitViewer\(w,h,zoom\)/);
 assert.match(src,/if\(next!==key\)\{key=next;reset\(\)/);
});

test('Confirmation après envoi : les deux pages ouvrent le reçu sans les anciens blocs supprimés',async()=>{
 const path=require('node:path'),vm=require('node:vm');
 for(const name of ['impression-3d-lille.html','print-invitation.html']){
  const page=fs.readFileSync(path.join(__dirname,'..',name),'utf8');
  assert.doesNotMatch(page,/<p class="note">Minimum|<div id="print-service-info"/);
  const start=page.indexOf("el('fdm-send').addEventListener('submit'");
  const end=page.indexOf("async function parseFile()",start);
  assert.ok(start>0&&end>start);
  const body=page.slice(start,end);
  for(const scenario of ['success','uncertain']){
   const box=vm.runInNewContext(`
     const elements=Object.fromEntries(['fdm-send','send-go','send-status','tierBox','send-email','send-message','mailFallback','reference','receipt'].map(k=>[k,{hidden:false,focus(){},scrollIntoView(){},reportValidity(){return true}}]));
     const handlers={},alerts=[],sent=[],historyCalls=[],root={},layout={},intro={};
     elements['fdm-send'].addEventListener=(name,fn)=>handlers[name]=fn;
     elements.receipt.hidden=true;
     const el=k=>elements[k]??null;
     const document={querySelector:k=>k==='.layout'?layout:k==='.intro'?intro:null};
     const history={replaceState:(...a)=>historyCalls.push(a)},location={pathname:'/print-invitation.html',search:''};
     let state='editing',directReady=true,invitation='SIMULATED_CAPABILITY';
     const sendRequest=(form,kind,options)=>{sent.push({kind,options});return scenario==='uncertain'?Promise.reject(Error('incertain')):Promise.resolve('SIM-ABC12345')};
     const mode=()=> 'file',mailLink=()=> 'mailto:print@orbivia.fr',failure=()=> 'Erreur';
     const showError=(message,title)=>alerts.push({message,title});
   `+body+`({elements,handlers,alerts,sent,layout,intro,historyCalls,getState:()=>state,getInvite:()=>invitation})`,{scenario});
   const evt={preventDefault(){},currentTarget:box.elements['fdm-send']};
   await box.handlers.submit(evt);await box.handlers.submit(evt);
   assert.equal(box.sent.length,1);
   if(scenario==='success'){
    assert.equal(box.getState(),'sent');assert.equal(box.elements.receipt.hidden,false);assert.equal(box.elements.reference.textContent,'Référence · SIM-ABC1');assert.equal(box.layout.hidden,true);assert.equal(box.intro.hidden,true);
    if(name==='print-invitation.html'){assert.equal(box.getInvite(),null);assert.equal(box.historyCalls.length,1);}
   }else{
    assert.equal(box.getState(),'uncertain');assert.equal(box.elements.receipt.hidden,true);assert.equal(box.alerts.length,1);assert.match(box.alerts[0].message,/Envoi non confirmé/);
   }
  }
 }
});


test('STL mince fermé : catalogue tarifé complet, pas de prix sous une couche',()=>{
 const make=(z)=>{const mesh=bounds(),v=Array.from({length:8},(_,i)=>[i&1?36:0,i>>1&1?22:0,i>>2&1?z:0]);for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]]){mesh.add(v[a],v[b],v[c]);mesh.add(v[a],v[c],v[d]);}return mesh.finish();};
 const fine=make(.8),small=make(.1);
 for(const material of Object.keys(colors))for(const color of Object.keys(colors[material])){
  const estimate=compute({...sample,material,color,qty:2,dims:fine.dims,mesh:fine});
  assert.equal(estimate.kind,'price',material+' '+color);assert.equal(estimate.total,12);
  assert.notEqual(compute({...sample,material,color,dims:small.dims,mesh:small}).kind,'price');
 }
 assert.notEqual(compute({...sample,dims:[36,22,.8]}).kind,'price');
 assert.equal(compute({...sample,dims:fine.dims,mesh:fine,risk:true}).kind,'contact');
});
