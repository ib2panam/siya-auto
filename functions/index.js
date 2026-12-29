// Page d'accueil : on sert public/index.html en y écrivant les vrais tarifs, les questions fréquentes,
// les coordonnées et les données pour Google, lus dans la base à chaque visite (voir lib/seo.js).
// Si la base ne répond pas, la page part telle quelle, avec son contenu de secours.
import { applySeo, PROD_HOSTS } from '../lib/seo.js';

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') return context.next();
  const url = new URL(request.url);
  // Requête neuve, sans en-têtes de cache : on veut toujours la page entière pour la compléter.
  const res = await env.ASSETS.fetch(new Request(url.origin + '/'));
  if (res.status !== 200 || !/text\/html/i.test(res.headers.get('content-type') || '')) return res;
  let html = await res.text();
  try {
    const row = await env.DB.prepare("SELECT v FROM config WHERE k='site'").first();
    if (row) html = applySeo(html, JSON.parse(row.v));
  } catch (e) {
    // base pas encore prête : contenu de secours
  }
  const h = new Headers(res.headers);
  for (const k of ['etag', 'last-modified', 'content-length', 'content-encoding']) h.delete(k);
  h.set('content-type', 'text/html; charset=utf-8');
  h.set('cache-control', 'public, max-age=0, must-revalidate');
  // Seule l'adresse officielle doit apparaître dans Google, pas les adresses de test (*.pages.dev).
  if (!PROD_HOSTS.includes(url.hostname)) h.set('x-robots-tag', 'noindex');
  return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers: h });
}
