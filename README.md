# Tabula Augustoduni

**Logiciel de recherche issu de la thèse de Kévin Secret-Morland.** Tabula Augustoduni a été développé dans le cadre de cette thèse pour étudier les fragments d’une tablette romaine provenant d’Augustodunum, aujourd’hui Autun. Le logiciel permet d’explorer leurs numérisations 3D, de mesurer la géométrie de leurs bords et de repérer les assemblages possibles.

![Écran d’accueil de Tabula Augustoduni](docs/images/accueil.png)

## De la numérisation à l’hypothèse d’assemblage

| Étape | Fonctionnalités |
| --- | --- |
| **Atelier 3D** | Importer des nuages de points, comparer deux fragments, sélectionner et colorer des coupes. Ajuster des cercles par la méthode de Pratt et visualiser les normales, les rayons et les courbures signées. |
| **Patchs 2D+** | Décrire un bord sur plusieurs couches Z avec des courbures locales, des courbures de patchs et des normales. Régler le nombre de points par cercle et la largeur de la bande analysée. |
| **Correspondances** | Comparer les signatures géométriques, visualiser les distances dans le Feature space 3D et regrouper les correspondances qui se suivent le long des bords. Classer les zones selon des critères pondérés. |
| **Ground Truth** | Définir des régions d’intérêt, recaler deux fragments par ICP dans le plan XY, examiner les paires et leurs distances et corriger les étiquettes. Exporter les caractéristiques et les transformations pour l’apprentissage. |
| **Correspondances croisées** | Comparer une collection de fragments, explorer la matrice des indices d’assemblage et afficher les meilleurs candidats d’une paire. Enregistrer un calcul et le reprendre. |

### Coupes et profils 2D+

![Illustration scientifique d’un nuage synthétique coloré par couche et de cinq profils XY superposés](docs/images/atelier-coupes.png)

### Continuité des correspondances

![Illustration scientifique de liens entre des positions voisines le long de deux contours synthétiques](docs/images/correspondances.png)

Les deux figures utilisent des géométries synthétiques. Les indices de compatibilité et d’assemblage servent à classer des hypothèses que l’on peut ensuite examiner dans la scène 3D.

## Essayer le logiciel

### Navigateur

Il faut Python 3 et un navigateur récent avec WebGL. Le serveur écoute uniquement sur l’ordinateur local.

```sh
python3 server.py
```

Ouvrir `http://127.0.0.1:8766`, cliquer sur **Entrer**, puis sur **Importer un dossier**. Les formats pris en charge comprennent MATLAB v5, XYZ, TXT, CSV, PTS et les triplets BIN Float64.

Pour essayer le logiciel avec deux nuages synthétiques, les générer localement avant l’import.

```sh
python3 tools/demo.py
```

1. Importer le dossier `demo-output` et charger un nuage par fragment dans l’Atelier.
2. Choisir des coupes Z et utiliser **Ajuster les cercles de Pratt** pour inspecter les courbures et les normales.
3. Ouvrir **Correspondances**, calculer les distances et explorer les zones cohérentes.

### Application macOS

Construction sur Mac Apple Silicon, macOS 13 ou ultérieur, avec les outils en ligne de commande de Xcode et Python 3.

```sh
zsh macos/build.sh
open Tabula.app
```

La version native utilise Swift et WebKit pour l’interface de bureau, C++ pour certaines opérations de calcul et Metal pour les traitements compatibles. Le navigateur utilise les implémentations JavaScript disponibles.

## Vérification et structure du code

- `app.js` et `cloud-viewer.js` pilotent l’Atelier, les coupes et les nuages.
- `correspondence-analysis.js`, `neighborhood-blocks.js` et `cross-analysis.js` traitent les patchs et les correspondances.
- `icp-analysis.js` et `gt-*.js` couvrent le recalage et la vérité terrain.
- `macos/` contient l’application de bureau et les moteurs natifs.
- `tools/` contient le générateur de démonstration et le script des figures. Ce dernier demande NumPy et Matplotlib.

Lancer les tests JavaScript avec Node.js 22 ou ultérieur.

```sh
npm test
```

## Données et crédits

Les nuages archéologiques, leurs inventaires et les vérités terrain sont conservés séparément. Le dépôt contient le code, la documentation, les figures et le générateur synthétique. Les imports et les calculs s’effectuent localement.

L’écran d’accueil reprend les identités d’ImViA, de l’Université Bourgogne Europe et du musée Rolin / Le Panoptique d’Autun. Les notices des dépendances et les sources des logos sont documentées dans le dépôt. [Three.js](vendor/LICENSE-three.txt) · [Sources des logos](assets/SOURCES.md)
