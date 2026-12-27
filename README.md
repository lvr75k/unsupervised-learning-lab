# Unsupervised Learning Lab

Page interactive (en anglais) pour voir fonctionner, étape par étape, k-means,
hierarchical clustering, PCA et isolation forest sur des points en 2D.
Tout tourne dans le navigateur.

## Lancer

Il faut [Node.js](https://nodejs.org) 24 ou plus récent.

```bash
npm install
npm run dev
```

Ouvre ensuite l'adresse affichée (http://localhost:5173 en général).

## Tester

```bash
npm test
```

## Déployer sur GitHub Pages

1. Pousse le projet sur la branche `main` d'un dépôt GitHub.
2. Dans le dépôt : **Settings → Pages → Source → GitHub Actions**.
3. Chaque push sur `main` lance les tests, le build et la mise en ligne
   (`.github/workflows/deploy.yml`). Si le premier push a eu lieu avant l'étape 2,
   relance le workflow depuis l'onglet **Actions**.

`npm run build` crée le même site dans `dist/`.

## Organisation

- `src/algos/` : les 4 algorithmes, en fonctions pures, sans affichage.
- `src/tabs/` : un fichier par onglet (textes, hyperparameters, graphiques).
- `src/ui/` : dessin SVG, fond en Canvas, horloge de l’animation, tri du tableau.
- `src/main.ts` : points, lecteur d'animation, historique.
- `tests/` : tests Vitest.

## Conventions de calcul

- **Feature scaling** : moyenne 0 et écart-type 1 sur chaque axe. Inertia, hauteurs
  et variance sont alors en unités standardisées.
- **Ward** : hauteur = √(2 × hausse de l'inertia), comme SciPy.
- **PCA** : variance divisée par n ; reconstruction error = distance au carré
  moyenne entre un point et sa projection.
- **Isolation forest** : chaque arbre utilise tous les points et coupe jusqu'à les
  isoler tous. scikit-learn limite la profondeur, ses scores sont donc un peu différents.
