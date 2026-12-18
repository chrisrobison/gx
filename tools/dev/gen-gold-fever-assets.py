#!/usr/bin/env python3
"""Writes games/gold-fever/assets.json: the declarative composite models (props built from boxes,
cylinders and beams). Bigger, parametrised models are generators in extensions/assets.js."""
import json, os
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'games', 'gold-fever', 'assets.json')
materials = {
 'wood': {'color': [0.5, 0.35, 0.21], 'jitter': 0.08}, 'woodDark': {'color': [0.33, 0.22, 0.13], 'jitter': 0.06}, 'woodLight': {'color': [0.66, 0.5, 0.33], 'jitter': 0.1},
 'canvas': {'color': [0.87, 0.83, 0.71], 'jitter': 0.04}, 'canvasDirty': {'color': [0.76, 0.7, 0.58], 'jitter': 0.05}, 'paper': {'color': [0.95, 0.92, 0.82]}, 'paperOld': {'color': [0.88, 0.8, 0.62]},
 'ink': {'color': [0.2, 0.15, 0.12]}, 'red': {'color': [0.66, 0.16, 0.12]}, 'tin': {'color': [0.6, 0.62, 0.62], 'jitter': 0.04}, 'iron': {'color': [0.24, 0.24, 0.26]},
 'stone': {'color': [0.56, 0.54, 0.51], 'jitter': 0.12}, 'map': {'color': [0.86, 0.79, 0.6]}, 'mapGreen': {'color': [0.45, 0.58, 0.36]}, 'mapBlue': {'color': [0.35, 0.55, 0.72]},
 'brass': {'color': [0.82, 0.66, 0.28]}, 'paint': {'color': [0.92, 0.88, 0.76]}, 'screen': {'color': [0.12, 0.25, 0.3]}, 'steel': {'color': [0.64, 0.66, 0.7]},
}
def box(size, pos, mat, rot=None): d = {'shape': 'box', 'size': size, 'position': pos, 'material': mat}; d.update({'rotation': rot} if rot else {}); return d
def cyl(size, pos, mat, seg=8): return {'shape': 'cylinder', 'size': size, 'position': pos, 'material': mat, 'segments': seg}
def beam(a, b, size, mat): return {'shape': 'beam', 'from': a, 'to': b, 'size': size, 'material': mat}
def tent(w=3, d=3.6, h=2.2, mat='canvas'):
    import math
    a = math.atan2(h, w / 2); L = math.hypot(w / 2, h)
    return [box([L, 0.04, d], [-w / 4, h / 2, 0], mat, [0, 0, a]), box([L, 0.04, d], [w / 4, h / 2, 0], mat, [0, 0, -a]),
            beam([0, 0, d / 2 + 0.1], [0, h + 0.15, d / 2 + 0.1], [0.06], 'woodDark'), beam([0, 0, -d / 2 - 0.1], [0, h + 0.15, -d / 2 - 0.1], [0.06], 'woodDark'),
            beam([0, h + 0.05, -d / 2 - 0.1], [0, h + 0.05, d / 2 + 0.1], [0.05], 'woodDark')]
models = {
 'camp-noticeboard': {'parts': [beam([-0.9, 0, 0], [-0.9, 2.4, 0], [0.12], 'woodDark'), beam([0.9, 0, 0], [0.9, 2.4, 0], [0.12], 'woodDark'), box([2.1, 1.2, 0.08], [0, 1.6, 0], 'wood'),
   box([2.4, 0.12, 0.4], [0, 2.4, 0.08], 'woodDark', [0.25, 0, 0]), box([0.5, 0.65, 0.01], [-0.6, 1.65, 0.05], 'paper'), box([0.45, 0.35, 0.01], [0.05, 1.85, 0.05], 'paperOld'),
   box([0.55, 0.4, 0.01], [0.6, 1.5, 0.05], 'paper'), box([0.4, 0.5, 0.01], [0.05, 1.35, 0.05], 'paperOld', [0, 0, 0.08]), box([0.36, 0.04, 0.012], [-0.6, 1.8, 0.06], 'red'), box([0.3, 0.03, 0.012], [0.6, 1.6, 0.06], 'ink')]},
 'camp-map-table': {'parts': [box([2.2, 0.08, 1.3], [0, 0.95, 0], 'woodLight'), *[beam([x, 0, z], [x, 0.92, z], [0.08], 'woodDark') for x in (-0.95, 0.95) for z in (-0.5, 0.5)],
   box([1.9, 0.01, 1.05], [0, 1.0, 0], 'map'), box([0.25, 0.011, 1.05], [-0.3, 1.001, 0], 'mapBlue', [0, 0.5, 0]), box([0.6, 0.011, 0.4], [0.5, 1.002, -0.2], 'mapGreen'),
   cyl([0.04, 0.04, 0.12], [0.7, 1.0, 0.3], 'brass'), box([0.3, 0.05, 0.2], [-0.7, 1.02, 0.35], 'iron'),
   *[beam([x, 0, z], [x, 2.6, z], [0.08], 'woodDark') for x in (-1.4, 1.4) for z in (-1, 1)], box([3.2, 0.04, 2.6], [0, 2.65, 0], 'canvasDirty', [0.06, 0, 0])]},
 'camp-tent': {'parts': tent() + [box([0.6, 0.5, 0.4], [0.6, 0.25, 2.3], 'woodLight'), box([0.3, 0.02, 0.3], [0.6, 0.51, 2.3], 'tin')]},
 'miner-tent': {'parts': tent(2.6, 3, 1.9, 'canvasDirty')},
 'camp-sign': {'parts': [beam([-1.6, 0, 0], [-1.6, 3.2, 0], [0.14], 'woodDark'), beam([1.6, 0, 0], [1.6, 3.2, 0], [0.14], 'woodDark'), box([3.6, 0.7, 0.1], [0, 2.9, 0], 'wood'),
   *[box([0.22, 0.4, 0.02], [-1.3 + k * 0.33, 2.9, 0.06], 'paint') for k in range(9)]]},
 'trail-marker': {'parts': [beam([0, 0, 0], [0, 1.6, 0], [0.12], 'woodDark'), box([0.9, 0.28, 0.06], [0.35, 1.4, 0], 'wood', [0, 0, 0.05]), box([0.6, 0.08, 0.02], [0.35, 1.4, 0.04], 'paint'),
   cyl([0.5, 0.3, 0.4], [0, 0, 0], 'stone', 7)]},
 'fence-ruin': {'parts': [beam([k * 1.6, 0, 0], [k * 1.6 + 0.05, 1.1 - (k % 3) * 0.25, 0.05], [0.1], 'woodDark') for k in range(6)] + [beam([0, 0.7, 0], [4.6, 0.55, 0.1], [0.06], 'wood'), beam([0, 0.35, 0], [6.5, 0.1, 0.3], [0.06], 'wood')]},
 'bunkhouse': {'parts': [box([5, 2.6, 10], [0, 1.3, 0], 'wood'), box([5.6, 0.1, 10.4], [-1.2, 3.2, 0], 'tin', [0, 0, 0.45]), box([5.6, 0.1, 10.4], [1.2, 3.2, 0], 'tin', [0, 0, -0.45]),
   box([1, 2, 0.06], [0, 1, 5.02], 'woodDark'), *[box([0.8, 0.6, 0.04], [2.52, 1.6, z], 'screen', [0, 1.5708, 0]) for z in (-3, 0, 3)], cyl([0.15, 0.15, 1.4], [-1.5, 3.2, -3], 'iron')]},
 'cookhouse': {'parts': [box([5, 2.8, 6], [0, 1.4, 0], 'woodLight'), box([5.8, 0.1, 6.6], [-1.2, 3.4, 0], 'woodDark', [0, 0, 0.4]), box([5.8, 0.1, 6.6], [1.2, 3.4, 0], 'woodDark', [0, 0, -0.4]),
   cyl([0.3, 0.25, 1.8], [1.4, 3.4, -1.5], 'stone', 6), box([1, 2, 0.06], [0, 1, 3.02], 'woodDark'), box([2, 0.9, 0.7], [0, 0.45, 3.6], 'wood'), cyl([0.25, 0.22, 0.4], [-0.5, 0.9, 3.6], 'iron')]},
 'mule-corral': {'parts': [*[beam([x, 0, z], [x, 1.3, z], [0.1], 'woodDark') for x, z in ((-5, -4), (0, -4), (5, -4), (-5, 0), (5, 0), (-5, 4), (0, 4), (5, 4))],
   *[beam(a, b, [0.07], 'wood') for y in (0.6, 1.1) for a, b in (([-5, y, -4], [5, y, -4]), ([-5, y, 4], [5, y, 4]), ([-5, y, -4], [-5, y, 4]), ([5, y, -4], [5, y, 0.8]))],
   box([2, 0.5, 0.6], [-3.5, 0.3, -3.2], 'woodLight'), box([1.4, 0.8, 1.4], [3, 0.4, 2.8], 'paperOld')]},
 'control-room': {'parts': [box([6, 3, 5], [0, 1.5, 0], 'tin'), box([6.4, 0.2, 5.4], [0, 3.1, 0], 'iron'), box([5, 1.2, 0.06], [0, 1.9, 2.52], 'screen'), box([1, 2.2, 0.06], [2.3, 1.1, 2.52], 'iron'),
   beam([2, 3.2, -1], [2, 6.5, -1], [0.1], 'steel'), cyl([0.6, 0.1, 0.4], [2, 6.4, -1], 'steel', 10)]},
}
with open(OUT, 'w') as f: json.dump({'materials': materials, 'models': models}, f, indent=1); f.write('\n')
print(len(models), 'composite models')
