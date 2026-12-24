/**
 * Pré-analyse géométrique FDM, triangle soup en mm.
 * Pas de réparation, pas de tranchage, aucune garantie de fabricabilité.
 * Ne jamais inférer une épaisseur locale, une auto-intersection ou exhaustivité d'un simple aperçu.
 */
const H2S=[340,320,340];
export const PRINTABILITY_LIMITS=Object.freeze({
  maxTriangles:25000, hardMaxTriangles:40000, maxTotalTriangles:40000, maxPieces:32,
  weldToleranceMm:0.0001, maxWeldToleranceMm:0.001, workerTimeoutMs:4000,
  thinEnvelopeMm:0.8, overhangAngleDeg:45, bedToleranceMm:0.02
});
function output(issues,metrics,checks,limits,notExecuted=false){
 const blocking=issues.some(i=>i.severity==='error');
 return {status:blocking?'blocked':notExecuted?'not_executed':issues.some(i=>i.severity==='warning')?'warning':'ok',
  blocking,issues,metrics,checks,limits,
  methodology:'Pré-analyse géométrique, orientation fournie ; validation finale dans Bambu Studio.'};
}
function optLimit(n,def,cap){return Number.isSafeInteger(n)&&n>0?Math.min(n,cap):def;}
function opts(o={}){
 if(!o||typeof o!=='object')o={};
 const weld=Number.isFinite(o.weldToleranceMm)?Math.min(PRINTABILITY_LIMITS.maxWeldToleranceMm,Math.max(1e-6,o.weldToleranceMm)):PRINTABILITY_LIMITS.weldToleranceMm;
 return {...PRINTABILITY_LIMITS,maxTriangles:optLimit(o.maxTriangles,PRINTABILITY_LIMITS.maxTriangles,PRINTABILITY_LIMITS.hardMaxTriangles),
  maxPieces:optLimit(o.maxPieces,PRINTABILITY_LIMITS.maxPieces,PRINTABILITY_LIMITS.maxPieces),
  maxTotalTriangles:optLimit(o.maxTotalTriangles,PRINTABILITY_LIMITS.maxTotalTriangles,PRINTABILITY_LIMITS.maxTotalTriangles),
  weldToleranceMm:weld};
}
function fitH2S([x,y,z]){
 return z<=H2S[2]&&((x<=H2S[0]&&y<=H2S[1])||(x<=H2S[1]&&y<=H2S[0]));
}
function axisPermutationFits(dims){
 const sorted=[...dims].sort((a,b)=>a-b),machine=[...H2S].sort((a,b)=>a-b);
 return sorted.every((v,i)=>v<=machine[i]);
}
function packedArray(mesh){
 const p=mesh?.preview;
 return (p instanceof Float32Array||p instanceof Float64Array)?p:null;
}
function makeWeld(tol,origin){
 const exact=new Map(), buckets=new Map(), verts=[], approximated=[];
 let nonExact=0,ambiguous=0;
 const t2=tol*tol;
 function get(x,y,z){
  const key=x+','+y+','+z;
  if(exact.has(key))return exact.get(key);
  const a=Math.floor((x-origin[0])/tol),b=Math.floor((y-origin[1])/tol),c=Math.floor((z-origin[2])/tol);
  let nearest=-1,nearestD=t2,nearCount=0;
  for(let i=-1;i<=1;i++){
   const row=buckets.get(a+i);if(!row)continue;
   for(let j=-1;j<=1;j++){
    const col=row.get(b+j);if(!col)continue;
    for(let k=-1;k<=1;k++){
     const list=col.get(c+k);if(!list)continue;
     for(const id of list){
      const v=verts[id],d=(x-v[0])**2+(y-v[1])**2+(z-v[2])**2;
      if(d<=t2){nearCount++;if(nearest<0||d<nearestD||(d===nearestD&&id<nearest)){nearest=id;nearestD=d;}}
     }
    }
   }
  }
  if(nearCount>1)ambiguous++;
  let id=nearest;
  if(id<0){
   id=verts.length;verts.push([x,y,z]);approximated.push(false);
   let row=buckets.get(a);if(!row){row=new Map();buckets.set(a,row);}
   let col=row.get(b);if(!col){col=new Map();row.set(b,col);}
   let list=col.get(c);if(!list){list=[];col.set(c,list);}list.push(id);
  }else if(nearestD>0){nonExact++;approximated[id]=true;}
  exact.set(key,id);return id;
 }
 return {get,approximated,stats:()=>({uniqueVertexCount:verts.length,weldedNonExactCoordinates:nonExact,ambiguousWeldCoordinates:ambiguous})};
}
function dsu(n){
 const parent=Int32Array.from({length:n},(_,i)=>i),sizes=new Uint32Array(n);sizes.fill(1);
 function find(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
 function union(a,b){a=find(a);b=find(b);if(a===b)return;if(sizes[a]<sizes[b])[a,b]=[b,a];parent[b]=a;sizes[a]+=sizes[b];}
 return {find,union};
}
/** Analyse d'un seul maillage complet, avec position/transformations déjà appliquées. */
export function analyzePrintability(mesh, options={}){
 const limits=opts(options), issues=[],metrics={};
 const checks={input:'not_executed',dimensions:'not_executed',triangles:'not_executed',topology:'not_executed',orientation:'not_executed',volume:'not_executed',overhang:'not_executed',bedContact:'not_executed',thinEnvelope:'not_executed'};
 const add=(code,severity,message,m)=>issues.push({code,severity,message,...(m?{metrics:m}:{})});
 const done=(notExecuted=false)=>output(issues,metrics,checks,limits,notExecuted);
 try{
  const p=packedArray(mesh);
  if(!p){add('preview_missing','warning','Maillage complet indisponible : analyse géométrique non exécutée.');return done(true);}
  if(p.length===0||p.length%9!==0){checks.input='invalid';add('triangle_buffer_invalid','error','Maillage vide ou liste de triangles incomplète.');return done();}
  const n=p.length/9;metrics.triangleCount=n;
  if(mesh.triangleCount!==undefined&&(!Number.isSafeInteger(mesh.triangleCount)||mesh.triangleCount!==n)){
   add('preview_incomplete','warning','Nombre de triangles fourni différent de la géométrie inspectée : pas de conclusion sur le maillage complet.');return done(true);
  }
  if(n>limits.maxTriangles){add('complexity_limit','warning','Maillage trop complexe pour cette pré-analyse locale ; contrôle dans le trancheur nécessaire.',{triangleCount:n,maxTriangles:limits.maxTriangles});return done(true);}
  const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];let maxAbs=0;
  for(let i=0;i<p.length;i++){
   const v=p[i];if(!Number.isFinite(v)){checks.input='invalid';add('non_finite_coordinate','error','Coordonnée non finie dans le maillage.');return done();}
   const a=i%3;mn[a]=Math.min(mn[a],v);mx[a]=Math.max(mx[a],v);maxAbs=Math.max(maxAbs,Math.abs(v));
  }
  const dims=mx.map((v,i)=>v-mn[i]);metrics.dimensionsMm=dims;metrics.minMm=mn;metrics.maxMm=mx;
  checks.input='ok';checks.dimensions='ok';
  // Le Float32 peut avoir perdu de la précision si l'origine est très éloignée.
  const roundingEstimate=p instanceof Float32Array?maxAbs*2**-23:maxAbs*Number.EPSILON;
  metrics.coordinatePrecisionEstimateMm=roundingEstimate;
  const boundTol=Math.max(0.001,limits.weldToleranceMm*2,roundingEstimate*2);
  if(mesh.dims!==undefined&&(!Array.isArray(mesh.dims)||mesh.dims.length!==3||!mesh.dims.every(Number.isFinite)||dims.some((v,i)=>Math.abs(v-mesh.dims[i])>boundTol))){
   add('preview_bounds_mismatch','warning','Dimensions mesurées différentes du maillage déclaré : aperçu incomplet ou précision insuffisante.');return done(true);
  }
  if(roundingEstimate>limits.maxWeldToleranceMm){
   add('coordinate_precision_limited','warning','Origine très éloignée : précision du maillage insuffisante pour vérifier les arêtes avec la tolérance prévue. Recentrer ou exporter à nouveau.');return done(true);
  }
  if(!dims.every(v=>Number.isFinite(v)&&v>0)){
   checks.dimensions='invalid';add('zero_envelope','error','Une dimension du maillage est nulle : aucune enveloppe volumique détectée.');return done();
  }
  metrics.fitsCurrentOrientation=fitH2S(dims);
  metrics.axisPermutationMayFit=axisPermutationFits(dims);
  if(!metrics.fitsCurrentOrientation){checks.dimensions='outside';add('outside_h2s_current_orientation','warning','Enveloppe hors volume H2S 340 × 320 × 340 mm dans cette orientation. Une autre orientation ou une découpe reste à étudier ; aucun prix automatique dans cette orientation.',{dimensionsMm:dims,axisPermutationMayFit:metrics.axisPermutationMayFit});}
  checks.thinEnvelope='ok';
  // Seulement l'enveloppe globale ; aucune mesure de paroi locale.
  if(Math.min(...dims)<limits.thinEnvelopeMm){checks.thinEnvelope='warning';add('thin_global_envelope','warning','Enveloppe globale inférieure à 0,8 mm sur au moins un axe. Vérifier paramètres et faisabilité ; ce n’est pas une mesure d’épaisseur de paroi.',{smallestDimensionMm:Math.min(...dims)});}
  const tol=Math.min(limits.maxWeldToleranceMm,Math.max(limits.weldToleranceMm,roundingEstimate*2));
  metrics.weldToleranceMm=tol;
  const weld=makeWeld(tol,mn),uf=dsu(n),retained=new Uint8Array(n),edges=new Map();
  const stride=3*n;let degenerate=0,nearDegenerate=0,collapsed=0,surfaceArea=0,bedArea=0,signed=0,absContrib=0;
  // Normales/aires calculées en JS Number, puis détermination des surplombs selon orientation de coque.
  const crossZ=new Float64Array(n),twiceAreas=new Float64Array(n),bedFace=new Uint8Array(n);
  function putEdge(a,b,t){
   const lo=Math.min(a,b),hi=Math.max(a,b),key=lo*stride+hi,sign=a===lo?1:-1;let e=edges.get(key);
   if(!e){e={lo,hi,count:1,balance:sign,t};edges.set(key,e);}
   else{e.count++;e.balance+=sign;uf.union(t,e.t);}
  }
  for(let t=0;t<n;t++){
   const i=t*9;const ax=p[i]-mn[0],ay=p[i+1]-mn[1],az=p[i+2]-mn[2],bx=p[i+3]-mn[0],by=p[i+4]-mn[1],bz=p[i+5]-mn[2],cx=p[i+6]-mn[0],cy=p[i+7]-mn[1],cz=p[i+8]-mn[2];
   const ux=bx-ax,uy=by-ay,uz=bz-az,vx=cx-ax,vy=cy-ay,vz=cz-az;
   const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,area2=Math.hypot(nx,ny,nz);
   const maxEdge2=Math.max(ux*ux+uy*uy+uz*uz,vx*vx+vy*vy+vz*vz,(cx-bx)**2+(cy-by)**2+(cz-bz)**2);
   if(area2===0){degenerate++;continue;}
   if(area2<=maxEdge2*1e-12)nearDegenerate++;
   // Volume orienté autour du coin minimum pour éviter les erreurs de translation.
   const contrib=(ax*(by*cz-bz*cy)+ay*(bz*cx-bx*cz)+az*(bx*cy-by*cx))/6;
   signed+=contrib;absContrib+=Math.abs(contrib);
   twiceAreas[t]=area2;crossZ[t]=nz;surfaceArea+=area2/2;
   if(Math.max(az,bz,cz)<=Math.max(limits.bedToleranceMm,2*tol)){bedFace[t]=1;bedArea+=Math.abs(nz)/2;}
   const a=weld.get(p[i],p[i+1],p[i+2]),b=weld.get(p[i+3],p[i+4],p[i+5]),c=weld.get(p[i+6],p[i+7],p[i+8]);
   if(a===b||b===c||a===c){collapsed++;continue;}
   retained[t]=1;putEdge(a,b,t);putEdge(b,c,t);putEdge(c,a,t);
  }
  Object.assign(metrics,weld.stats(),{degenerateTriangleCount:degenerate,nearDegenerateTriangleCount:nearDegenerate,collapsedByWeldTriangleCount:collapsed,surfaceAreaMm2:surfaceArea,signedVolumeMm3:signed});
  checks.triangles=degenerate||nearDegenerate||collapsed?'warning':'ok';
  if(degenerate===n){checks.triangles='invalid';add('all_degenerate','error','Tous les triangles ont une aire nulle : aucune surface exploitable.');return done();}
  if(degenerate>0)add('degenerate_triangles','warning','Triangles d’aire nulle détectés, à contrôler ou réparer.',{count:degenerate});
  if(nearDegenerate>0)add('near_degenerate_triangles','warning','Triangles très effilés détectés, pouvant rendre le maillage instable.',{count:nearDegenerate});
  if(collapsed>0)add('triangles_collapsed_by_tolerance','warning','Des triangles sont plus petits que la tolérance de rapprochement. Conclusion topologique limitée.',{count:collapsed});
  const roots=new Set();for(let i=0;i<n;i++)if(retained[i])roots.add(uf.find(i));
  let boundary=0,nonmanifold=0,nonmanifoldExact=0,orientationFaults=0;
  for(const e of edges.values()){
   if(e.count===1)boundary++;
   if(e.count>2){nonmanifold++;if(!weld.approximated[e.lo]&&!weld.approximated[e.hi])nonmanifoldExact++;}
   if(e.count===2&&e.balance!==0)orientationFaults++;
  }
  const ambiguous=metrics.ambiguousWeldCoordinates>0||collapsed>0;
  Object.assign(metrics,{boundaryEdgeCount:boundary,nonManifoldEdgeCount:nonmanifold,exactNonManifoldEdgeCount:nonmanifoldExact,orientationConflictEdgeCount:orientationFaults,connectedShellCount:roots.size,retainedTriangleCount:n-degenerate-collapsed});
  checks.topology=!ambiguous&&(boundary||nonmanifoldExact>0)?'invalid':ambiguous||nonmanifold?'limited':'ok';
  if(ambiguous)add('topology_weld_uncertain','warning','Rapprochement de sommets ambigu ou triangles sous la tolérance : résultat d’arêtes à confirmer.');
  if(boundary>0)add('open_edges',ambiguous?'warning':'error','Arêtes ouvertes détectées après rapprochement des sommets : maillage non étanche topologiquement.',{count:boundary,toleranceMm:tol});
  if(nonmanifold>0)add('non_manifold_edges',!ambiguous&&nonmanifoldExact>0?'error':'warning','Arêtes partagées par plus de deux triangles : vérifier la structure du maillage.',{count:nonmanifold,exactCount:nonmanifoldExact,toleranceMm:tol});
  checks.orientation=orientationFaults>0?'limited':boundary||nonmanifold||ambiguous||roots.size!==1?'limited':'ok';
  if(orientationFaults>0)add('inconsistent_winding','warning','Triangles partageant une arête dans le même sens : orientation des faces incohérente, à contrôler.',{count:orientationFaults});
  if(roots.size>1)add('multiple_shells','info','Plusieurs coques connexes détectées dans cette géométrie. Elles peuvent être intentionnelles ; aucune conclusion de collision ou d’intersection.',{count:roots.size});
  const bboxVolume=dims.reduce((a,b)=>a*b,1);const vol=Math.abs(signed);
  const volumeEpsilon=Math.max(Number.EPSILON*64*absContrib,Number.EPSILON*32*bboxVolume,Number.MIN_VALUE);
  Object.assign(metrics,{boundingVolumeMm3:bboxVolume,absoluteSignedVolumeMm3:vol,volumeToleranceMm3:volumeEpsilon});
  const reliable=!boundary&&!nonmanifold&&!orientationFaults&&!ambiguous&&roots.size===1;
  checks.volume=reliable?'ok':'limited';
  if(vol<=volumeEpsilon){
   checks.volume=reliable?'invalid':'limited';add('zero_or_cancelled_volume',reliable?'error':'warning','Volume orienté nul ou annulé numériquement. Vérifier le caractère volumique et l’orientation du maillage.',{absoluteSignedVolumeMm3:vol,toleranceMm3:volumeEpsilon});
  }else if(vol>bboxVolume*1.005){
   checks.volume='warning';add('suspect_volume','warning','Volume orienté supérieur à l’enveloppe : montage, chevauchement ou orientation à vérifier. Aucune détection d’auto-intersections n’est réalisée.',{absoluteSignedVolumeMm3:vol,boundingVolumeMm3:bboxVolume});
  }
  if(reliable&&signed< -volumeEpsilon)add('inverted_shell','warning','Orientation globale des triangles inversée sur une coque fermée. Vérifier l’export ; ce n’est pas une preuve d’impossibilité d’imprimer.');
  // Contact présumé si le point inférieur de cette pièce est placé sur le plateau (pas la position réelle d'un projet).
  metrics.estimatedBedContactAreaMm2=bedArea;metrics.estimatedBedContactFraction=bedArea/(dims[0]*dims[1]);
  checks.bedContact='heuristic';
  if(bedArea<1||metrics.estimatedBedContactFraction<0.005)add('limited_bed_contact','warning','Faible contact plan estimé au point bas de la pièce : orientation, bordure ou supports à vérifier dans Bambu Studio.',{areaMm2:bedArea,fraction:metrics.estimatedBedContactFraction});
  // Les normales ne sont interprétées que pour une seule coque fermée cohérente.
  if(reliable&&vol>volumeEpsilon){
   let count=0,area=0;const orient=signed<0?-1:1,threshold=Math.cos(limits.overhangAngleDeg*Math.PI/180);
   for(let i=0;i<n;i++)if(twiceAreas[i]>0&&!bedFace[i]&&-crossZ[i]*orient/twiceAreas[i]>=threshold){count++;area+=twiceAreas[i]/2;}
   metrics.overhangTriangleCount=count;metrics.overhangAreaMm2=area;metrics.overhangSurfaceFraction=surfaceArea>0?area/surfaceArea:0;
   checks.overhang='heuristic';
   if(area>0)add('downward_overhangs','warning','Surfaces orientées vers le bas hors zone d’appui (heuristique à 45°). Supports, ponts et orientation à vérifier dans Bambu Studio.',{count,areaMm2:area,fraction:metrics.overhangSurfaceFraction});
  }else{
   checks.overhang='not_executed';add('overhang_unverified','warning','Surplombs non calculés : les normales ne sont pas suffisamment fiables pour cette géométrie.');
  }
  return done();
 }catch{
  add('analysis_error','warning','La pré-analyse n’a pas pu être terminée. Aucun résultat de faisabilité ne doit en être déduit.');return done(true);
 }
}
/** Analyse des pièces séparées : ne soude jamais deux pièces entre elles. */
export function analyzePrintabilityPieces(meshes, options={}){
 const limits=opts(options),issues=[],metrics={},checks={pieces:'not_executed'};
 if(!Array.isArray(meshes)||meshes.length===0)return {...output([{code:'pieces_missing',severity:'warning',message:'Aucune géométrie complète à examiner.'}],metrics,checks,limits,true),pieces:[]};
 metrics.pieceCount=meshes.length;
 if(meshes.length>limits.maxPieces)return {...output([{code:'piece_limit',severity:'warning',message:'Trop de pièces pour cette pré-analyse locale.'}],metrics,checks,limits,true),pieces:[]};
 const total=meshes.reduce((s,m)=>s+(packedArray(m)?.length||0)/9,0);
 metrics.totalTriangleCount=total;
 if(total>limits.maxTotalTriangles)return {...output([{code:'total_complexity_limit',severity:'warning',message:'Nombre total de triangles trop élevé pour cette pré-analyse locale.'}],metrics,checks,limits,true),pieces:[]};
 const pieces=meshes.map((mesh,index)=>({index,...analyzePrintability(mesh,options)}));
 for(const p of pieces)for(const issue of p.issues)issues.push({...issue,pieceIndex:p.index});
 const partial=pieces.some(p=>p.status==='not_executed');
 checks.pieces=partial?'limited':'ok';
 metrics.fitsCurrentOrientation=pieces.every(p=>p.metrics.fitsCurrentOrientation===true);
 metrics.fitKnown=pieces.every(p=>typeof p.metrics.fitsCurrentOrientation==='boolean');
 return {...output(issues,metrics,checks,limits,partial),pieces};
}

/**
 * API navigateur : calcul hors du thread d'affichage, sans transfert destructif du buffer.
 * Aucun fallback synchrone coûteux si Worker absent, bloqué ou expiré.
 * Le signal AbortController permet d'abandonner les diagnostics d'un fichier remplacé.
 */
export function analyzePrintabilityAsync(meshOrPieces, options={}, control={}){
 const limits=opts(options);
 const fallback=(code,message)=>output([{code,severity:'warning',message}],{}, {worker:'not_executed'},limits,true);
 const many=Array.isArray(meshOrPieces);
 // Les entrées trop volumineuses sont rejetées avant la copie Worker.
 if(many){
  if(meshOrPieces.length>limits.maxPieces||meshOrPieces.reduce((s,m)=>s+(packedArray(m)?.length||0)/9,0)>limits.maxTotalTriangles)
   return Promise.resolve(fallback('total_complexity_limit','Lot trop complexe pour cette pré-analyse locale.'));
 }else if((packedArray(meshOrPieces)?.length||0)/9>limits.maxTriangles)
  return Promise.resolve(fallback('complexity_limit','Maillage trop complexe pour cette pré-analyse locale.'));
 if(control.signal?.aborted)return Promise.resolve(fallback('analysis_cancelled','Pré-analyse interrompue.'));
 if(typeof Worker!=='function')return Promise.resolve(fallback('worker_unavailable','Pré-analyse locale en arrière-plan indisponible.'));
 return new Promise(resolve=>{
  let worker,timer,settled=false;
  const abort=()=>finish(fallback('analysis_cancelled','Pré-analyse interrompue.'));
  function finish(result){
   if(settled)return;settled=true;clearTimeout(timer);control.signal?.removeEventListener('abort',abort);if(worker)worker.terminate();resolve(result);
  }
  try{
   worker=new Worker(new URL('./printability-worker.mjs',import.meta.url),{type:'module'});
   const timeout=Number.isFinite(control.timeoutMs)?Math.max(100,Math.min(limits.workerTimeoutMs,control.timeoutMs)):limits.workerTimeoutMs;
   timer=setTimeout(()=>finish(fallback('worker_timeout','Pré-analyse interrompue au-delà de la durée maximale ; vérification dans Bambu Studio.')),timeout);
   control.signal?.addEventListener('abort',abort,{once:true});
   if(control.signal?.aborted){abort();return;}
   worker.onmessage=e=>{
    const v=e.data;
    if(!v||!['ok','warning','blocked','not_executed'].includes(v.status)||typeof v.blocking!=='boolean'||!Array.isArray(v.issues))
     finish(fallback('worker_invalid_result','Résultat de pré-analyse indisponible.'));
    else finish(v);
   };
   worker.onerror=()=>finish(fallback('worker_error','Pré-analyse locale interrompue.'));
   worker.onmessageerror=()=>finish(fallback('worker_error','Résultat de pré-analyse illisible.'));
   // Ne transmettre que la géométrie nécessaire, sans nom de fichier ou données personnelles.
   const trim=m=>({preview:packedArray(m),dims:m?.dims,triangleCount:m?.triangleCount});
   worker.postMessage({meshes:many?meshOrPieces.map(trim):null,mesh:many?null:trim(meshOrPieces),options:limits});
  }catch{finish(fallback('worker_unavailable','Pré-analyse locale en arrière-plan indisponible.'));}
 });
}
