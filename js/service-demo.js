(()=>{
 const stage=document.querySelector('[data-scene]'),fig=stage.closest('figure'),button=fig.querySelector('button'),caption=fig.querySelector('span');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const alt=stage.querySelector('img').alt;
 const original=caption.textContent;
 function fallback(){fig.classList.remove('loaded');caption.textContent=alt;button.hidden=true;stop()}
 let frame=0,draw,elapsed=0,prev=0,visible=false,paused=false,ended=false,loaded=false;
 function stop(){cancelAnimationFrame(frame);frame=0;prev=0}
 function tick(now){
  frame=0;
  if(!visible||paused||!loaded||reduce.matches||document.hidden)return;
  if(prev&&now-prev<32){frame=requestAnimationFrame(tick);return}
  elapsed+=prev?Math.min(now-prev,100):0;prev=now;
  let t=Math.min(1,elapsed/6800);
  draw(t);
  if(t===1){ended=true;button.textContent='Revoir';return}
  frame=requestAnimationFrame(tick)
 }
 function run(){if(!frame&&!ended&&!paused&&visible&&loaded&&!document.hidden)frame=requestAnimationFrame(tick)}
 function ready(){
  if(loaded||reduce.matches)return;
  loaded=true;caption.textContent=original;fig.classList.add('loaded');button.hidden=false;run()
 }
 button.onclick=()=>{
  if(ended){ended=false;elapsed=prev=0;paused=false}else paused=!paused;
  button.textContent=paused?'Reprendre':'Pause';if(paused)stop();else run()
 };
 caption.textContent=alt;
 if(reduce.matches||navigator.connection?.saveData||!window.WebGLRenderingContext||!window.ResizeObserver||!window.IntersectionObserver)return;
 const script=document.createElement('script');script.src='js/assembly-v4.js?v=7';
 script.onload=()=>{try{draw=window.orbiviaAssembly(ready,fallback,0)}catch{fallback()}};
 new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting;
  if(visible&&!script.isConnected)document.head.append(script);
  if(visible)run();else stop()
 },{threshold:.12}).observe(stage);
 document.addEventListener('visibilitychange',()=>document.hidden?stop():run());
 reduce.addEventListener('change',()=>{if(reduce.matches){loaded=false;fallback()}});
})();
