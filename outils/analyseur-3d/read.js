const limitBytes=20*1024*1024;
function bounds(){
 const a=[];
 return {add(...pts){if(a.length>=1800000)throw Error('Plus de 200 000 triangles');for(const v of pts)a.push(...v)},finish(unit=1){return new Float32Array(a.map(v=>v*unit))}}
}
function stl(buf){
 const array=new DataView(buf), out=bounds(), n=buf.byteLength>=84?array.getUint32(80,true):0;
 if(n>0&&84+50*n===buf.byteLength){for(let i=0;i<n;i++){const p=96+50*i;const v=[];for(let j=0;j<3;j++)v.push([0,1,2].map(k=>array.getFloat32(p+j*12+k*4,true)));out.add(...v);}return out.finish();}
 const raw=new TextDecoder().decode(buf);if(!/^\s*solid\b/i.test(raw)||!/endsolid\b/i.test(raw))throw Error('STL illisible');
 const pat=/\bvertex\s+([-+.\deE]+)\s+([-+.\deE]+)\s+([-+.\deE]+)/gi;let p=[];for(const m of raw.matchAll(pat)){p.push(m.slice(1).map(Number));if(p.length===3){out.add(...p);p=[];}}if(p.length)throw Error('STL incomplet');return out.finish();
}
async function model3mf(buf){
 const d=new DataView(buf), dec=new TextDecoder(), max=buf.byteLength;let end=max-22;
 while(end>=Math.max(0,max-65557)&&(d.getUint32(end,true)!==0x06054b50||end+22+d.getUint16(end+20,true)!==max)) end--;
 if(end<0||end<max-65557)throw Error('archive 3MF');
 const count=d.getUint16(end+10,true);let i=d.getUint32(end+16,true), entry;
 if(count>2000)throw Error('archive complexe');
 for(let j=0;j<count;j++){
  if(i+46>max||d.getUint32(i,true)!==0x02014b50)throw Error('archive invalide');
  const name=d.getUint16(i+28,true),extra=d.getUint16(i+30,true),comment=d.getUint16(i+32,true);
  if(i+46+name+extra+comment>max)throw Error('archive tronquée');
  const path=dec.decode(new Uint8Array(buf,i+46,name)).replace(/^\//,'').toLowerCase();
  if(path==='3d/3dmodel.model')entry={method:d.getUint16(i+10,true),length:d.getUint32(i+20,true),unpacked:d.getUint32(i+24,true),offset:d.getUint32(i+42,true)};
  i+=46+name+extra+comment;
 }
 if(!entry||entry.unpacked>limitBytes||entry.offset+30>max||d.getUint32(entry.offset,true)!==0x04034b50)throw Error('modèle principal absent');
 const start=entry.offset+30+d.getUint16(entry.offset+26,true)+d.getUint16(entry.offset+28,true);
 if(start+entry.length>max)throw Error('archive tronquée');
 const data=new Uint8Array(buf,start,entry.length);let xml;
 if(entry.method===0)xml=dec.decode(data);
 else if(entry.method===8){const rd=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let size=0,segments=[];for(;;){const {value,done}=await rd.read();if(done)break;size+=value.length;if(size>limitBytes){await rd.cancel();throw Error('archive volumineuse');}segments.push(value);}xml=await new Blob(segments).text();}
 else throw Error('compression non reconnue');
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('XML non accepté');
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 const list=(key,node=doc)=>Array.from(node.getElementsByTagNameNS('*',key));
 const b=list('item'), os=list('object'), mm=list('mesh');
 if(doc.documentElement.localName!=='model'||b.length!==1||os.length!==1||mm.length!==1||b[0].hasAttribute('transform')||b[0].getAttribute('objectid')!==os[0].getAttribute('id'))throw Error('assemblage multi-pièces ou transformé');
 const units={micron:.001,millimeter:1,centimeter:10,inch:25.4,foot:304.8,meter:1000};
 const unit=units[doc.documentElement.getAttribute('unit')||'millimeter'];if(!unit)throw Error('unité inconnue');
 const out=bounds(), verts=list('vertex',mm[0]).map(el=>['x','y','z'].map(k=>el.hasAttribute(k)?Number(el.getAttribute(k)):NaN));
 for(const tri of list('triangle',mm[0])){const pts=['v1','v2','v3'].map(k=>tri.hasAttribute(k)?verts[Number(tri.getAttribute(k))]:null);if(pts.some(v=>!v)) throw Error('maillage invalide');out.add(...pts);}
 return out.finish(unit);
}

