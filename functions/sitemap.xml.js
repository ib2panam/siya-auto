// Plan du site pour Google, avec les photos des voitures (lues dans index.html, voir lib/seo.js).
import { photosFromHtml, sitemapXml, PROD_HOSTS } from '../lib/seo.js';

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  let photos = {};
  try {
    const r = await env.ASSETS.fetch(new Request(url.origin + '/'));
    if (r.ok) photos = photosFromHtml(await r.text());
  } catch (e) {
    // sans photos, le plan reste valable
  }
  const h = { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' };
  if (!PROD_HOSTS.includes(url.hostname)) h['x-robots-tag'] = 'noindex';
  return new Response(request.method === 'HEAD' ? null : sitemapXml(photos), { headers: h });
}
