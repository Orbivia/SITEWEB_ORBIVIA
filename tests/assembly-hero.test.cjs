const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname,'..');
const controller = fs.readFileSync(path.join(root,'js/home-assembly.js'),'utf8');
const bundle = fs.readFileSync(path.join(root,'js/assembly-v4.js'),'utf8');

// Run the actual home controller against a deterministic RAF/event clock.
function controlFixture({reduced=false,saveData=false}={}) {
 const frames=new Map(),intersections=[],events={},reduceEvents={},classes=new Set(),draws=[];
 let rid=0,now=1,quality=0; const element={classList:{add(x){classes.add(x)},remove(x){classes.delete(x)},toggle(x,y){if(y)classes.add(x);else classes.delete(x)}},querySelector(){return stage}};
 const stage={},button={hidden:true,attributes:{},classList:{toggle(){}},setAttribute(k,v){this.attributes[k]=v}};
 const script={},document={hidden:false,getElementById(id){return id==='assembly'?element:button},createElement(){return script},head:{append(s){s.isConnected=true;s.onload()}},addEventListener(k,f){events[k]=f}};
 const requestAnimationFrame=f=>{const id=++rid;frames.set(id,f);return id};
 const cancelAnimationFrame=i=>frames.delete(i);
 const context={window:{WebGLRenderingContext:1,ResizeObserver:1,IntersectionObserver:1,Path2D:1,requestIdleCallback:1,orbiviaAssembly(ready){const draw=v=>draws.push(v);draw.reduceQuality=()=>quality++;ready();return draw}},navigator:{connection:{saveData}},document,matchMedia:()=>({matches:reduced,addEventListener(k,f){reduceEvents[k]=f}}),IntersectionObserver:class {constructor(cb,opts){this.cb=cb;this.opts=opts;intersections.push(this)}observe(){}disconnect(){}},requestAnimationFrame,cancelAnimationFrame,requestIdleCallback:f=>f()};
 vm.runInNewContext(controller,context);
 function visible(value){for(const i of intersections)i.cb([{isIntersecting:value}])}
 function advance(ms,step=34){const end=now+ms;while(now<end){now=Math.min(now+step,end);const pending=[...frames];frames.clear();for(const [,f]of pending)f(now)}}
 return {visible,advance,draws,classes,button,document,events,reduceEvents,intersections,quality:()=>quality};
}

test('hero: smooth fallback/start, 16.6s motion plus 3.4s hold, replay and pause',()=>{
 const f=controlFixture();assert.equal(f.button.hidden,true);assert.equal(f.intersections.length,2);
 f.visible(true);f.advance(300);assert.equal(f.classes.has('active'),true);assert.ok(f.draws[0]>=.12);assert.ok(f.draws.at(-1)<.15);
 f.advance(5000);const before=f.draws.length;f.button.onclick();f.advance(2000);assert.equal(f.draws.length,before);assert.equal(f.button.attributes['aria-label'],'Reprendre l’animation');
 f.button.onclick();f.advance(11600);assert.equal(f.draws.at(-1),1);assert.equal(f.button.attributes['aria-label'],'Mettre l’animation en pause');
 const final=f.draws.length;f.advance(3300);assert.equal(f.draws.length,final);assert.equal(f.button.attributes['aria-label'],'Revoir l’animation');
 f.button.onclick();f.advance(250);assert.ok(f.draws.at(-1)<.16);
});
test('hero: hidden page stops progression; reduced motion/save-data keep the poster',()=>{
 const f=controlFixture();f.visible(true);f.advance(1500);const n=f.draws.length;
 f.visible(false);f.advance(5000);assert.equal(f.draws.length,n);f.visible(true);f.advance(250);assert.ok(f.draws.length>n);
 f.document.hidden=true;f.events.visibilitychange();const q=f.draws.length;f.advance(1000);assert.equal(f.draws.length,q);
 assert.equal(controlFixture({reduced:true}).intersections.length,0);assert.equal(controlFixture({saveData:true}).intersections.length,0);
 const s=controlFixture();s.visible(true);s.advance(1000,70);assert.equal(s.quality(),1);s.advance(2000,70);assert.equal(s.quality(),1);
});

// The production bundle includes actual Three.js geometry. Use its own scene,
// Box3, matrices and meshes with a no-op renderer (no GPU required), to check
// actual port openings and the final assembly dimensions deterministically.
function geometryFixture(mode=undefined){
 const counts={stroke:0,drawImage:0,render:0};
 const canvas=()=>{const canvas={width:0,height:0};const noop=()=>{};const ctx={canvas,translate:noop,scale:noop,rotate:noop,save:noop,restore:noop,clearRect:noop,fillRect:noop,fillText:noop,beginPath:noop,arc:noop,fill:noop,stroke(){counts.stroke++},drawImage(){counts.drawImage++},createRadialGradient(){return{addColorStop:noop}}};canvas.getContext=()=>ctx;return canvas};
 const stage={dataset:{scene:mode},clientWidth:660,clientHeight:500,append(){}};
 const context={console:{warn(){}},document:{querySelector(){return stage},createElement(){return canvas()}},devicePixelRatio:1.5,window:{},Image:class{constructor(){this.complete=true;this.naturalWidth=0}},Path2D:class{moveTo(){}lineTo(){}},ResizeObserver:class{observe(){}},performance:{now:()=>0}};
 context.globalThis=context;
 const pos=bundle.indexOf('window.orbiviaAssembly=function');assert.ok(pos>0);vm.createContext(context);vm.runInContext(bundle.slice(0,pos),context);
 class Renderer{constructor(){this.domElement={addEventListener(){}};this.shadowMap={}}setPixelRatio(x){this.pixelRatio=x}setSize(){}render(scene){counts.render++;scene.updateMatrixWorld(true)}}
 context.THREE.WebGLRenderer=Renderer;
 let code=bundle.slice(pos).replace('return draw;\n}', 'globalThis.fixture={scene,root,pcb,base,lid,moving,gl};return draw;\n}');
 // Test the exact windows the production code derived from the actual connector geometry.
 code=code.replace(' // Omit material exactly where measured port apertures fall.', ' globalThis.portWindows=holes;\n // Omit material exactly where measured port apertures fall.');
 vm.runInContext(code,context);
 const draw=context.window.orbiviaAssembly(()=>{},()=>{throw Error('unexpected fallback')},.12);
 return{context,draw,counts};
}

test('hero: fitted shell walls clear actual I/O windows and use the same outline',()=>{
 const {context,draw}=geometryFixture(),{root,pcb,base,lid}=context.fixture,T=context.THREE;
 assert.equal(context.portWindows.left.length,4);assert.equal(context.portWindows.front.length,1);
 // Each opening must fit the straight portion, leaving the radiused corners intact.
 for(const [side,ports] of Object.entries(context.portWindows))for(const [a,b,y0,y1]of ports){const half=(side==='front'||side==='back'?132:128)/2-3.2;assert.ok(a>=-half-1e-5,`${side} aperture ${a}`);assert.ok(b<=half+1e-5,`${side} aperture ${b}`);assert.ok(y0>=-4&&y1<=22&&y1>y0);}
 draw(1);root.position.set(0,0,0);root.scale.setScalar(1);root.updateMatrixWorld(true);
 for(const v of [base.position.x,base.position.y,lid.position.y,pcb.position.y])assert.ok(Math.abs(v)<1e-8);
 for(const obj of lid.children){const side=obj.userData.enclosureSide;if(!side)continue;const b=new T.Box3().setFromObject(obj,true);const axis=side==='left'||side==='right'?'z':'x';for(const [lo,hi,y0,y1]of context.portWindows[side]){const dx=Math.min(hi,b.max[axis])-Math.max(lo,b.min[axis]),dy=Math.min(y1,b.max.y)-Math.max(y0,b.min.y);assert.ok(dx<=.0001||dy<=.0001,`wall obstructs ${side} window: ${dx} × ${dy}`);}}
 const baseBounds=new T.Box3().setFromObject(base,true),lidBounds=new T.Box3().setFromObject(lid,true);
 assert.ok(Math.abs((baseBounds.max.x-baseBounds.min.x)-(lidBounds.max.x-lidBounds.min.x))<.4);
 assert.ok(Math.abs((baseBounds.max.z-baseBounds.min.z)-(lidBounds.max.z-lidBounds.min.z))<.4);
 assert.ok(Math.abs(baseBounds.max.x-66)<.5&&Math.abs(baseBounds.max.z-64)<.5);
});
test('geometry: copper cache reuses completed routes and can replay; existing print scene initializes',()=>{
 const f=geometryFixture(),c=f.counts;assert.ok(c.stroke>0);const original=c.stroke;f.draw(.12);assert.equal(c.stroke,original);f.draw(.5);const complete=c.stroke;assert.ok(complete>original);f.draw(.7);assert.equal(c.stroke,complete);f.draw(.12);assert.ok(c.stroke>complete);
 const print=geometryFixture('print');print.draw(1);assert.ok(print.counts.render>=2);assert.equal(print.context.portWindows,undefined);
});
