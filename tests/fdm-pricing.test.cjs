const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync(require('node:path').join(__dirname,'../devis-impression-3d.html'),'utf8');
const {compute,bounds}=require('node:vm').runInNewContext(
 src.slice(src.indexOf('const mats='),src.indexOf('const limitBytes='))+
 src.slice(src.indexOf('const machineRate='),src.indexOf('function stl('))+
 '({compute,bounds})');
const sample={dims:[100,60,30],material:'pla',qty:1,geo:'simple'};
test('FDM : minimum par lot, tarifs matière et dégressivité',()=>{
 assert.equal(compute({...sample,dims:[10,10,10]}).total,12);
 for(const material of ['pla','petg']){
  let prev=0;
  for(let qty=1;qty<=30;qty++){
   const r=compute({...sample,material,qty});
   const cost=r.grams*(material==='pla'?.06:.08)+r.hours*3.5;
   assert.equal(r.total,Math.max(12,Math.ceil(qty*cost*(100-Math.min(20,qty-1))/100)));
   assert.ok(r.total>=prev);prev=r.total;
  }
 }
 assert.ok(compute({...sample,material:'petg'}).total>compute(sample).total);
});
test('FDM : boîte ouverte, pièce standard et bloc plein',()=>{
 const box=compute({...sample,geo:'box'});
 assert.ok(Math.abs(box.grams-(100*60*30-96*56*28)*1.24/1000)<.001);
 assert.ok(box.grams<compute(sample).grams);
 assert.ok(compute(sample).grams<compute({...sample,geo:'solid'}).grams);
});
test('FDM : sections successives d’un cube de 50 mm',()=>{
 const mesh=bounds(),v=Array.from({length:8},(_,i)=>[i&1,i>>1&1,i>>2&1].map(n=>n*50));
 for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]]){
  mesh.add(v[a],v[b],v[c]);mesh.add(v[a],v[c],v[d]);
 }
 const file=mesh.finish(),r=compute({...sample,dims:file.dims,mesh:file});
 assert.ok(Math.abs(r.grams-((200*50*1.2+5000*.8)*.85+125000*.15)*1.24/1000)<.001);
});
test('FDM : traitement manuel des demandes hors barème',()=>{
 for(const data of [{risk:true},{qty:31},{material:'abs'},{dims:[400,20,20]},{fileError:true}])
  assert.equal(compute({...sample,...data}).kind,'contact');
});

test('FDM : tarif noir/blanc −10 %, cumul multiplicatif, minimum officiel',()=>{
 for(const material of ['pla','petg']){
  let prev=0;
  for(let qty=1;qty<=30;qty++){
   const base=compute({...sample,material,qty,color:'jaune'});
   for(const color of ['noir','blanc']){
    const r=compute({...sample,material,qty,color});
    const gross=qty*(r.grams*(material==='pla'?.06:.08)+r.hours*3.5);
    assert.equal(r.stockDiscount,10);
    assert.equal(r.discount,Math.min(20,qty-1));
    assert.equal(r.total,Math.max(12,Math.ceil(gross*(100-r.discount)*90/10000)));
    assert.ok(r.total<=base.total);assert.ok(r.total>=prev);
   }
   prev=compute({...sample,material,qty,color:'blanc'}).total;
   for(const color of ['jaune','rouge','gris','vert','bleu']){
    const r=compute({...sample,material,qty,color});assert.equal(r.stockDiscount,0);assert.equal(r.total,base.total);
   }
  }
 }
 for(const color of ['noir','blanc']){
  const r=compute({...sample,color,dims:[10,10,10]});
  assert.equal(r.total,12);assert.equal(r.minimumApplied,true);
  for(const data of [{risk:true},{qty:31},{material:'abs'},{material:'tpu'},{material:'cf'},{dims:[400,20,20]},{fileError:true}])
   assert.equal(compute({...sample,color,...data}).kind,'contact');
 }
 assert.equal(compute({...sample,color:'perso'}).kind,'contact');
});
test('Vue 3D : hexadécimal abrégé ou complet sans dérive rouge, blanc et noir neutres',()=>{
 const {colorToLinear,colors}=require('node:vm').runInNewContext(
  src.slice(src.indexOf('const colors='),src.indexOf('const mats='))+
  src.slice(src.indexOf('function colorToLinear('),src.indexOf('function createViewer('))+'({colorToLinear,colors})');
 assert.equal(colors.blanc,'#ffffff');
 assert.deepEqual(Array.from(colorToLinear('#fff')),[1,1,1]);
 assert.deepEqual(Array.from(colorToLinear(colors.blanc)),[1,1,1]);
 assert.deepEqual(Array.from(colorToLinear('#000')),[0,0,0]);
 const black=Array.from(colorToLinear(colors.noir));assert.ok(black[0]===black[1]&&black[1]===black[2]&&black[0]<.03);
 for(const color of Object.values(colors)){const c=Array.from(colorToLinear(color));assert.equal(c.length,3);assert.ok(c.every(x=>Number.isFinite(x)&&x>=0&&x<=1));}
 assert.deepEqual(Array.from(colorToLinear('#badhex')),black);
 assert.match(src,/vec3\(rim\)/);
 assert.match(src,/toSrgb\(fill\.r\),toSrgb\(fill\.g\),toSrgb\(fill\.b\)/);
 assert.match(src,/const c=colorToLinear\(paintColor\)/);
});
