// Ce que Google lit dans la page d'accueil, calculé à partir des réglages du site (ceux de l'espace gérant).
// Utilisé par functions/index.js (à chaque visite, avec les réglages de la base)
// et par outils/maj-seo.mjs (contenu de secours écrit dans public/index.html).
// Dans index.html, chaque partie se trouve entre <!--seo:nom--> et <!--/seo:nom-->.

export const SITE = 'https://siya-auto.com';
export const PROD_HOSTS = ['siya-auto.com', 'www.siya-auto.com'];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const grp = n => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
const digits = s => String(s || '').replace(/\D/g, '');
const telHref = s => 'tel:' + (/^\s*\+/.test(s) ? '+' : '') + digits(s);
const dot = s => (/[.!?…]\s*$/.test(s) ? s : s + '.');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1]);

// Les photos réelles sont décrites une seule fois, dans index.html (const PHOTOS = {...}).
export function photosFromHtml(html) {
  const out = {};
  const m = /const PHOTOS=\{([\s\S]*?)\n\};/.exec(html || '');
  if (!m) return out;
  for (const x of m[1].matchAll(/(\w+):\{n:(\d+),legendes:\[([^\]]*)\]\}/g)) {
    out[x[1]] = { n: +x[2], legendes: [...x[3].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(a => a[1].replace(/\\'/g, "'")) };
  }
  return out;
}

const activeCars = cfg => (cfg.voitures || []).filter(v => v && v.actif !== false && v.nom);
function carInfo(v) {
  const nom = String(v.nom).trim();
  const an = (/\b(?:19|20)\d{2}\b/.exec(nom) || [''])[0];
  const base = nom.replace(/\s*\b(?:19|20)\d{2}\b\s*/, ' ').trim();
  const [marque, ...m] = base.split(/\s+/);
  return { nom, an, base, marque: marque || '', modele: m.join(' ') };
}
const typeLabel = cars => (cars.length && cars.every(v => v.type === 'suv') ? 'SUV' : 'voitures');
const option = (cfg, re) => (cfg.options || []).find(o => o && o.nom && re.test((o.id || '') + ' ' + o.nom));
const condition = (cfg, re) => (cfg.conditions || []).find(c => re.test(c));
const remises = cfg => [...(cfg.remises || [])].filter(r => +r.min > 0 && +r.pct > 0).sort((a, b) => a.min - b.min);
const currency = d => (/f\s*cfa|xof/i.test(d || 'FCFA') ? 'XOF' : /€|eur/i.test(d) ? 'EUR' : /\$|usd/i.test(d) ? 'USD' : 'XOF');
function annees(cars) {
  const a = cars.map(v => +carInfo(v).an).filter(Boolean);
  if (!a.length) return '';
  const lo = Math.min(...a), hi = Math.max(...a);
  return lo === hi ? String(lo) : `${lo} à ${hi}`;
}
// "Hyundai Santa Fe, Palisade et Kona, Kia Sportage"
function modeles(cars) {
  const by = new Map();
  for (const v of cars) {
    const c = carInfo(v);
    if (!by.has(c.marque)) by.set(c.marque, []);
    const l = by.get(c.marque);
    if (c.modele && !l.includes(c.modele)) l.push(c.modele);
  }
  return [...by].map(([marque, m]) => (m.length ? marque + ' ' + list(m) : marque)).join(', ');
}

export function description(cfg) {
  const cars = activeCars(cfg);
  let d = 'Location de voiture à Abidjan' + (option(cfg, /chauffeur/i) ? ' avec ou sans chauffeur' : '');
  if (cars.length) d += ` : ${typeLabel(cars)} récents (${modeles(cars)})`;
  if (option(cfg, /livraison/i)) d += ', livraison dans Abidjan';
  return d + ', réservation en ligne en 2 minutes.';
}

function ldJson(cfg, photos) {
  const A = cfg.agence || {}, cars = activeCars(cfg), cur = currency(A.devise), dev = A.devise || 'FCFA';
  const prix = cars.map(v => +v.prix).filter(n => n > 0);
  const o = {
    '@context': 'https://schema.org',
    '@type': 'AutoRental',
    '@id': SITE + '/#agence',
    name: A.nom || 'Siya Auto',
    url: SITE + '/',
    logo: SITE + '/img/logo.png',
    image: [SITE + '/img/partage.jpg', SITE + '/img/voitures.jpg'],
    description: description(cfg),
    slogan: 'Votre partenaire de confiance en location de véhicules',
    areaServed: { '@type': 'City', name: 'Abidjan' },
    currenciesAccepted: cur
  };
  if (A.tel || A.whatsapp) o.telephone = A.tel || A.whatsapp;
  if (A.email) o.email = A.email;
  if (A.adresse) {
    o.address = { '@type': 'PostalAddress', streetAddress: A.adresse, addressCountry: 'CI' };
    if (/abidjan/i.test(A.adresse)) o.address.addressLocality = 'Abidjan';
  }
  if (prix.length) o.priceRange = `${grp(Math.min(...prix))} – ${grp(Math.max(...prix))} ${dev} par jour`;
  const same = n => cars.filter(x => String(x.nom).toLowerCase() === String(n).toLowerCase()).length > 1;
  const offers = cars.filter(v => +v.prix > 0).map(v => {
    const c = carInfo(v);
    const car = { '@type': 'Car', name: c.nom };
    if (c.marque) car.brand = { '@type': 'Brand', name: c.marque };
    if (c.modele) car.model = c.modele;
    if (c.an) car.vehicleModelDate = c.an;
    if (+v.places) car.vehicleSeatingCapacity = +v.places;
    if (v.type === 'suv') car.bodyType = 'SUV';
    if (photos[v.id]) car.image = `${SITE}/img/voitures/${v.id}/carte.jpg`;
    return {
      '@type': 'Offer',
      name: 'Location ' + c.nom + (same(v.nom) && +v.places ? `, ${+v.places} places` : ''),
      price: +v.prix,
      priceCurrency: cur,
      priceSpecification: { '@type': 'UnitPriceSpecification', price: +v.prix, priceCurrency: cur, unitCode: 'DAY', unitText: 'jour' },
      itemOffered: car
    };
  });
  if (offers.length) o.makesOffer = offers;
  return JSON.stringify(o).replace(/</g, '\\u003c');
}

function tarifsHtml(cfg) {
  const A = cfg.agence || {}, cars = activeCars(cfg), dev = A.devise || 'FCFA';
  const money = n => grp(n) + '\u00a0' + esc(dev);
  const lieu = String(A.adresse || '').replace(/,?\s*abidjan\s*$/i, '').trim();
  let h = `<p class="tlead">${esc(A.nom || 'Siya Auto')} loue des ${typeLabel(cars)} récents à Abidjan${option(cfg, /chauffeur/i) ? ', avec ou sans chauffeur' : ''}${lieu ? ', depuis son agence de ' + esc(lieu) : ''}.`;
  if (cars.length && cars.every(v => v.clim)) h += ' Toutes les voitures sont climatisées.';
  h += ' Le prix total de votre location s\'affiche dès que vous choisissez vos dates.</p>';
  if (cars.length) {
    h += '<div class="tscroll"><table class="t tarif"><thead><tr><th>Voiture</th><th>Places</th><th>Prix par jour</th><th>Caution</th></tr></thead><tbody>';
    h += cars.map(v => `<tr><td data-l="Voiture"><b>${esc(v.nom)}</b></td><td data-l="Places">${+v.places ? +v.places + ' places' : '—'}</td><td data-l="Prix par jour"><b>${money(v.prix)}</b></td><td data-l="Caution">${+v.caution ? money(v.caution) : '—'}</td></tr>`).join('');
    h += '</tbody></table></div>';
  }
  const rem = remises(cfg), opts = (cfg.options || []).filter(o => o && o.nom && +o.prix >= 0);
  if (rem.length || opts.length) {
    h += '<div class="tx">';
    if (rem.length) h += `<div class="tbox"><h3>Remises longue durée</h3><ul>${rem.map(r => `<li><b>−${+r.pct}\u00a0%</b> dès ${+r.min} jours de location</li>`).join('')}</ul></div>`;
    if (opts.length) h += `<div class="tbox"><h3>Options</h3><ul>${opts.map(o => `<li>${esc(o.nom)} : <b>${money(o.prix)}</b>${o.par === 'jour' ? ' par jour' : ''}</li>`).join('')}</ul></div>`;
    h += '</div>';
  }
  return h + '<p class="tcta"><a class="btn sun" href="#reserver">Réserver une voiture<span class="arr" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></a></p>';
}

function faqHtml(cfg) {
  const A = cfg.agence || {}, cars = activeCars(cfg), dev = A.devise || 'FCFA', nom = esc(A.nom || 'Siya Auto');
  const money = n => grp(n) + '\u00a0' + esc(dev);
  const par = o => (o.par === 'jour' ? ' par jour' : '');
  const range = a => (!a.length ? '' : Math.min(...a) === Math.max(...a) ? money(a[0]) : `de ${money(Math.min(...a))} à ${money(Math.max(...a))}`);
  const prix = cars.map(v => +v.prix).filter(n => n > 0), cau = cars.map(v => +v.caution).filter(n => n > 0), rem = remises(cfg);
  const Q = [];
  if (prix.length) Q.push(["Combien coûte la location d'une voiture à Abidjan ?", `Chez ${nom}, ${range(prix)} par jour selon le modèle.${rem.length ? ' Plus vous louez longtemps, moins vous payez : ' + rem.map(r => `−${+r.pct}\u00a0% dès ${+r.min} jours`).join(', ') + '.' : ''} Le prix total, options comprises, s'affiche dès que vous choisissez vos dates.`]);
  const ch = option(cfg, /chauffeur/i);
  if (ch) { const c = condition(cfg, /chauffeur/i); Q.push(['Peut-on louer une voiture avec chauffeur ?', `Oui. Le chauffeur coûte ${money(ch.prix)}${par(ch)}. Vous pouvez aussi conduire vous-même.${c ? ' ' + esc(dot(c)) : ''}`]); }
  const li = option(cfg, /livraison/i);
  if (li) Q.push(['Livrez-vous la voiture ?', `Oui. ${esc(li.nom)} : ${money(li.prix)}${par(li)}.`]);
  const ho = option(cfg, /hors|sortie/i);
  if (ho) Q.push(["Peut-on sortir d'Abidjan avec la voiture ?", `Oui, avec l'option « ${esc(ho.nom)} » : ${money(ho.prix)}${par(ho)}. Par exemple pour aller à Grand-Bassam, Assinie ou Yamoussoukro.`]);
  const doc = condition(cfg, /permis|pi[eè]ce d.identit/i);
  if (doc) Q.push(['Quels documents faut-il pour louer ?', esc(dot(doc))]);
  if (cau.length) { const c = condition(cfg, /caution/i); Q.push(['Quelle caution faut-il prévoir ?', `${cap(range(cau))} selon la voiture.${c ? ' ' + esc(dot(c)) : ''}`]); }
  if (A.paiement) Q.push(['Comment payer ?', esc(dot(A.paiement))]);
  Q.push(['Comment réserver ?', `En ligne sur ce site, en deux minutes : choisissez vos dates et votre voiture, le prix total s'affiche, puis envoyez votre demande. L'agence vous appelle pour la confirmer.${digits(A.whatsapp) ? ` Vous pouvez aussi écrire sur WhatsApp au <a href="https://wa.me/${digits(A.whatsapp)}" target="_blank" rel="noopener">${esc(A.whatsapp)}</a>.` : ''}`]);
  if (A.adresse || A.horaires) Q.push([A.horaires ? "Où se trouve l'agence et quand est-elle ouverte ?" : "Où se trouve l'agence ?", [A.adresse && esc(dot(A.adresse)), A.horaires && esc(dot(A.horaires))].filter(Boolean).join(' ')]);
  if (cars.length && cars.every(v => v.clim)) { const an = annees(cars); Q.push(['Les voitures sont-elles climatisées ?', `Oui, toutes nos voitures sont climatisées${an ? ' : des modèles de ' + an : ''}.`]); }
  const se = option(cfg, /si[eè]ge/i);
  if (se) Q.push(['Avez-vous des sièges enfant ?', `Oui : ${money(se.prix)}${par(se)}, à cocher au moment de réserver.`]);
  return Q.map(([q, a]) => `<details><summary>${esc(q)}</summary><div class="ans"><p>${a}</p></div></details>`).join('');
}

// Même rendu que renderFoot() dans index.html (la page le refait après chargement).
export function footHtml(A) {
  return `<div><h3 style="color:#fff;font-size:28px">${esc(A.nom)}</h3><p>Location de voitures à Abidjan.</p><p>${esc(A.horaires || '')}</p></div><div><b>Nous trouver</b><p>${esc(A.adresse || 'Adresse à compléter')}</p></div><div><b>Nous joindre</b><p>${A.tel ? 'Téléphone : <a href="' + telHref(A.tel) + '">' + esc(A.tel) + '</a><br>' : ''}${digits(A.whatsapp) ? 'WhatsApp : <a href="https://wa.me/' + digits(A.whatsapp) + '" target="_blank" rel="noopener">' + esc(A.whatsapp) + '</a><br>' : ''}${A.email ? 'E-mail : <a href="mailto:' + esc(A.email) + '">' + esc(A.email) + '</a>' : ''}${!A.tel && !A.whatsapp && !A.email ? 'Coordonnées à compléter' : ''}</p><p class="small"><a href="#gerant">Espace gérant</a></p></div>`;
}

export function seoParts(cfg, photos = {}) {
  const A = cfg.agence || {};
  return {
    desc: `<meta name="description" content="${esc(description(cfg))}">`,
    ld: `<script type="application/ld+json">${ldJson(cfg, photos)}</script>`,
    tarifs: tarifsHtml(cfg),
    faq: faqHtml(cfg),
    conds: (cfg.conditions || []).map(c => `<li>${esc(c)}</li>`).join(''),
    foot: footHtml(A)
  };
}

export function applySeo(html, cfg) {
  const parts = seoParts(cfg, photosFromHtml(html));
  return html.replace(/<!--seo:(\w+)-->[\s\S]*?<!--\/seo:\1-->/g, (m, k) => (k in parts ? `<!--seo:${k}-->${parts[k]}<!--/seo:${k}-->` : m));
}

export function sitemapXml(photos) {
  const imgs = ['/img/voitures.jpg'];
  for (const [id, p] of Object.entries(photos)) {
    imgs.push(`/img/voitures/${id}/carte.jpg`);
    for (let k = 1; k <= p.n; k++) imgs.push(`/img/voitures/${id}/${String(k).padStart(2, '0')}.jpg`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
<url><loc>${SITE}/</loc>
${imgs.map(i => `<image:image><image:loc>${SITE}${i}</image:loc></image:image>`).join('\n')}
</url>
</urlset>
`;
}
