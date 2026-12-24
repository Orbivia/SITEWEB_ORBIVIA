// Le sous-menu natif conserve le comportement clavier de <details>.
(() => {
  const menu = document.querySelector('.menu');
  const nav = document.querySelector('#navigation');
  if (!menu || !nav) return;
  const services = nav.querySelector('.services-menu');
  const header = nav.closest('.header');
  // Sur les pages de prestation, marquer l'activité sans varier le header partagé.
  const currentService = [...nav.querySelectorAll('.nav-service[href], .services-links a[href]')]
    .find(link => new URL(link.href, location.href).pathname === location.pathname);
  if (currentService) {
    currentService.setAttribute('aria-current', 'page');
    if (services?.contains(currentService)) services.dataset.active = 'true';
  }


  function setMenu(open) {
    if (!open && services) services.open = false;
    nav.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
  }

  menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  nav.addEventListener('click', event => {
    if (event.target.closest('a')) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (services?.open) {
      services.open = false;
      services.querySelector('summary').focus();
    } else if (nav.classList.contains('open')) {
      setMenu(false);
      menu.focus();
    }
  });
  for (const type of ['click', 'focusin']) {
    document.addEventListener(type, event => {
      if (!header.contains(event.target)) setMenu(false);
      else if (services && !services.contains(event.target)) services.open = false;
    });
  }
  window.matchMedia('(min-width:769px)').addEventListener('change', () => setMenu(false));
})();
