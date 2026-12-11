# Appli langues

PWA personnelle pour apprendre l'espagnol, le kabyle et l'arabe du Golfe.
Fonctionne 100 % hors ligne ; les données sont dans IndexedDB (sur l'appareil).
La synchronisation Google Drive (manuelle) sera ajoutée à l'étape suivante.

## Démarrer

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests unitaires
npm run build      # build de production (dossier dist/)
```

## Mettre en ligne (GitHub Pages)

1. Créer un repo GitHub (ex. `appli-langues`) et y pousser le code sur la branche `main`.
2. Sur GitHub : **Settings > Pages > Source : GitHub Actions**.
3. Chaque `git push` sur `main` lance `.github/workflows/deploy.yml` (types, tests, build, déploiement).
4. L'appli est servie sur `https://<ton-utilisateur>.github.io/<nom-du-repo>/`.

## Installer sur iPhone / iPad

Ouvrir l'adresse dans **Safari**, puis Partager > **Sur l'écran d'accueil**.
Utiliser toujours l'icône installée (c'est ce qui protège les données de l'effacement automatique de Safari).

## Organisation

```
content/            contenus pédagogiques (JSON, un fichier par pack), validés par Zod
src/db/             schéma des données, base Dexie, export / import / fusion
src/tracking/       chronomètre de temps actif (sessions et segments)
src/srs/            répétition espacée (FSRS)
src/content/        schéma et chargeur des packs
src/features/       écrans (révision, réglages)
tests/              tests unitaires
```

## Règles à respecter

- **Ne jamais modifier** `this.version(1)` dans `src/db/db.ts`. Pour changer le schéma, ajouter
  `this.version(2).stores({...}).upgrade(...)`. C'est ce qui protège les données existantes.
- Tous les enregistrements ont un `id` UUID, un `updatedAt` et un `deletedAt` (suppression douce).
- Les `id` du contenu pédagogique sont stables (`es.vocab.cuisine.0012`) : on peut corriger un
  texte sans perdre l'historique de révision.
