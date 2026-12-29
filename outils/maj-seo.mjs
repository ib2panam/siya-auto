// Réécrit le contenu de secours de public/index.html (tarifs, questions fréquentes, coordonnées,
// données pour Google) à partir des réglages de départ (SEED) de functions/api/[[route]].js.
// En ligne, ce contenu est de toute façon remplacé à chaque visite par les réglages de la base.
// Usage : node outils/maj-seo.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applySeo } from '../lib/seo.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const api = readFileSync(join(root, 'functions', 'api', '[[route]].js'), 'utf8');
const seed = JSON.parse(/^const SEED = (\{.*\});$/m.exec(api)[1]);
const page = join(root, 'public', 'index.html');
const avant = readFileSync(page, 'utf8');
const apres = applySeo(avant, seed);
writeFileSync(page, apres);
console.log(avant === apres ? 'Rien à changer.' : 'Contenu de secours mis à jour.');
