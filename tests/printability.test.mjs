import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzePrintability as analyze,analyzePrintabilityPieces as analyzePieces,PRINTABILITY_LIMITS} from '../js/printability.mjs';

const T=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
function box(x=10,y=10,z=10,offset=[0,0,0],faces=T){
 const v=[[0,0,0],[x,0,0],[x,y,0],[0,y,0],[0,0,z],[x,0,z],[x,y,z],[0,y,z]].map(v=>v.map((q,i)=>q+offset[i]));
 return {preview:new Float32Array(faces.flatMap(f=>f.flatMap(i=>v[i]))),dims:[x,y,z],triangleCount:faces.length};
}
function fromFaces(faces){return {preview:new Float32Array(faces.flat(2)),triangleCount:faces.length};}
const issue=(r,c)=>r.issues.find(i=>i.code===c);
const close=(actual,expected,tol=1e-8)=>assert.ok(Math.abs(actual-expected)<=tol,`${actual} ≠ ${expected}`);
test('cube étanche, volume/aire/contact corrects, aucun surplomb hors base',()=>{
 const r=analyze(box());
 assert.equal(r.status,'ok');assert.equal(r.blocking,false);assert.equal(r.metrics.boundaryEdgeCount,0);
 assert.equal(r.metrics.nonManifoldEdgeCount,0);assert.equal(r.metrics.connectedShellCount,1);
 close(r.metrics.absoluteSignedVolumeMm3,1000);close(r.metrics.surfaceAreaMm2,600);
 close(r.metrics.estimatedBedContactAreaMm2,100);close(r.metrics.overhangAreaMm2,0);
 assert.equal(r.metrics.fitsCurrentOrientation,true);
});
test('translations invariantes, même volume orienté',()=>{
 const r=analyze(box(10,10,10,[-25,123,60]));close(r.metrics.signedVolumeMm3,1000);
 assert.equal(r.status,'ok');close(r.metrics.estimatedBedContactAreaMm2,100);
});
test('triangle manquant : trois arêtes ouvertes, prix à bloquer',()=>{
 const r=analyze(box(10,10,10,[0,0,0],T.slice(1)));
 assert.equal(r.metrics.boundaryEdgeCount,3);assert.equal(issue(r,'open_edges').severity,'error');assert.equal(r.blocking,true);
 assert.equal(r.checks.overhang,'not_executed');
});
test('triangle dupliqué : arêtes non-manifold exactes',()=>{
 const r=analyze(box(10,10,10,[0,0,0],[...T,T[0]]));
 assert.equal(r.metrics.nonManifoldEdgeCount,3);assert.equal(r.metrics.exactNonManifoldEdgeCount,3);
 assert.equal(issue(r,'non_manifold_edges').severity,'error');assert.equal(r.blocking,true);
});
test('triangle d’aire nulle isolé : avertissement, pas blocage si coque étanche',()=>{
 const r=analyze(box(10,10,10,[0,0,0],[...T,[0,0,1]]));
 assert.equal(r.metrics.degenerateTriangleCount,1);assert.equal(r.metrics.boundaryEdgeCount,0);
 assert.equal(issue(r,'degenerate_triangles').severity,'warning');assert.equal(r.blocking,false);
});
test('liste entièrement dégénérée mais enveloppe 3D : blocage',()=>{
 const r=analyze(fromFaces([[[0,0,0],[1,1,1],[2,2,2]]]));
 assert.equal(r.blocking,true);assert.ok(issue(r,'all_degenerate'));
});
test('plan sans épaisseur globale : blocage',()=>{
 const r=analyze(fromFaces([[[0,0,0],[1,0,0],[0,1,0]]]));
 assert.equal(r.blocking,true);assert.ok(issue(r,'zero_envelope'));
});
test('coque fermée coplanaire oblique : volume orienté nul certain',()=>{
 const v=[[0,0,2],[2,0,0],[0,2,0],[1,0.5,0.5]];
 const faces=[[v[0],v[2],v[1]],[v[0],v[1],v[3]],[v[1],v[2],v[3]],[v[2],v[0],v[3]]];
 const r=analyze(fromFaces(faces));assert.equal(r.metrics.boundaryEdgeCount,0);assert.equal(r.metrics.connectedShellCount,1);
 assert.equal(issue(r,'zero_or_cancelled_volume').severity,'error');assert.equal(r.blocking,true);
});
test('un triangle retourné : orientation incohérente sans certifier impossible',()=>{
 const r=analyze(box(10,10,10,[0,0,0],[T[0].slice().reverse(),...T.slice(1)]));
 assert.equal(r.metrics.orientationConflictEdgeCount,3);assert.equal(r.blocking,false);assert.ok(issue(r,'inconsistent_winding'));
 assert.equal(r.checks.overhang,'not_executed');
});
test('coque entièrement inversée : avertissement et normale corrigée pour heuristique',()=>{
 const r=analyze(box(10,10,10,[0,0,0],T.map(t=>t.slice().reverse())));
 assert.ok(issue(r,'inverted_shell'));assert.equal(r.blocking,false);close(r.metrics.signedVolumeMm3,-1000);
 close(r.metrics.overhangAreaMm2,0);
});
test('enveloppe fine seulement : avertissement et aucune conclusion paroi',()=>{
 const r=analyze(box(10,10,0.5));
 assert.equal(r.blocking,false);assert.ok(issue(r,'thin_global_envelope'));
 assert.match(issue(r,'thin_global_envelope').message,/pas une mesure/);
});
test('H2S orientation actuelle hors enveloppe, rotation à étudier',()=>{
 const r=analyze(box(200,150,341));
 assert.equal(r.metrics.fitsCurrentOrientation,false);assert.equal(r.metrics.axisPermutationMayFit,false);
 assert.equal(r.blocking,false);assert.ok(issue(r,'outside_h2s_current_orientation'));
 const s=analyze(box(330,330,300));assert.equal(s.metrics.fitsCurrentOrientation,false);assert.equal(s.metrics.axisPermutationMayFit,true);
 const t=analyze(box(320,340,340));assert.equal(t.metrics.fitsCurrentOrientation,true);
});
test('faible appui d’une pyramide renversée',()=>{
 const v=[[0,0,0],[-5,-5,10],[5,-5,10],[5,5,10],[-5,5,10]];
 const r=analyze(fromFaces([[v[0],v[2],v[1]],[v[0],v[3],v[2]],[v[0],v[4],v[3]],[v[0],v[1],v[4]],[v[1],v[2],v[3]],[v[1],v[3],v[4]]]));
 assert.equal(r.blocking,false);assert.ok(issue(r,'limited_bed_contact'));close(r.metrics.estimatedBedContactAreaMm2,0);
});
test('porte-à-faux : faces inférieures au-dessus du plateau',()=>{
 const cells=[[0,0,0],[0,0,1],[1,0,1],[2,0,1]],set=new Set(cells.map(x=>x.join(','))),faces=[];
 const neighbors=[[0,0,-1],[0,0,1],[0,-1,0],[1,0,0],[0,1,0],[-1,0,0]];
 for(const [x,y,z] of cells){
  const kept=T.filter((_,i)=>!set.has([x+neighbors[Math.floor(i/2)][0],y+neighbors[Math.floor(i/2)][1],z+neighbors[Math.floor(i/2)][2]].join(',')));
  faces.push(...box(10,10,10,[x*10,y*10,z*10],kept).preview);
 }
 const r=analyze({preview:new Float32Array(faces)});
 assert.equal(r.blocking,false);assert.equal(r.metrics.boundaryEdgeCount,0);close(r.metrics.overhangAreaMm2,200);assert.ok(issue(r,'downward_overhangs'));
});
test('rapprochement tolérant d’un sommet dans une face : étanchéité conservée',()=>{
 const b=box();b.preview[0]+=0.00005;delete b.dims;
 const r=analyze(b);assert.equal(r.metrics.boundaryEdgeCount,0);
 assert.ok(r.metrics.weldedNonExactCoordinates>0);assert.equal(r.blocking,false);
});
test('écart supérieur à la tolérance : ouverture détectée',()=>{
 const b=box();b.preview[0]+=0.003;delete b.dims;
 const r=analyze(b);assert.ok(r.metrics.boundaryEdgeCount>0);assert.equal(r.blocking,true);
});
test('triangle minuscule soudé par tolérance : ne bloque pas faussement',()=>{
 const b=box();const r=analyze({preview:new Float32Array([...b.preview,0,0,0,0.00005,0,0,0,0.00005,0])});
 assert.ok(issue(r,'triangles_collapsed_by_tolerance'));assert.equal(r.blocking,false);assert.equal(r.checks.topology,'limited');
});
test('deux pièces touchantes analysées sans soudure inter-pièces',()=>{
 const r=analyzePieces([box(),box(10,10,10,[10,0,0])]);
 assert.equal(r.blocking,false);assert.equal(r.pieces.length,2);
 assert.ok(r.pieces.every(p=>p.metrics.nonManifoldEdgeCount===0&&p.metrics.boundaryEdgeCount===0));
});
test('deux coques dans un seul maillage : surplombs non conclus, pas de fausse intersection',()=>{
 const r=analyze({preview:new Float32Array([...box().preview,...box(10,10,10,[20,0,0]).preview])});
 assert.equal(r.metrics.connectedShellCount,2);assert.equal(r.blocking,false);assert.ok(issue(r,'multiple_shells'));
 assert.equal(r.checks.overhang,'not_executed');
});
test('agrégat signale index de la pièce défectueuse',()=>{
 const r=analyzePieces([box(),box(10,10,10,[0,0,0],T.slice(1))]);
 assert.equal(r.blocking,true);assert.equal(issue(r,'open_edges').pieceIndex,1);
});
test('détection NaN/Infinity et buffer incomplet',()=>{
 const b=box();b.preview[0]=NaN;assert.equal(analyze(b).blocking,true);
 b.preview[0]=Infinity;assert.ok(issue(analyze(b),'non_finite_coordinate'));
 assert.equal(analyze({preview:new Float32Array(10)}).blocking,true);
});
test('aperçu incomplet ou absent : aucun diagnostic certain',()=>{
 assert.equal(analyze({dims:[1,2,3]}).status,'not_executed');
 const b=box();b.triangleCount=13;const a=analyze(b);assert.equal(a.status,'not_executed');assert.equal(a.blocking,false);
 b.triangleCount=12;b.dims=[100,10,10];assert.equal(analyze(b).status,'not_executed');
});
test('origine trop éloignée : précision insuffisante, pas de conclusion fausse',()=>{
 const r=analyze(box(10,10,10,[1e6,1e6,1e6]));assert.equal(r.status,'not_executed');assert.ok(issue(r,'coordinate_precision_limited'));
});
test('limites de complexité bornées et non-exécuté explicite',()=>{
 const a=analyze(box(),{maxTriangles:11});assert.equal(a.status,'not_executed');assert.equal(a.blocking,false);
 const b=analyzePieces([box(),box()],{maxTotalTriangles:12});assert.equal(b.status,'not_executed');
 assert.equal(analyzePieces([box(),box()],{maxPieces:1}).status,'not_executed');
 const c=analyze(box(),{maxTriangles:999999999,weldToleranceMm:999});assert.equal(c.limits.maxTriangles,PRINTABILITY_LIMITS.hardMaxTriangles);assert.equal(c.limits.weldToleranceMm,0.001);
});
test('volume suspect de coques superposées : alerte, pas détection d’intersection',()=>{
 const r=analyze({preview:new Float32Array([...box().preview,...box(10,10,10,[0.001,0.001,0.001]).preview])});
 assert.ok(issue(r,'suspect_volume'));assert.equal(r.blocking,false);assert.match(issue(r,'suspect_volume').message,/Aucune détection/);
});

test('API async : absence de Worker explicite, sans fallback bloquant',async()=>{
 const {analyzePrintabilityAsync}=await import('../js/printability.mjs');
 const old=globalThis.Worker;
 try{
  delete globalThis.Worker;const r=await analyzePrintabilityAsync(box());
  assert.equal(r.status,'not_executed');assert.equal(r.blocking,false);assert.ok(issue(r,'worker_unavailable'));
 }finally{if(old!==undefined)globalThis.Worker=old;}
});
test('API async : limite avant copie et création du Worker',async()=>{
 const {analyzePrintabilityAsync}=await import('../js/printability.mjs');
 const old=globalThis.Worker;
 try{
  globalThis.Worker=class{constructor(){throw Error('doit rester inutilisé');}};
  const r=await analyzePrintabilityAsync(box(),{maxTriangles:11});assert.ok(issue(r,'complexity_limit'));
  const r2=await analyzePrintabilityAsync([box(),box()],{maxTotalTriangles:12});assert.ok(issue(r2,'total_complexity_limit'));
 }finally{if(old!==undefined)globalThis.Worker=old;else delete globalThis.Worker;}
});
test('API async : protocole, géométrie seule et fermeture du Worker',async()=>{
 const {analyzePrintabilityAsync}=await import('../js/printability.mjs');const old=globalThis.Worker;
 let terminated=0,message=null;
 try{
  globalThis.Worker=class{
   constructor(url,opt){assert.match(url.toString(),/printability-worker\.mjs\?v=20261226-neutral$/);assert.equal(opt.type,'module');}
   postMessage(v){message=v;queueMicrotask(()=>this.onmessage({data:analyze(v.mesh,v.options)}));}
   terminate(){terminated++;}
  };
  const b={...box(),name:'ne pas transférer',email:'ne pas transférer'};
  const r=await analyzePrintabilityAsync(b);assert.equal(r.status,'ok');assert.equal(terminated,1);
  assert.deepEqual(Object.keys(message.mesh).sort(),['dims','preview','triangleCount']);
  assert.equal(b.preview.byteLength,12*9*4);
 }finally{if(old!==undefined)globalThis.Worker=old;else delete globalThis.Worker;}
});
test('API async : timeout et annulation terminent le Worker, sans bloquer le prix',async()=>{
 const {analyzePrintabilityAsync}=await import('../js/printability.mjs');const old=globalThis.Worker;
 let terminated=0;
 try{
  globalThis.Worker=class{postMessage(){}terminate(){terminated++;}};
  const a=await analyzePrintabilityAsync(box(),{}, {timeoutMs:100});
  assert.equal(a.status,'not_executed');assert.ok(issue(a,'worker_timeout'));assert.equal(a.blocking,false);
  const aborter=new AbortController(),pending=analyzePrintabilityAsync(box(),{}, {signal:aborter.signal});aborter.abort();
  const b=await pending;assert.ok(issue(b,'analysis_cancelled'));assert.equal(b.blocking,false);
  assert.equal(terminated,2);
 }finally{if(old!==undefined)globalThis.Worker=old;else delete globalThis.Worker;}
});
test('module Worker réellement exécuté dans un worker_thread Node (protocole navigateur adapté)',async()=>{
 const {analyzePrintabilityAsync}=await import('../js/printability.mjs');
 const {Worker:Thread}=await import('node:worker_threads');const old=globalThis.Worker;
 try{
  globalThis.Worker=class{
   constructor(url){
    const wrapper=new URL('data:text/javascript,'+encodeURIComponent(`
      import {parentPort,workerData} from 'node:worker_threads';
      globalThis.self={postMessage:v=>parentPort.postMessage(v)};
      await import(workerData);parentPort.on('message',data=>self.onmessage({data}));
    `));
    this.t=new Thread(wrapper,{workerData:url.href});
    this.t.on('message',data=>this.onmessage?.({data}));
    this.t.on('error',()=>this.onerror?.());
    this.t.on('messageerror',()=>this.onmessageerror?.());
   }
   postMessage(data){this.t.postMessage(data);}
   terminate(){this.t.terminate();}
  };
  const b=box();const r=await analyzePrintabilityAsync(b);
  assert.equal(r.status,'ok');close(r.metrics.absoluteSignedVolumeMm3,1000);assert.equal(b.preview.byteLength,432);
  const a=await analyzePrintabilityAsync([box(),box(10,10,10,[0,0,0],T.slice(1))]);
  assert.equal(a.blocking,true);assert.equal(issue(a,'open_edges').pieceIndex,1);
 }finally{if(old!==undefined)globalThis.Worker=old;else delete globalThis.Worker;}
});

test('Les messages de contrôle client sont indépendants du logiciel et du modèle machine',()=>{for(const mesh of [box(),box(350,20,20),box(10,10,10,[0,0,0],T.slice(1))]){const p=analyze(mesh);assert.doesNotMatch(JSON.stringify({methodology:p.methodology,issues:p.issues}),/Bambu Studio|H2S|P1S|H2C/);assert.equal(p.methodology,'Contrôle indicatif. Validation technique avant devis.');}});
