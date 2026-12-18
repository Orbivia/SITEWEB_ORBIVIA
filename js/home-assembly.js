(()=>{
 const area=document.getElementById('assembly'),hero=area.querySelector('figure'),btn=document.getElementById('assembly-play'),caption=document.getElementById('assembly-label');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 if(reduce.matches||navigator.connection?.saveData||!window.WebGLRenderingContext||!window.ResizeObserver||!window.IntersectionObserver)return;
 let resume=false,playY=0,draw,frame=0,playing=false,start=0,p=.12,target=p,lastTime=0,visible=false,active=false,canLoad=false;
 const clamp=x=>Math.max(0,Math.min(1,x));
 const steps=[...area.querySelectorAll('article')];
 let stops=[];
 function layout(){
  const mobile=matchMedia('(max-width:768px)').matches;
  const line=mobile?Math.min(innerHeight*.79,hero.offsetHeight+135):innerHeight*.54;
  stops=steps.map(a=>a.getBoundingClientRect().top+scrollY+a.offsetHeight*.47-line);
  stops[0]=Math.max(120,stops[0]);
 }
 function pause(){
  playing=false;btn.classList.remove('playing');btn.textContent=p>=.998?'Revoir':'Lire l’animation';
 }
 function fallback(){
  active=false;pause();btn.hidden=true;area.classList.remove('active','pinned');caption.textContent='De la carte au produit';
 }
 function cue(){
  if(!active||!visible||frame)return;
  frame=requestAnimationFrame(tick);
 }
 function tick(now){
  frame=0;if(!active||!visible)return;
  const dt=now-lastTime;lastTime=now;
  p=playing?clamp((now-start)/16000):p+(target-p)*(1-Math.exp(-dt/65));
  if(!playing&&Math.abs(p-target)<.0006)p=target;
  const label=p<.205?'Routage du circuit':p<.43?'Pose des composants':p<.595?'Connectique':p<.79?'Intégration mécanique':p<.955?'Fermeture du boîtier':'Produit assemblé';
  if(!playing&&!resume)btn.textContent=p>.997?'Revoir':'Lire l’animation';if(caption.textContent!==label)caption.textContent=label;
  area.style.setProperty('--progress',p);draw(p);
  if(playing&&p>=1){target=1;pause()}
  if(playing||p!==target)cue();
 }
 function scroll(){
  if(!active)return;
  const y=scrollY;
  if(!playing&&y>area.offsetTop+area.offsetHeight)return;
  if(playing&&Math.abs(y-playY)<3)return;
  if(playing)pause();
  resume=false;const [a,b,c]=stops;
  target=y<a?.12+.35*clamp(y/a):y<b?.47+.27*clamp((y-a)/Math.max(1,b-a)):.74+.26*clamp((y-b)/Math.max(1,c-b));
  if(Math.abs(p-target)>.0005)cue();
 }
 function ready(){
  if(active||reduce.matches)return;
  active=true;area.classList.add('active');btn.hidden=false;
  layout();scroll();cue();
 }
 btn.onclick=()=>{
  if(playing){target=p;pause();resume=true;btn.textContent="Reprendre";return}
  if(hero.getBoundingClientRect().bottom>innerHeight)hero.scrollIntoView({block:'center',behavior:'instant'});
  playY=scrollY;playing=true;start=performance.now()-(resume?p:0)*16000;resume=false;
  btn.classList.add('playing');btn.textContent='Pause';cue();
 };
 new ResizeObserver(()=>{layout();scroll()}).observe(area);
 addEventListener('scroll',scroll,{passive:true});
 addEventListener('resize',()=>{layout();scroll()});
 new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible){if(canLoad)load();cue();}else if(playing){target=p;pause()}}).observe(area);
 reduce.addEventListener('change',()=>{if(reduce.matches)fallback()});
 const script=document.createElement('script');script.src='js/assembly-v4.js?v=6';
 script.onload=()=>{try{draw=window.orbiviaAssembly(ready,fallback,p)}catch{fallback()}};
 script.onerror=fallback;
 // Laisser le visuel fixe s’afficher avant de charger le moteur 3D.
 script.fetchPriority='low';
 function load(){
  if(visible && !reduce.matches && !script.isConnected)document.head.append(script);
 }
 const observer=new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting)return;
  observer.disconnect();
  const startLoad=()=>{canLoad=true;load()};
  if(window.requestIdleCallback)requestIdleCallback(startLoad,{timeout:1200});
  else setTimeout(startLoad,0);
 });
 observer.observe(hero);
})();
