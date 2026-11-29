# Tabula Augustoduni

Tabula Augustoduni is a tool for exploring 3D scans of fragments from a Roman tablet found in Augustodunum, now Autun, France. It lets you inspect fragment edges, measure their geometry, and rank possible joins. The project grew out of doctoral work on the study and reconstruction of the tablet.

![Tabula Augustoduni welcome screen](docs/images/accueil.png)

## From 3D scans to possible joins

| Tool | What you can do |
| --- | --- |
| **3D workspace** | Import point clouds, compare two fragments, and select or colour slices. Fit circles using Pratt’s method and inspect normals, signed radii, and signed curvatures. |
| **2D+ patches** | Describe an edge across several Z layers using local curvatures, patch curvatures, and normals. Set the number of points per circle and the number of layers in each patch. |
| **Matching** | Compare geometric descriptors, explore distances in a 3D feature space, and group matches that follow the same sequence along both edges. Rank regions using weighted criteria. |
| **Ground Truth** | Draw regions of interest, register two fragments with XY-constrained ICP, inspect point pairs and distances, and edit labels. Export geometric features and transforms for training. |
| **Cross-matching** | Compare a collection of fragments, explore a matrix of assembly scores, and inspect the top candidates for any pair. Save a run and resume it later. |

### Slices and 2D+ profiles

![A synthetic point cloud coloured by layer alongside five overlaid XY profiles](docs/images/atelier-coupes.png)

### Neighbourhood consistency

![Links between neighbouring positions along two synthetic fragment outlines](docs/images/correspondances.png)

Both figures use synthetic geometry. Compatibility and assembly scores rank candidate joins for inspection in the 3D view.

## Run Tabula

### In a browser

You need Python 3 and a recent browser with WebGL. The server runs locally.

```sh
python3 server.py
```

Open `http://127.0.0.1:8766`, select **Entrer** (Enter), then **Importer un dossier** (Import a folder). Tabula accepts MATLAB v5, XYZ, TXT, CSV, PTS, and BIN files containing Float64 XYZ triplets.

To try Tabula with two synthetic point clouds, generate them locally before importing.

```sh
python3 tools/demo.py
```

1. Import the `demo-output` folder and load one point cloud into each fragment slot.
2. Select Z slices and use **Ajuster les cercles de Pratt** (Fit Pratt circles) to inspect curvatures and normals.
3. Open **Correspondances** (Matching), calculate distances, and explore groups of consistent matches.

### macOS

Build on an Apple Silicon Mac running macOS 13 or later, with the Xcode Command Line Tools and Python 3 installed.

```sh
zsh macos/build.sh
open Tabula.app
```

The desktop version uses Swift and WebKit for its interface, C++ for some numerical operations, and Metal for supported computations. The browser version uses the JavaScript implementations.

## Code and tests

The JavaScript application modules are grouped under [`src/`](src/).

- `src/app.js` and `src/cloud-viewer.js` run the 3D workspace, slice controls, and point-cloud viewer.
- `src/correspondence-analysis.js`, `src/neighborhood-blocks.js`, and `src/cross-analysis.js` handle patches and matching.
- `src/icp-analysis.js` and `src/gt-*.js` handle registration and ground truth.
- `macos/` contains the desktop application and native compute engines.
- `tools/` contains the demo generator and the figure script. The figure script requires NumPy and Matplotlib.

Run the JavaScript tests with Node.js 22 or later.

```sh
npm test
```

## Data and credits

The archaeological point clouds, inventories, and ground-truth files are held separately. The repository contains the source code, documentation, figures, and a synthetic demo generator. All imports and computations run locally.

The welcome screen displays the logos of ImViA, Université Bourgogne Europe, and Musée Rolin / Le Panoptique d’Autun. [Three.js licence](vendor/LICENSE-three.txt) · [Logo sources](assets/SOURCES.md)
