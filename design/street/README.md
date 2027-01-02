# The street around an apartment

The street is twelve finished pictures in `studio/scene/street/`: the six sides of a cube for the day and six for the evening. They were rendered once in Blender, so the app shows soft light, trees and shops at the cost of a picture. The apartment's own building is not in them. It is drawn in 3D and follows the plan.

The pictures were taken 1.6 m above the floor of Banyan. The app moves them with the eyes, and it puts the houses across the street 18 m from any home.

## Make them again

1. Put the [Poly Haven](https://polyhaven.com) files below in a folder `ph`, each model in a folder of its own, at 1K.
2. Run `node textures.cjs` in the folder of [Material Maker](https://www.materialmaker.org) 1.8, which has the recipes in `examples`. Export each `own_*.ptex` at 1024 pixels for Godot 4, and put the pictures in a folder `mm-own` beside `ph`.
3. Render with Blender 5.2, once with `day` and once with `evening`:
   `blender -b -P city.py -- <folder> day 2048 <samples> all`
4. Run `python post.py day evening` in that folder. It needs Pillow and NumPy. It adds haze, glow and the colour grade, and writes the twelve pictures.

These steps were run on one laptop while the scene was made. Nobody has repeated them from this description.

## Sources

| What | From | Licence |
| --- | --- | --- |
| Trees `tree_small_02`, shrubs `shrub_02`, lamp heads `street_lamp_02`, skies `kloofendal_48d_partly_cloudy_puresky` and `qwantani_dusk_2_puresky` | [Poly Haven](https://polyhaven.com) | CC0 |
| Brick, stone and paving, in the pictures and on the apartment's own building | Made with [Material Maker](https://github.com/RodZill4/material-maker) from its example recipes, with other colours and sizes | Material Maker is MIT |
| Houses, shops, cars, balconies and streets | `city.py` | This repository |
