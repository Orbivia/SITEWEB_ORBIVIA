const gallery = document.querySelector('#gallery');
const dialog = document.querySelector('#project-dialog');
const filters = [...document.querySelectorAll('[data-filter]')];
const labels = { Medical: 'Santé', IOT: 'Objets connectés', Autre: 'Conception produit', Logiciel: 'Logiciel' };
const showAll = document.querySelector('#show-all');
const highlights = new Map([
  ['ECG Reader', 'Acquisition ECG par Bluetooth'],
  ['Photobooth V2', 'Bornes photo en petite série'],
  ['Panoptès AI', 'Assistant vocal miniature'],
  ['ORBI', 'Vidéo déclenchée par le mouvement'],
  ['Luxohm', 'Testeur électrique de terrain'],
  ['PrintLeft', 'Lecture des consommables par NFC']
]);
const featured = [...highlights.keys()].map(name => projets.find(p => p.title === name)).filter(Boolean);
const ordered = [...featured, ...projets.filter(p => !highlights.has(p.title))];
let expanded = false;
let category = 'All';
let opener;

function description(project) {
  return project.desc.replace(/https?:\/\/[^\s]+/g, '').trim();
}

function updateUrl(projectTitle) {
  const url = new URL(location.href);
  if (category === 'All') url.searchParams.delete('categorie');
  else url.searchParams.set('categorie', category);
  if (expanded && category === 'All') url.searchParams.set('vue', 'tous');
  else url.searchParams.delete('vue');
  if (projectTitle) url.searchParams.set('projet', projectTitle);
  else url.searchParams.delete('projet');
  history.replaceState(null, '', url);
}

function render() {
  gallery.replaceChildren();
  filters.forEach(button => button.setAttribute('aria-pressed', String(!expanded && button.dataset.filter === category)));
  const selection = category === 'All' && !expanded;
  const selected = category !== 'All' ? projets.filter(p => p.category === category)
    : selection ? featured : ordered;
  showAll.hidden = !selection || featured.length === ordered.length;
  document.querySelector('#result-count').textContent = `${selected.length} projet${selected.length === 1 ? '' : 's'} à découvrir`;
  for (const project of selected) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'project-card';
    button.setAttribute('aria-haspopup', 'dialog');
    const frame = document.createElement('div'); frame.className = 'project-image';
    const image = document.createElement('img');
    image.src = project.img; image.alt = project.title;
    image.loading = 'lazy'; image.decoding = 'async'; frame.append(image);
    const copy = document.createElement('div'); copy.className = 'project-copy';
    const tag = document.createElement('span'); tag.className = 'eyebrow'; tag.textContent = (highlights.get(project.title) || labels[project.category]) + (project.status ? ' · ' + project.status : '');
    const title = document.createElement('h3'); title.textContent = project.title + ' →';
    copy.append(tag, title); button.append(frame, copy);
    button.addEventListener('click', () => openProject(project, button)); gallery.append(button);
  }
  return selected;
}

showAll.addEventListener('click', () => {
  expanded = true;
  render();
  updateUrl();
  gallery.children[featured.length]?.focus();
});

const cases = {
 'Aegis RF Pro':['Réaliser des audits radio sur site.','Intégrer récepteur SDR, ordinateur, écran et antennes.','Une station transportable dans une seule unité.'],
 'Panoptès AI':['Porter un assistant vocal en pendentif.','Réunir microphone, haut-parleur, batterie et Bluetooth LE sur une carte dédiée.','Un prototype audio miniature au format pendentif.'],
 'ECG Reader':['Recueillir un signal ECG et le transmettre sans câble de données.','Associer le circuit d’acquisition à une liaison Bluetooth.','Un prototype de transmission sans fil du signal ECG.'],
 'Photobooth V2':['Déplacer une borne photo entre plusieurs événements.','Revoir la borne à partir des essais sur le terrain.','Six exemplaires fabriqués.'],
 'SensorForge':['Comparer des mesures prises par plusieurs capteurs du téléphone.','Synchroniser les acquisitions sur une base de temps commune.','Une application Android avec visualisation et export CSV.'],
 'NFC Matcher':['Faciliter le réglage des antennes NFC.','Automatiser le réglage et la calibration.','Un dispositif dédié à la calibration des antennes.']
};
function openProject(project, button) {
  opener = button;
  document.querySelector('#dialog-title').textContent = project.title;
  const image = document.querySelector('#dialog-image');
  image.src = project.detailImg || project.img; image.alt = project.title;
  document.querySelector('#dialog-category').textContent = (highlights.get(project.title) || labels[project.category]) + (project.status ? ' · ' + project.status : '');
  document.querySelector('#dialog-description').textContent = description(project);
  dialog.querySelector('.project-facts')?.remove();
  const facts=cases[project.title], summary=document.querySelector('#dialog-description');
  summary.hidden=Boolean(facts);
  if(facts){
    const dl=document.createElement('dl');dl.className='project-facts';
    facts.forEach((value,i)=>{
      const dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=['Besoin','Conception','Résultat'][i];dd.textContent=value;dl.append(dt,dd);
    });
    summary.after(dl);
  }
  const similar = dialog.querySelector('a[href*="contact.html"]');
  if (similar) { similar.href = 'contact.html?projet=' + encodeURIComponent(project.title) + '#contact-form'; similar.textContent = 'J’ai un besoin similaire →'; }
  const links = document.querySelector('#dialog-link'); links.replaceChildren();
  if (project.visualNote) {
    const note = document.createElement('p'); note.className = 'credit'; note.textContent = project.visualNote; links.append(note);
  }
  const url = project.desc.match(/https?:\/\/[^\s]+/);
  if (url) {
    const link = document.createElement('a'); link.href = url[0]; link.className = 'button'; link.textContent = 'Lire l’étude de cas →';
    if (new URL(url[0]).hostname !== 'orbivia.fr') {
      link.target = '_blank'; link.rel = 'noopener noreferrer'; link.setAttribute('aria-label', 'Découvrir le projet (nouvel onglet)');
    }
    links.append(link);
  }
  if (!dialog.open) dialog.showModal();
  document.body.classList.add('modal-open'); updateUrl(project.title);
}

function restoreFromUrl() {
  const params = new URLSearchParams(location.search);
  const requested = projets.find(project => project.title === params.get('projet'));
  category = Object.hasOwn(labels, params.get('categorie')) ? params.get('categorie') : 'All';
  if (requested && category !== 'All' && requested.category !== category) category = 'All';
  expanded = category === 'All' && (params.get('vue') === 'tous' || Boolean(requested && !featured.includes(requested)));
  const selected = render();
  if (requested) {
    openProject(requested, gallery.children[selected.indexOf(requested)]);
  } else {
    if (dialog.open) dialog.close();
    updateUrl();
  }
}

filters.forEach(button => button.addEventListener('click', () => {
  expanded = false;
  category = button.dataset.filter; render(); updateUrl();
}));
dialog.querySelector('.close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  document.body.classList.remove('modal-open'); updateUrl();
  if (opener?.isConnected) opener.focus();
});
window.addEventListener('popstate', restoreFromUrl);
restoreFromUrl();
