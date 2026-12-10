# NeuroAtlas

NeuroAtlas is a Korean-language neuroanatomy viewer. The first release displays 16 arousal-related regions from the postmortem EXC001 specimen. Search by name, select one or more regions, and rotate or zoom to inspect their relative positions.

**Demo:** [wkqchahwk.github.io/neuroatlas-viewer](https://wkqchahwk.github.io/neuroatlas-viewer/) — no installation required.

[한국어](README.md) · [Data and limitations](docs/data.md) · [Contributing](CONTRIBUTING.md)

![NeuroAtlas showing a selected region in amber and the union of the source regions in gray](docs/images/demo.png)

## Screens

| Selecting several structures | Narrowing by structure name |
| --- | --- |
| ![Four structures selected at once and distinguished by colour](docs/assets/viewer-selection.jpg) | ![Searching for "locus coeruleus", leaving only the left and right locus coeruleus](docs/assets/viewer-search.jpg) |

| Selected structures only |
| --- |
| ![Showing only the four selected structures, with the gray reference background switched off](docs/assets/viewer-isolate.jpg) |

![Full screen with four structures selected: selection state in the left list, 3D highlight on the right, and the selected names plus the source panel below.](docs/assets/viewer-detail.jpg)

*One screen holds the selection list, the 3D highlight, the selected structure names, and the source scope panel. Reset selection and fit-to-view live in the top right.*

## Run locally

With Node.js 22 or later, run `npm start` and open [http://127.0.0.1:4173/](http://127.0.0.1:4173/) in a WebGL-capable browser. No package installation or account is required.

## Release scope

The viewer uses native specimen coordinates. Small regions are sensitive to how the original voxels delineate each boundary. Whole-brain coverage, MRI slices, and circuit learning are outside this release. The viewer is for education and has not been validated for clinical use.

Run `npm test` to validate the catalog, assets, and source records. Run `npm run build` to generate the static site in `dist/`. The code is [MIT-licensed](LICENSE). The specimen-derived assets are [CC0 1.0](docs/data.md).
