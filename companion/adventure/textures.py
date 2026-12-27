"""Packs the ground and building surfaces of the adventure world, all from Poly Haven (CC0), and its sky.

    python adventure/textures.py <folder with one folder per surface> <golden_gate_hills.png> web/adventure

Writes surfaces.webp (colour) and surfaces-bumps.webp (red and green: the way it faces, blue: roughness), four across and five down, each surface repeating, with smaller ones for phones, and sky.webp.
SURFACES is the order the rest of the world knows them by. Keep it in step with LAYER in src/renderer/adventure.js.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

SURFACES = [('grass', 'rocky_terrain_02'), ('dirt', 'forrest_ground_03'), ('forest', 'brown_mud_leaves_01'), ('rock', 'mossy_rock'), ('cobble', 'cobblestone_floor_04'), ('planks', 'weathered_planks'), ('beam', 'rough_wood'), ('plaster', 'medieval_wall_01'), ('stone', 'castle_wall_slates'), ('slates', 'roof_slates_02'),
  ('thatch', 'thatch_roof_angled'), ('tiles', 'clay_roof_tiles_03'), ('floor', 'wood_planks_dirt'), ('table', 'wood_table_worn'), ('barrel', 'wooden_barrel'), ('cloth', 'hessian_230'), ('bark', 'bark_brown_02'), ('meadow', 'leafy_grass'), ('plain', None), ('cliff', 'aerial_rocks_02')]
# How each is shifted to sit well beside the others: brightness of red, green and blue.
TONE = {'grass': (1.5, 1.32, 1.1), 'thatch': (1.65, 1.36, .92), 'tiles': (.72, .80, .85), 'plaster': (.95, .95, .95), 'beam': (.62, .50, .40), 'table': (1.05, 1, .95), 'dirt': (.80, .76, .70), 'planks': (1.25, 1.08, .92), 'meadow': (.72, .82, .55), 'cliff': (.9, .88, .9), 'rock': (.95, .92, .95)}
SUN = .886  # where the sun stands across the picture; the original has it at .5996, which would leave the front of the tavern in shade

def without_land(a):
    """Takes the picture's own hills out, because the world has its own: from just above the tallest the sky is mirrored, so clouds go on down to the haze."""
    h = len(a); top = int(h * .80); a = a.copy(); a[top:] = a[2 * top - h:top][::-1]; return a


if __name__ == '__main__':
    src, sky, out = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]); out.mkdir(parents=True, exist_ok=True)
    def picture(name, *kinds):
        for k in kinds:
            for f in (src / name).glob(f'*_{k}_1k.*'): return np.asarray(Image.open(f).convert('RGB').resize((1024, 1024), Image.LANCZOS), np.float32) / 255
        raise FileNotFoundError(f'{name}: {kinds}')
    colour, bumps = np.ones((5 * 1024, 4 * 1024, 3), np.float32), np.full((5 * 1024, 4 * 1024, 3), .5, np.float32)
    for i, (name, file) in enumerate(SURFACES):
        if not file: continue
        s = np.s_[i // 4 * 1024:(i // 4 + 1) * 1024, i % 4 * 1024:(i % 4 + 1) * 1024]; colour[s] = np.clip(picture(file, 'diff', 'col', 'diffuse') * TONE.get(name, (1, 1, 1)), 0, 1)
        if name == 'plaster': colour[s] = np.clip(.42 + .50 * colour[s] + (.03, .0, -.03), 0, 1)  # fresher whitewash
        bumps[s] = np.dstack([picture(file, 'nor_gl')[..., :2], picture(file, 'rough')[..., :1]])
    for end, side, q in (('', 1024, 74), ('-phone', 512, 72)):
        for kind, a in (('surfaces', colour), ('surfaces-bumps', bumps)):
            n = side if kind == 'surfaces' else 512; im = Image.fromarray((a * 255 + .5).astype('u1')).resize((4 * n, 5 * n), Image.BOX); f = out / f'{kind}{end}.webp'; im.save(f, quality=q, method=4); print(f.name, f.stat().st_size // 1024, 'KB')
    im = Image.open(sky).convert('RGB'); w, h = im.size; im = Image.fromarray(np.roll(np.asarray(im), round((SUN - .5996) * w), 1))
    im = im.crop((0, 0, w, int(h * .54))).resize((4096, int(2048 * .54)), Image.LANCZOS); im = Image.fromarray(without_land(np.asarray(im))); im.save(out / 'sky.webp', quality=82); print('sky', (out / 'sky.webp').stat().st_size // 1024, 'KB')
