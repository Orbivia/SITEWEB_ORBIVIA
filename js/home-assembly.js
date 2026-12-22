(() => {
  const area = document.getElementById('assembly');
  const stage = area.querySelector('#assembly-stage');
  const button = document.getElementById('assembly-play');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches || navigator.connection?.saveData || !window.WebGLRenderingContext ||
      !window.ResizeObserver || !window.IntersectionObserver) return;

  const start = .12, duration = 14000;
  let draw, frame = 0, last = 0, elapsed = 0;
  let visible = false, paused = false, active = false;
  function sync() {
    const playing = active && !paused && elapsed < duration;
    button.classList.toggle('playing', playing);
    button.setAttribute('aria-label', elapsed === duration ? 'Revoir l’animation' : paused ? 'Reprendre l’animation' : 'Mettre l’animation en pause');
    if (playing && visible && !document.hidden) {
      if (!frame) frame = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frame);
      frame = last = 0;
    }
  }
  function tick(now) {
    frame = 0;
    if (last && now - last < 32) { frame = requestAnimationFrame(tick); return; }
    if (last) elapsed = Math.min(duration, elapsed + Math.min(now - last, 100));
    last = now;
    const p = start + (1 - start) * elapsed / duration;
    draw(p);
    if (elapsed === duration) sync();
    else if (active) frame = requestAnimationFrame(tick);
  }
  function ready() {
    if (active || reduce.matches) return;
    active = true;
    area.classList.add('active');
    button.hidden = false;
    sync();
  }
  function fallback() {
    active = false;
    sync();
    area.classList.remove('active');
    button.hidden = true;
  }
  button.onclick = () => {
    if (elapsed === duration) { elapsed = 0; paused = false; }
    else paused = !paused;
    sync();
  };
  const script = document.createElement('script');
  script.src = 'js/assembly-v4.js?v=7';
  script.onload = () => {
    try { draw = window.orbiviaAssembly(ready, fallback, start); }
    catch { fallback(); }
  };
  script.onerror = fallback;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !script.isConnected && !reduce.matches) document.head.append(script);
    sync();
  }).observe(stage);
  document.addEventListener('visibilitychange', sync);
  reduce.addEventListener('change', () => { if (reduce.matches) fallback(); });
})();
