const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {spawnSync}=require('node:child_process'), {deflateRawSync}=require('node:zlib');
const source=fs.readFileSync(path.join(__dirname,'../impression-3d-lille.html'),'utf8');
// Node n'a pas DOMParser. Adaptateur de test basé sur le parseur XML de Python,
// avec les mêmes accès structurés/namespace que le navigateur. Le ZIP et le
// parser 3MF/transformations restent le vrai code de production.
const xmlProgram=String.raw`
import sys,json,io,xml.etree.ElementTree as ET
text=sys.stdin.read()
ns={p[0]:p[1] for _,p in ET.iterparse(io.StringIO(text),events=('start-ns',))}
root=ET.fromstring(text)
def tree(x):
 t=x.tag
 if t.startswith('{'):
  uri,name=t[1:].split('}',1)
 else: uri,name=None,t
 return {'localName':name,'namespaceURI':uri,'attrs':dict(x.attrib),'children':[tree(c) for c in x]}
print(json.dumps({'ns':ns,'root':tree(root)}))
`;
function decorate(raw,ns){
 const el={localName:raw.localName,namespaceURI:raw.namespaceURI,children:[],
  getAttribute(k){return Object.hasOwn(raw.attrs,k)?raw.attrs[k]:null;},
  getAttributeNS(uri,k){return el.getAttribute('{'+uri+'}'+k);},
  hasAttribute(k){return Object.hasOwn(raw.attrs,k);},
  lookupNamespaceURI(k){return ns[k]??null;},
  getElementsByTagNameNS(uri,name){return el.children.flatMap(c=>[...(c.localName===name&&(uri==='*'||c.namespaceURI===uri)?[c]:[]),...c.getElementsByTagNameNS(uri,name)]);}
 };
 el.children=raw.children.map(c=>decorate(c,ns));return el;
}
class DOMParser {
 parseFromString(text){
  let r=spawnSync(process.env.PYTHON||'python3',['-c',xmlProgram],{input:text,encoding:'utf8',maxBuffer:24*1024*1024});
  if(r.error?.code==='ENOENT')r=spawnSync('python',['-c',xmlProgram],{input:text,encoding:'utf8',maxBuffer:24*1024*1024});
  if(r.status!==0)return {documentElement:null,getElementsByTagNameNS:()=>[{}]};
  const data=JSON.parse(r.stdout),documentElement=decorate(data.root,data.ns);
  return {documentElement,getElementsByTagNameNS:(u,n)=>[...(documentElement.localName===n?[documentElement]:[]),...documentElement.getElementsByTagNameNS(u,n)]};
 }
}
const {model3mf,compute,stl}=vm.runInNewContext(
 source.slice(source.indexOf('const colors='),source.indexOf('const limitBytes='))+
 'const limitBytes=20*1024*1024;'+
 source.slice(source.indexOf('const machineRate='),source.indexOf('const el='))+
 '({model3mf,compute,stl})',
 {DOMParser,Blob,TextDecoder,DecompressionStream,Uint8Array,Float32Array,DataView}
);
const CORE='http://schemas.microsoft.com/3dmanufacturing/core/2015/02', PROD='http://schemas.microsoft.com/3dmanufacturing/production/2015/06';
const REL='http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel',RNS='http://schemas.openxmlformats.org/package/2006/relationships';
const table=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc(b){let n=0xffffffff;for(const c of b)n=(n>>>8)^table[(n^c)&255];return (n^0xffffffff)>>>0;}
function zip(entries,method=8,override={}){
 const locals=[],centrals=[];let off=0;
 for(const [name,value] of Object.entries(entries)){
  const raw=Buffer.from(value),data=method===8?deflateRawSync(raw):raw,n=Buffer.from(name),checksum=crc(raw),local=Buffer.alloc(30),central=Buffer.alloc(46),claimed=override[name]??raw.length;
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(method,8);local.writeUInt32LE(checksum,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(claimed,22);local.writeUInt16LE(n.length,26);
  central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(method,10);central.writeUInt32LE(checksum,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(claimed,24);central.writeUInt16LE(n.length,28);central.writeUInt32LE(off,42);
  locals.push(local,n,data);centrals.push(central,n);off+=local.length+n.length+data.length;
 }
 const body=Buffer.concat(locals),cd=Buffer.concat(centrals),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(entries).length,8);end.writeUInt16LE(Object.keys(entries).length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(body.length,16);
 const all=Buffer.concat([body,cd,end]);return all.buffer.slice(all.byteOffset,all.byteOffset+all.byteLength);
}
function meshXml(w,h,z,center=false,open=false){
 const v=Array.from({length:8},(_,i)=>[i&1,i>>1&1,i>>2&1].map((n,k)=>(n-(center ? .5 : 0))*[w,h,z][k]));
 const tri=[];for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])tri.push([a,b,c],[a,c,d]);
 if(open)tri.pop();
 return '<mesh><vertices>'+v.map(([x,y,z])=>'<vertex x="'+x+'" y="'+y+'" z="'+z+'"/>').join('')+'</vertices><triangles>'+tri.map(([a,b,c])=>'<triangle v1="'+a+'" v2="'+b+'" v3="'+c+'"/>').join('')+'</triangles></mesh>';
}
const obj=(id,x)=>'<object id="'+id+'" type="model">'+x+'</object>';
const model=(objects,build='',unit='millimeter')=>'<model xmlns="'+CORE+'" xmlns:p="'+PROD+'" unit="'+unit+'"><resources>'+objects+'</resources><build>'+build+'</build></model>';
const item=(id,attr='')=>'<item objectid="'+id+'" '+attr+'/>';
const comp=(id,attr='')=>'<component objectid="'+id+'" '+attr+'/>';
const rel=(...paths)=>'<Relationships xmlns="'+RNS+'">'+paths.map((p,i)=>'<Relationship Type="'+REL+'" Target="'+p+'" Id="rel'+i+'"/>').join('')+'</Relationships>';
const transform='1 0 0 0 1 0 0 0 1';
function bambu(){
 const a='/3D/Objects/object_20.model',b='/3D/Objects/object_39.model';
 return {
 '_rels/.rels':rel('/3D/3dmodel.model'),
 '3D/_rels/3dmodel.model.rels':rel(a,b),
 '3D/3dmodel.model':model(obj(2,'<components>'+comp(1,'p:path="'+a+'" transform="'+transform+' 0 0 0"')+'</components>')+obj(4,'<components>'+comp(3,'p:path="'+b+'" transform="'+transform+' 0 0 0"')+'</components>'),item(2,'transform="'+transform+' 151 128 2.04999995" printable="1"')+item(4,'transform="'+transform+' 57 128 2.04999995" printable="1"')),
 '3D/Objects/object_20.model':model(obj(1,meshXml(84,84,4.1,true))),
 '3D/Objects/object_39.model':model(obj(3,meshXml(84,210,4.1,true))),
 'Metadata/plate_1.json':'{}',
 'Metadata/model_settings.config':'<config><object id="2"><part subtype="normal_part"><metadata key="extruder" value="1"/></part></object><object id="4"><part subtype="normal_part"><metadata key="extruder" value="1"/></part></object><plate><model_instance/><model_instance/></plate></config>'
 };
}
const close=(actual,wanted,tol=.001)=>assert.ok(Math.abs(actual-wanted)<tol,actual+' != '+wanted);
const sample={material:'pla',color:'noir',qty:1,risk:false,geo:'simple'};
test('3MF Bambu production : fixture 2×2 + 2×5, fichiers externes et deux placements',async()=>{
 const m=await model3mf(zip(bambu()));
 assert.equal(m.partCount,2);assert.equal(m.plates,1);assert.equal(m.manualReason,'');assert.equal(m.preview.length,24*9);
 [178,210,4.1].forEach((x,i)=>close(m.dims[i],x));
 close(m.volume,(84*84+84*210)*4.1);close(m.parts[0].center[0],151);close(m.parts[1].center[0],57);close(m.parts[0].center[2],2.04999995);
 assert.equal(compute({...sample,mesh:m,dims:m.dims}).kind,'price');
 const q=compute({...sample,qty:2,mesh:m,dims:m.dims});assert.equal(q.kind,'price');
 assert.equal(compute({...sample,qty:16,mesh:m,dims:m.dims}).kind,'contact');
});
test('3MF standard : unité inch, translation et rotation récursive ; stockage sans compression',async()=>{
 const entries={'3D/3dmodel.model':model(obj(1,meshXml(1,2,3))+obj(2,'<components>'+comp(1,'transform="0 1 0 -1 0 0 0 0 1 0 0 0"')+'</components>')+obj(3,'<components>'+comp(2,'')+'</components>'),item(3,'transform="'+transform+' 10 5 0"'),'inch')};
 const m=await model3mf(zip(entries,0));assert.equal(m.partCount,1);assert.equal(m.manualReason,'');
 [50.8,25.4,76.2].forEach((x,i)=>close(m.dims[i],x));close(m.center[0],228.6);close(m.center[1],139.7);close(m.center[2],38.1);close(m.volume,6*25.4**3,.01);
});
test('3MF build : copies et instances non imprimables, unités de lot distinctes',async()=>{
 const entries={'3D/3dmodel.model':model(obj(1,meshXml(20,20,10)),item(1)+item(1,'transform="'+transform+' 30 0 0"')+item(1,'printable="0" transform="'+transform+' 60 0 0"'))};
 const m=await model3mf(zip(entries));assert.equal(m.partCount,2);assert.equal(m.skipped,1);assert.equal(m.manualReason,'');close(m.volume,8000);close(m.dims[0],50);
 const q=compute({...sample,mesh:m,dims:m.dims}), single=compute({...sample,mesh:m.parts[0],dims:m.parts[0].dims});close(q.grams,2*single.grams);
});
test('3MF lots ambigus : multi-plateaux, intersections, auxiliaires, hors volume et plans ouverts conservent la vue mais pas le prix',async()=>{
 const multi=bambu();multi['Metadata/plate_2.json']='{}';
 for(const [entries,reason] of [
  [multi,/multi-plateaux/i],
  [{'3D/3dmodel.model':model(obj(1,meshXml(20,20,10)),item(1)+item(1,'transform="'+transform+' 10 0 0"'))},/superposées/],
  [{'3D/3dmodel.model':model(obj(1,meshXml(350,20,10)),item(1))},/dépasse/],
  [{'3D/3dmodel.model':model(obj(1,meshXml(20,20,10,false,true)),item(1))},/Maillage/],
  [{...bambu(),'Metadata/model_settings.config':'<config><object><part subtype="negative_part"/></object><plate><model_instance/><model_instance/></plate></config>'},/Modificateurs/],
  [{'3D/3dmodel.model':model(obj(1,meshXml(20,20,10))+obj(2,'<components>'+comp(1)+comp(1,'transform="'+transform+' 30 0 0"')+'</components>'),item(2))},/quantité physique/]
 ]){
  const m=await model3mf(zip(entries));assert.ok(m.preview.length>0);assert.match(m.manualReason,reason);assert.equal(compute({...sample,mesh:m,dims:m.dims}).kind,'contact');
 }
});
test('3MF sécurité : chemins, cycles, transform invalide, XML, décompression et données corrompues',async()=>{
 const normal={'3D/3dmodel.model':model(obj(1,meshXml(10,10,10)),item(1))};
 await assert.rejects(model3mf(zip({...normal,'../bad.model':'x'})),/chemin/);
 await assert.rejects(model3mf(zip({...normal,'3D/%2e%2e/bad.model':'x'})),/chemin/);
 await assert.rejects(model3mf(zip({'3D/3dmodel.model':model(obj(1,'<components>'+comp(1)+'</components>'),item(1))})),/cycle/);
 await assert.rejects(model3mf(zip({'3D/3dmodel.model':model(obj(1,meshXml(10,10,10)),item(1,'transform="0 0 0 0 0 0 0 0 0 0 0 0"'))})),/singulière/);
 await assert.rejects(model3mf(zip({'3D/3dmodel.model':'<!DOCTYPE model><model/>'})),/XML/);
 await assert.rejects(model3mf(zip({'3D/3dmodel.model':'<model><resources>'})),/XML/);
 await assert.rejects(model3mf(zip(normal,8,{'3D/3dmodel.model':1})),/volumineuse/);
 await assert.rejects(model3mf(zip(normal,8,{'3D/3dmodel.model':25*1024*1024})),/volumineuse/);
 await assert.rejects(model3mf(zip({'3D/3dmodel.model':model(obj(1,'<components>'+comp(1,'p:path="/../bad.model"')+'</components>'),item(1))})),/chemin/);
 const broken=new Uint8Array(zip(normal,0));broken[30+'3D/3dmodel.model'.length]^=1;await assert.rejects(model3mf(broken.buffer),/corrompue/);
});
test('STL : le parser historique extrait toujours un cube',()=>{
 const v=Array.from({length:8},(_,i)=>[i&1,i>>1&1,i>>2&1].map(n=>n*10));
 const lines=['solid cube'];for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])for(const tri of [[a,b,c],[a,c,d]])lines.push('facet normal 0 0 0','outer loop',...tri.map(i=>'vertex '+v[i].join(' ')),'endloop','endfacet');lines.push('endsolid cube');
 const b=Buffer.from(lines.join('\n')),m=stl(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));close(m.volume,1000);assert.equal(m.preview.length,12*9);
});

test('3MF lot : rendu réel des quantités, prix unitaire par lot et récapitulatif sans ambiguïté',async()=>{
 const m=await model3mf(zip(bambu()));
 const program=`
 const els=new Proxy({}, {get(o,k){return o[k]??=({value:'',hidden:false,focus(){},scrollIntoView(){},reportValidity(){return true},addEventListener(){}})}});
 const el=k=>els[k];
 el('fdm-send').hidden=true;el('shape').value='simple';el('qty').valueAsNumber=3;
 el('file').files=[{name:'fixture.3mf',size:2000}];
 const tiers=[1,5,10,20,30];el('tierRows').rows=tiers.map(()=>({cells:[{firstChild:{setAttribute(){}}},{},{}]}));
 let state='editing',directReady=false,directDeliveryEnabled=true,mesh=fixtureMesh,loading=false,fileError=false,invalidStructure=false,serverOnly=false;
 const root={querySelector(){return {value:'noir'}}};
 let diagnostic=null; const renderDiagnostic=()=>{};
 const mode=()=> 'file',selectMaterial=()=> 'pla',populatePalette=()=>{},viewer={update(){}};
 const choose=()=> 'Standard',lotPrice=r=>fmt(r.total),eachFmt=v=>String(v),limitBytes=20*1024*1024,wireLimit=5000000,directLimit=limitBytes,STEP_DIRECT_ENABLED=false;
 `;
 const fixture=vm.runInNewContext(
 source.slice(source.indexOf('const colors='),source.indexOf('const limitBytes='))+
 source.slice(source.indexOf('const machineRate='),source.indexOf('function stl('))+program+
 source.slice(source.indexOf('function render()'),source.indexOf("el('contact').addEventListener('click'"))+
 '({el,render,setDiagnostic:d=>diagnostic=d})',{fixtureMesh:m});
 const {el,render,setDiagnostic}=fixture;
 render();
 assert.equal(el('qty-label').textContent,'Quantité de lots du fichier');
 assert.equal(el('tier-unit').textContent,'Par lot');
 assert.match(el('headline').textContent,/\s€$/);
 assert.match(el('message').textContent,/3 lots · 6 pièces au total/);
 assert.match(el('send-summary').value,/Quantité : 3\nUnité de quantité : lot du fichier \(2 pièces par lot\)\.\nPièces au total : 6/);
 assert.equal(el('tierRows').rows[3].cells[1].textContent,'Sur devis');
 assert.equal(el('tierRows').rows[3].cells[2].textContent,'—');
 el('qty').valueAsNumber=16;render();
 assert.equal(el('headline').textContent,'Sur devis');assert.equal(el('tierBox').hidden,true);
 assert.match(el('send-summary').value,/Pièces au total : 32/);assert.doesNotMatch(el('send-summary').value,/Estimation affichée/);
 el('qty').valueAsNumber=3;
 setDiagnostic({status:'warning',blocking:false});render();assert.match(el('headline').textContent,/\s€$/);
 setDiagnostic({status:'not_executed',blocking:false});render();assert.match(el('headline').textContent,/\s€$/);
 setDiagnostic({status:'blocked',blocking:true});render();assert.equal(el('headline').textContent,'Sur devis');assert.equal(el('tierBox').hidden,true);
 assert.match(el('send-summary').value,/Chiffrage manuel : défaut géométrique détecté/);assert.doesNotMatch(el('send-summary').value,/Estimation affichée/);
 setDiagnostic(null);render();assert.match(el('headline').textContent,/\s€$/);
});

test('Pré-analyse : annuler une lecture obsolète, masquer le diagnostic en mode dimensions et recalculer au retour',async()=>{
 const code=source.slice(source.indexOf('function cancelAnalysis()'),source.indexOf('const mode=()=>root.querySelector'))+
 source.slice(source.indexOf('async function parseFile()'),source.indexOf("el('geometry-highlight').addEventListener('change'"))+
 source.slice(source.indexOf('function handleMode()'),source.indexOf("root.addEventListener('input',e=>{if(e.target.name==='mode')"));
 const fixture=vm.runInNewContext(`
 let epoch=0,mesh=null,loading=false,fileError=false,invalidStructure=false,serverOnly=false,state='editing',diagnostic=null,diagnosticController=null,selectedMode='file',showDiagnosticTint=true;
 let selection='file',mode=()=>selection;
 const el=k=>elements[k]??=( {textContent:'',hidden:false,replaceChildren(){},dataset:{}} ),elements={};
 const deferred=[];const render=()=>{renders.push({mesh,loading,diagnostic,mode:selection});};
 const renders=[],limitBytes=20*1024*1024,wireLimit=5000000,directLimit=limitBytes,round=x=>x,errorDialog={open:false},showError=()=>{},fitsVolume=()=>true;
 const stl=data=>({dims:[10,10,10],preview:new Float32Array(9),volume:1000,partCount:1});
 const analyzePrintabilityAsync=(input,opt,{signal})=>new Promise(resolve=>deferred.push({signal,resolve}));
 `+code+`({el,deferred,renders,parseFile,handleMode,setMode:m=>selection=m,getState:()=>({mesh,loading,diagnostic})})`,{AbortController,Float32Array,TextDecoder});
 fixture.el('file').files=[{name:'a.stl',size:10,arrayBuffer:async()=>new TextEncoder().encode('solid cube\nendsolid cube').buffer}];
 let initial=fixture.parseFile();await new Promise(r=>setImmediate(r));
 assert.equal(fixture.deferred.length,1);assert.equal(fixture.getState().loading,true);
 fixture.setMode('dims');fixture.handleMode();assert.equal(fixture.deferred[0].signal.aborted,true);assert.equal(fixture.getState().mesh,null);
 fixture.deferred[0].resolve({status:'blocked',blocking:true});await initial;
 assert.equal(fixture.getState().diagnostic,null);
 fixture.setMode('file');fixture.handleMode();await new Promise(r=>setImmediate(r));
 assert.equal(fixture.deferred.length,2);
 fixture.el('file').files=[{name:'b.stl',size:10,arrayBuffer:async()=>new TextEncoder().encode('solid cube\nendsolid cube').buffer}];
 let latest=fixture.parseFile();await new Promise(r=>setImmediate(r));
 assert.equal(fixture.deferred[1].signal.aborted,true);assert.equal(fixture.deferred.length,3);
 fixture.deferred[1].resolve({status:'blocked',blocking:true});fixture.deferred[2].resolve({status:'ok',blocking:false});await latest;
 assert.equal(fixture.getState().diagnostic.status,'ok');assert.equal(fixture.getState().loading,false);
});

test('Diagnostic visuel : pièces Bambu distinctes, rouge bloquant, orange heuristique, limitations neutres',async()=>{
 const mesh=await model3mf(zip(bambu()));
 const code=source.slice(source.indexOf('const diagnosticLabels='),source.indexOf('function renderDiagnostic(file)'));
 const {diagnosticView,previewRanges}=vm.runInNewContext(code+'({diagnosticView,previewRanges})');
 assert.deepEqual(JSON.parse(JSON.stringify(previewRanges(mesh))),[{index:0,start:0,count:36},{index:1,start:36,count:36}]);
 const issues=[
  {pieceIndex:0,code:'open_edges',severity:'error'},
  {pieceIndex:0,code:'limited_bed_contact',severity:'warning'},
  {pieceIndex:1,code:'outside_h2s_current_orientation',severity:'warning',metrics:{axisPermutationMayFit:true}},
  {pieceIndex:1,code:'worker_timeout',severity:'warning'},
  {pieceIndex:20,code:'downward_overhangs',severity:'warning'}
 ];
 const view=diagnosticView(mesh,{status:'blocked',blocking:true,issues});
 assert.deepEqual(Array.from(view.levels),['error','warning']);
 assert.match(view.rows[0].text,/Pièce 1 : Maillage ouvert/);
 assert.ok(view.rows.some(r=>r.text==='Pièce 2 : Dimensions : autre orientation à essayer'));
 assert.ok(view.rows.every(r=>!r.text.includes('Pièce 21')));
 assert.deepEqual(Array.from(diagnosticView(mesh,{status:'not_executed',blocking:false,issues:[{code:'worker_timeout',severity:'warning'}]}).levels),[null,null]);
 assert.deepEqual(Array.from(diagnosticView(mesh,{status:'not_executed',blocking:false,issues:[{pieceIndex:1,code:'complexity_limit',severity:'warning'}]}).levels),[null,null]);
 assert.deepEqual(Array.from(diagnosticView(mesh,{status:'warning',blocking:false,issues:[{pieceIndex:1,code:'downward_overhangs',severity:'warning'}]}).levels),[null,'warning']);
 assert.equal(previewRanges({...mesh,preview:new Float32Array(9)})[0].index,null);
 const mono={preview:new Float32Array(108)};
 assert.deepEqual(Array.from(diagnosticView(mono,{status:'warning',blocking:false,issues:[{code:'limited_bed_contact',severity:'warning'}]}).levels),['warning']);
 assert.deepEqual(Array.from(diagnosticView(mono,{status:'blocked',blocking:true,issues:[{code:'open_edges',severity:'error'}]}).levels),['error']);
 assert.equal(compute({...sample,mesh,dims:mesh.dims,diagnostic:{blocking:false,status:'warning'}}).kind,'price');
});
