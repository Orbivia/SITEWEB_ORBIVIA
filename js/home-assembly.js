(() => {
  const area = document.getElementById('assembly');
  const stage = area?.querySelector('#assembly-stage');
  const button = document.getElementById('assembly-play');
  if (!stage || !button) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches || navigator.connection?.saveData || !window.WebGLRenderingContext ||
      !window.ResizeObserver || !window.IntersectionObserver || !window.Path2D) return;

  // Longer assembly sequence, then a clear final inspection, instead of
  // immediately stopping after the final screw/LED appears.
  const start = .12, motionDuration = 16600, duration = 20000;
  let draw, frame = 0, last = 0, elapsed = 0, lastProgress = -1;
  let visible = false, paused = false, active = false, preparing = false, failed = false;
  let slowFrames = [], qualityReduced = false;
  function sync() {
    const playing = active && !paused && elapsed < duration;
    button.classList.toggle('playing', playing);
    button.setAttribute('aria-label', elapsed === duration ? 'Revoir l’animation' : paused ? 'Reprendre l’animation' : 'Mettre l’animation en pause');
    if (playing && visible && !document.hidden) {
      if (!frame) frame = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frame);
      frame = last = 0;
      slowFrames = [];
    }
  }
  function tick(now) {
    frame = 0;
    if (!active || paused || !visible || document.hidden) { sync(); return; }
    const delta = last ? now - last : 0;
    // Aim at 30 fps on ordinary displays; never add another artificial delay
    // when the renderer itself needs longer. Keep playback time independent of fps.
    if (last && delta < 28) { frame = requestAnimationFrame(tick); return; }
    elapsed = Math.min(duration, elapsed + (last ? Math.min(delta, 250) : 0));
    last = now;
    const progress = start + (1 - start) * Math.min(1, elapsed / motionDuration);
    if (progress !== lastProgress) {
      draw(progress);
      lastProgress = progress;
      if (!qualityReduced && delta > 0) {
        slowFrames.push(delta > 52);
        if (slowFrames.length > 10) slowFrames.shift();
        if (slowFrames.length === 10 && slowFrames.filter(Boolean).length >= 6) {
          draw.reduceQuality?.(); qualityReduced = true;
        }
      }
    }
    // Do not repeatedly render the exact same assembled pose during the hold.
    if (elapsed === duration) sync();
    else if (active) frame = requestAnimationFrame(tick);
  }
  function ready() {
    if (active || preparing || failed || reduce.matches) return;
    preparing = true;
    // Render once into the hidden canvas before transitioning from the poster.
    requestAnimationFrame(() => {
      preparing = false;
      if (failed || reduce.matches) return;
      active = true;
      area.classList.add('active');
      button.hidden = false;
      sync();
    });
  }
  function fallback() {
    failed = true;
    active = false;
    sync();
    area.classList.remove('active');
    button.hidden = true;
  }
  button.onclick = () => {
    if (elapsed === duration) { elapsed = 0; last = 0; lastProgress = -1; paused = false; }
    else paused = !paused;
    sync();
  };
  const script = document.createElement('script');
  script.src = 'js/assembly-v4.js?v=8';
  script.async = true;
  script.fetchPriority = 'low';
  script.onload = () => {
    // Give the browser a paint/idle opportunity before the relatively expensive
    // WebGL geometry and shader preparation. The static visual stays in place.
    const init = () => {
      if (reduce.matches || failed) return;
      try { draw = window.orbiviaAssembly(ready, fallback, start); }
      catch { fallback(); }
    };
    if ('requestIdleCallback' in window) requestIdleCallback(init, { timeout: 500 });
    else requestAnimationFrame(init);
  };
  script.onerror = fallback;
  // Fetch before the hero reaches the viewport, but keep playback stopped until
  // it is really visible (including on a narrow phone).
  const preload = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !script.isConnected && !reduce.matches) {
      document.head.append(script); preload.disconnect();
    }
  }, { rootMargin: '220px 0px', threshold: .01 });
  preload.observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !script.isConnected && !reduce.matches) document.head.append(script);
    sync();
  }).observe(stage);
  document.addEventListener('visibilitychange', sync);
  reduce.addEventListener('change', () => { if (reduce.matches) fallback(); });
})();
