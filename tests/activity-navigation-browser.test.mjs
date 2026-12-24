/* Recette responsive via Chrome installé sur le runner, sans dépendance npm. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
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
 const process=spawn(browser,['--headless=new','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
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
  const previewDir=globalThis.process.env.ORBIVIA_NAV_PREVIEW_DIR;
  async function capture(name,width,height){
   if(!previewDir)return;
   await mkdir(previewDir,{recursive:true});
   await evalJS('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))');
   const shot=await call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width,height,scale:1},captureBeyondViewport:false});
   await writeFile(join(previewDir,name+'.png'),Buffer.from(shot.data,'base64'));
  }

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
   if(!mobile){
    const cards=await evalJS(`(()=>[...document.querySelectorAll('#navigation .nav-service')].map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,left:r.left,right:r.right,icon:e.querySelector('.nav-icon').getBoundingClientRect().width,subtitle:getComputedStyle(e.querySelector('.nav-subtitle')).display}}))()`);
    assert.equal(cards.length,3);for(const r of cards)assert.ok(r.h>=44&&r.icon>=16&&r.left>=0&&r.right<=w,`carte de navigation ${w}: ${JSON.stringify(r)}`);
    assert.ok(cards.every(r=>(w>1100)===(r.subtitle!=='none')),`sous-libellés ${w}`);
   }

   if(w===1440)await capture('menu-desktop',w,145);
   if(w===390)await capture('menu-mobile',w,168);
   if(mobile){
    assert.equal(base.links.length,3);for(const l of base.links)assert.ok(l.h>=44&&l.bottom<=h&&l.left>=0&&l.right<=w,`raccourci hors viewport ${w}: ${JSON.stringify(l)}`);
    await evalJS(`document.querySelector('.menu').click()`);
   }
   await evalJS(`document.querySelector('#navigation summary').click()`);
   const opened=await evalJS(`(()=>{const nav=document.querySelector('#navigation');const summary=nav.querySelector('summary');const links=[...nav.querySelectorAll('.services-links a')];const visible=e=>e.getClientRects().length>0;return {open:summary.parentElement.open,sub:links.map(e=>({text:e.textContent,h:e.getBoundingClientRect().height,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,visible:visible(e)})),direct:[...nav.querySelectorAll(':scope > a')].map(e=>({text:e.querySelector('.nav-label')?.textContent.trim()||e.textContent.trim(),visible:visible(e),left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))}})()`);
   if(w===1440)await capture('project-desktop',w,310);
   if(w===390)await capture('project-mobile',w,660);
   assert.equal(opened.open,true,`Project ouvre ${w}`);assert.equal(opened.sub.length,3);
   for(const l of opened.sub)assert.ok(l.visible&&l.h>=44&&l.left>=0&&l.right<=w,`sous-lien ${w} ${JSON.stringify(l)}`);
   assert.deepEqual(opened.direct.slice(0,4).map(x=>x.text),['Lab','Print','Réalisations','Outils']);
   for(const l of opened.direct)assert.ok(l.visible&&l.left>=0&&l.right<=w,`lien direct ${w} ${JSON.stringify(l)}`);
   if(mobile){
    const cards=await evalJS(`(()=>[...document.querySelectorAll('#navigation .nav-service')].map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,h:r.height}}))()`);
    assert.equal(cards.length,3);assert.ok(cards.every(r=>Math.abs(r.left-cards[0].left)<=1&&Math.abs(r.right-cards[0].right)<=1&&r.h>=44),`cartes alignées ${w}: ${JSON.stringify(cards)}`);
   }

   await evalJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
   assert.equal(await evalJS(`document.querySelector('.services-menu').open`),false);
   if(mobile){await evalJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);assert.equal(await evalJS(`document.querySelector('.menu').getAttribute('aria-expanded')`),'false');}
   console.log(`Navigation responsive vérifiée ${w} × ${h}`);
  }
  // Un accès réel au Lab depuis l'accueil doit aboutir à la page existante,
  // et son lien Audit PCB doit rejoindre la section déjà publiée.
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await navigate('/index.html');await evalJS(`document.querySelector('.home-universe-nav a[href="accompagnement-reglementaire-ce.html"]').click()`);
  for(let i=0;i<50;i++){if(await evalJS(`location.pathname==='/accompagnement-reglementaire-ce.html'&&document.readyState==='complete'&&!!document.querySelector('.service-universe')&&document.querySelector('#navigation a[href="/accompagnement-reglementaire-ce.html"]').getAttribute('aria-current')==='page'`))break;await delay(100);}
  assert.equal(await evalJS(`document.querySelector('.service-universe')?.textContent`),'Orbivia Lab');
  assert.equal(await evalJS(`document.querySelector('#navigation a[href="/accompagnement-reglementaire-ce.html"]').getAttribute('aria-current')`),'page');
  await evalJS(`document.querySelector('a[href="conception-electronique.html#audit-pcb"]').click()`);
  for(let i=0;i<50;i++){if(await evalJS(`location.pathname==='/conception-electronique.html'&&location.hash==='#audit-pcb'&&document.readyState==='complete'&&!!document.querySelector('#audit-pcb')&&document.querySelector('#navigation .services-menu').dataset.active==='true'`))break;await delay(100);}
  assert.equal(await evalJS(`location.hash`),'#audit-pcb');
  assert.equal(await evalJS(`document.querySelector('#audit-pcb h2')?.textContent`),'Audit PCB avant fabrication');
  assert.equal(await evalJS(`document.querySelector('#navigation .services-menu').dataset.active`),'true');
  // Capturer uniquement les teintes et plages réellement dessinées par le viewer WebGL local.
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const P=WebGLRenderingContext.prototype,loc=P.getUniformLocation,u=P.uniform3f,d=P.drawArrays,c=P.clear,tints=new WeakSet();P.getUniformLocation=function(program,name){const l=loc.call(this,program,name);if(name==='tint'&&l)tints.add(l);return l};P.uniform3f=function(l,x,y,z){if(tints.has(l))this.__orbiviaTint=[x,y,z];return u.call(this,l,x,y,z)};P.clear=function(...args){if(this.canvas.id==='meshcanvas')window.__orbiviaDraw=[];return c.apply(this,args)};P.drawArrays=function(mode,start,count){if(this.canvas.id==='meshcanvas'&&count>0){(window.__orbiviaDraw??=[]).push({start,count,tint:this.__orbiviaTint})}return d.call(this,mode,start,count)}})()`});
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
  // STL fermé, cube oblique, cube ouvert : mêmes sommets, contrôles et teintes réels.
  const verts=(rot=false)=>Array.from({length:8},(_,i)=>{
   const [x,y,z]=[i&1,i>>1&1,i>>2&1].map(n=>n*10);
   return rot?[(x+z)/Math.sqrt(2),y,(z-x)/Math.sqrt(2)]:[x,y,z];
  });
  const faces=[[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]];
  const tris=open=>faces.slice(open?1:0).flatMap(([a,b,c,d])=>[[a,b,c],[a,c,d]]);
  function stlText(rot,open){
   const v=verts(rot),lines=['solid cube'];for(const tri of tris(open))lines.push('facet normal 0 0 0','outer loop',...tri.map(i=>'vertex '+v[i].join(' ')),'endloop','endfacet');lines.push('endsolid cube');return lines.join('\n');
  }
  async function importFixture(name,bytes){
   await evalJS(`(()=>{window.__orbiviaDraw=[];const file=document.querySelector('#file'),dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(${JSON.stringify(Array.from(bytes))})],${JSON.stringify(name)}));file.files=dt.files;file.dispatchEvent(new Event('change',{bubbles:true}));})()`);
   for(let i=0;i<90;i++){if(await evalJS("!document.querySelector('#geometry-check')?.hidden&&['ok','warning','blocked','not_executed'].includes(document.querySelector('#geometry-check')?.dataset.status)"))break;await delay(100);}
   await delay(120);
   return await evalJS(`({label:document.querySelector('#headline').textContent,status:document.querySelector('#geometry-check').dataset.status,hidden:document.querySelector('#geometry-check').hidden,summary:document.querySelector('#send-summary').value,issues:document.querySelector('#geometry-issues').textContent,draw:window.__orbiviaDraw||[]})`);
  }
  const encoder=new TextEncoder();
  const colorAt=(hex)=>hex.match(/../g).map(v=>{const x=parseInt(v,16)/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4});
  const isTint=(draw,hex)=>draw?.tint?.every((x,i)=>Math.abs(x-colorAt(hex)[i])<.001);
  let print=await importFixture('cube.stl',encoder.encode(stlText(false,false)));
  assert.equal(print.status,'ok');assert.equal(print.hidden,false);assert.match(print.label,/^12\s€ HT$/);assert.match(print.summary,/Fichier : cube\.stl/);
  assert.ok(print.draw.some(d=>d.count===36&&isTint(d,'000000')),'cube noir '+JSON.stringify(print.draw));
  print=await importFixture('cube-oblique.stl',encoder.encode(stlText(true,false)));
  assert.equal(print.status,'warning');assert.match(print.label,/^12\s€ HT$/);assert.match(print.issues,/Appui à vérifier|Supports possibles selon orientation/);
  assert.ok(print.draw.some(d=>d.count===36&&isTint(d,'F5A524')),'orange '+JSON.stringify(print.draw));
  await evalJS("document.querySelector('#geometry-highlight').click()");await delay(100);
  assert.ok((await evalJS("window.__orbiviaDraw||[]")).some(d=>isTint(d,'000000')),'filament restauré');
  await evalJS("document.querySelector('#palette input[value=blanc]').click()");await delay(100);
  assert.ok((await evalJS("window.__orbiviaDraw||[]")).some(d=>isTint(d,'FFFFFF')),'filament blanc restauré');
  print=await importFixture('cube-ouvert.stl',encoder.encode(stlText(false,true)));
  assert.equal(print.status,'blocked');assert.equal(print.label,'Sur devis');assert.match(print.issues,/Maillage ouvert/);
  assert.ok(print.draw.some(d=>d.count===30&&isTint(d,'E34D48')),'rouge '+JSON.stringify(print.draw));
  // 3MF multi-parts stocké, 3 objets distincts ; offsets = 36, 36, 30 sommets.
  function modelObject(id,rot,open){
   const vertices=verts(rot).map(([x,y,z])=>`<vertex x="${x}" y="${y}" z="${z}"/>`).join('');
   const triangles=tris(open).map(([a,b,c])=>`<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('');
   return `<object id="${id}" type="model"><mesh><vertices>${vertices}</vertices><triangles>${triangles}</triangles></mesh></object>`;
  }
  const model=`<model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" unit="millimeter"><resources>${modelObject(1,false,false)}${modelObject(2,true,false)}${modelObject(3,false,true)}</resources><build><item objectid="1"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 30 0 7.0710678118654755"/><item objectid="3" transform="1 0 0 0 1 0 0 0 1 60 0 0"/></build></model>`;
  function zipStored(name,content){
   const n=Buffer.from(name),raw=Buffer.from(content),local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
   let crc=0xffffffff;for(const byte of raw){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;
   local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(raw.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(n.length,26);
   central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt32LE(crc,16);central.writeUInt32LE(raw.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(n.length,28);
   end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length+n.length,12);end.writeUInt32LE(local.length+n.length+raw.length,16);
   return Buffer.concat([local,n,raw,central,n,end]);
  }
  print=await importFixture('lot-mixte.3mf',zipStored('3D/3dmodel.model',model));
  assert.equal(print.status,'blocked');assert.equal(print.label,'Sur devis');assert.match(print.issues,/Pièce 3 : Maillage ouvert/);assert.match(print.issues,/Pièce 2 : Appui à vérifier|Pièce 2 : Supports possibles selon orientation/);
  assert.ok(print.draw.some(d=>d.start===0&&d.count===36&&isTint(d,'FFFFFF')),'pièce saine blanche '+JSON.stringify(print.draw));
  assert.ok(print.draw.some(d=>d.start===36&&d.count===36&&isTint(d,'F5A524')),'pièce 2 orange '+JSON.stringify(print.draw));
  assert.ok(print.draw.some(d=>d.start===72&&d.count===30&&isTint(d,'E34D48')),'pièce 3 rouge '+JSON.stringify(print.draw));
  await evalJS("document.querySelector('#geometry-highlight').click()");await delay(100);
  assert.ok((await evalJS("window.__orbiviaDraw||[]")).some(d=>d.count===102&&isTint(d,'FFFFFF')),'lot rendu filament');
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
