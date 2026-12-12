# Card 3D model

Rendered by `src/presentation/components/cards/card-3d`. Source: Meshy export
`Meshy_AI_My_Cards_Screen_20261206_texture_fixed.glb`.

| File | What it is |
| --- | --- |
| `card.glb` | Geometry only (mesh `Card`, 884 vertices). The embedded images were removed: they contained a full card number and CVV. |
| `card-base-color.jpg` | 2048² base colour. Front face = top half, back face = bottom half (mirrored). Per-card values (number, holder name, expiry, CVV) and the baked eye icons / "Tap to flip" hint were painted out: the app draws those itself. |
| `card-metal-roughness.png` | glTF packing (G = roughness, B = metalness), downscaled to 512². The chip's metal region follows the chip's rounded outline. |
| `card-overlay.png` | 2048² RGBA. The chip, magnetic strip, signature panel and CVV box keyed out of `card-base-color.jpg`, in their own colours. Drawn over a plain-coloured body for every finish but the classic blue (see `src/presentation/components/cards/card-finishes.ts`). Regenerate with `python3 motion/scripts/card-overlay.py` (Pillow + numpy). |
| `card-overlay-labels.png` | 2048² RGBA. The small labels ("CARD HOLDER", "EXPIRES", "AUTHORIZED SIGNATURE", "Not valid unless signed", "Security code"), white with alpha = coverage, so the material's colour tints them per finish. Same script. |
| `card-frost.png` | 1536 × 994 RGB data atlas for the freeze, mapped onto either face: R = frost crystals (fern-like dendrites grown in from the edges, a fine rime of six-armed crystals), G = when the frost reaches each point (0 at the edges), B = crack lines radiating from `CRACK_ORIGINS`. Read by `card-frost-material.ts`. RGB, not RGBA: browsers drop the colour of transparent pixels. Regenerate with `python3 motion/scripts/frost-textures.py` (deterministic). |
| `card-frost-particles.png` | 256² RGB particle sprites for the freeze: R = mist puff, G = four-point glint, B = six-armed ice crystal. Same script. |
| `card-env.jpg` | Studio reflection map (1024 × 512 equirectangular, three.js orientation), baked in Blender by `motion/blender/card_studio.py -- env`. Used as the scene environment where the device can prefilter it. Rebake it there rather than editing it. |

If you replace the model, keep in mind that `card-layout.ts` holds the measured card size, the
UV mapping and the texture-pixel positions of the text slots. Re-measure them for a new model.
