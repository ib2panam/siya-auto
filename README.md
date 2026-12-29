# Site Siya Auto

Site de location de voitures de Siya Auto : catalogue, réservation en ligne avec facture calculée en direct, suivi de réservation pour les clients, et espace gérant (réservations, planning, remise des clés, retours, paiements, kilométrage, réglages).

Adresse : https://siya-auto.com (adresse provisoire : https://siya-auto.pages.dev). Espace gérant : https://siya-auto.com/#gerant

Il tourne sur **Cloudflare Pages** avec une base de données **Cloudflare D1**. Le code est rangé sur **GitHub** : chaque modification envoyée sur GitHub met le site à jour tout seul en une à deux minutes.

## Ce que contient le projet

| Fichier | Rôle |
|---|---|
| `public/index.html` | Le site (pages client et espace gérant) |
| `public/suivi.html` | Le suivi GPS des voitures (gérant seulement) |
| `functions/api/[[route]].js` | Le serveur : catalogue, réservations, connexion du gérant |
| `functions/index.js` | La page d'accueil, complétée à chaque visite avec les tarifs, les questions fréquentes et les données pour Google |
| `functions/sitemap.xml.js` | Le plan du site pour Google, avec les photos des voitures |
| `lib/seo.js` | Ce que Google lit : titre, description, tarifs, questions fréquentes, fiche « AutoRental » |
| `public/robots.txt`, `public/_headers` | Accès des robots de recherche ; les adresses de test `*.pages.dev` restent hors de Google |
| `schema.sql` | Création de la base de données, avec vos 5 voitures et vos réglages |
| `wrangler.toml` | Réglages Cloudflare (nom du projet, liaison avec la base) |

## Mise en ligne (une seule fois)

1. **GitHub** : créez un compte gratuit sur github.com, puis connectez GitHub dans les paramètres de Claude (rubrique Connecteurs). Claude dépose ensuite ce projet dans un dépôt `siya-auto`.
2. **Cloudflare** : créez un compte gratuit sur cloudflare.com et achetez votre nom de domaine (rubrique « Domain Registration »).
3. **Base de données** : dans Cloudflare, ouvrez D1, créez une base nommée `siya-auto`, et donnez son identifiant (Database ID) à Claude, qui l'inscrit dans `wrangler.toml`. Rien d'autre à faire : le site crée ses tables et vos réglages tout seul à la première visite (`schema.sql` reste là pour information).
4. **Créer le site** : dans « Workers et Pages », créez un projet Pages relié à GitHub, choisissez le dépôt `siya-auto`, sans commande de build, avec `public` comme dossier de sortie.
5. **Mot de passe du gérant** : dans les paramètres du projet, rubrique « Variables et secrets », ajoutez deux secrets :
   - `ADMIN_PASSWORD` : le mot de passe de l'espace gérant (au moins 12 caractères) ;
   - `SESSION_SECRET` : un long texte au hasard.
   Puis relancez un déploiement.
6. **Votre adresse** : dans « Domaines personnalisés », ajoutez votre nom de domaine.

## Suivi GPS des voitures

Page `/suivi`, réservée au gérant : carte en direct, trajet des dernières 24 heures, alertes de vitesse et de zone, client en cours. Les voitures et les réservations viennent du site.

1. Créez un compte sur un serveur Traccar et ajoutez-y chaque traceur avec son identifiant (IMEI).
2. Dans Traccar, créez un jeton d'accès (paramètres du compte).
3. Dans Cloudflare, ajoutez les secrets `TRACCAR_URL` et `TRACCAR_TOKEN`, puis relancez un déploiement.
4. Dans `/suivi`, onglet Réglages, choisissez le traceur de chaque voiture.

La page s'installe comme une application : bouton « Installer » sur Android, « Sur l'écran d'accueil » dans Safari sur iPhone.

## Utilisation au quotidien

- Les clients réservent sur le site. La réservation arrive en « À confirmer » dans l'espace gérant, et les jours sont bloqués tout de suite pour éviter les doublons.
- Les clients retrouvent leur facture dans « Ma réservation » avec leur référence et leur téléphone.
- L'espace gérant est à l'adresse `/#gerant` (lien en bas du site). La connexion dure 30 jours sur l'appareil.
- Pour changer le site, demandez-le à Claude : il modifie le code sur GitHub et Cloudflare met le site à jour.
- Les tarifs, les questions fréquentes et les coordonnées que lit Google viennent des réglages de l'espace gérant : un changement de prix y apparaît à la visite suivante.

## Pour un développeur

```bash
npm i -g wrangler
printf 'ADMIN_PASSWORD=test\nSESSION_SECRET=test\n' > .dev.vars
wrangler d1 execute siya-auto --local --file=schema.sql
wrangler pages dev public
```

Après avoir changé `lib/seo.js` ou les réglages de départ, `node outils/maj-seo.mjs` remet à jour le contenu de secours de `public/index.html`.
