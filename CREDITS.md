# Credits and licences

## 3D character

| File | Asset | Author | Source | Licence |
|---|---|---|---|---|
| `assets/models/runner.glb` | Hoodie Character (rigged, includes Run, Roll, Death, Idle clips) | Quaternius | https://poly.pizza/m/gKLBoRsyKe | CC0 1.0 |
| `assets/models/runner-extra-anims.json` → `Jump` clip | Retargeted from the jump clips of "Animated Base Character" | Quaternius | https://poly.pizza/m/cwYvO5UauX | CC BY 3.0 as listed on poly.pizza (https://creativecommons.org/licenses/by/3.0/) |
| `assets/models/runner-extra-anims.json` → `Slide` clip | Keyframed for this project on the character's skeleton | this project | — | CC0 1.0 |

Changes made: the character's materials are recoloured and its meshes merged at
load time; the jump motion was adapted to the Hoodie Character's skeleton and
its leg poses adjusted.

**Required attribution:** "Jump animation adapted from *Animated Base Character*
by Quaternius (https://poly.pizza/m/cwYvO5UauX), licensed under CC BY 3.0."
It is also shown in the game under *Credits & licences*.

## Scenery, vehicles, props and coin (all CC0 1.0, downloaded from poly.pizza)

| File | Author | Source |
|---|---|---|
| tree-a.glb | Quaternius | https://poly.pizza/m/9nvGuZlbpE |
| tree-b.glb | Quaternius | https://poly.pizza/m/i4QMw4L64D |
| tree-c.glb | Quaternius | https://poly.pizza/m/2paAm1ja4w |
| building-a.glb | Kenney | https://poly.pizza/m/yKo7F36Qk2 |
| building-b.glb | Kenney | https://poly.pizza/m/sxXonOmtct |
| building-c.glb | Kenney | https://poly.pizza/m/ppwtREejXg |
| building-d.glb | Kenney | https://poly.pizza/m/obYD8hWLTZ |
| building-e.glb | Kenney | https://poly.pizza/m/PsPe0MzK0E |
| building-f.glb | Kenney | https://poly.pizza/m/3IhrYZp6tP |
| building-g.glb | Kenney | https://poly.pizza/m/XST1j6kYsL |
| streetlight.glb | Quaternius | https://poly.pizza/m/nFwrlcLvM5 |
| barrier.glb | Quaternius | https://poly.pizza/m/cM3aJPU9NS |
| cone.glb | Quaternius | https://poly.pizza/m/lAx8JytxGD |
| taxi.glb | Quaternius | https://poly.pizza/m/x43lOScTpN |
| police.glb | Quaternius | https://poly.pizza/m/BwwnUrWGmV |
| truck.glb | Quaternius | https://poly.pizza/m/cXw6oiFtZ8 |
| dumpster.glb | Quaternius | https://poly.pizza/m/PKsbolkZSr |
| hydrant.glb | Quaternius | https://poly.pizza/m/DKkMQbEklp |
| bench.glb | Quaternius | https://poly.pizza/m/jLxjFxFRpw |
| bush.glb | Quaternius | https://poly.pizza/m/BVYSNurXMV |
| coin.glb | Quaternius | https://poly.pizza/m/QHZtj94fvh |

CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/

The overhead slide sign, power-up icons, road textures and sky are generated in code.

## Audio

Every file in `assets/audio/` (music and sound effects) is original, synthesised
by `tools/generate_audio.py`, and released under CC0 1.0. No audio from any
other game is used.

## Code

three.js r170, © three.js authors, MIT licence (`vendor/three/LICENSE`).
