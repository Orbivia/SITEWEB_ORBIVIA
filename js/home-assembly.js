(()=>{
 const area=document.getElementById('assembly'),hero=area.firstElementChild,btn=document.getElementById('assembly-play'),caption=document.getElementById('assembly-label');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 if(reduce.matches||navigator.connection?.saveData||!window.WebGLRenderingContext||!window.ResizeObserver)return;
 let playY=0,draw,frame=0,playing=false,start=0,p=.055,target=p,offset=0,lastTime=0,visible=true,active=false;
 const clamp=x=>Math.max(0,Math.min(1,x));
 function layout(){
  const h=hero.offsetHeight;
  offset=Math.max(0,(innerHeight-h)/2);
  area.style.setProperty('--offset',offset+'px');
  area.classList.toggle('pinned',active&&h<=innerHeight-4);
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
  p=playing?clamp((now-start)/18000):p+(target-p)*(1-Math.exp(-dt/65));
  if(!playing&&Math.abs(p-target)<.0006)p=target;
  const label=p<.205?'Routage du circuit':p<.43?'Pose des composants':p<.595?'Connectique':p<.79?'Intégration mécanique':p<.955?'Fermeture du boîtier':'Produit assemblé';
  if(caption.textContent!==label)caption.textContent=label;
  area.style.setProperty('--progress',p);draw(p);
  if(playing&&p>=1){target=1;pause()}
  if(playing||p!==target)cue();
 }
 function scroll(){
  if(!active)return;
  const distance=area.offsetHeight-hero.offsetHeight;
  if(distance<5)return;
  if(playing&&Math.abs(scrollY-playY)<3)return; if(playing)pause();
  target=.055+.945*clamp((offset-area.getBoundingClientRect().top)/distance);
  cue();
 }
 function ready(){
  if(active||reduce.matches)return;
  active=true;area.classList.add('active');btn.hidden=false;
  layout();scroll();cue();
 }
 btn.onclick=()=>{
  if(playing){target=p;pause();return}
  if(!area.classList.contains('pinned'))area.querySelector('figure').scrollIntoView({block:'center',behavior:'instant'});
  playY=scrollY;playing=true;start=performance.now()-(p>.997?0:p)*18000;
  btn.classList.add('playing');btn.textContent='Pause';cue();
 };
 new ResizeObserver(()=>{layout();scroll()}).observe(hero);
 addEventListener('scroll',scroll,{passive:true});
 addEventListener('resize',()=>{layout();scroll()});
 new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)cue();else if(playing){target=p;pause()}}).observe(area);
 reduce.addEventListener('change',()=>{if(reduce.matches)fallback()});
 const script=document.createElement('script');script.src='js/assembly-v4.js';
 script.onload=()=>{try{draw=window.orbiviaAssembly(ready,fallback,p)}catch{fallback()}};
 document.head.append(script);
})();
