# Buzzer

Un buzzer en ligne pour les quiz et les blind tests. On rejoint une partie avec un code de 4 lettres. Le premier qui buzze bloque les buzzers des autres, et tout le monde voit son nom.

C'est une PWA en HTML, CSS et JavaScript natif (modules ES). Supabase sert de base de données et de temps réel. La maquette se trouve dans le fichier Figma « Buzzer - Maquette ».

## Modes de jeu

Le créateur de la partie choisit un mode :

- `host` : il anime, réarme les buzzers et ne joue pas ;
- `host_plays` : il réarme et peut buzzer lui aussi ;
- `auto` : les buzzers se réarment seuls après un délai de 2 à 30 secondes.

C'est le serveur qui décide qui a buzzé le premier. La table `buzzes` n'accepte qu'une ligne par partie et par manche : le premier `insert` passe, les suivants sont ignorés.

## Configuration de Supabase

1. Crée un projet sur https://supabase.com.
2. Ouvre l'éditeur SQL, colle le contenu de `supabase/schema.sql` et lance-le. Le script crée les tables, les fonctions `buzz` et `rearm`, les règles d'accès (RLS) et active le temps réel sur les trois tables.
3. Dans Project Settings, puis API Keys, copie la clé publishable (`sb_publishable_...`). L'URL du projet est `https://<project-id>.supabase.co`.
4. Colle-les dans `js/config.js` :

```js
export const SUPABASE_URL = 'https://ton-projet.supabase.co';
export const SUPABASE_ANON_KEY = 'ta-cle-anon';
```

La clé publishable est faite pour être publique. Ne mets jamais une clé secrète (`sb_secret_...`) ni la clé `service_role` dans ce fichier.

## Confidentialité

- Les parties sont supprimées au plus tard 24 heures après leur création, par une tâche `pg_cron` créée à la fin de `schema.sql`.
- Les polices et la bibliothèque supabase-js sont hébergées avec le site (`fonts/`, `js/vendor/`) : le navigateur ne contacte ni Google Fonts ni un CDN.
- Les mentions légales et la politique de confidentialité sont dans `mentions-legales.html`. Si tu changes la durée de conservation ou ajoutes une donnée, mets cette page à jour.

## Lancer en local

Les modules ES et le service worker ne marchent pas en ouvrant le fichier directement : il faut un petit serveur.

```bash
npx serve .
```

ou, avec Python :

```bash
python -m http.server 8000
```

Pour tester à plusieurs, ouvre la page dans deux navigateurs, ou sur ton téléphone s'il est sur le même réseau. Pour le téléphone, utilise l'adresse IP de ton PC au lieu de localhost. Attention : le service worker et `navigator.clipboard` demandent du HTTPS hors de localhost, donc certaines fonctions ne marcheront qu'une fois le site déployé.

## Déploiement

N'importe quel hébergement statique en HTTPS convient (Netlify, Vercel, GitHub Pages). Il n'y a pas d'étape de build : on publie le dossier tel quel.

## Git

À lancer depuis le dossier du projet :

```bash
git init
git add .
git commit -m "Buzzer : première version"
```

## Limites de la V1

- Pas de comptes. Le droit de réarmer n'est vérifié que dans l'interface : quelqu'un qui bricole la console peut appeler `rearm`. Pour la V2, on peut passer par la connexion anonyme de Supabase et vérifier l'hôte côté serveur.
- L'équité dépend du réseau : un joueur avec une connexion lente part avec un léger retard.
- Un joueur qui quitte reste dans la liste. On ajoutera la présence en temps réel plus tard.
