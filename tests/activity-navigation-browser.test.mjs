/* Recette responsive via Chrome installé sur le runner, sans dépendance npm. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,resolve,join,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const browser=process.env.CHROME_BIN || ['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/opt/google/chrome/chrome'].find(path=>spawnSync(path,['--version'],{stdio:'ignore'}).status===0);
const mime={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg'};

test('navigation Project / Lab / Print: contrôles en navigateur des largeurs 1440, 1024, 769, 390, 360, 320', {skip:!browser,timeout:60000},async()=>{
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');let file=resolve(root,'.'+decodeURIComponent(url.pathname));
   if(!file.startsWith(root+sep)&&file!==root){res.writeHead(403).end();return;}
   if(url.pathname.endsWith('/'))file=join(file,'index.html');
   res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(await readFile(file));
  }catch{if(!res.headersSent)res.writeHead(404);res.end('Not found');}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const origin='http://127.0.0.1:'+server.address().port;
 const profile=await mkdtemp(join(tmpdir(),'orbivia-nav-'));
 const process=spawn(browser,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let ws,seq=0;const pending=new Map();
 try{
  let port=0;
  for(let i=0;i<100;i++){try{port=+(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{if(process.exitCode!==null)break;await delay(100);}}
  assert.ok(port,'Chrome ne démarre pas');
  const tab=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
  ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});
  ws.onmessage=e=>{const r=JSON.parse(e.data),q=pending.get(r.id);if(!q)return;pending.delete(r.id);clearTimeout(q.timer);r.error?q.fail(Error(JSON.stringify(r.error))):q.ok(r.result||{});};
  const call=(method,params={})=>new Promise((ok,fail)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);fail(Error('CDP timeout '+method));},5000);pending.set(id,{ok,fail,timer});ws.send(JSON.stringify({id,method,params}));});
  const evalJS=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Chrome: '+r.exceptionDetails.text+' '+r.exceptionDetails.exception?.description);return r.result.value;};
  await call('Page.enable');await call('Runtime.enable');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  async function navigate(path){
   await call('Page.navigate',{url:origin+path});
   for(let i=0;i<70;i++){if(await evalJS(`location.pathname===${JSON.stringify(path)}&&document.readyState==='complete'&&!!document.querySelector('#navigation')`))return;await delay(100);}
   throw Error('Chargement incomplet '+path);
  }
  for(const [w,h] of [[1440,900],[1024,768],[769,900],[390,844],[360,800],[320,640]]){
   const mobile=w<=768;
   await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile});
   await navigate('/index.html');
   const base=await evalJS(`(()=>{const q=s=>document.querySelector(s),visible=e=>e&&e.getClientRects().length>0,r=e=>e.getBoundingClientRect();return {width:document.documentElement.scrollWidth,inner:innerWidth,navVisible:visible(q('#navigation')),quick:visible(q('.home-universe-nav')),links:[...document.querySelectorAll('.home-universe-nav a')].map(e=>({h:r(e).height,bottom:r(e).bottom,left:r(e).left,right:r(e).right})),cards:document.querySelectorAll('#expertises article').length}})()`);
   assert.ok(base.width<=base.inner+2,`débordement ${w}: ${base.width}`);assert.equal(base.cards,3);
   assert.equal(base.navVisible,!mobile,`menu initial ${w}`);assert.equal(base.quick,mobile,`accès mobile ${w}`);
   if(mobile){
    assert.equal(base.links.length,3);for(const l of base.links)assert.ok(l.h>=44&&l.bottom<=h&&l.left>=0&&l.right<=w,`raccourci hors viewport ${w}: ${JSON.stringify(l)}`);
    await evalJS(`document.querySelector('.menu').click()`);
   }
   await evalJS(`document.querySelector('#navigation summary').click()`);
   const opened=await evalJS(`(()=>{const nav=document.querySelector('#navigation');const summary=nav.querySelector('summary');const links=[...nav.querySelectorAll('.services-links a')];const visible=e=>e.getClientRects().length>0;return {open:summary.parentElement.open,sub:links.map(e=>({text:e.textContent,h:e.getBoundingClientRect().height,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,visible:visible(e)})),direct:[...nav.querySelectorAll(':scope > a')].map(e=>({text:e.textContent.trim(),visible:visible(e),left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))}})()`);
   assert.equal(opened.open,true,`Project ouvre ${w}`);assert.equal(opened.sub.length,3);
   for(const l of opened.sub)assert.ok(l.visible&&l.h>=44&&l.left>=0&&l.right<=w,`sous-lien ${w} ${JSON.stringify(l)}`);
   assert.deepEqual(opened.direct.slice(0,4).map(x=>x.text),['Lab','Print','Réalisations','Outils']);
   for(const l of opened.direct)assert.ok(l.visible&&l.left>=0&&l.right<=w,`lien direct ${w} ${JSON.stringify(l)}`);
   await evalJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
   assert.equal(await evalJS(`document.querySelector('.services-menu').open`),false);
   if(mobile){await evalJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);assert.equal(await evalJS(`document.querySelector('.menu').getAttribute('aria-expanded')`),'false');}
   console.log(`Navigation responsive vérifiée ${w} × ${h}`);
  }
  // Un accès réel au Lab depuis l'accueil doit aboutir à la page existante,
  // et son lien Audit PCB doit rejoindre la section déjà publiée.
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await navigate('/index.html');await evalJS(`document.querySelector('.home-universe-nav a[href="accompagnement-reglementaire-ce.html"]').click()`);
  for(let i=0;i<50;i++){if(await evalJS(`location.pathname==='/accompagnement-reglementaire-ce.html'&&!!document.querySelector('.service-universe')`))break;await delay(100);}
  assert.equal(await evalJS(`document.querySelector('.service-universe')?.textContent`),'Orbivia Lab');
  await evalJS(`document.querySelector('a[href="conception-electronique.html#audit-pcb"]').click()`);
  for(let i=0;i<50;i++){if(await evalJS(`location.pathname==='/conception-electronique.html'&&location.hash==='#audit-pcb'&&!!document.querySelector('#audit-pcb')`))break;await delay(100);}
  assert.equal(await evalJS(`location.hash`),'#audit-pcb');
  assert.equal(await evalJS(`document.querySelector('#audit-pcb h2')?.textContent`),'Audit PCB avant fabrication');
  // Page Print unifiée, vraie redirection et navigation, géométrie synthétique locale.
  await call('Page.navigate',{url:origin+'/devis-impression-3d.html?source=ancien#dimensions'});
  for(let i=0;i<70;i++){if(await evalJS("location.pathname==='/impression-3d-lille.html'&&location.hash==='#dimensions'&&document.readyState==='complete'&&document.querySelector('[name=mode]:checked')?.value==='dims'"))break;await delay(100);}
  assert.equal(await evalJS('location.pathname+location.search+location.hash'),'/impression-3d-lille.html?source=ancien#dimensions');
  assert.equal(await evalJS("document.querySelector('[name=mode]:checked')?.value"),'dims');
  assert.equal(await evalJS("document.querySelector('link[rel=canonical]').href"),'https://orbivia.fr/impression-3d-lille.html');
  for(const [w,h] of [[1440,900],[769,900],[390,844],[360,800],[320,640]]){
   await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<=768});
   await delay(50);
   const widths=await evalJS("({width:document.documentElement.scrollWidth,inner:innerWidth,forms:document.querySelectorAll('#fdm-send').length,header:document.querySelector('#navigation').getClientRects().length})");
   assert.ok(widths.width<=widths.inner+2,'Print débordement '+w+': '+JSON.stringify(widths));
   assert.equal(widths.forms,1);assert.equal(Boolean(widths.header),w>768);
  }
  await evalJS("location.hash='#fichier'");
  for(let i=0;i<30;i++){if(await evalJS("document.querySelector('[name=mode]:checked')?.value==='file'"))break;await delay(100);}
  assert.equal(await evalJS("document.querySelector('[name=mode]:checked')?.value"),'file');
  await evalJS(`(()=>{
   const v=Array.from({length:8},(_,i)=>[i&1,i>>1&1,i>>2&1].map(n=>n*10));
   const lines=['solid cube'];for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])for(const tri of [[a,b,c],[a,c,d]])lines.push('facet normal 0 0 0','outer loop',...tri.map(i=>'vertex '+v[i].join(' ')),'endloop','endfacet');lines.push('endsolid cube');
   const file=document.querySelector('#file'),dt=new DataTransfer();dt.items.add(new File([lines.join('\\n')],'cube.stl'));file.files=dt.files;file.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  for(let i=0;i<90;i++){if(await evalJS("['ok','warning','blocked','not_executed'].includes(document.querySelector('#geometry-check')?.dataset.status)"))break;await delay(100);}
  const print=await evalJS(`({label:document.querySelector('#headline').textContent,status:document.querySelector('#geometry-check').dataset.status,hidden:document.querySelector('#geometry-check').hidden,summary:document.querySelector('#send-summary').value})`);
  assert.ok(['ok','warning'].includes(print.status),'Worker réel: '+JSON.stringify(print));
  assert.equal(print.hidden,false);assert.match(print.label,/^12\s€ HT$/);assert.match(print.summary,/Fichier : cube\.stl/);
  await evalJS("location.hash='#dimensions'");
  for(let i=0;i<30;i++){if(await evalJS("document.querySelector('#geometry-check')?.hidden"))break;await delay(100);}
  assert.equal(await evalJS("document.querySelector('#geometry-check').hidden"),true);
  console.log('Print : redirection, 5 largeurs, vrai import STL / Worker local, retour dimensions vérifiés.');
 }finally{
  ws?.close();process.kill();await new Promise(done=>server.close(done));
  // Le profil Chrome est un dossier temporaire créé uniquement pour cette recette.
  await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});
 }
});
