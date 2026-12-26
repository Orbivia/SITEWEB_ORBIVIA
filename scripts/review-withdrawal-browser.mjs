import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const root=process.cwd();
const types={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.js':'text/javascript;charset=utf-8','.wasm':'application/wasm','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://localhost').pathname,file=resolve(root,'.'+decodeURIComponent(pathname));
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  if(pathname==='/js/delivery-config.mjs'){
   res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end("export const WITHDRAWAL_ENABLED=!location.search.includes('off');");return;
  }
  if(pathname==='/js/delivery.mjs'){
   res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end("export const deliveryEnabled=()=>true; export const failure=e=>e.message; export async function sendRequest(form,kind,{details}={}){ window.__calls=(window.__calls||0)+1; if(kind!=='retractation'||!details||form.elements.confirmation.value!=='oui')throw Error('relais'); if(location.search.includes('uncertain'))throw Error('incertain'); const ref='FIXTURE-LOCAL-001',submittedAt='2026-12-26T12:00:00.000Z';return {ref,receipt:{ref,submittedAt,name:form.elements.name.value,contract:form.elements.commande.value,email:form.elements.email.value,declaration:'Je vous notifie par la présente ma rétractation du contrat indiqué ci-dessous.'}};}");
   return;
  }
  const data=await readFile(file);
  res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':pathname.includes('/vendor/occt-')?'public,max-age=3600':'no-store'}).end(data);
 }catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port,tmp=await mkdtemp(join(tmpdir(),'orbivia-withdrawal-chrome-'));
const exe=['/usr/bin/google-chrome','/opt/google/chrome/chrome','/usr/bin/chromium'].find(existsSync)||'google-chrome';
const proc=spawn(exe,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--no-first-run','--remote-debugging-port=0','--user-data-dir='+tmp,'about:blank'],{stdio:'ignore'});
let ws,seq=0;const pending=new Map();
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},25000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
async function evalPage(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
async function until(expression,limit=22000){const t=Date.now();while(Date.now()-t<limit){if(await evalPage(expression))return;await delay(60);}throw Error('Timed out: '+expression);}
const reports=[];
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
  for(const mode of ['off','ok','uncertain']){
   await call('Page.navigate',{url:origin+'/retractation.html?fixture='+mode});
   await until('document.readyState==="complete" && !!document.querySelector("#withdrawal-form")');
   assert.ok(await evalPage('document.documentElement.scrollWidth<=innerWidth+1'));
   assert.ok(await evalPage('!!document.querySelector("a[href^=mailto]")'));
   if(mode==='off'){assert.equal(await evalPage('document.querySelector("#withdrawal-form").hidden'),true);continue;}
   await until('!document.querySelector("#withdrawal-form").hidden');
   await evalPage('document.querySelector("#name").value="Client fictif";document.querySelector("#commande").value="CONTRAT-TEST";document.querySelector("#email").value="client@example.invalid";document.querySelector("#withdrawal-form").requestSubmit();');
   assert.equal(await evalPage('document.querySelector("#review").hidden'),false);
   assert.equal(await evalPage('document.activeElement.id'),'review');
   await evalPage('document.querySelector("#edit").click()');
   assert.equal(await evalPage('document.querySelector("#name").readOnly'),false);
   await evalPage('document.querySelector("#withdrawal-form").requestSubmit();document.querySelector("#confirm").click();');
   if(mode==='uncertain'){
    await until('document.querySelector("#feedback").textContent.includes("incertain")');
    assert.equal(await evalPage('document.querySelector("#received").hidden'),true);
    assert.equal(await evalPage('document.querySelector("#confirm").disabled'),true);
    await evalPage('document.querySelector("#confirm").click()');assert.equal(await evalPage('window.__calls'),1);
   }else{
    await until('!document.querySelector("#received").hidden');
    assert.equal(await evalPage('document.activeElement.id'),'received');
    const blobText=await evalPage("new Promise(resolve=>{const create=URL.createObjectURL;URL.createObjectURL=blob=>{blob.text().then(resolve);return create.call(URL,blob)};document.querySelector('#download').click()})");
    for(const v of ['FIXTURE-LOCAL-001','2026-12-26T12:00:00.000Z','CONTRAT-TEST','client@example.invalid','Je vous notifie par la présente'])assert.ok(blobText.includes(v));
    assert.match(await evalPage('document.querySelector("#feedback").textContent'),/séparément/);
    assert.equal(await evalPage('window.__calls'),1);
   }
   reports.push({screen:w+'×'+h,mode,ok:true});
  }
 }
 console.log('Rétractation — recette navigateur hors réseau OK',JSON.stringify(reports));
}finally{ws?.close();proc.kill();server.close();await delay(300);await rm(tmp,{recursive:true,force:true,maxRetries:3});}
