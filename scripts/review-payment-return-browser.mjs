import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join,extname,sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const root=resolve(new URL('..',import.meta.url).pathname);
const browser=process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/chromium','/opt/google/chrome/chrome'].find(p=>spawnSync(p,['--version'],{stdio:'ignore'}).status===0);
const pages=['/paiement-retour.html','/paiement-annule.html','/paiement-test-retour.html','/paiement-test-annule.html'];
const mime={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.webp':'image/webp'};
test('Retours Stripe : navigateur 320/390/1280, clair/sombre et paramètres non réfléchis',{timeout:60000},async()=>{
 assert.ok(browser,'Chrome requis pour la recette');
 const requests=[];
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1'),file=resolve(root,'.'+decodeURIComponent(u.pathname));
   assert.ok(file.startsWith(root+sep));
   requests.push({path:u.pathname,referer:req.headers.referer});
   res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(await readFile(file));
  }catch{if(!res.headersSent)res.writeHead(404);res.end('Not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const profile=await mkdtemp(join(tmpdir(),'orbivia-payment-return-'));
 const proc=spawn(browser,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let ws,seq=0;const pending=new Map(),network=[];
 try{
  let port=0;for(let i=0;i<100;i++){try{port=+(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{if(proc.exitCode!==null)break;await delay(100);}}
  assert.ok(port,'Chrome ne démarre pas');
  const tab=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});
  ws.onmessage=e=>{const r=JSON.parse(e.data);if(r.method==='Network.requestWillBeSent')network.push(r.params.request.url);const q=pending.get(r.id);if(!q)return;pending.delete(r.id);clearTimeout(q.timer);r.error?q.fail(Error(JSON.stringify(r.error))):q.ok(r.result||{});};
  const call=(method,params={})=>new Promise((ok,fail)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);fail(Error('CDP timeout '+method));},6000);pending.set(id,{ok,fail,timer});ws.send(JSON.stringify({id,method,params}));});
  const evalJS=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
  await call('Page.enable');await call('Runtime.enable');await call('Network.enable');await call('Network.setBlockedURLs',{urls:['https://*']});
  for(const [w,h,theme] of [[320,640,'dark'],[390,844,'light'],[1280,800,'light'],[390,844,'dark']]){
   await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<769});
   await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme}]});
   for(const p of pages){
    const u=p+'?session_id=cs_test_SYNTHETIC&payment_status=paid&email=fixture%40example.invalid#<x>';
    await call('Page.navigate',{url:origin+u});
    let ready=false;
    for(let i=0;i<80;i++){if(await evalJS('location.pathname==='+JSON.stringify(p)+'&&document.readyState==="complete"&&!!document.querySelector("main h1")')){ready=true;break;}await delay(75);}
    assert.ok(ready,p+' load');
    const data=await evalJS('(()=>{let a=document.querySelector(".action"),r=a.getBoundingClientRect();return {width:document.documentElement.scrollWidth,inner:innerWidth,heading:document.querySelector("main h1").textContent,body:document.body.innerText,html:document.body.innerHTML,href:a.getAttribute("href"),button:{height:r.height,left:r.left,right:r.right},cookies:document.cookie,local:localStorage.length,session:sessionStorage.length}})()');
    assert.ok(data.width<=data.inner+1,p+' '+w+' overflow');assert.ok(data.button.height>=44&&data.button.left>=0&&data.button.right<=w+1);
    assert.equal(data.href,'mailto:print@orbivia.fr');assert.equal(data.cookies,'');assert.equal(data.local,0);assert.equal(data.session,0);
    assert.doesNotMatch(data.body+' '+data.html,/cs_test_SYNTHETIC|fixture@example\.invalid|payment_status|session_id|<x>/);
    assert.doesNotMatch(data.body,/paiement (?:réussi|accepté|confirmé)|commande confirmée/i);
    assert.equal(/recette test · aucun débit réel/i.test(data.body),p.includes('-test-'));
   }
  }
  assert.ok(network.every(u=>u.startsWith(origin+'/')||u==='about:blank'),JSON.stringify(network.filter(u=>!u.startsWith(origin+'/'))));
  assert.ok(requests.every(x=>!x.referer),'meta no-referrer on assets');
  console.log('16 retours Stripe testés: quatre pages, quatre affichages, aucune donnée réfléchie ni requête externe.');
 }finally{ws?.close();proc.kill();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
});
