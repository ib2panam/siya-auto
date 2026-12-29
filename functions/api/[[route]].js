// API du site Siya Auto : Cloudflare Pages Functions + base de données D1 (liaison "DB").
// Secrets à définir dans Cloudflare (Paramètres > Variables et secrets) :
//   ADMIN_PASSWORD : mot de passe de l'espace gérant
//   SESSION_SECRET : un long texte au hasard (sert à signer la connexion du gérant)
//   TRACCAR_URL    : adresse du serveur de suivi GPS, par exemple https://demo.traccar.org (facultatif)
//   TRACCAR_TOKEN  : jeton d'accès créé dans Traccar (facultatif, avec TRACCAR_URL)

const ACTIVE = ['attente', 'confirmee', 'encours', 'bloc'];
const STATUTS = ['attente', 'confirmee', 'encours', 'terminee', 'annulee', 'bloc'];
const IN_ACTIVE = "('attente','confirmee','encours','bloc')";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const enc = new TextEncoder();

// Réglages de départ : utilisés seulement si la base est vide (premier lancement).
const SEED = {"agence":{"nom":"Siya Auto","tel":"","whatsapp":"+225 07 58 82 85 25","adresse":"Treichville, près du Palais des Sports, Abidjan","email":"","horaires":"Tous les jours, de 8 h à 19 h","devise":"FCFA","tva":0,"paiement":"Paiement à l'agence (espèces ou Mobile Money) à la remise des clés. La caution est rendue au retour de la voiture."},"options":[{"id":"chauffeur","nom":"Chauffeur","prix":15000,"par":"jour"},{"id":"hors","nom":"Sortie hors de la ville","prix":10000,"par":"jour"},{"id":"livraison","nom":"Livraison et récupération dans Abidjan","prix":5000,"par":"forfait"},{"id":"siege","nom":"Siège enfant","prix":2000,"par":"jour"}],"remises":[{"min":3,"pct":5},{"min":7,"pct":15},{"min":30,"pct":25}],"conditions":["Permis de conduire valide et pièce d'identité exigés à la remise des clés.","Caution remboursable au retour, selon l'état de la voiture.","Carburant à la charge du client : la voiture est rendue avec le même niveau qu'au départ.","Location comptée par jour, du premier au dernier jour inclus.","Toute prolongation doit être demandée à l'agence avant la date de retour.","Hors d'Abidjan avec chauffeur, le repas et l'hébergement du chauffeur sont à la charge du client."],"voitures":[{"id":"v1","nom":"Hyundai Santa Fe","type":"suv","places":7,"boite":"","carbu":"","clim":true,"prix":80000,"caution":250000,"couleur":"#e6e9ef","immat":"","km":0,"actif":true},{"id":"v5","nom":"Hyundai Santa Fe","type":"suv","places":5,"boite":"","carbu":"","clim":true,"prix":70000,"caution":250000,"couleur":"#4a5a72","immat":"","km":0,"actif":true},{"id":"v2","nom":"Hyundai Palisade","type":"suv","places":7,"boite":"","carbu":"","clim":true,"prix":75000,"caution":250000,"couleur":"#3b4049","immat":"","km":0,"actif":true},{"id":"v3","nom":"Hyundai Kona","type":"suv","places":5,"boite":"","carbu":"","clim":true,"prix":50000,"caution":150000,"couleur":"#c9ced8","immat":"","km":0,"actif":true},{"id":"v4","nom":"Kia Sportage","type":"suv","places":5,"boite":"","carbu":"","clim":true,"prix":60000,"caution":150000,"couleur":"#aeb5c0","immat":"","km":0,"actif":true}]};

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
// Abidjan est à UTC+0 : la date UTC est la date locale.
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const nDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5) + 1;
const digits = s => String(s || '').replace(/\D/g, '');
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const grp = n => (n < 0 ? '-' : '') + String(Math.abs(Math.round(+n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => AL[b % AL.length]).join('');
const newRef = () => 'R-' + rand(5);
const newId = () => 'r' + Date.now().toString(36) + rand(4).toLowerCase();

async function readJson(request, max) {
  const t = await request.text();
  if (t.length > max) return null;
  try { const v = JSON.parse(t); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; }
}
// Crée les tables et les réglages de départ au premier passage : aucune commande à lancer à la main.
let dbReady = false;
async function ensureDb(env) {
  if (dbReady) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS resa (id TEXT PRIMARY KEY, ref TEXT, car TEXT NOT NULL, debut TEXT NOT NULL, fin TEXT NOT NULL, statut TEXT NOT NULL, tel TEXT, data TEXT NOT NULL, cree TEXT, maj TEXT)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS resa_car ON resa (car, debut, fin)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS resa_ref ON resa (ref)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS resa_tel ON resa (tel, statut)'),
    env.DB.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('site', ?)").bind(JSON.stringify(SEED)),
    // complète l'adresse seulement si elle est vide : ce que le gérant saisit n'est jamais remplacé
    env.DB.prepare("UPDATE config SET v = json_set(v, '$.agence.adresse', ?) WHERE k = 'site' AND COALESCE(json_extract(v, '$.agence.adresse'), '') = ''").bind(SEED.agence.adresse)
  ]);
  // Une seule fois : les noms des voitures sans l'année (« Hyundai Santa Fe 2025 » devient « Hyundai Santa Fe »),
  // demandé par l'agence en décembre 2026. Un repère dans la table config empêche de le refaire :
  // une année ajoutée plus tard par le gérant reste en place.
  const MIG = 'migration:noms-sans-annee';
  if (!(await env.DB.prepare('SELECT 1 FROM config WHERE k = ?').bind(MIG).first())) {
    const row = await env.DB.prepare("SELECT v FROM config WHERE k = 'site'").first();
    let ok = true;
    if (row) {
      const cfg = JSON.parse(row.v);
      let changed = false;
      for (const v of cfg.voitures || []) {
        const n = String(v.nom || '').replace(/\s+(?:19|20)\d{2}$/, '').trim();
        if (n && n !== v.nom) { v.nom = n; changed = true; }
      }
      if (changed) {
        const r = await env.DB.prepare("UPDATE config SET v = ? WHERE k = 'site' AND v = ?").bind(JSON.stringify(cfg), row.v).run();
        ok = !!(r.meta && r.meta.changes);
      }
    }
    if (ok) await env.DB.prepare('INSERT OR IGNORE INTO config (k, v) VALUES (?, ?)').bind(MIG, new Date().toISOString()).run();
  }
  dbReady = true;
}
async function getConfig(env) {
  const row = await env.DB.prepare("SELECT v FROM config WHERE k='site'").first();
  return row ? JSON.parse(row.v) : null;
}

// Même calcul que la page : le prix enregistré ne dépend pas de ce qu'envoie le navigateur.
function calc(cfg, d) {
  const car = (cfg.voitures || []).find(v => v.id === d.car);
  const j = d.debut && d.fin && d.fin >= d.debut ? nDays(d.debut, d.fin) : 0;
  const money = n => grp(n) + ' ' + ((cfg.agence && cfg.agence.devise) || 'FCFA');
  const r = { j, lines: [], ht: 0, tva: 0, total: 0, caution: car ? +car.caution || 0 : 0 };
  if (!car || !j || !(+car.prix > 0)) return r;
  const base = car.prix * j;
  r.lines.push({ l: `Location ${car.nom} : ${j} jour${j > 1 ? 's' : ''} × ${money(car.prix)}`, m: base });
  const rem = [...(cfg.remises || [])].sort((a, b) => b.min - a.min).find(x => j >= x.min);
  if (rem && rem.pct) r.lines.push({ l: `Remise longue durée : ${rem.pct} % dès ${rem.min} jours`, m: -Math.round(base * rem.pct / 100) });
  for (const id of d.opts || []) {
    const o = (cfg.options || []).find(o => o.id === id);
    if (o) r.lines.push({ l: o.par === 'jour' ? `${o.nom} : ${j} j × ${money(o.prix)}` : o.nom, m: o.par === 'jour' ? o.prix * j : +o.prix });
  }
  r.ht = r.lines.reduce((s, x) => s + x.m, 0);
  r.tva = Math.round(r.ht * (+(cfg.agence && cfg.agence.tva) || 0) / 100);
  r.total = r.ht + r.tva;
  return r;
}

/* ---------- partie publique ---------- */
async function site(env) {
  const cfg = await getConfig(env);
  if (!cfg) return json({ error: "La base de données n'est pas encore initialisée." }, 500);
  cfg.voitures = (cfg.voitures || []).filter(v => v.actif !== false).map(({ km, immat, ...v }) => v);
  const { results } = await env.DB.prepare(`SELECT car AS v, debut AS d, fin AS f FROM resa WHERE statut IN ${IN_ACTIVE} AND fin >= ?`).bind(today()).all();
  return json({ config: cfg, occupe: results, today: today() });
}

async function createPublic(request, env) {
  const b = await readJson(request, 8000);
  if (!b) return json({ error: 'Demande invalide.' }, 400);
  if (b.website) return json({ ok: true, ref: newRef(), statut: 'attente' }); // piège à robots
  const cfg = await getConfig(env);
  const car = cfg && cfg.voitures.find(v => v.id === b.car && v.actif !== false);
  if (!car) return json({ error: 'Cette voiture n\'est pas disponible.' }, 400);
  const t = today();
  const d = {
    car: car.id, debut: str(b.debut, 10), fin: str(b.fin, 10),
    heure: /^\d{2}:\d{2}$/.test(b.heure) ? b.heure : '09:00',
    opts: Array.isArray(b.opts) ? [...new Set(b.opts)].filter(id => cfg.options.some(o => o.id === id)).slice(0, 12) : [],
    nom: str(b.nom, 80), tel: str(b.tel, 30), lieu: str(b.lieu, 200), note: str(b.note, 1000)
  };
  if (!DAY.test(d.debut) || !DAY.test(d.fin) || d.debut < t || d.fin < d.debut || nDays(d.debut, d.fin) > 90 || d.debut > addDays(t, 365))
    return json({ error: 'Les dates ne sont pas valides.' }, 400);
  if (d.nom.length < 2 || digits(d.tel).length < 8) return json({ error: 'Indiquez votre nom et votre numéro de téléphone.' }, 400);
  const pend = await env.DB.prepare("SELECT COUNT(*) AS n FROM resa WHERE tel = ? AND statut = 'attente'").bind(digits(d.tel)).first();
  if (pend && pend.n >= 3) return json({ error: "Vous avez déjà des demandes en attente : l'agence va vous rappeler." }, 429);
  const now = new Date().toISOString();
  const rec = { ...d, id: newId(), ref: newRef(), statut: 'attente', paye: 0, source: 'site', cree: now, maj: now, voitureNom: car.nom };
  rec.calc = calc(cfg, rec);
  // Insertion conditionnelle en une seule requête : deux clients ne peuvent pas prendre les mêmes jours.
  const res = await env.DB.prepare(
    `INSERT INTO resa (id, ref, car, debut, fin, statut, tel, data, cree, maj)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM resa WHERE car = ? AND statut IN ${IN_ACTIVE} AND debut <= ? AND fin >= ?)`
  ).bind(rec.id, rec.ref, rec.car, rec.debut, rec.fin, rec.statut, digits(rec.tel), JSON.stringify(rec), now, now, rec.car, rec.fin, rec.debut).run();
  if (!res.meta.changes) return json({ error: "Cette voiture vient d'être réservée sur une partie de ces jours. Choisissez d'autres dates ou une autre voiture." }, 409);
  return json({ ok: true, ref: rec.ref, statut: rec.statut, calc: rec.calc });
}

async function lookup(url, env) {
  const ref = str(url.searchParams.get('ref'), 12).toUpperCase().replace(/^R(?!-)/, 'R-');
  const tel = digits(url.searchParams.get('tel'));
  if (!/^R-[A-Z0-9]{5}$/.test(ref) || tel.length < 8) return json({ error: 'Vérifiez la référence et le numéro de téléphone.' }, 400);
  const row = await env.DB.prepare('SELECT data FROM resa WHERE ref = ?').bind(ref).first();
  const d = row && JSON.parse(row.data);
  if (!d || d.statut === 'bloc' || digits(d.tel).slice(-8) !== tel.slice(-8)) return json({ error: 'Aucune réservation ne correspond à cette référence et ce numéro.' }, 404);
  const { nom, car, voitureNom, debut, fin, heure, opts, lieu, statut, calc: c, paye, cree } = d;
  return json({ ref, nom, tel: d.tel, car, voitureNom, debut, fin, heure, opts, lieu, statut, calc: c, paye: +paye || 0, cree });
}

/* ---------- connexion du gérant ---------- */
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
  return btoa(String.fromCharCode(...s)).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
}
const secret = env => (env.SESSION_SECRET || '') + '|' + (env.ADMIN_PASSWORD || '');
async function login(request, env) {
  if (!env.ADMIN_PASSWORD) return json({ error: "Le mot de passe du gérant n'est pas encore défini dans Cloudflare." }, 500);
  const b = (await readJson(request, 2000)) || {};
  const a = await hmac(secret(env), 'pw:' + String(b.password || ''));
  const e = await hmac(secret(env), 'pw:' + env.ADMIN_PASSWORD);
  if (a !== e) { await new Promise(r => setTimeout(r, 800)); return json({ error: 'Mot de passe incorrect.' }, 401); }
  const exp = Date.now() + 30 * 864e5;
  const tok = exp + '.' + (await hmac(secret(env), 's:' + exp));
  return json({ ok: true }, 200, { 'set-cookie': `sa=${tok}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000` });
}
async function authed(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const m = /(?:^|;\s*)sa=([^;]+)/.exec(request.headers.get('cookie') || '');
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!(+exp > Date.now())) return false;
  return sig === (await hmac(secret(env), 's:' + exp));
}

/* ---------- espace gérant ---------- */
async function putResa(request, env, id) {
  const b = await readJson(request, 64000);
  if (!b || b.id !== id || typeof b.car !== 'string' || !DAY.test(b.debut || '') || !DAY.test(b.fin || '') || b.fin < b.debut || !STATUTS.includes(b.statut))
    return json({ error: 'Réservation invalide.' }, 400);
  if (ACTIVE.includes(b.statut)) {
    const clash = await env.DB.prepare(`SELECT ref FROM resa WHERE id <> ? AND car = ? AND statut IN ${IN_ACTIVE} AND debut <= ? AND fin >= ? LIMIT 1`).bind(id, b.car, b.fin, b.debut).first();
    if (clash) return json({ error: 'Cette voiture est déjà prise sur ces jours (' + clash.ref + ').' }, 409);
  }
  const now = new Date().toISOString();
  b.maj = now; b.cree = b.cree || now;
  await env.DB.prepare(
    `INSERT INTO resa (id, ref, car, debut, fin, statut, tel, data, cree, maj) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET ref = excluded.ref, car = excluded.car, debut = excluded.debut, fin = excluded.fin,
       statut = excluded.statut, tel = excluded.tel, data = excluded.data, maj = excluded.maj`
  ).bind(id, str(b.ref, 12), b.car, b.debut, b.fin, b.statut, digits(b.tel), JSON.stringify(b), b.cree, now).run();
  return json({ ok: true, resa: b });
}
async function putConfig(request, env) {
  const b = await readJson(request, 200000);
  if (!b || !b.agence || !Array.isArray(b.voitures) || !Array.isArray(b.options) || !Array.isArray(b.remises) || !Array.isArray(b.conditions))
    return json({ error: 'Réglages invalides.' }, 400);
  await env.DB.prepare("INSERT INTO config (k, v) VALUES ('site', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(b)).run();
  return json({ ok: true });
}

/* ---------- suivi GPS (gérant seulement) ---------- */
// Réglages gardés à part de 'site' : ils ne sortent jamais par l'API publique.
async function getSuivi(env) {
  const row = await env.DB.prepare("SELECT v FROM config WHERE k='suivi'").first();
  return row ? JSON.parse(row.v) : { lim: 110, cars: {} };
}
async function putSuivi(request, env) {
  const b = await readJson(request, 20000);
  if (!b || !b.cars || typeof b.cars !== 'object') return json({ error: 'Réglages invalides.' }, 400);
  const ids = ((await getConfig(env)).voitures || []).map(v => v.id), out = { lim: Math.min(160, Math.max(40, Math.round(+b.lim) || 110)), cars: {} };
  const seen = new Set();
  for (const id of ids) {
    const c = b.cars[id] || {}, gps = str(c.gps, 60);
    if (gps && seen.has(gps)) return json({ error: 'Le même traceur est choisi pour deux voitures.' }, 400);
    if (gps) seen.add(gps);
    out.cars[id] = { gps, zone: c.zone === 'abj' ? 'abj' : 'ci' };
  }
  await env.DB.prepare("INSERT INTO config (k, v) VALUES ('suivi', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(out)).run();
  return json({ ok: true, cfg: out });
}
async function traccar(env, path) {
  const r = await fetch(env.TRACCAR_URL.replace(/\/+$/, '') + '/api/' + path, {
    headers: { authorization: 'Bearer ' + env.TRACCAR_TOKEN, accept: 'application/json' }, signal: AbortSignal.timeout(12000)
  });
  if (!r.ok) throw new Error('traccar ' + r.status);
  return await r.json();
}
// Traccar donne la vitesse en nœuds.
const kmh = v => Math.round((+v || 0) * 1.852);
async function suivi(env) {
  const cfg = await getSuivi(env), out = { cfg, relie: !!(env.TRACCAR_URL && env.TRACCAR_TOKEN), erreur: '', appareils: [], pos: {} };
  if (!out.relie) return json(out);
  try {
    const [dev, pos] = await Promise.all([traccar(env, 'devices'), traccar(env, 'positions')]);
    out.appareils = dev.map(d => ({ uid: d.uniqueId, nom: d.name }));
    for (const [id, c] of Object.entries(cfg.cars)) {
      const d = c.gps && dev.find(d => d.uniqueId === c.gps);
      if (!d) continue;
      const p = pos.find(p => p.deviceId === d.id);
      out.pos[id] = { vu: d.lastUpdate || null, ...(p ? { lat: p.latitude, lon: p.longitude, v: kmh(p.speed), cap: p.course || 0, t: p.fixTime } : {}) };
    }
  } catch (e) {
    out.erreur = /40[13]/.test(e.message) ? 'Traccar refuse la connexion : vérifiez le jeton TRACCAR_TOKEN.' : 'Traccar ne répond pas pour le moment.';
  }
  return json(out);
}
async function trajet(url, env) {
  const cfg = await getSuivi(env), c = cfg.cars[url.searchParams.get('car')];
  if (!c || !c.gps || !env.TRACCAR_URL || !env.TRACCAR_TOKEN) return json([]);
  const h = Math.min(72, Math.max(1, +url.searchParams.get('h') || 24));
  try {
    const d = (await traccar(env, 'devices?uniqueId=' + encodeURIComponent(c.gps)))[0];
    if (!d) return json([]);
    const to = new Date(), from = new Date(to - h * 36e5);
    const l = await traccar(env, `positions?deviceId=${d.id}&from=${from.toISOString()}&to=${to.toISOString()}`);
    return json(l.filter(p => p.valid !== false).map(p => [+p.latitude.toFixed(5), +p.longitude.toFixed(5), kmh(p.speed), Date.parse(p.fixTime)]).sort((a, b) => a[3] - b[3]));
  } catch (e) { return json({ error: 'Trajet indisponible pour le moment.' }, 502); }
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const m = request.method;
  if (!env.DB) return json({ error: "La base de données D1 n'est pas reliée au site (liaison DB)." }, 500);
  // Les écritures exigent un en-tête que seul notre site envoie.
  if (m !== 'GET' && request.headers.get('x-siya') !== '1') return json({ error: 'Requête refusée.' }, 403);
  try {
    await ensureDb(env);
    // Diagnostic sans secret : dit seulement si la base répond et si le mot de passe du gérant est réglé.
    if (path === 'statut' && m === 'GET') return json({ ok: true, base: true, gerant: !!(env.ADMIN_PASSWORD && env.SESSION_SECRET) });
    if (path === 'site' && m === 'GET') return await site(env);
    if (path === 'reservations' && m === 'POST') return await createPublic(request, env);
    if (path === 'reservation' && m === 'GET') return await lookup(url, env);
    if (path === 'login' && m === 'POST') return await login(request, env);
    if (path === 'logout' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': 'sa=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
    if (path.startsWith('admin/')) {
      if (!(await authed(request, env))) return json({ error: 'Connexion requise.' }, 401);
      if (path === 'admin/me') return json({ ok: true });
      if (path === 'admin/resa' && m === 'GET') {
        const { results } = await env.DB.prepare('SELECT data FROM resa ORDER BY debut DESC LIMIT 5000').all();
        return json(results.map(r => JSON.parse(r.data)));
      }
      const r = /^admin\/resa\/([A-Za-z0-9_-]{1,40})$/.exec(path);
      if (r && m === 'PUT') return await putResa(request, env, r[1]);
      if (r && m === 'DELETE') { await env.DB.prepare('DELETE FROM resa WHERE id = ?').bind(r[1]).run(); return json({ ok: true }); }
      if (path === 'admin/suivi' && m === 'GET') return await suivi(env);
      if (path === 'admin/suivi' && m === 'PUT') return await putSuivi(request, env);
      if (path === 'admin/suivi/trajet' && m === 'GET') return await trajet(url, env);
      if (path === 'admin/config' && m === 'GET') return json(await getConfig(env));
      if (path === 'admin/config' && m === 'PUT') return await putConfig(request, env);
    }
    return json({ error: 'Introuvable.' }, 404);
  } catch (e) {
    return json({ error: 'Erreur du serveur. Réessayez dans un instant.' }, 500);
  }
}
