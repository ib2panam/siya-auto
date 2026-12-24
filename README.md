# Site Siya Auto

Site de location de voitures de Siya Auto : catalogue, réservation en ligne avec facture calculée en direct, suivi de réservation pour les clients, et espace gérant (réservations, planning, remise des clés, retours, paiements, kilométrage, réglages).

Adresse : https://siya-auto.com (adresse provisoire : https://siya-auto.pages.dev). Espace gérant : https://siya-auto.com/#gerant

Il tourne sur **Cloudflare Pages** avec une base de données **Cloudflare D1**. Le code est rangé sur **GitHub** : chaque modification envoyée sur GitHub met le site à jour tout seul en une à deux minutes.

## Ce que contient le projet

| Fichier | Rôle |
|---|---|
| `public/index.html` | Le site (pages client et espace gérant) |
| `functions/api/[[route]].js` | Le serveur : catalogue, réservations, connexion du gérant |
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

## Utilisation au quotidien

- Les clients réservent sur le site. La réservation arrive en « À confirmer » dans l'espace gérant, et les jours sont bloqués tout de suite pour éviter les doublons.
- Les clients retrouvent leur facture dans « Ma réservation » avec leur référence et leur téléphone.
- L'espace gérant est à l'adresse `/#gerant` (lien en bas du site). La connexion dure 30 jours sur l'appareil.
- Pour changer le site, demandez-le à Claude : il modifie le code sur GitHub et Cloudflare met le site à jour.

## Pour un développeur

```bash
npm i -g wrangler
printf 'ADMIN_PASSWORD=test\nSESSION_SECRET=test\n' > .dev.vars
wrangler d1 execute siya-auto --local --file=schema.sql
wrangler pages dev public
```
