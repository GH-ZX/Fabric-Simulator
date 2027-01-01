# Body bake

`bake_body.py` and `fit_skin.py` fit one skin to one anatomical skeleton and write the packed files in `assets/people`. You only need this to change the body itself. The page runs without it.

## Inputs

| Folder | Source | Licence |
| --- | --- | --- |
| `--makehuman` | A clone of [makehuman](https://github.com/makehumancommunity/makehuman) (base mesh and shape targets) | CC0 1.0 |
| `--rig` | The male and female release zips of [human-muscle-rig 1.2.0](https://github.com/robin38n/human-muscle-rig/releases), including the head muscles, each extracted next to its zip into `x-female-`, `x-female-head-muscles-`, `x-male-` and `x-male-head-muscles-` | CC BY 4.0 |
| `--skins` | `public/data/skins` from the npm package `makehuman-data` 0.0.2 | CC0 or public domain, as marked beside each skin |

The hair, eyebrow and eyelash meshes in that npm package are marked AGPL3, so they are not used. Hair, eyebrows and eyes are made in code.

## Run

```sh
pip install numpy scipy pillow trimesh embreex
python3 tools/body/bake_body.py --makehuman DIR --rig DIR --skins DIR --out assets/people
```

It takes about 30 seconds and prints each build's height. The four builds are set in `SHAPES`. Muscular and fuller are pushed a little past MakeHuman's own range in `fit_skin.py`, so the builds are easy to tell apart.

## three.js bundle

`vendor/body3d.js` is built from `body3d.entry.js`:

```sh
npm install three@0.188 esbuild
npx esbuild body3d.entry.js --bundle --minify --format=iife --global-name=Body3D --legal-comments=inline --outfile=vendor/body3d.js
```
