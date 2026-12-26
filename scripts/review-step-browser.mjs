import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const root=process.cwd(), requests=[];let directFixture=false,shippingFixture=false,shippingV3Fixture=false;
const types={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.js':'text/javascript;charset=utf-8','.wasm':'application/wasm','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://localhost').pathname,file=resolve(root,'.'+decodeURIComponent(pathname));
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  if(pathname==='/js/shipping-preview-config.mjs'){
   const config=(await readFile(file,'utf8')).replace(/export const SHIPPING_PREVIEW_ENABLED=(true|false);/,'export const SHIPPING_PREVIEW_ENABLED='+shippingFixture+';').replace(/export const SHIPPING_V3_DIRECT_ENABLED=(true|false);/,'export const SHIPPING_V3_DIRECT_ENABLED='+shippingV3Fixture+';');
   res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(config);return;
  }
  if(pathname==='/js/delivery-config.mjs'){
   const config=(await readFile(file,'utf8')).replace(/export const STEP_DIRECT_ENABLED=(true|false);/,'export const STEP_DIRECT_ENABLED='+directFixture+';');
   res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(config);return;
  }
  if(directFixture&&pathname==='/js/delivery.mjs'){
   const fixture="export const deliveryEnabled=()=>true;export const failure=e=>e.message;export async function sendRequest(form,kind){const f=new FormData(form),a=f.get('attachment');if(kind!=='fdm'||!(a instanceof File))throw Error('fixture');const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await a.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');window.__transmitted={name:a.name,size:a.size,hash:h,qty:f.get('quantity'),risk:f.get('risk'),material:f.get('material'),color:f.get('color'),fulfilment:f.get('fulfilment_mode'),preference:f.get('shipping_preference'),summary:f.get('recapitulatif')};return 'FIXTURE-STEP-OK';}";
   res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(fixture);return;
  }
  const data=await readFile(file);requests.push({path:pathname,bytes:data.length});
  res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':pathname.includes('/vendor/occt-')?'public,max-age=3600':'no-store'}).end(data);
 }catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port,tmp=await mkdtemp(join(tmpdir(),'orbivia-step-chrome-'));
const mediumFile=join(tmp,'medium-assembly.stp');
await writeFile(mediumFile,execFileSync('tar',['-xOf',join(root,'js/vendor/occt-0.0.23/sources/wrapper-source.tar.gz'),'occt-import-js-c2148e54b456b571238d35cac037d304053d64b2/test/testfiles/cax-if/as1_pe_203.stp']));
const stlFile=join(tmp,'fit-36x22x6.stl');
const stlVertices=[[0,0,0],[36,0,0],[36,22,0],[0,22,0],[0,0,6],[36,0,6],[36,22,6],[0,22,6]];
const stlFaces=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
const facets=stlFaces.flatMap(([a,b,c,d])=>[[a,b,c],[a,c,d]]).map(f=>'facet normal 0 0 0\nouter loop\n'+f.map(i=>'vertex '+stlVertices[i].join(' ')).join('\n')+'\nendloop\nendfacet');
await writeFile(stlFile,'solid fixture\n'+facets.join('\n')+'\nendsolid fixture');
const smallAssembly=join(tmp,'assembly-in-gabarit.step');await writeFile(smallAssembly,(await readFile(join(root,'tests/fixtures/step/cube-mm.step'),'utf8')).replaceAll('.MILLI.,.METRE.','.MICRO.,.METRE.'));
const exe=process.env.CHROME_BIN||['/usr/bin/google-chrome','/opt/google/chrome/chrome','/usr/bin/chromium'].find(existsSync)||'google-chrome';
const proc=spawn(exe,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--no-first-run','--remote-debugging-port=0','--user-data-dir='+tmp,'about:blank'],{stdio:'ignore'});
let ws,seq=0;const pending=new Map();
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},25000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
async function evalPage(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
async function until(expression,limit=22000){const t=Date.now();while(Date.now()-t<limit){if(await evalPage(expression))return;await delay(60);}throw Error('Timed out: '+expression);}
const reports=[];
const previewDir=process.env.ORBIVIA_PREVIEW_DIR;if(previewDir)await mkdir(previewDir,{recursive:true});
try{
 let port=0;for(let i=0;i<130;i++){try{port=+(await readFile(join(tmp,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await delay(100);}}
 if(!port)throw Error('Chromium indisponible');
 const tab=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(tab.webSocketDebuggerUrl);
 await new Promise((done,reject)=>{ws.onopen=done;ws.onerror=reject;});
 ws.onmessage=e=>{const r=JSON.parse(e.data),p=pending.get(r.id);if(!p)return;pending.delete(r.id);clearTimeout(p.timer);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result||{});};
 await call('Page.enable');await call('Runtime.enable');await call('DOM.enable');await call('Network.enable');
 await call('Network.setBlockedURLs',{urls:['https://*']});
 for(const [w,h,mobile] of [[1280,720,false],[390,844,true]]){
  await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile});
  await call('Emulation.setTouchEmulationEnabled',{enabled:mobile});
  directFixture=false;
  await call('Network.clearBrowserCache');
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays; if(draw.__orbivia)return; function capture(...args){draw.apply(this,args);if(!window.__captureFit)return;const w=this.drawingBufferWidth,h=this.drawingBufferHeight;if(!w||!h)return;const pixels=new Uint8Array(w*h*4);this.readPixels(0,0,w,h,this.RGBA,this.UNSIGNED_BYTE,pixels);let x0=w,x1=-1,y0=h,y1=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels[(y*w+x)*4+3]>100){x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);}if(x1>=x0){window.__fitPixels={width:w,height:h,x0,x1,y0,y1,coverage:Math.max((x1-x0+1)/w,(y1-y0+1)/h)};}}capture.__orbivia=true;gl.drawArrays=capture;})()`});

  const begin=requests.length;
  await call('Page.navigate',{url:origin+'/impression-3d-lille.html'});
  await until('document.readyState==="complete" && !!document.querySelector("#file") && document.querySelector("#headline").textContent.length>0');
  assert.equal(await evalPage('document.querySelector("#file-help").hidden'),true);
  assert.equal(await evalPage('document.querySelector("#shipping-box").hidden && document.querySelector("#shipping-box").disabled && document.querySelector("#shipping-price-note").hidden'),true);
  assert.equal(await evalPage('document.querySelector("#risk")===null && document.querySelector("#risk-choice")===null'),true);
  assert.equal(await evalPage('document.querySelector("#send-risk").type'),'hidden');
  assert.equal(requests.slice(begin).filter(x=>x.path.includes('/vendor/occt-')).length,0,'pas de WASM au chargement initial');
  const fitDoc=await call('DOM.getDocument'),fitInput=await call('DOM.querySelector',{nodeId:fitDoc.root.nodeId,selector:'#file'});
  await evalPage('window.__captureFit=true');
  await call('DOM.setFileInputFiles',{nodeId:fitInput.nodeId,files:[stlFile]});
  await until('document.querySelector("#fileinfo").textContent.includes("36 × 22 × 6") && window.__fitPixels && !document.querySelector("#contact").hidden');
  await delay(250);
  const stlView=await evalPage('({fit:window.__fitPixels,rect:document.querySelector("#meshcanvas").getBoundingClientRect().toJSON(),top:document.querySelector("#meshcanvas").getBoundingClientRect().top,price:document.querySelector("#headline").textContent,scroll:document.documentElement.scrollWidth})');
  console.log('STL viewport',JSON.stringify({w,h,mobile,...stlView,layout:await evalPage('Object.fromEntries([".header",".intro","#form>fieldset:first-child",".stage","#form .materials","#panel"].map(s=>{const el=document.querySelector(s),c=getComputedStyle(el);return [s,{top:el.getBoundingClientRect().top,height:el.getBoundingClientRect().height,order:c.order,display:c.display,row:c.gridRow}]}))')}));
  if(previewDir){const img=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(previewDir,'print-stl-'+w+'.png'),Buffer.from(img.data,'base64'));}
  assert.ok(stlView.rect.height>=(mobile?280:350),'grand aperçu réel');assert.ok(stlView.fit.coverage>.72&&stlView.fit.coverage<.93,'STL cadré sans zone vide excessive');
  assert.ok(stlView.fit.x0>0&&stlView.fit.y0>0&&stlView.fit.x1<stlView.fit.width-1&&stlView.fit.y1<stlView.fit.height-1,'STL non rogné');
  assert.ok(!mobile||stlView.top<420,'aperçu visible près de la saisie'); assert.ok(stlView.scroll<=w+1);
  assert.match(stlView.price,/12/);
  const stateOf=()=>evalPage('({mat:document.querySelector("#send-material").value,color:document.querySelector("#send-color").value,pla:document.querySelector("#types-pla").hidden,petg:document.querySelector("#types-petg").hidden,tds:document.querySelector("#material-tds").href,badges:document.querySelectorAll(".color-discount").length,summary:document.querySelector("#send-summary").value,price:document.querySelector("#headline").textContent})');
  await evalPage('document.querySelector("[name=family][value=petg]").click()');
  let mat=await stateOf();assert.equal(mat.mat,'petg');assert.equal(mat.pla,true);assert.equal(mat.petg,false);assert.equal(mat.badges,2);assert.match(mat.summary,/30105/);
  await evalPage('document.querySelector("#types-petg [name=stock][value=petgMatte]").click()');
  mat=await stateOf();assert.equal(mat.mat,'petgMatte');assert.equal(mat.color,'blanc');assert.equal(mat.price,'Sur devis');assert.equal(mat.badges,0);assert.match(mat.summary,/35100/);assert.match(mat.tds,/PETG_Matte/);
  await evalPage('document.querySelector("[name=family][value=pla]").click();document.querySelector("#types-pla [name=stock][value=plaSilk]").click()');
  mat=await stateOf();assert.equal(mat.mat,'plaSilk');assert.equal(mat.color,'or');assert.match(mat.summary,/13405/);
  await evalPage('document.querySelector("[name=family][value=petg]").click()');mat=await stateOf();assert.equal(mat.mat,'petgMatte');
  await evalPage('document.querySelector("[name=family][value=pla]").click();document.querySelector("#types-pla [name=stock][value=pla]").click()');mat=await stateOf();assert.equal(mat.mat,'pla');assert.equal(mat.badges,2);assert.match(mat.summary,/10101/);
  reports.push({screen:w+'×'+h,mode:'STL-cadrage-familles',coverage:stlView.fit.coverage,canvas:[stlView.rect.width,stlView.rect.height],top:stlView.top,price:stlView.price});
  console.log(JSON.stringify(reports.at(-1)));
  await evalPage('window.__captureFit=false');

  for(const [file,kind] of [['cube-300mm.stp','cold'],['rounded-cube.step','warm'],['cube-in.step','manual'],['medium-assembly.stp','medium']]){
   const doc=await call('DOM.getDocument'),q=await call('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#file'});
   const start=requests.length,t=performance.now();
   if(kind==='cold')await evalPage('window.__captureFit=true;window.__fitPixels=null');
   await call('DOM.setFileInputFiles',{nodeId:q.nodeId,files:[kind==='medium'?mediumFile:join(root,'tests','fixtures','step',file)]});
   await until('document.querySelector("#fileinfo").textContent.includes(" mm") && document.querySelector("#contact").hidden===false');
   const ms=Math.round(performance.now()-t);
   const report=await evalPage('({info:document.querySelector("#fileinfo").textContent,price:document.querySelector("#headline").textContent,href:document.querySelector("#contact").getAttribute("href"),file:document.querySelector("#file").files[0].name,scroll:document.documentElement.scrollWidth,width:innerWidth})');
   assert.equal(report.file,file);assert.match(report.href,/^mailto:print@orbivia\.fr/);
   assert.ok(report.scroll<=report.width+1,'pas de débordement horizontal');
   if(kind==='cold'){await until('!!window.__fitPixels');const fit=await evalPage('window.__fitPixels');assert.ok(fit.coverage>.72&&fit.coverage<.93,'STEP auto-cadré');assert.ok(fit.x0>0&&fit.y0>0&&fit.x1<fit.width-1&&fit.y1<fit.height-1);await evalPage('window.__captureFit=false');assert.match(report.info,/300 × 300 × 300/);assert.match(report.price,/HT/);assert.equal(await evalPage('document.querySelector("#geometry-note").textContent'),'Contrôle indicatif. Validation technique avant devis.');assert.equal(await evalPage('document.querySelector("#geometry-check").hidden'),true);assert.doesNotMatch(await evalPage('document.querySelector("#geometry-check").textContent'),/Bambu|H2S|P1S|H2C/);}
   assert.doesNotMatch(await evalPage('document.querySelector("#send-summary").value'),/Bambu|H2S|P1S|H2C|usage réglementé|non critique|criticité : non/i);
   assert.equal(await evalPage('document.querySelector("#send-risk").value'),'0');
   if(kind==='manual'){assert.match(report.info,/1000 × 1000 × 1000/);assert.equal(report.price,'Sur devis');}
   if(kind==='medium'){assert.equal(report.price,'Sur devis');}
   const vendorBytes=requests.slice(start).filter(x=>x.path.includes('/vendor/occt-')).reduce((n,r)=>n+r.bytes,0);
   reports.push({screen:w+'×'+h,mode:kind,file,ms,vendorBytes,info:report.info,price:report.price});
   console.log(JSON.stringify(reports.at(-1)));
  }
  await evalPage("(()=>{window.__largeReads=0;const original=File.prototype.arrayBuffer;File.prototype.arrayBuffer=function(){window.__largeReads++;return original.call(this)};const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(20*1024*1024+1)],'large-test.stl'));const input=document.querySelector('#file');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await until('document.querySelector("#fileinfo").textContent.includes("volumineux") && !document.querySelector("#contact").hidden');
  const large=await evalPage('({price:document.querySelector("#headline").textContent,link:decodeURIComponent(document.querySelector("#contact").getAttribute("href")),help:document.querySelector("#quoteHelp").textContent,directHidden:document.querySelector("#fdm-send").hidden,reads:window.__largeReads})');
  assert.equal(large.price,'Sur devis');assert.equal(large.directHidden,true);assert.equal(large.reads,0);
  assert.match(large.link,/^mailto:print@orbivia\.fr/);assert.match(large.link,/Ajouter un lien de téléchargement du fichier/);assert.match(large.help,/lien de téléchargement/);
  reports.push({screen:w+'×'+h,mode:'oversized-manual',bytes:20*1024*1024+1,reads:large.reads,price:large.price});
  directFixture=true;
  for(const [path,kind] of [[join(root,'tests','fixtures','step','cube-300mm.stp'),'direct-simple'],[smallAssembly,'direct-assembly']]){
   const bytes=await readFile(path),hash=createHash('sha256').update(bytes).digest('hex');
   await call('Page.navigate',{url:origin+'/impression-3d-lille.html?fixture='+kind});
   await until('document.readyState==="complete" && location.search.includes("'+kind+'") && !!document.querySelector("#file")');
   const doc=await call('DOM.getDocument'),q=await call('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#file'});
   await call('DOM.setFileInputFiles',{nodeId:q.nodeId,files:[path]});
   await until('document.querySelector("#fileinfo").textContent.includes(" mm") && !document.querySelector("#contact").hidden');
   await evalPage('document.querySelector("#qty").value="30";document.querySelector("#qty").dispatchEvent(new Event("input",{bubbles:true}))');
   assert.equal(await evalPage('document.querySelector("#contact").getAttribute("href")'),'#fdm-send');
   assert.equal(await evalPage('document.querySelector("#receipt").hidden'),true);
   if(kind==='direct-assembly')assert.equal(await evalPage('document.querySelector("#headline").textContent'),'Sur devis');
   if(kind==='direct-simple'){
    for(const [material,color,ref,tds,price] of [['plaPure','noir','17101','PLA_PURE',true],['plaSilk','or','13405','PLA_Silk',true],['petgMatte','blanc','35100','PETG_Matte',false]]){
     await evalPage('document.querySelector("[name=stock][value='+material+']").click()');
     const state=await evalPage('({material:document.querySelector("#send-material").value,color:document.querySelector("#send-color").value,summary:document.querySelector("#send-summary").value,price:document.querySelector("#headline").textContent,tds:document.querySelector("#material-tds").href,tdsBelow:document.querySelector("#material-tds-row").getBoundingClientRect().top>=document.querySelector("#palette").getBoundingClientRect().bottom,width:document.documentElement.scrollWidth})');
     assert.equal(state.material,material);assert.equal(state.color,color);assert.ok(state.summary.includes(ref));assert.ok(state.tds.includes(tds));assert.equal(state.tdsBelow,true);assert.equal(state.price==='Sur devis',!price);assert.ok(state.width<=w+1);
     assert.equal(await evalPage('document.querySelector("#contact").getAttribute("href")'),'#fdm-send');
    }
    await evalPage('document.querySelector("[name=stock][value=plaPure]").click()');
    assert.equal(await evalPage('document.querySelector("#step-licence").textContent'),'Licence');
    assert.equal(await evalPage('document.querySelector("#step-licence").hidden'),false);
   }
   await evalPage('document.querySelector("#contact").click();document.querySelector("#send-email").value="fixture@example.invalid";document.querySelector("#fdm-send").requestSubmit();');
   await until('!document.querySelector("#receipt").hidden');
   const sent=await evalPage('window.__transmitted');
   assert.equal(sent.name,path.split('/').at(-1));assert.equal(sent.size,bytes.length);assert.equal(sent.hash,hash);assert.equal(sent.qty,'30');assert.equal(sent.risk,'0');
   assert.doesNotMatch(sent.summary,/non critique|criticité : non|usage réglementé : non/i);
   if(kind==='direct-simple'){assert.equal(sent.material,'plaPure');assert.equal(sent.color,'noir');assert.match(sent.summary,/Réf. 17101/);}
   if(kind==='direct-assembly')assert.doesNotMatch(sent.summary,/Estimation affichée/);
   assert.match(await evalPage('document.querySelector("#receipt").textContent'),/Nous vous transmettrons votre devis sous 24 h/);
   reports.push({screen:w+'×'+h,mode:kind,qty:30,bytes:sent.size,hashMatch:true,manualPrice:kind==='direct-assembly'});
  }
  await call('Page.navigate',{url:origin+'/impression-3d-lille.html?fixture=manual-volume'});
  await until('document.readyState==="complete" && location.search.includes("manual-volume")');
  const doc=await call('DOM.getDocument'),q=await call('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#file'});
  await call('DOM.setFileInputFiles',{nodeId:q.nodeId,files:[join(root,'tests','fixtures','step','cube-in.step')]});
  await until('document.querySelector("#fileinfo").textContent.includes(" mm") && !document.querySelector("#contact").hidden');
  assert.match(await evalPage('document.querySelector("#contact").getAttribute("href")'),/^mailto:print@orbivia\.fr/);
  await evalPage("(()=>{const dt=new DataTransfer();dt.items.add(new File(['not a STEP'],'invalid.step'));const input=document.querySelector('#file');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await until('document.querySelector("#fileinfo").textContent.includes("Aperçu STEP indisponible") && !document.querySelector("#contact").hidden');
  assert.match(await evalPage('document.querySelector("#contact").getAttribute("href")'),/^mailto:print@orbivia\.fr/);
  reports.push({screen:w+'×'+h,mode:'direct-flag-manual-invalid-volume',ok:true});
  // Shipping is OFF in source. Enable only in isolated fake local module:
  // old signed Worker never receives an unsigned delivery preference.
  shippingFixture=true;
  await call('Page.navigate',{url:origin+'/impression-3d-lille.html?fixture=shipping#dimensions'});
  await until('document.readyState==="complete" && !document.querySelector("#shipping-box").hidden');
  await evalPage('(()=>{for(const [id,v] of [["x","36"],["y","22"],["z","6"],["qty","5"]]){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event("input",{bubbles:true}));}})()');
  const pick=await evalPage('({price:document.querySelector("#headline").textContent,href:document.querySelector("#contact").getAttribute("href"),summary:document.querySelector("#send-summary").value,help:document.querySelector("#shipping-price-note").hidden})');
  assert.match(pick.price,/ HT$/);assert.equal(pick.href,'#fdm-send');assert.equal(pick.help,true);assert.doesNotMatch(pick.summary,/Remise : Livraison/);
  await evalPage('document.querySelector("#contact").click();document.querySelector("[name=fulfilment_mode][value=delivery]").click()');
  const ship=await evalPage('({price:document.querySelector("#headline").textContent,href:decodeURIComponent(document.querySelector("#contact").getAttribute("href")),summary:document.querySelector("#send-summary").value,help:document.querySelector("#shipping-price-note").hidden,pending:document.querySelector("#fdm-send").hidden,form:new FormData(document.querySelector("#fdm-send")).has("fulfilment_mode"),width:document.documentElement.scrollWidth})');
  assert.equal(ship.price,pick.price);assert.equal(ship.help,false);assert.equal(ship.pending,true);assert.equal(ship.form,false);assert.match(ship.href,/^mailto:print@orbivia\.fr/);assert.match(ship.summary,/Livraison en France métropolitaine \(sur devis\)/);assert.match(ship.summary,/fabrication uniquement, hors livraison/);assert.ok(ship.width<=w+1);
  await evalPage('document.querySelector("#shipping-preference").value="home";document.querySelector("#shipping-preference").dispatchEvent(new Event("change",{bubbles:true}))');
  assert.match(await evalPage('document.querySelector("#send-summary").value'),/Préférence : Domicile/);
  await evalPage('document.querySelector("[name=fulfilment_mode][value=pickup]").click()');
  assert.equal(await evalPage('document.querySelector("#contact").getAttribute("href")'),'#fdm-send');assert.equal(await evalPage('document.querySelector("#shipping-price-note").hidden'),true);assert.doesNotMatch(await evalPage('document.querySelector("#send-summary").value'),/Remise : Livraison/);
  assert.equal(await evalPage('typeof window.__transmitted'),'undefined');
  reports.push({screen:w+'×'+h,mode:'shipping-draft-off-pickup-delivery-manual',ok:true,noSend:true});
  // Both feature flags in local fake only. Exact V3 fields + STEP original
  // reach mock sendRequest (no HTTP POST, no mail, no real Worker).
  shippingV3Fixture=true;
  const shippingStep=join(root,'tests','fixtures','step','cube-300mm.stp'),shippingBytes=await readFile(shippingStep);
  await call('Page.navigate',{url:origin+'/impression-3d-lille.html?fixture=shipping-v3-direct'});
  await until('document.readyState==="complete" && !document.querySelector("#shipping-box").hidden');
  const shipDoc=await call('DOM.getDocument'),shipInput=await call('DOM.querySelector',{nodeId:shipDoc.root.nodeId,selector:'#file'});
  await call('DOM.setFileInputFiles',{nodeId:shipInput.nodeId,files:[shippingStep]});
  await until('document.querySelector("#fileinfo").textContent.includes(" mm") && !document.querySelector("#contact").hidden');
  assert.equal(await evalPage('new FormData(document.querySelector("#fdm-send")).has("fulfilment_mode")'),false);
  await evalPage('document.querySelector("[name=fulfilment_mode][value=delivery]").click();document.querySelector("#shipping-preference").value="relay";document.querySelector("#shipping-preference").dispatchEvent(new Event("change",{bubbles:true}))');
  assert.equal(await evalPage('document.querySelector("#contact").getAttribute("href")'),'#fdm-send');
  assert.equal(await evalPage('new FormData(document.querySelector("#fdm-send")).getAll("fulfilment_mode").join(",")'),'delivery');
  assert.equal(await evalPage('new FormData(document.querySelector("#fdm-send")).getAll("shipping_preference").join(",")'),'relay');
  await evalPage('document.querySelector("#contact").click();document.querySelector("#send-email").value="fixture@example.invalid";document.querySelector("#fdm-send").requestSubmit()');
  await until('!document.querySelector("#receipt").hidden');
  const deliverySent=await evalPage('window.__transmitted');
  assert.equal(deliverySent.fulfilment,'delivery');assert.equal(deliverySent.preference,'relay');assert.equal(deliverySent.hash,createHash('sha256').update(shippingBytes).digest('hex'));
  assert.match(deliverySent.summary,/fabrication uniquement, hors livraison/);
  reports.push({screen:w+'×'+h,mode:'shipping-v3-direct-mock',ok:true,hashMatch:true});
  shippingV3Fixture=false;
  shippingFixture=false;
  directFixture=false;
 }
 console.log('STEP browser review OK',JSON.stringify(reports));
}finally{ws?.close();proc.kill();server.close();await delay(300);await rm(tmp,{recursive:true,force:true,maxRetries:3});}
