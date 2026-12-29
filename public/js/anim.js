// Animations au défilement de la page Siya Auto :
// la petite voiture qui roule le long des étapes de « Comment ça marche »,
// les chiffres du bandeau qui défilent jusqu'à leur valeur, la grande photo qui glisse.
// GSAP est gratuit, même pour un site commercial (https://gsap.com/standard-license).
// La position de chaque élément est relue à chaque mouvement de la page : rien à recalculer
// quand le catalogue arrive, et le défilement du visiteur n'est jamais interrompu.
// Sans GSAP, ou si le visiteur demande moins de mouvement, tout s'affiche directement à l'état final.
(() => {
  'use strict';
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const G = !RM && window.gsap ? window.gsap : null;
  if (G) document.documentElement.classList.add('gs');
  const fmt = n => Math.round(n).toLocaleString('fr-FR');
  const clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const jobs = []; // ce qui se met à jour quand la page défile

  // 1) La petite voiture roule le long des trois étapes
  const trip = document.getElementById('trip');
  if (trip) {
    const car = trip.querySelector('.mini'), fill = trip.querySelector('.fill');
    const dots = [...trip.querySelectorAll('.dot')], steps = [...trip.querySelectorAll('.steps3 > div')];
    const wheels = [...car.querySelectorAll('.whl')].map(w => [w, w.dataset.c]);
    const wide = matchMedia('(min-width: 760px)');
    let geo = null, p = G ? 0 : 1;
    const draw = () => {
      if (!geo) return;
      const c = 32 + p * geo.len; // centre de la voiture le long de la route
      car.style.transform = geo.wide
        ? `translate(${c - 32}px,${geo.lane - 30}px)`
        : `translate(${geo.lane - 32}px,${c - 15}px) rotate(90deg)`;
      fill.style.transform = geo.wide ? `scaleX(${c / geo.total})` : `scaleY(${c / geo.total})`;
      for (const [w, o] of wheels) w.setAttribute('transform', `rotate(${(p * 1080).toFixed(1)} ${o})`);
      steps.forEach((s, i) => {
        const on = c >= geo.marks[i] - 1;
        s.classList.toggle('on', on);
        if (dots[i]) dots[i].classList.toggle('on', on);
      });
    };
    const layout = () => {
      const W = trip.clientWidth, H = trip.clientHeight;
      geo = wide.matches
        ? { wide: true, lane: 40, total: W, len: Math.max(0, W - 64), marks: steps.map(s => s.offsetLeft + 12) }
        : { wide: false, lane: 19, total: H, len: Math.max(0, H - 64), marks: steps.map(s => s.offsetTop + 14) };
      dots.forEach((d, i) => {
        d.style.left = (geo.wide ? geo.marks[i] : geo.lane) + 'px';
        d.style.top = (geo.wide ? geo.lane : geo.marks[i]) + 'px';
      });
      draw();
    };
    trip.classList.add('ready');
    layout();
    new ResizeObserver(layout).observe(trip);
    if (G) {
      const o = { p: 0 };
      const go = G.quickTo(o, 'p', { duration: 0.7, ease: 'power3.out', onUpdate: () => { p = o.p; draw(); } });
      // départ quand la route arrive aux trois quarts de l'écran, arrivée quand elle passe le milieu
      jobs.push(vh => { const r = trip.getBoundingClientRect(); go(clamp((vh * 0.78 - r.top) / (r.height + vh * 0.28))); });
    }
  }

  // 2) Les chiffres du bandeau défilent jusqu'à leur valeur
  const stats = document.getElementById('stats');
  if (stats && G && 'IntersectionObserver' in window) {
    const cts = [...stats.querySelectorAll('.ct')], boxes = [...stats.querySelectorAll('.st')];
    cts.forEach(el => { el.dataset.done = '0'; el.textContent = '0'; });
    G.set(boxes, { y: 26, opacity: 0 });
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      G.to(boxes, { y: 0, opacity: 1, duration: 0.8, stagger: 0.12, ease: 'power3.out' });
      cts.forEach((el, i) => {
        const o = { p: 0 };
        el.classList.add('counting');
        G.to(o, {
          p: 1, duration: 1.8, delay: 0.15 + i * 0.12, ease: 'power3.out',
          onUpdate: () => { el.textContent = fmt((+el.dataset.n || 0) * o.p); },
          onComplete: () => { el.classList.remove('counting'); el.dataset.done = '1'; el.textContent = fmt(+el.dataset.n || 0); }
        });
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    io.observe(stats);
  }

  // 3) La grande photo des voitures se rapproche et glisse au fil du défilement
  const stage = document.querySelector('.stage'), kb = stage && stage.querySelector('.kb');
  if (kb && G) {
    const q = prop => G.quickTo(kb, prop, { duration: 1, ease: 'power2.out' });
    const sx = q('scaleX'), sy = q('scaleY'), xp = q('xPercent');
    jobs.push(vh => {
      const r = stage.getBoundingClientRect();
      if (r.bottom < -50 || r.top > vh + 50) return;
      const t = clamp((vh - r.top) / (vh + r.height));
      sx(1 + 0.12 * t); sy(1 + 0.12 * t); xp(-4 * t);
    });
  }

  // Une mise à jour par image, seulement quand la page bouge
  if (jobs.length) {
    let raf = 0;
    const tick = () => { raf = 0; const vh = innerHeight; for (const j of jobs) j(vh); };
    const ask = () => { if (!raf) raf = requestAnimationFrame(tick); };
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    new ResizeObserver(ask).observe(document.body); // le catalogue arrive, l'espace gérant s'ouvre…
    ask();
  }
})();
