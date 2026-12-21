import * as T from './engine.js'
const $=id=>document.getElementById(id), V=(...a)=>new T.Vector3(...a), fmt=n=>n.toLocaleString('fr-FR',{maximumFractionDigits:2})
const stage=$('stage'),scene=new T.Scene(),cam=new T.OrthographicCamera()
cam.up.set(0,0,1)
if(!document.createElement('canvas').getContext('webgl2'))$('status').textContent='La vue nécessite WebGL 2. Activez l’accélération graphique ou essayez un autre navigateur.'
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
renderer.localClippingEnabled=true
renderer.setPixelRatio(Math.min(2,devicePixelRatio))
stage.append(renderer.domElement)
const controls=new T.OrbitControls(cam,renderer.domElement)
const plane=new T.Plane(V(0,0,-1),1)
const material=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.8,clippingPlanes:[plane]})
const light=new T.DirectionalLight(0xffffff,1.8)
light.position.set(-2,-3,6)
scene.add(light,new T.HemisphereLight(0xffffff,0xdfebff,1.9))
let mesh,grid,raw,pos,areas,widths,errors,total,dim,scale,mode=1,stats,token=0,measure=false,point,marker
function draw(){if(mesh){grid.visible=cam.position.z>=0;renderer.render(scene,cam)}}
controls.addEventListener('change',draw)
function resize(){
 if(!mesh)return
 const w=stage.clientWidth,h=stage.clientHeight,r=w/h,k=scale*.7
 renderer.setSize(w,h)
 cam.right=k*Math.max(1,r);cam.left=-cam.right;cam.top=k*Math.max(1,1/r);cam.bottom=-cam.top
 cam.near=.0001;cam.far=scale*100;cam.updateProjectionMatrix();draw()
}
new ResizeObserver(resize).observe(stage)
function reset(below=false){
 controls.target.set(0,0,dim.z/2)
 cam.position.copy(controls.target).addScaledVector(V(1,-1.7,below?-1.35:1.15),scale*2)
 cam.zoom=1;controls.update();resize()
}
$('reset').onclick=()=>reset()
$('under').onclick=()=>reset(true)
const modes=['Modèle','Surplombs','Parois fines','Contact plateau','Arêtes suspectes']
const palette=['#7995a9','#fa692c','#e13659','#009f87','#9b4dda']
const hints=['Faites glisser la pièce pour tourner la vue. La molette ou deux doigts permettent de zoomer.','En orange, les faces susceptibles de nécessiter des supports. Regardez sous la pièce.','En rouge, les triangles dont l’épaisseur estimée est inférieure au seuil.','En vert, la surface posée à plat sur le plateau.','En violet, les triangles voisins d’une arête ouverte ou incohérente.']
modes.forEach((name,i)=>{
 const b=document.createElement('button')
 b.style.setProperty('--tone',palette[i]);b.innerHTML=name+'<span></span>'
 b.onclick=()=>{mode=i;paint()};$('modes').append(b)
})
function classify(p,n,angle){
 return p<=.001?3:n < -Math.sin(angle*Math.PI/180)?1:0
}
function analyze(a){
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(a,3))
 g.computeBoundingBox()
 const box=g.boundingBox, d=box.getSize(V()),c=box.getCenter(V())
 if(!Number.isFinite(d.length())||d.length()<.001||d.length()>1e6)throw Error('Dimensions invalides')
 g.translate(-c.x,-c.y,-box.min.z)
 const p=g.attributes.position
 const edges=new Map(),bad=new Uint8Array(p.count/3)
 let volume=0,sum=0
 const v=V(),w=V(),z=V()
 for(let i=0;i<p.count;i+=3){
  volume+=v.fromBufferAttribute(p,i).dot(w.fromBufferAttribute(p,i+1).cross(z.fromBufferAttribute(p,i+2)))
  sum+=v.sub(w.fromBufferAttribute(p,i+1)).cross(z.fromBufferAttribute(p,i+2).sub(w)).length()
  const keys=[0,1,2].map(j=>v.fromBufferAttribute(p,i+j).toArray().map(x=>Math.round(x*1000)).join(','))
  for(let j=0;j<3;j++){
   const x=keys[j],y=keys[(j+1)%3],k=x<y?x+'|'+y:y+'|'+x
   let e=edges.get(k)
   if(!e)edges.set(k,e=[])
   e.push((x<y?1:-1)*(i/3+1))
  }
 }
 if(!sum)throw Error()
 let count=0
 for(const e of edges.values())if(e.length!==2||e[0]*e[1]>0){
  count++;for(const j of e)bad[Math.abs(j)-1]=1
 }
 edges.clear()
 if(volume<0)for(let i=0;i<a.length;i+=9)for(let j=i;j<i+3;j++)[a[j],a[j+3]]=[a[j+3],a[j]]
 p.array.set(a);g.computeVertexNormals()
 const bvh=new T.MeshBVH(g,{indirect:true})
 const ray=new T.Ray(),width=new Float32Array(p.count/3).fill(Infinity)
 for(let i=0;i<p.count;i+=3){
  ray.origin.fromBufferAttribute(p,i).add(v.fromBufferAttribute(p,i+1)).add(w.fromBufferAttribute(p,i+2)).multiplyScalar(1/3)
  ray.direction.fromBufferAttribute(g.attributes.normal,i).negate()
  const hit=bvh.raycastFirst(ray,T.DoubleSide,.00001,2.01)
  if(hit&&hit.face.normal.dot(ray.direction)>0)width[i/3]=hit.distance
 }
 g.dispose()
 errors={bad,count};widths=width;raw=a
}
function orient(index){
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(raw,3))
 if(index===1)g.rotateX(Math.PI)
 if(index===2||index===3)g.rotateY(index===2?-Math.PI/2:Math.PI/2)
 if(index>=4)g.rotateX(index===4?Math.PI/2:-Math.PI/2)
 g.computeBoundingBox()
 const b=g.boundingBox,c=b.getCenter(V())
 g.translate(-c.x,-c.y,-b.min.z);g.computeVertexNormals()
 return g
}
function evaluate(g){
 const p=g.attributes.position,n=g.attributes.normal,faces=new Uint8Array(p.count/3)
 let risk=0,base=0
 for(let i=0;i<p.count;i+=3){
  let j=i/3,t=classify(Math.max(p.getZ(i),p.getZ(i+1),p.getZ(i+2)),n.getZ(i),+$('angle').value)
  faces[j]=t
  if(t===3)base+=areas[j]
  if(t===1)risk+=areas[j]
 }
 return {risk,base,faces}
}
function rebuild(){
 const g=orient($('axis').selectedIndex)
 dim=g.boundingBox.getSize(V());scale=dim.length()
 pos=g.attributes.position
 const v=V(),w=V(),z=V()
 areas=[];total=0
 for(let i=0;i<pos.count;i+=3){
  v.fromBufferAttribute(pos,i)
  const area=w.fromBufferAttribute(pos,i+1).sub(v).cross(z.fromBufferAttribute(pos,i+2).sub(v)).length()/2
  areas.push(area);total+=area
 }
 g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(pos.count*3),3))
 if(mesh){scene.remove(mesh,grid);mesh.geometry.dispose();grid.dispose()}
 mesh=new T.Mesh(g,material);grid=new T.GridHelper(scale*2,32,0x8293a1,0xc0cad0)
 grid.rotateX(Math.PI/2);grid.position.z=-scale*.001
 scene.add(mesh,grid)
 $('size').textContent=dim.toArray().map(fmt).join(' × ')+' mm'
 $('cut').value=1000;stopMeasure();update();reset(mode===1&&stats.risk>0)
}
function update(){
 stats=evaluate(mesh.geometry)
 $('deg').textContent=$('angle').value+'°'
 $('comparison').replaceChildren()
 paint()
}
function paint(){
 const color=mesh.geometry.attributes.color,neutral=new T.Color(palette[0]),hot=new T.Color(palette[mode])
 let thin=0
 for(let j=0;j<areas.length;j++){
  const small=widths[j]<+$('thin').value-1e-5
  if(small)thin+=areas[j]
  const active=mode===2?small:mode===4?errors.bad[j]:stats.faces[j]===mode
  const c=active?hot:neutral
  for(let k=j*3;k<j*3+3;k++)color.setXYZ(k,c.r,c.g,c.b)
 }
 color.needsUpdate=true
 const pct=x=>fmt(100*x/(total||1))+' %'
 const values=[areas.length.toLocaleString('fr-FR')+' triangles',pct(stats.risk),pct(thin),fmt(stats.base)+' mm²',errors.count]
 Array.from($('modes').children).forEach((b,i)=>{b.lastChild.textContent=values[i];b.setAttribute('aria-pressed',mode===i)})
 $('info').textContent=hints[mode]+(errors.count?' Maillage à vérifier, résultats incertains.':'')
 cut()
}
function cut(){
 const h=dim.z*$('cut').value/1000
 plane.constant=+$('cut').value===1000?dim.z+1:h
 $('level').textContent=+$('cut').value===1000?'Entière':fmt(h)+' mm'
 draw()
}
$('cut').oninput=cut
$('axis').onchange=rebuild
$('angle').oninput=()=>{mode=1;update()}
$('thin').onchange=()=>{mode=2;paint()}
$('best').onclick=()=>{
 const options=Array.from($('axis').options,(o,i)=>{
  const g=orient(i),{risk,base}=evaluate(g);g.dispose();return {risk,base,i,name:o.text}
 }).filter(o=>o.base>.001).sort((a,b)=>Math.abs(a.risk-b.risk)>.001?a.risk-b.risk:b.base-a.base)
 const best=options[0],div=$('comparison')
 if(!best){div.textContent='Aucun appui plat détecté parmi les six axes.';return}
 div.textContent='Surplombs · '+fmt(100*stats.risk/(total||1))+' % → '+fmt(100*best.risk/(total||1))+' % avec '+best.name+' en haut. '
 if(best.i!==$('axis').selectedIndex){
  const btn=document.createElement('button');btn.textContent='Appliquer'
  btn.onclick=()=>{$('axis').selectedIndex=best.i;mode=1;rebuild()};div.append(btn)
 }
}
function stopMeasure(){
 measure=false;point=null;$('measure').setAttribute('aria-pressed','false')
 if(marker){scene.remove(marker);marker.geometry.dispose();marker.material.dispose();marker=null}
 $('hint').textContent='Glissez pour tourner · Pincez ou utilisez la molette pour zoomer'
 draw()
}
$('measure').onclick=()=>{
 const start=!measure;stopMeasure()
 if(start){measure=true;$('measure').setAttribute('aria-pressed','true');$('hint').textContent='Sélectionnez deux points sur la surface.'}
}
let down
renderer.domElement.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY])
renderer.domElement.addEventListener('pointerup',e=>{
 if(!measure||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return
 const b=renderer.domElement.getBoundingClientRect(),ray=new T.Raycaster()
 ray.setFromCamera({x:2*(e.clientX-b.left)/b.width-1,y:1-2*(e.clientY-b.top)/b.height},cam)
 const hit=ray.intersectObject(mesh).find(h=>h.point.z<=plane.constant)
 if(!hit)return
 if(point){
  const dist=point.distanceTo(hit.point)
  marker.geometry.setFromPoints([point,hit.point])
  $('hint').textContent='Distance entre les points ≈ '+fmt(dist)+' mm'
  measure=false;$('measure').setAttribute('aria-pressed','false')
 }else{
  point=hit.point;const d=scale*.01
  marker=new T.LineSegments(new T.BufferGeometry().setFromPoints([point.clone().add(V(-d,0,0)),point.clone().add(V(d,0,0))]),new T.LineBasicMaterial({color:0xe52436,depthTest:false}))
  marker.renderOrder=10;scene.add(marker);$('hint').textContent='Choisissez le second point.'
 }
 draw()
})
$('report').onclick=()=>{draw();window.print()}
$('export').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([new T.STLExporter().parse(mesh,{binary:true})]))
 a.download='piece-orientee.stl';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function show(data,name){
 if(!data?.length||data.length%9||data.length>1800000||!data.every(Number.isFinite))throw Error()
 analyze(data);$('name').textContent=name;$('axis').selectedIndex=0;mode=1;rebuild();$('status').textContent=''
}
function demo(){
 token++
 const s=new T.Shape()
 s.moveTo(0,0);s.lineTo(72,0);s.lineTo(72,6);s.lineTo(15,6);s.lineTo(8,13);s.lineTo(8,48);s.lineTo(46,48);s.lineTo(46,54);s.lineTo(0,54);s.closePath()
 const p=new T.Path();p.absarc(4,29,2.4,0,Math.PI*2,true);s.holes.push(p)
 const g=new T.ExtrudeGeometry(s,{depth:32,bevelEnabled:false,curveSegments:20})
 g.rotateX(Math.PI/2)
 show(g.attributes.position.array,'Exemple · Support en C');g.dispose()
}
function step(buf){
 return new Promise((resolve,reject)=>{
  const w=new Worker('step.js')
  const done=a=>{clearTimeout(timer);w.terminate();a?resolve(a):reject(Error())}
  const timer=setTimeout(()=>done(),60000)
  w.onerror=()=>done();w.onmessage=e=>done(e.data);w.postMessage(buf,[buf])
 })
}
async function load(file){
 if(!file)return
 const id=++token
 $('status').textContent='Analyse locale en cours…'
 try{
  if(!file.size||file.size>limitBytes)throw Error()
  const b=await file.arrayBuffer(),ext=file.name.split('.').pop().toLowerCase()
  const data=ext==='stl'?stl(b):ext==='3mf'?await model3mf(b):['stp','step'].includes(ext)?await step(b):null
  if(id===token)show(data,file.name)
 }catch{if(id===token)$('status').textContent='Import impossible. Vérifiez le format, la taille et la limite de 200 000 triangles. Pour un 3MF complexe, exportez une seule pièce en STL. La vue précédente est conservée.'}
}
$('open').onclick=()=>$('file').click()
$('file').onchange=e=>{load(e.target.files[0]);e.target.value=''}
$('demo').onclick=demo
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();load(e.dataTransfer.files[0])}
demo()
