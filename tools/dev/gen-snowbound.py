#!/usr/bin/env python3
"""Writes every Snowbound definition file (games/snowbound/*.json) from one place, so the town
layout, the contracts on its roads, prices and the story stay consistent.

    python3 tools/dev/gen-snowbound.py
"""
import json, os, math
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'games', 'snowbound')
def J(name, obj):
    with open(os.path.join(OUT, name), 'w') as f: json.dump(obj, f, indent=1, ensure_ascii=False); f.write('\n')
PI = math.pi

# ================================================================ the town
ROADS = [
 # id, name, points, width, snow left by the last plowing (top first, metres)
 ('main-street', 'Main Street', [[-46, 120], [-10, 120], [20, 120], [52, 120]], 9, [['fresh-snow', 0.1]]),
 ('school-lane', 'School Lane', [[-40, 116], [-40, 62]], 7, [['fresh-snow', 0.14]]),
 ('clinic-drive', 'Clinic Drive', [[22, 124], [22, 174]], 7, [['fresh-snow', 0.16]]),
 ('reservoir-road', 'Reservoir Road', [[-46, 120], [-104, 120], [-114, 92], [-118, 66]], 7, [['fresh-snow', 0.24], ['packed-snow', 0.12]]),
 ('depot-road', 'Depot Road', [[62, 124], [84, 148], [104, 164]], 8, [['fresh-snow', 0.2], ['packed-snow', 0.16], ['road-ice', 0.03]]),
 ('ski-road', 'Ski Hill Road', [[52, 120], [104, 120], [134, 113], [160, 106]], 8, [['fresh-snow', 0.25], ['packed-snow', 0.2]]),
 ('ridge-road', 'Ridge Road', [[-40, 62], [-58, 30], [-84, -12], [-106, -56], [-122, -92]], 6, [['fresh-snow', 0.4], ['packed-snow', 0.45]]),
 ('pass-road', 'Harrow Pass', [[30, 116], [30, 60], [22, 0], [28, -70], [34, -140], [40, -194]], 8, [['fresh-snow', 0.45], ['packed-snow', 0.55], ['firn', 0.4], ['road-ice', 0.05]]),
]
RAIL = {'pts': [[104, 172], [124, 110], [132, 40], [128, -20]], 'width': 6, 'snow': [['fresh-snow', 0.4], ['packed-snow', 1.2]]}
SITES = {'car': [-33, 133], 'station': [-124, -98], 'rotary': [128, -14], 'ring': [-150, 30], 'summit': [40, -204], 'spawn': [-14, 122]}
LAKE = {'x': -150, 'z': 30, 'r': 34, 'ice': 0.6}
SKI = {'x': 172, 'z': 96, 'r': 70}
BENCHES = [{'x': -124, 'z': -100, 'r': 12}, {'x': 40, 'z': -206, 'r': 16}, {'x': 170, 'z': 98, 'r': 12}]
# buildings: asset, x, z, rotation (0 = front faces +z), footprint w, d, when
B = [
 ('town-hall', -6, 98, 0, 13, 10, None), ('mercantile', 14, 100, 0, 10, 8, None),
 ('house-a', -86, 106, 0, 7, 6, None), ('house-b', -68, 105, 0, 8, 7, None), ('house-d', -24, 106, 0, 7.5, 6.5, None),
 ('house-c', 48, 106, 0, 6, 6, None), ('house-a', 66, 106, 0, 7, 6, None), ('house-b', 86, 105, 0, 8, 7, None),
 ('church', -84, 142, PI, 8, 14, None), ('house-c', -62, 134, PI, 6, 6, None), ('house-a', -48, 134, PI, 7, 6, None),
 ('house-d', -28, 134, PI, 7.5, 6.5, None), ('house-b', -8, 135, PI, 8, 7, None), ('house-a', 6, 134, PI, 7, 6, None),
 ('garage', 46, 144, PI, 16, 12, None), ('melter', 58, 166, 0, 7, 7, None), ('water-tower', -22, 156, 0, 5, 5, None),
 ('school', -40, 50, 0, 12, 8, None), ('clinic', 22, 184, PI, 10, 8, None), ('depot-station', 96, 180, PI, 14, 7, None),
 ('icehouse', -112, 50, PI / 2, 7, 14, None), ('ski-lodge', 172, 98, -PI / 2, 12, 10, None),
 ('fuel-pump', 34, 132, 0, 4, 3, {'tech': 'crews-plow-crew'}), ('salt-shed', 96, 94, 0, 10, 10, {'tech': 'salt-salt-shed'}),
 ('plow-shed', 74, 188, PI, 12, 9, {'agents': 'plow-crew', 'gte': 1}), ('snow-gauge', -2, 110, 0, 0.4, 0.4, None),
]
buildings, colliders, lots = [], [], []
for asset, x, z, rot, w, d, when in B:
    b = {'asset': asset, 'position': [x, 0, z], 'onBedrock': True}
    if rot: b['rotation'] = [0, round(rot, 4), 0]
    if when: b['when'] = when
    buildings.append(b)
    hw, hd = (d / 2, w / 2) if abs(math.sin(rot)) > 0.7 else (w / 2, d / 2)
    if w > 1: colliders.append({'box': [x - hw, z - hd, x + hw, z + hd]}); lots.append({'x': x, 'z': z, 'w': hw * 2 + 2, 'd': hd * 2 + 2})
buildings += [
 {'asset': 'ski-lift', 'position': [0, 0, 0]},
 {'asset': 'buried-car', 'discovery': 'buried-car', 'onBedrock': True},
 {'asset': 'weather-station', 'discovery': 'weather-station', 'onBedrock': True},
 {'asset': 'rotary-plow', 'discovery': 'rotary-plow', 'onBedrock': True, 'rotation': [0, 0.1, 0]},
 {'asset': 'stone-ring', 'discovery': 'stone-ring', 'onBedrock': True},
 {'asset': 'ring-glow', 'discovery': 'stone-ring', 'onBedrock': True, 'when': {'discovery': 'stone-ring', 'state': 'understood'}, 'emissive': [0.4, 0.8, 1], 'pulse': {'speed': 0.7}, 'alpha': 0.7},
 {'asset': 'summit-engine', 'discovery': 'summit-engine', 'onBedrock': True, 'when': {'discovery': 'summit-engine', 'state': 'exposed'}},
 {'asset': 'engine-glow', 'discovery': 'summit-engine', 'onBedrock': True, 'when': {'discovery': 'summit-engine', 'state': 'investigated'}, 'emissive': [0.5, 0.85, 1], 'pulse': {'speed': 1.1}, 'alpha': 0.6},
 {'asset': 'ida-cache', 'discovery': 'ida-cache', 'onBedrock': True},
]
town = {'roads': [{'id': i, 'name': n, 'pts': p, 'width': w, 'snow': s} for i, n, p, w, s in ROADS], 'rail': RAIL, 'sites': SITES, 'lake': LAKE, 'ski': SKI, 'benches': BENCHES, 'lots': lots}

# ================================================================ resources
SNOWC = [0.95, 0.97, 1]
res = [
 {'id': 'fresh-snow', 'name': 'Fresh snow', 'unit': 'kg', 'mass': 1, 'category': 'snow', 'value': 0, 'sellable': False, 'color': SNOWC, 'description': 'New powder. Light, and anything with a blade will move it.'},
 {'id': 'packed-snow', 'name': 'Packed snow', 'unit': 'kg', 'mass': 1, 'category': 'snow', 'value': 0, 'sellable': False, 'color': [0.86, 0.89, 0.95], 'requires': {'packPower': 1}, 'description': 'Snow that traffic and time have pressed hard. A plastic shovel bounces off it: you need a steel edge.'},
 {'id': 'road-ice', 'name': 'Road ice', 'unit': 'kg', 'mass': 1, 'category': 'snow', 'value': 0, 'sellable': False, 'color': [0.62, 0.76, 0.86], 'requires': {'icePower': 1}, 'description': 'What a thaw leaves when it freezes again. Needs a chipping edge or a grader blade.'},
 {'id': 'lake-ice', 'name': 'Lake ice', 'unit': 'kg', 'mass': 1, 'category': 'snow', 'value': 0, 'sellable': False, 'color': [0.55, 0.75, 0.88], 'requires': {'icePower': 2}, 'description': 'Clear, hard reservoir ice, half a metre thick. The icehouse cuts it into blocks.'},
 {'id': 'firn', 'name': 'Firn', 'unit': 'kg', 'mass': 1, 'category': 'snow', 'value': 0, 'sellable': False, 'color': [0.8, 0.84, 0.9], 'requires': {'packPower': 2}, 'description': 'Old, granular snow from winters past, halfway to glacier ice. Only a rotary blower bites into it.'},
 {'id': 'meltwater', 'name': 'Meltwater', 'unit': 'kg', 'mass': 1, 'category': 'product', 'value': 0.02, 'color': [0.4, 0.6, 0.85], 'description': 'Melted snow for the town reservoir. The council pays a little for every tonne.'},
 {'id': 'groomed-snow', 'name': 'Snow for the ski runs', 'unit': 'kg', 'mass': 1, 'category': 'product', 'value': 0.05, 'color': SNOWC, 'description': 'The ski hill buys clean snow to build up its runs.'},
 {'id': 'ice-blocks', 'name': 'Ice blocks', 'unit': 'kg', 'mass': 1, 'category': 'product', 'value': 0.15, 'color': [0.65, 0.85, 0.95], 'description': 'Sawn reservoir ice, packed in sawdust and sold down the valley.'},
 {'id': 'observer-log', 'name': "Ida Vance's observer log", 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'The town weather observer\'s logbook, 1955 to 1958.'},
 {'id': 'barograph-roll', 'name': 'Barograph roll', 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'A pressure trace from the last week of February 1958.'},
 {'id': 'crew-logbook', 'name': "Rotary No. 7's logbook", 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': "The rotary plow crew's running log."},
 {'id': 'ring-sample', 'name': 'Chip of ring-stone', 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'Dark stone, colder than the ice around it. Frost grows on it in the hand.'},
 {'id': 'ida-letter', 'name': "Ida's last page", 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'Torn from the log, folded in a thermos.'},
]
J('resources.json', res)
SNOWS = ['fresh-snow', 'packed-snow', 'road-ice', 'firn']

# ================================================================ facilities and recipes
recipes = []
for r in SNOWS: recipes.append({'id': f'melt-{r}', 'name': f'Melt {r.replace("-", " ")}', 'facility': 'melter', 'inputs': {r: 200}, 'outputs': {'meltwater': 200}, 'duration': 1.2, 'priority': 1})
for r in ['fresh-snow', 'packed-snow', 'firn']: recipes.append({'id': f'groom-{r}', 'name': f'Spread {r.replace("-", " ")} on the runs', 'facility': 'ski-hill', 'inputs': {r: 100}, 'outputs': {'groomed-snow': 100}, 'duration': 0.8, 'priority': 1})
recipes.append({'id': 'cut-ice', 'name': 'Saw ice blocks', 'facility': 'icehouse', 'inputs': {'lake-ice': 50}, 'outputs': {'ice-blocks': 50}, 'duration': 1, 'priority': 1})
FAC = [
 {'id': 'garage', 'name': "Ostrowski's Garage", 'kind': 'processor', 'position': [46, 0, 134], 'radius': 7, 'opensPanel': 'shop', 'label': 'Garage', 'description': 'Shovels, blowers, plows and trucks. Your machines fuel up here.'},
 {'id': 'town-hall', 'name': 'Town hall', 'kind': 'processor', 'position': [-6, 0, 108], 'radius': 7, 'opensPanel': 'research', 'label': 'Town hall', 'description': 'Contracts, crews and the council.'},
 {'id': 'mercantile', 'name': 'Harrow Mercantile', 'kind': 'market', 'position': [14, 0, 108], 'radius': 7, 'label': 'Mercantile', 'sells': 'all', 'autoSell': ['meltwater', 'groomed-snow', 'ice-blocks'], 'autoSellPeriodic': True, 'description': 'Buys whatever the melter, the ski hill and the icehouse make, and anything you find in the snow.'},
 {'id': 'melter', 'name': 'Snow melter', 'kind': 'processor', 'position': [58, 0, 158], 'radius': 8, 'label': 'Snow melter', 'accepts': SNOWS, 'autoDeposit': True, 'auto': True, 'autoFromStorage': True, 'queue': 30, 'parallel': 2, 'parallelStat': 'melterLines', 'description': 'Tip snow in, meltwater out to the reservoir.'},
 {'id': 'ski-hill', 'name': 'Ski hill', 'kind': 'processor', 'position': [160, 0, 100], 'radius': 9, 'label': 'Ski hill', 'accepts': ['fresh-snow', 'packed-snow', 'firn'], 'autoDeposit': True, 'auto': True, 'autoFromStorage': True, 'queue': 30, 'parallel': 2, 'description': 'The lodge pays four times what the melter does for clean snow, if you bring it out here.'},
 {'id': 'icehouse', 'name': 'Icehouse', 'kind': 'processor', 'position': [-118, 0, 60], 'radius': 8, 'label': 'Icehouse', 'accepts': ['lake-ice'], 'autoDeposit': True, 'auto': True, 'autoFromStorage': True, 'queue': 20, 'parallel': 2, 'description': 'Cuts reservoir ice into blocks.'},
]
J('recipes.json', {'facilities': FAC, 'recipes': recipes})

# ================================================================ technology
tracks = [
 {'id': 'extraction', 'name': 'Shovels and plows', 'ladder': True, 'icon': 'tool'},
 {'id': 'transport', 'name': 'Sleds and trucks', 'ladder': True, 'icon': 'carry'},
 {'id': 'forecast', 'name': 'Weather instruments', 'ladder': True, 'icon': 'sight'},
 {'id': 'contracts', 'name': 'Road contracts', 'branch': True, 'icon': 'feet'},
 {'id': 'crews', 'name': 'Crews and machines', 'branch': True, 'icon': 'scan'},
 {'id': 'salt', 'name': 'Salt', 'branch': True, 'icon': 'gear'},
 {'id': 'science', 'name': "Ida's work", 'branch': True, 'icon': 'glyph'},
]
nodes, equipment = [], []
def ladder(track, slot, items):
    prev = None
    for tier, it in enumerate(items):
        nid = f'{track}-{it["id"]}'
        equipment.append({'id': it['id'], 'name': it['name'], 'slot': slot, 'tier': tier, 'description': it['desc'], 'stats': it['stats'], **({'visual': it['visual']} if 'visual' in it else {})})
        n = {'id': nid, 'name': it['name'], 'description': it['desc'], 'track': track, 'tier': tier, 'cost': {'dollars': it.get('cost', 0)}, 'requires': ([prev] if prev else []) + it.get('requires', []), 'effects': [{'type': 'equip', 'item': it['id']}] + it.get('effects', [])}
        for k in ('locked', 'conditions'):
            if it.get(k): n[k] = it[k]
        nodes.append(n); prev = nid
def tool(id, name, cost, desc, amt, iv, rad, reach, throw, pack, ice, vm, sound, loop=None, eye=None, extra=None):
    st = {'extractionAmount': amt, 'extractionInterval': iv, 'extractionRadius': rad, 'reach': reach, 'throwDistance': throw, 'packPower': pack, 'icePower': ice}
    if eye: st['eyeHeight'] = eye
    v = {'viewmodel': 'vm-sb-tool', 'tool': vm, 'sound': sound, 'particleCount': 8 + vm * 3, 'particleScale': 0.05 + vm * 0.012}
    if loop: v['loop'] = loop; v['loopGain'] = 0.12
    it = {'id': id, 'name': name, 'cost': cost, 'desc': desc, 'stats': st, 'visual': v}
    if extra: it.update(extra)
    return it
ladder('extraction', 'tool', [
 tool('snow-shovel', 'Snow shovel', 0, 'A blue plastic shovel. Moves fresh snow, five kilos at a time, and throws it two metres.', 5, 0.45, 0.7, 4, 2.2, 0, 0, 0, 'shovel'),
 tool('wide-pusher', 'Wide pusher', 12, 'A metre-wide pusher blade: nine kilos a push.', 9, 0.45, 1.0, 4, 2.6, 0, 0, 1, 'shovel'),
 tool('steel-scoop', 'Steel scoop and chipper', 90, 'A steel-edged scoop with a chipping bar: cuts packed snow and road ice.', 12, 0.5, 1.0, 4, 3, 1, 1, 2, 'chip'),
 tool('snowblower', 'Snowblower', 450, 'A two-stage walk-behind blower: thirty kilos a bite, thrown nine metres off the road.', 30, 0.35, 1.4, 3.6, 9, 1, 1, 3, 'blower', 'motor'),
 tool('atv-plow', 'Quad with a plow blade', 2500, 'A four-wheeler with a straight blade: seventy kilos a pass.', 70, 0.5, 1.8, 4.2, 4.5, 1, 1, 4, 'plow', 'engine', 1.85),
 tool('pickup-plow', 'Pickup with a plow', 9000, 'A three-quarter-ton pickup with a yellow blade. Packed snow, ice, the lot.', 180, 0.5, 2.4, 6, 6, 1, 1, 5, 'plow', 'diesel', 2.2),
 tool('motor-grader', 'Motor grader', 25000, 'Fourteen tonnes and a four-metre blade that scrapes roads down to the gravel, and lake ice too.', 360, 0.6, 2.8, 7, 6, 1, 2, 6, 'plow', 'diesel', 2.6),
 tool('rotary-truck', 'Rotary blower truck', 60000, 'A truck with a spinning drum on the front: a tonne a bite, thrown twenty metres. Eats firn.', 900, 0.6, 3.2, 8, 22, 2, 2, 7, 'rotary', 'drill', 2.8),
 tool('autonomous-rotary', 'Autonomous rotary', 200000, 'The rotary drives itself along the road you choose, two and a half tonnes a bite.', 2500, 0.6, 4, 10, 26, 2, 2, 8, 'rotary', 'hum', 3.2),
])
ladder('transport', 'carry', [
 {'id': 'bucket', 'name': 'Bucket', 'desc': 'A red bucket: 20 kg of snow, for when you want to sell it.', 'stats': {'capacity': 20, 'movementSpeed': 5}, 'visual': {'ride': 'carry-bucket'}},
 {'id': 'sled', 'name': 'Sled', 'cost': 10, 'desc': 'A Flexible Flyer: 60 kg, and it slides.', 'stats': {'capacity': 60, 'movementSpeed': 5}, 'visual': {'ride': 'carry-sled'}},
 {'id': 'toboggan', 'name': 'Toboggan', 'cost': 70, 'desc': 'Eight feet of ash: 150 kg.', 'stats': {'capacity': 150, 'movementSpeed': 5.2}, 'visual': {'ride': 'carry-toboggan'}},
 {'id': 'atv-trailer', 'name': 'Quad and trailer', 'cost': 1800, 'desc': 'A four-wheeler and a tipping trailer: 600 kg, and twice as fast as walking.', 'stats': {'capacity': 600, 'movementSpeed': 9}, 'visual': {'ride': 'carry-atv-trailer', 'loop': 'engine'}},
 {'id': 'pickup-bed', 'name': 'Pickup truck', 'cost': 7000, 'desc': 'A tonne and a half in the bed.', 'stats': {'capacity': 1500, 'movementSpeed': 11}, 'visual': {'ride': 'carry-pickup-bed', 'loop': 'engine', 'bob': 0}},
 {'id': 'dump-truck', 'name': 'Dump truck', 'cost': 25000, 'desc': 'Ten tonnes, and chains on every wheel.', 'stats': {'capacity': 10000, 'movementSpeed': 12.5}, 'visual': {'ride': 'carry-dump-truck', 'loop': 'diesel', 'bob': 0}},
 {'id': 'snow-hauler', 'name': 'Autonomous snow hauler', 'cost': 80000, 'desc': 'Thirty tonnes that follow you around.', 'stats': {'capacity': 30000, 'movementSpeed': 14}, 'visual': {'ride': 'carry-hauler', 'loop': 'hum', 'bob': 0}},
])
ladder('forecast', 'forecast', [
 {'id': 'sky', 'name': 'Reading the sky', 'desc': 'You can see what is falling now, and that is all.', 'stats': {'forecast': 0, 'radarRange': 0}},
 {'id': 'barometer', 'name': 'Barometer', 'cost': 35, 'desc': 'A brass aneroid on the garage wall. Tells you what the weather does next, and when.', 'stats': {'forecast': 1, 'radarRange': 0}},
 {'id': 'weather-radio', 'name': 'Weather radio', 'cost': 320, 'desc': 'The forecast from the valley station: three changes ahead.', 'stats': {'forecast': 2, 'radarRange': 0}},
 {'id': 'ida-notes', 'name': "Ida's notes", 'cost': 900, 'locked': True, 'desc': "Ida Vance's rules for reading Harrow weather. Five changes ahead, and how hard.", 'stats': {'forecast': 3, 'radarRange': 0}},
 {'id': 'doppler-radar', 'name': 'Doppler radar', 'cost': 15000, 'desc': 'A radar dome on the town hall. Eight changes ahead, and it sees through snow: there is something warm under the cornice at the pass.', 'stats': {'forecast': 4, 'radarRange': 120}},
])
def node(id, name, track, cost, desc, effects, requires=(), **kw):
    n = {'id': id, 'name': name, 'description': desc, 'track': track, 'cost': {'dollars': cost}, 'requires': list(requires), 'effects': effects}
    n.update(kw); nodes.append(n)
# contracts: rate per kg cleared, bonus per minute open
CONTRACTS = [
 # id, road, name, rate, bonus, cost, requires, town?, description
 ('main-street', 'main-street', 'Main Street', 0.05, 3, 0, [], True, 'The council\'s first contract: keep Main Street open.'),
 ('school-lane', 'school-lane', 'School Lane', 0.07, 5, 30, ['extraction-wide-pusher'], True, 'Get the kids to school.'),
 ('clinic-drive', 'clinic-drive', 'Clinic Drive', 0.09, 8, 120, ['contracts-school-lane'], True, 'An ambulance has to get through, always.'),
 ('reservoir-road', 'reservoir-road', 'Reservoir Road', 0.12, 12, 400, ['extraction-steel-scoop'], True, 'The icehouse and the waterworks. Packed snow under the powder.'),
 ('depot-road', 'depot-road', 'Depot Road', 0.16, 20, 900, ['extraction-steel-scoop'], True, 'Freight comes in by rail, when the road to the depot is open. Icy.'),
 ('ski-road', 'ski-road', 'Ski Hill Road', 0.22, 35, 2200, ['contracts-depot-road'], True, 'The lodge pays well to keep its customers coming.'),
 ('ridge-road', 'ridge-road', 'Ridge Road', 0.3, 150, 7000, ['extraction-atv-plow'], False, 'The old road up to the weather station. Nobody has driven it since 1958.'),
 ('pass-road', 'pass-road', 'Harrow Pass', 0.4, 600, 30000, ['extraction-pickup-plow'], False, 'The road over the pass. Firn and ice under the powder; the state has given up on it.'),
]
contracts_cfg = []
PAY = 1.8   # one knob for what every contract pays
CONTRACTS = [(c[0], c[1], c[2], round(c[3] * PAY, 2), round(c[4] * PAY), *c[5:]) for c in CONTRACTS]
for cid, road, name, rate, bonus, cost, req, townc, desc in CONTRACTS:
    c = {'id': cid, 'road': road, 'name': name, 'rate': rate, 'bonus': bonus, 'description': desc, 'town': townc}
    if cost == 0: c['start'] = True
    else:
        c['tech'] = f'contracts-{cid}'
        kw = {}
        if cid == 'pass-road': kw['conditions'] = {'discovery': 'weather-station', 'state': 'investigated', 'label': 'Find out what Ida saw from the ridge'}
        node(c['tech'], f'Contract: {name}', 'contracts', cost, f'{desc} Pays ${rate:.2f} a kilo cleared and ${bonus} a minute while open.', [{'type': 'set-flag', 'flag': f'contract:{cid}', 'label': f'{name} under contract'}], req, tier=len(contracts_cfg), **kw)
    contracts_cfg.append(c)
node('contracts-better-terms', 'Better terms', 'contracts', 450, 'The council renegotiates: every contract pays 20% more.', [{'type': 'multiply-stat', 'stat': 'contractPay', 'value': 1.2}], ['contracts-clinic-drive'], repeatable=True, maxLevel=5, costScale=3.2, tier=3)
node('contracts-gazette', 'An advert in the Gazette', 'contracts', 220, '"Ostrowski & Co., snow removal, reasonable rates." Every contract pays 10% more.', [{'type': 'multiply-stat', 'stat': 'contractPay', 'value': 1.1}], ['contracts-school-lane'], tier=2)
# salt
node('salt-salt-bags', 'Rock salt', 'salt', 60, 'Bags of rock salt. Press T on a road under contract: for a while, less snow settles on it and none of it packs or freezes. Costs a little per road.', [{'type': 'ability', 'id': 'salt', 'label': 'Salt a road (T)'}], ['contracts-school-lane'], tier=1)
node('salt-spreader', 'Walk-behind spreader', 'salt', 450, 'Salt lasts 60% longer and costs a third less.', [{'type': 'multiply-stat', 'stat': 'saltDuration', 'value': 1.6}, {'type': 'multiply-stat', 'stat': 'saltCost', 'value': 0.67}], ['salt-salt-bags'], tier=2)
node('salt-salt-shed', 'Salt shed', 'salt', 3000, 'A dome of road salt bought by the trainload: half the price.', [{'type': 'multiply-stat', 'stat': 'saltCost', 'value': 0.5}], ['salt-spreader', 'contracts-depot-road'], tier=3)
node('salt-sander-truck', 'Sander truck', 'salt', 5000, 'A truck that keeps every road under contract salted, paying for the salt from your account.', [{'type': 'add-agent', 'agent': 'sander'}], ['salt-spreader', 'transport-pickup-bed'], repeatable=True, maxLevel=2, costScale=2, tier=3)
# crews and machines
node('crews-kids', 'Hire the Miller kids', 'crews', 50, 'Two of them, with shovels, a dollar an hour each. They clear the snowiest road they can and throw it aside.', [{'type': 'add-agent', 'agent': 'kid', 'count': 2}], ['extraction-wide-pusher'], repeatable=True, maxLevel=4, costScale=2.2, tier=1)
node('crews-plow-crew', 'Plow crew', 'crews', 4000, 'A driver and a pickup with a blade, working the roads you have under contract. Packed snow and ice too. Fuels up at the garage.', [{'type': 'add-agent', 'agent': 'plow-crew'}], ['extraction-atv-plow'], repeatable=True, maxLevel=6, costScale=1.6, tier=2)
node('crews-loader', 'Loader and dump truck', 'crews', 9000, 'Lifts the snowbanks along the roads and hauls them to the melter: the town pays for the meltwater.', [{'type': 'add-agent', 'agent': 'loader'}], ['crews-plow-crew', 'transport-pickup-bed'], repeatable=True, maxLevel=4, costScale=1.7, tier=3)
node('crews-ice-crew', 'Ice-cutting crew', 'crews', 12000, 'Saws reservoir ice into blocks for the icehouse.', [{'type': 'add-agent', 'agent': 'ice-crew'}], ['extraction-motor-grader', 'contracts-reservoir-road'], repeatable=True, maxLevel=3, costScale=1.8, tier=3)
node('crews-grader', 'Grader crew', 'crews', 20000, 'A motor grader and its driver: four tonnes of road a minute, ice included.', [{'type': 'add-agent', 'agent': 'grader'}], ['extraction-motor-grader', 'crews-plow-crew'], repeatable=True, maxLevel=4, costScale=1.6, tier=4)
node('crews-rotary', 'Rotary crew', 'crews', 50000, 'A rotary blower truck that eats firn and throws it twenty metres.', [{'type': 'add-agent', 'agent': 'rotary'}], ['extraction-rotary-truck', 'crews-grader'], repeatable=True, maxLevel=4, costScale=1.6, tier=5)
node('crews-night-shift', 'Night shift', 'crews', 1500, 'Crews work in shifts: machines and kids clear 25% faster.', [{'type': 'multiply-stat', 'stat': 'agentRate', 'value': 1.25}], ['crews-kids', 'contracts-clinic-drive'], tier=2)
node('crews-chains', 'Chains on every truck', 'crews', 10000, 'Machines drive 30% faster on snow.', [{'type': 'multiply-stat', 'stat': 'agentSpeed', 'value': 1.3}], ['crews-plow-crew'], tier=3)
node('crews-heated-garage', 'Heated garage', 'crews', 25000, 'Warm engines, sharp blades: machines move 40% more per pass.', [{'type': 'multiply-stat', 'stat': 'agentYield', 'value': 1.4}], ['crews-chains'], tier=4)
node('crews-melter-line', 'Second melter', 'crews', 6000, 'Another melting tank at the yard.', [{'type': 'add-stat', 'stat': 'melterLines', 'value': 1}], ['crews-loader'], tier=3)
node('crews-fleet', 'Autonomous fleet', 'crews', 250000, 'One dispatcher for every machine: they work twice as fast and move half as much again per pass, day and night.', [{'type': 'multiply-stat', 'stat': 'agentRate', 'value': 2}, {'type': 'multiply-stat', 'stat': 'agentYield', 'value': 1.5}, {'type': 'set-flag', 'flag': 'autonomous-fleet', 'label': 'The fleet runs itself'}], ['crews-rotary', 'forecast-doppler-radar'], tier=6)
node('town-snowshoes', 'Snowshoes and crampons', 'contracts', 120, 'Walk 15% faster on snow.', [{'type': 'multiply-stat', 'stat': 'movementSpeed', 'value': 1.15}], ['transport-sled'], tier=1)
# Ida's work: unlocked by the story
node('science-barograph', "Read Ida's barograph", 'science', 1500, 'A week of pressure traces from February 1958, and a pattern nobody has looked at since.', [{'type': 'set-flag', 'flag': 'barograph', 'label': 'Read the barograph'}], [], locked=True, tier=1)
node('science-ice-cores', 'Ice cores', 'science', 15000, 'Drill the reservoir and the rail cut and count the winters, layer by layer.', [{'type': 'set-flag', 'flag': 'ice-cores', 'label': 'Read the ice cores'}], [], locked=True, tier=2)
node('science-cold-physics', 'Cold physics', 'science', 40000, 'A physicist from Berkeley, a cryostat and a very long cable up the pass.', [{'type': 'set-flag', 'flag': 'cold-physics', 'label': 'Measure the cold'}], ['science-ice-cores'], locked=True, tier=3)
node('science-quiet-engine', 'Quiet the engine', 'science', 0, 'Do what Ida could not: turn it down. The storms will ease, and so will the work.', [{'type': 'set-flag', 'flag': 'engine-quieted', 'label': 'The engine is quiet'}], [], locked=True, tier=4)
# one knob for everything past the first few minutes
COST_SCALE = 1.0
J('technology.json', {'tracks': tracks, 'nodes': nodes, 'equipment': equipment})

# ================================================================ machines
agents = [
 {'id': 'kid', 'name': 'The Miller kids', 'description': 'Shovel the snowiest road they can reach and throw it aside.', 'home': 'garage', 'movement': 'ground', 'speed': 3.4, 'capacity': 1,
  'behavior': 'plow', 'plow': {'amount': 5, 'interval': 0.7, 'radius': 0.8, 'throw': 2.5}, 'capabilities': {}, 'asset': 'agent-kid'},
 {'id': 'plow-crew', 'name': 'Plow crew', 'description': 'A pickup with a blade: packed snow and ice too.', 'home': 'garage', 'movement': 'ground', 'speed': 9, 'capacity': 1,
  'behavior': 'plow', 'plow': {'amount': 110, 'interval': 0.6, 'radius': 2, 'throw': 6}, 'capabilities': {'packPower': 1, 'icePower': 1}, 'energy': {'capacity': 420, 'drain': 1, 'recharge': 30}, 'asset': 'agent-plow-truck'},
 {'id': 'sander', 'name': 'Sander truck', 'description': 'Keeps the roads salted.', 'home': 'garage', 'movement': 'ground', 'speed': 9, 'capacity': 1, 'behavior': 'sander', 'sander': {'time': 4, 'reserve': 4}, 'asset': 'agent-sander'},
 {'id': 'loader', 'name': 'Loader and dump truck', 'description': 'Hauls snowbanks to the melter.', 'home': 'melter', 'movement': 'ground', 'speed': 8, 'capacityMass': 6000, 'banks': True,
  'extraction': {'amount': 250, 'interval': 0.8, 'radius': 2.2}, 'capabilities': {'packPower': 1}, 'resources': ['fresh-snow', 'packed-snow'], 'range': 300, 'targeting': 'richest', 'asset': 'agent-loader'},
 {'id': 'ice-crew', 'name': 'Ice-cutting crew', 'description': 'Saws reservoir ice for the icehouse.', 'home': 'icehouse', 'movement': 'ground', 'speed': 4, 'capacityMass': 900, 'harvest': 'ice',
  'extraction': {'amount': 60, 'interval': 0.9, 'radius': 1.4}, 'capabilities': {'icePower': 2}, 'resources': ['lake-ice'], 'overburden': ['fresh-snow'], 'range': 120, 'targeting': 'richest', 'asset': 'agent-ice-crew'},
 {'id': 'grader', 'name': 'Grader crew', 'description': 'Scrapes roads down to the gravel.', 'home': 'garage', 'movement': 'ground', 'speed': 8, 'capacity': 1,
  'behavior': 'plow', 'plow': {'amount': 300, 'interval': 0.6, 'radius': 2.6, 'throw': 6}, 'capabilities': {'packPower': 1, 'icePower': 2}, 'energy': {'capacity': 500, 'drain': 1, 'recharge': 35}, 'asset': 'agent-grader'},
 {'id': 'rotary', 'name': 'Rotary crew', 'description': 'Eats firn, throws it twenty metres.', 'home': 'garage', 'movement': 'ground', 'speed': 8, 'capacity': 1,
  'behavior': 'plow', 'plow': {'amount': 800, 'interval': 0.6, 'radius': 3, 'throw': 20}, 'capabilities': {'packPower': 2, 'icePower': 2}, 'energy': {'capacity': 600, 'drain': 1, 'recharge': 40}, 'asset': 'agent-rotary'},
]
J('automation.json', {'agents': agents})

# ================================================================ story
E = lambda i: {'type': 'journal-entry', 'id': i}
G = lambda r, n=1: {'type': 'grant-resource', 'resource': r, 'amount': n, 'to': 'storage'}
UT = lambda i: {'type': 'unlock-technology', 'id': i}
discoveries = [
 {'id': 'buried-car', 'name': "Ida Vance's car", 'unknownName': 'A long hump in the snow on Main Street', 'type': 'structure', 'identifyAt': 'investigated', 'map': True, 'glyph': 'car',
  'description': 'A 1956 Packard, buried where it was parked in February 1958. Nobody ever came back for it.',
  'placement': {'strategy': 'site', 'site': 'car', 'radius': 3, 'exposureRadius': 4.5, 'mound': {'height': 1.9, 'radius': 6, 'material': 'packed-snow'}},
  'stages': {'detect': {'type': 'proximity', 'range': 40}, 'expose': {'type': 'material-removed', 'fraction': 0.3}, 'investigate': {'type': 'interact', 'verb': 'Open the car door', 'range': 6}},
  'hints': {'detected': 'Something under the big drift on the south side of Main Street, about the size of a car. The snow on it is packed hard.', 'exposed': 'A teal fender, and chrome.'},
  'rewards': {'investigated': [E('the-car'), E('observer-log'), G('observer-log'), UT('forecast-ida-notes'), {'type': 'reveal-location', 'id': 'weather-station'}]}},
 {'id': 'weather-station', 'name': 'The Harrow weather station', 'unknownName': 'A hut on the ridge', 'type': 'structure', 'identifyAt': 'investigated', 'map': True, 'glyph': 'gauge',
  'description': 'The cooperative observer station, 1931 to 1958. Instruments still on their posts.',
  'placement': {'strategy': 'site', 'site': 'station', 'radius': 4, 'exposureRadius': 6, 'mound': {'height': 2.6, 'radius': 9, 'material': 'packed-snow'}},
  'stages': {'detect': {'type': 'proximity', 'range': 55}, 'expose': {'type': 'material-removed', 'fraction': 0.25}, 'investigate': {'type': 'interact', 'verb': 'Force the door', 'range': 9},
             'understand': {'type': 'when', 'when': {'tech': 'science-barograph', 'label': "Read Ida's barograph"}}},
  'hints': {'detected': 'A white hut and a wind mast, drifted in to the eaves.', 'exposed': 'The door. Frozen shut.'},
  'rewards': {'investigated': [E('the-station'), G('barograph-roll'), UT('science-barograph')], 'understood': [E('the-pattern'), {'type': 'reveal-location', 'id': 'rotary-plow'}, {'type': 'reveal-location', 'id': 'stone-ring'}]}},
 {'id': 'rotary-plow', 'name': 'Rotary No. 7', 'unknownName': 'Something big in the rail cut', 'type': 'structure', 'identifyAt': 'investigated', 'map': True, 'glyph': 'train',
  'description': "The Southern Pacific's rotary snowplow No. 7, sent up to open the pass on February 27th, 1958.",
  'placement': {'strategy': 'site', 'site': 'rotary', 'radius': 5, 'exposureRadius': 7, 'mound': {'height': 3.6, 'radius': 10, 'material': 'packed-snow'}},
  'stages': {'detect': {'type': 'proximity', 'range': 45}, 'expose': {'type': 'material-removed', 'fraction': 0.3}, 'investigate': {'type': 'interact', 'verb': 'Climb into the cab', 'range': 9}},
  'hints': {'detected': 'A red drum the height of a house, under the drift in the rail cut.', 'exposed': 'Black steel. A locomotive, nose-first into the snow.'},
  'rewards': {'investigated': [E('the-rotary'), E('crew-log'), G('crew-logbook'), UT('science-ice-cores')]}},
 {'id': 'stone-ring', 'name': 'The ring under the ice', 'unknownName': 'A dark shape under the reservoir ice', 'type': 'anomaly', 'identifyAt': 'investigated', 'map': True, 'glyph': 'five-dots',
  'description': 'Five standing stones in a ring on the floor of the reservoir, flooded when the dam was built in 1929.',
  'placement': {'strategy': 'site', 'site': 'ring', 'radius': 5, 'exposureRadius': 7},
  'stages': {'detect': {'type': 'reveal'}, 'expose': {'type': 'dig', 'hits': 14}, 'investigate': {'type': 'interact', 'verb': 'Look down through the ice', 'range': 10},
             'understand': {'type': 'when', 'when': {'tech': 'science-ice-cores', 'label': 'Read the ice cores'}}},
  'hints': {'detected': 'Something regular under the middle of the reservoir. You will need to cut through the ice: a grader blade will do it.', 'exposed': 'Dark water. Five shapes standing in it.'},
  'rewards': {'investigated': [E('the-ring'), G('ring-sample')], 'understood': [E('cold-stones'), UT('science-cold-physics')]}},
 {'id': 'summit-engine', 'name': 'The engine under the pass', 'unknownName': 'Something warm under the cornice', 'type': 'structure', 'identifyAt': 'investigated', 'map': True, 'glyph': 'five-dots', 'labelHeight': 10,
  'description': 'A ring of dark arches under the firn at the top of Harrow Pass, breathing cold.',
  'placement': {'strategy': 'site', 'site': 'summit', 'radius': 8, 'exposureRadius': 9, 'mound': {'height': 4, 'radius': 15, 'material': 'firn'}},
  'stages': {'detect': {'type': 'proximity', 'range': 'radarRange'}, 'expose': {'type': 'material-removed', 'fraction': 0.28}, 'investigate': {'type': 'interact', 'verb': 'Step inside', 'range': 15},
             'understand': {'type': 'interact', 'verb': 'Measure it', 'range': 15, 'when': {'all': [{'tech': 'science-cold-physics', 'label': 'Needs cold physics'}, {'discovery': 'ida-cache', 'state': 'investigated', 'label': "Find what Ida left"}]}}},
  'hints': {'detected': 'The radar shows a ring of arches under the cornice, thirty metres across. It is warmer than the snow around it, and the snow above it is the deepest in the county.', 'exposed': 'Dark arches. Frost grows on them while you watch.'},
  'rewards': {'exposed': [E('the-arches')], 'investigated': [E('inside'), {'type': 'reveal-location', 'id': 'ida-cache'}], 'understood': [E('what-it-does'), E('five-points'), UT('science-quiet-engine')]}},
 {'id': 'ida-cache', 'name': "Ida's thermos", 'unknownName': 'A green thermos in the snow', 'type': 'artifact', 'glyph': 'gauge',
  'description': 'A thermos and a red tin, wedged against the arches.',
  'placement': {'strategy': 'site', 'site': 'summit', 'offset': [5, 0, 9], 'radius': 1.5, 'exposureRadius': 3.6},
  'stages': {'detect': {'type': 'reveal'}, 'expose': {'type': 'dig', 'hits': 5}, 'investigate': {'type': 'interact', 'verb': 'Open the thermos', 'range': 5}},
  'rewards': {'investigated': [E('ida-last-page'), G('ida-letter')]}},
]
collectibles = {
 'spawn': {'interval': 14, 'near': [10, 60], 'nearChance': 0.8, 'exclusionRadius': 0, 'minPlayerDistance': 8, 'minDepth': 0.08, 'despawnAfter': 300, 'despawnDistance': 110},
 'hit': {'base': 1.4, 'radiusFactor': 0.6},
 'lucky': {'chance': 0.002, 'types': ['lost-mitten', 'lost-keys']},
 'types': [
  {'id': 'lost-mitten', 'name': 'Lost mitten', 'weight': 30, 'value': {'stat': 'contractPay', 'factor': 2, 'min': 1, 'max': 200}, 'need': 1, 'height': 0.2, 'asset': 'lost-mitten', 'rarity': 1, 'description': 'Red wool, knitted by somebody\'s grandmother. The mercantile keeps a box of them.'},
  {'id': 'lost-keys', 'name': 'Car keys', 'weight': 18, 'value': {'stat': 'contractPay', 'factor': 6, 'min': 5, 'max': 600}, 'need': 1, 'height': 0.15, 'asset': 'lost-keys', 'rarity': 1, 'description': 'Somebody will be very glad. There is a reward.'},
  {'id': 'old-dime', 'name': '1958 dime', 'weight': 12, 'value': {'stat': 'contractPay', 'factor': 4, 'min': 2, 'max': 400}, 'need': 2, 'height': 0.12, 'asset': 'old-dime', 'rarity': 2, 'description': 'Under sixty years of snow.'},
  {'id': 'ski-pass', 'name': 'Season ski pass', 'weight': 10, 'value': {'stat': 'contractPay', 'factor': 8, 'min': 6, 'max': 800}, 'need': 1, 'height': 0.12, 'asset': 'ski-pass', 'rarity': 1, 'description': 'The lodge will refund it.'},
  {'id': 'lunchbox', 'name': 'Tin lunchbox', 'weight': 6, 'value': {'stat': 'contractPay', 'factor': 12, 'min': 10, 'max': 1200}, 'need': 2, 'height': 0.25, 'asset': 'lunchbox', 'rarity': 2, 'description': 'A cowboy on the lid. 1957, by the cartoon.'},
  {'id': 'dog-tag', 'name': 'Dog tag', 'weight': 5, 'value': {'stat': 'contractPay', 'factor': 15, 'min': 12, 'max': 1500}, 'need': 3, 'height': 0.12, 'asset': 'dog-tag', 'rarity': 3, 'description': '"VANCE, R. J." Ida\'s husband, Korea.'},
  {'id': 'toy-sled', 'name': 'Toy sled', 'weight': 7, 'value': {'stat': 'contractPay', 'factor': 10, 'min': 8, 'max': 1000}, 'need': 2, 'height': 0.2, 'asset': 'toy-sled', 'rarity': 2, 'description': 'For a doll. Somebody looked for it for a whole winter.'},
 ]}
J('discoveries.json', {'discoveries': discoveries, 'collectibles': collectibles})

entries = [
 {'id': 'the-job', 'title': 'The job', 'category': 'record', 'glyph': 'ledger', 'when': {'counter': 'trips', 'gte': 0},
  'text': 'The advertisement in the Valley Courier said: "HARROW. Snow removal contractor wanted. Council will pay by the ton. Must not mind winter." The bus left you at the end of Main Street, which is about as far as it gets, with a shovel, a bucket and a key to the old garage.\n\nIt has been snowing in Harrow since November. The man at the garage says it has been snowing in Harrow, one way and another, since 1958.'},
 {'id': 'first-pay', 'title': 'By the ton', 'category': 'clue', 'glyph': 'ledger', 'when': {'counter': 'contracts:earned', 'gte': 3},
  'text': 'The council clerk, Mrs. Petrakis, measures Main Street every morning with a yardstick and writes it in a ledger. Every kilo you move off it is money. Every kilo you throw back on it, she says, is not.'},
 {'id': 'the-storms', 'title': 'Worse every year', 'category': 'clue', 'glyph': 'eye', 'when': {'counter': 'snowfall', 'gte': 2000000},
  'text': 'Old Ostrowski at the garage keeps a calendar of storms on the wall going back to 1959, one pencil mark for every foot of snow. The marks get closer together every winter. "It\'s not the weather," he says. "Weather comes and goes. This comes."'},
 {'id': 'the-car', 'title': 'The car on Main Street', 'category': 'landmark', 'glyph': 'car',
  'text': 'A teal 1956 Packard, keys in the ignition, a dog blanket on the back seat. Under the blanket, a logbook with "U.S. Weather Bureau, Cooperative Observer, Harrow" stamped on the cover. The last entry is February 26th, 1958. The owner, Ida Vance, walked out of town that night and was never found.'},
 {'id': 'observer-log', 'title': "Ida's log", 'category': 'record', 'glyph': 'gauge',
  'text': '"Feb 24. 31 inches since midnight. Barometer behaving very oddly: it rises before every storm instead of falling. Storms come from the pass, never from the west as they should.\n\nFeb 25. Took the readings up at the station. The ridge was clear and the pass was snowing out of a clear sky. Snow forming at the cornice and blowing down on the town. Telephoned the district office. They laughed.\n\nFeb 26. Going up to the pass with the barograph. Somebody has to."'},
 {'id': 'the-station', 'title': 'The weather station', 'category': 'landmark', 'glyph': 'gauge',
  'text': 'The hut is exactly as Ida left it: a stove, a cot, a desk, a kerosene lamp with oil still in it. On the desk, a barograph drum with the last week of February 1958 still clamped on it, the pen fallen off the end. The trace does not look like weather. It looks like a heartbeat.'},
 {'id': 'the-pattern', 'title': 'The heartbeat', 'category': 'research', 'glyph': 'gauge',
  'text': 'Laid out on the garage floor, Ida\'s barograph traces show the pressure over Harrow pulsing every nineteen hours, each pulse a little stronger than the last, and every storm starting on the upswing. Ostrowski\'s calendar fits the same curve, stretched out over sixty years. In the margin of the last roll, in pencil: "Rotary No. 7 felt it too. Ask the crew. And something under the reservoir is cold."'},
 {'id': 'the-rotary', 'title': 'Rotary No. 7', 'category': 'landmark', 'glyph': 'train',
  'text': 'The rotary is nose-first into the cut, its drum packed solid with snow that has turned to ice, the cab door open. The crew walked down to Harrow on February 28th, 1958 and never went back for her. The railroad abandoned the line over the pass that spring.'},
 {'id': 'crew-log', 'title': "The crew's log", 'category': 'record', 'glyph': 'ledger',
  'text': '"Feb 27. Cut to milepost 212. Snow in the cut is not drifted, it is growing: we clear a hundred feet and the walls close up behind us. Fireman Delgado says the drum is cold to the touch with the engine running hot. Met a woman walking up the line with a box under her arm. Said she was the weather observer. Told her to go home. She thanked us and kept walking."'},
 {'id': 'the-ring', 'title': 'Five stones', 'category': 'landmark', 'glyph': 'five-dots',
  'text': 'Through the hole in the ice, in water clear as glass, five dark standing stones in a ring on the floor of the reservoir. They were here before the dam: there is a photograph in the town hall of the valley in 1928 with the stones in a hayfield, and a family picnicking beside them. The water around them is colder than the ice above it.'},
 {'id': 'cold-stones', 'title': 'Cold stones', 'category': 'research', 'glyph': 'five-dots',
  'text': 'The ice cores tell it plainly. Harrow had ordinary winters until 1929, when the reservoir flooded the stones. Every winter since has been a little worse, and the ice laid down nearest the ring carries a trace of a metal nobody can identify. Whatever the stones are, they are not making the cold. They are passing it on, up the valley, to the pass.'},
 {'id': 'the-arches', 'title': 'The arches', 'category': 'landmark', 'glyph': 'five-dots',
  'text': 'Under the firn at the top of the pass: five dark arches leaning together over a ring, as tall as the church steeple. Frost grows on them as you watch, and the air between them is perfectly still while the wind howls everywhere else. The snow on Harrow Pass is not falling on it. It is coming out of it.'},
 {'id': 'inside', 'title': 'Inside', 'category': 'clue', 'glyph': 'five-dots',
  'text': 'Inside the ring the cold is so complete that your breath falls to the ground as glitter. In the middle, a low dark drum turns, very slowly, with no sound at all. Against one of the arches, half-buried: a green thermos and a red tin.'},
 {'id': 'ida-last-page', 'title': "Ida's last page", 'category': 'record', 'glyph': 'gauge',
  'text': '"Feb 27, 1958, at the top of the pass. It is a machine. It is not ours. It has been asleep here a very long time and the dam woke it up: the stones in the valley are part of it, and when the water came, it began to do what it was made for, which as far as I can tell is to make winter.\n\nI have turned the drum back as far as I can with my hands. It will not stop, but it will run slower. Somebody with better tools should finish the job. I am very cold now and I think I will stay with it a while. Tell Ray\'s mother the car is hers. I.V."'},
 {'id': 'what-it-does', 'title': 'What it does', 'category': 'record', 'glyph': 'five-dots',
  'text': 'With the cryostat and a lot of cable, the drum gives up its secret: it is a heat pump the size of a mountain, pulling warmth out of the valley and pushing it somewhere you cannot measure. It has been running faster every year since Ida slowed it, and the storms have kept pace. It can be turned down. It cannot be turned off, and you would not know how to ask it what it is for.'},
 {'id': 'five-points', 'title': 'Five points', 'category': 'clue', 'glyph': 'five-dots',
  'text': 'Five arches, five stones, five spokes on the drum. Ostrowski remembers his father talking about a prospector from the Sierra who came through in the thirties asking about "five-point rings", and an old desert hand who said the same about a city of glass. Somebody built these all over the West, a very long time ago. Nobody knows who, or what they were for.'},
]
connections = [
 {'a': 'observer-log', 'b': 'the-pattern', 'text': 'Ida wrote that the storms came from the pass. Her barograph shows them coming on a nineteen-hour beat.'},
 {'a': 'the-pattern', 'b': 'crew-log', 'text': 'The crew of Rotary No. 7 met the weather observer on the line, walking up to the pass.'},
 {'a': 'crew-log', 'b': 'ida-last-page', 'text': 'The woman with the box under her arm was Ida, carrying her barograph to the top.'},
 {'a': 'the-ring', 'b': 'cold-stones', 'text': 'The water round the stones is colder than the ice above it, and the long winter began the year the dam was built.'},
 {'a': 'cold-stones', 'b': 'what-it-does', 'text': 'The stones pass the cold up the valley to the machine at the pass, and the machine makes winter.'},
]
mysteries = [
 {'id': 'ida', 'title': 'Where did Ida Vance go?', 'question': 'The weather observer walked out of Harrow on February 26th, 1958. Where to, and why?',
  'clues': ['the-car', 'observer-log', 'the-station', 'crew-log', 'ida-last-page'], 'resolvedWhen': {'entry': 'ida-last-page'}, 'resolution': 'ida-last-page'},
 {'id': 'the-long-winter', 'title': 'The long winter', 'question': 'Why does it never stop snowing in Harrow?',
  'clues': ['the-storms', 'the-pattern', 'the-ring', 'cold-stones', 'the-arches', 'what-it-does'], 'resolvedWhen': {'discovery': 'summit-engine', 'state': 'understood'}, 'resolution': 'what-it-does'},
 {'id': 'five-points', 'title': 'The five points', 'question': 'Who built the five-point rings, and what are they for?', 'clues': ['the-ring', 'five-points'], 'resolvedWhen': {'flag': 'five-points-answered', 'label': 'Not in this valley'}},
]
sets = [
 {'id': 'ida-papers', 'name': "Ida's papers", 'description': 'Everything Ida Vance left behind.', 'items': [{'discovery': d} for d in ['buried-car', 'weather-station', 'rotary-plow', 'stone-ring', 'summit-engine', 'ida-cache']]},
 {'id': 'lost-and-found', 'name': 'Lost and found', 'description': 'Everything sixty winters of snow swallowed in Harrow.', 'items': [{'collectible': c['id']} for c in collectibles['types']]},
]
J('narrative.json', {'entries': entries, 'connections': connections, 'mysteries': mysteries, 'sets': sets})

EARN_TARGET = 400000
objectives = [
 {'id': 'goal-first-clear', 'title': 'First shovelful', 'kind': 'goal', 'description': 'Shovel snow off Main Street.', 'when': {'counter': 'snow:cleared', 'gte': 20, 'label': 'Clear 20 kg'}},
 {'id': 'goal-first-pay', 'title': 'Paid by the kilo', 'kind': 'goal', 'description': 'Earn your first $5 from the council.', 'when': {'counter': 'contracts:earned', 'gte': 5}},
 {'id': 'goal-first-tool', 'title': 'A bigger blade', 'kind': 'goal', 'description': 'Buy the wide pusher at the garage.', 'when': {'tech': 'extraction-wide-pusher'}},
 {'id': 'goal-main-open', 'title': 'Main Street is open', 'kind': 'goal', 'description': 'Get Main Street 85% clear.', 'when': {'counter': 'open:main-street', 'gte': 1, 'label': 'Main Street open'}},
 {'id': 'goal-second-road', 'title': 'A second road', 'kind': 'goal', 'description': 'Sign the School Lane contract at the town hall.', 'when': {'tech': 'contracts-school-lane'}},
 {'id': 'goal-kids', 'title': 'Help', 'kind': 'goal', 'description': 'Hire the Miller kids.', 'when': {'agents': 'kid', 'gte': 1}},
 {'id': 'goal-salt', 'title': 'Salt the road', 'kind': 'goal', 'description': 'Salt a road before a storm (T).', 'when': {'counter': 'salt:spread', 'gte': 1}},
 {'id': 'goal-steel', 'title': 'Packed snow and ice', 'kind': 'goal', 'description': 'Buy the steel scoop and chipper.', 'when': {'tech': 'extraction-steel-scoop'}},
 {'id': 'goal-car', 'title': 'The car on Main Street', 'kind': 'goal', 'description': 'Dig out whatever is under the big drift on Main Street.', 'when': {'discovery': 'buried-car', 'state': 'investigated'}},
 {'id': 'goal-blower', 'title': 'Two-stage', 'kind': 'goal', 'description': 'Buy a snowblower.', 'when': {'tech': 'extraction-snowblower'}},
 {'id': 'goal-depot', 'title': 'Freight is moving', 'kind': 'goal', 'description': 'Open Depot Road.', 'when': {'counter': 'open:depot-road', 'gte': 1, 'label': 'Depot Road open'}},
 {'id': 'goal-plow-crew', 'title': 'A plow crew', 'kind': 'goal', 'description': 'Put a plow truck on the roads.', 'when': {'agents': 'plow-crew', 'gte': 1}},
 {'id': 'goal-station', 'title': 'Up the ridge', 'kind': 'goal', 'description': "Reach Ida's weather station.", 'when': {'discovery': 'weather-station', 'state': 'investigated'}},
 {'id': 'goal-rotary', 'title': 'Rotary No. 7', 'kind': 'goal', 'description': 'Find what is buried in the rail cut.', 'when': {'discovery': 'rotary-plow', 'state': 'investigated'}},
 {'id': 'goal-ring', 'title': 'Under the ice', 'kind': 'goal', 'description': 'Cut down to what lies under the reservoir.', 'when': {'discovery': 'stone-ring', 'state': 'investigated'}},
 {'id': 'goal-pass-signed', 'title': 'The pass', 'kind': 'goal', 'description': 'Take on Harrow Pass.', 'when': {'tech': 'contracts-pass-road'}},
 {'id': 'goal-summit', 'title': 'The top of the pass', 'kind': 'goal', 'description': 'Find what is under the cornice.', 'when': {'discovery': 'summit-engine', 'state': 'investigated'}},
 {'id': 'economic-victory', 'title': 'Ostrowski & Co.', 'kind': 'victory', 'description': f'Earn ${EARN_TARGET:,} from road contracts.',
  'winTitle': 'Harrow\'s contractor', 'winText': 'The council renews every contract for ten years. Mrs. Petrakis retires her yardstick. Harrow has never been this open in living memory.',
  'when': {'counter': 'contracts:earned', 'gte': EARN_TARGET}, 'hud': {'counter': 'contracts:earned', 'target': EARN_TARGET, 'label': 'Earned from contracts ($)', 'ticks': ['0', f'{EARN_TARGET // 4000}k', f'{EARN_TARGET // 2000}k', f'{3 * EARN_TARGET // 4000}k', f'{EARN_TARGET // 1000}k']}},
 {'id': 'civic-victory', 'title': 'Harrow stays open', 'kind': 'victory', 'description': 'Keep every town road open at once, through a storm, for a full minute.',
  'winTitle': 'The town stays open', 'winText': 'Through the worst storm of the winter, the school bus ran, the ambulance got through and the freight came in. Nobody in Harrow remembers the last time that happened.',
  'when': {'counter': 'town:open-in-storm', 'gte': 60, 'label': 'A minute of storm with every town road open'}},
 {'id': 'pass-victory', 'title': 'The pass is open', 'kind': 'victory', 'description': 'Keep Harrow Pass open for a minute: first time since 1958.',
  'winTitle': 'The pass is open', 'winText': 'For the first time since 1958 a car drives over Harrow Pass. The Courier runs a photograph on the front page.',
  'when': {'counter': 'open:pass-road', 'gte': 60, 'label': 'Harrow Pass open for a minute'}},
 {'id': 'narrative-victory', 'title': 'The long winter', 'kind': 'victory', 'description': 'Find out what happened to Ida Vance, and why it never stops snowing.',
  'winTitle': 'The long winter', 'winText': 'Ida Vance found it first, and slowed it down with her bare hands. Now you know what it is. What you do about it is up to you.',
  'when': {'all': [{'mystery': 'ida'}, {'mystery': 'the-long-winter'}]}},
 {'id': 'optional-quiet', 'title': 'Spring', 'kind': 'optional', 'description': 'Finish what Ida started.', 'when': {'flag': 'engine-quieted', 'label': 'Quiet the engine'}},
 {'id': 'optional-lost-found', 'title': 'Lost and found', 'kind': 'optional', 'description': 'Find one of everything the snow swallowed.', 'when': {'set': 'lost-and-found'}},
 {'id': 'optional-papers', 'title': "Ida's papers", 'kind': 'optional', 'description': 'Find everything Ida Vance left behind.', 'when': {'set': 'ida-papers'}},
 {'id': 'optional-all-open', 'title': 'Every road', 'kind': 'optional', 'description': 'Open every road under contract, the ridge and the pass included.', 'when': {'all': [{'counter': f'open:{c[0]}', 'gte': 1, 'label': c[2]} for c in CONTRACTS]}},
 {'id': 'optional-fleet', 'title': 'The fleet', 'kind': 'optional', 'description': 'Run the autonomous fleet with twenty machines.', 'when': {'all': [{'flag': 'autonomous-fleet', 'label': 'Autonomous fleet'}, {'agents': '*', 'gte': 20}]}},
 {'id': 'optional-thousand', 'title': 'A thousand tonnes', 'kind': 'optional', 'description': 'Clear a thousand tonnes of snow off roads under contract.', 'when': {'counter': 'snow:cleared', 'gte': 1000000}},
 {'id': 'optional-ice', 'title': 'The ice trade', 'kind': 'optional', 'description': 'Sell 20 tonnes of ice blocks.', 'when': {'counter': 'sold:ice-blocks', 'gte': 20000}},
]
J('objectives.json', objectives)

# ================================================================ game.json
emitters = [
 {'kind': 'smoke', 'position': [-11, 13, 95], 'interval': 0.4, 'spread': 0.3, 'size': 0.6, 'alpha': 0.25},
 {'kind': 'smoke', 'position': [60.5, 7.5, 165], 'interval': 0.15, 'spread': 0.6, 'size': 1.4, 'alpha': 0.35, 'color': [0.92, 0.94, 0.98]},
 {'kind': 'mist', 'site': 'summit', 'offset': [0, 4, 0], 'spread': 14, 'height': 6, 'rate': 0.7, 'size': 1.4, 'alpha': 0.3, 'color': [0.85, 0.95, 1], 'when': {'discovery': 'summit-engine', 'state': 'exposed'}},
]
game = {
 'id': 'snowbound', 'version': '1.0.0', 'title': 'Snowbound: The Long Winter',
 'tagline': 'A shovel, a bucket and a contract to keep Main Street open. It has been snowing in Harrow since 1958.',
 'description': 'A first-person snow-clearing game in a mountain town that is losing its long fight with winter.',
 'modules': ['heightfield', 'ground', 'contracts'],
 'seed': 1958,
 'extensions': ['./extensions/town.js', './extensions/winter.js', './extensions/ui.js', './extensions/assets.js'],
 'definitions': {k: f'./{k}.json' for k in ['resources', 'technology', 'recipes', 'discoveries', 'narrative', 'objectives', 'automation']},
 'economy': {'currency': 'dollars', 'symbol': '$', 'startingBalance': 0},
 'simulator': {'gateways': True, 'automationFloor': 0.2},
 'systems': {
  'weather': {'tick': 1, 'material': 'fresh-snow', 'calmPhases': 2, 'averageRate': 0.36, 'growth': {'perHour': 1.0, 'max': 2.4}, 'quietFlag': 'engine-quieted', 'quietFactor': 0.45, 'ice': {'max': 0.03},
              'phases': {'clear': {'label': 'Clear', 'rate': 0, 'dur': [70, 130]}, 'flurries': {'label': 'Flurries', 'rate': 0.15, 'dur': [80, 140]}, 'snow': {'label': 'Snow', 'rate': 0.4, 'dur': [90, 160]},
                         'heavy': {'label': 'Heavy snow', 'rate': 0.75, 'dur': [80, 140]}, 'storm': {'label': 'Storm', 'rate': 1.3, 'dur': [70, 120], 'wind': 1}, 'thaw': {'label': 'Thaw', 'rate': 0, 'dur': [40, 70], 'thaw': True}},
              'pattern': ['clear', 'flurries', 'snow', 'clear', 'flurries', 'snow', 'heavy', 'clear', 'flurries', 'snow', 'thaw', 'clear', 'snow', 'heavy', 'storm', 'clear', 'flurries', 'heavy', 'thaw']},
  'contracts': {'clearDepth': 0.06, 'openFraction': 0.85, 'salt': {'cost': 0.06, 'factor': 0.35}, 'pack': {'threshold': 0.12, 'rate': 0.0006}, 'stormPhases': ['heavy', 'storm'], 'contracts': contracts_cfg},
 },
 'world': {
  'adapter': 'heightfield', 'generator': 'harrow-valley', 'size': 129, 'cell': 3.5, 'edgeMargin': 4,
  'materials': ['fresh-snow', 'packed-snow', 'road-ice', 'lake-ice', 'firn'], 'layers': 5, 'amountPerMeter': 400, 'compactLayers': True,
  'params': {'town': town}, 'colliders': colliders,
 },
 'player': {
  'controller': 'ground', 'spawn': [SITES['spawn'][0], 0, SITES['spawn'][1]], 'yaw': 1.5, 'pitch': -0.5,
  'stats': {'capacity': 20, 'extractionAmount': 5, 'extractionInterval': 0.45, 'extractionRadius': 0.7, 'reach': 4, 'movementSpeed': 5, 'scanRange': 30, 'eyeHeight': 1.65,
            'packPower': 0, 'icePower': 0, 'throwDistance': 2.2, 'forecast': 0, 'radarRange': 0, 'saltDuration': 150, 'saltCost': 1, 'contractPay': 1, 'melterLines': 0, 'collectibleSlots': 6},
  'inventory': {'rules': [{'type': 'mass', 'stat': 'capacity'}]},
  'startingTech': ['extraction-snow-shovel', 'transport-bucket', 'forecast-sky'],
 },
 'stats': {
  'capacity': {'label': 'Carry', 'unit': 'kg'}, 'extractionAmount': {'label': 'Per scoop', 'unit': 'kg'}, 'extractionInterval': {'label': 'Scoop time', 'unit': 's'}, 'extractionRadius': {'label': 'Blade width', 'unit': 'm'},
  'movementSpeed': {'label': 'Speed', 'unit': 'm/s'}, 'reach': {'label': 'Reach', 'unit': 'm'}, 'throwDistance': {'label': 'Throws snow', 'unit': 'm'},
  'packPower': {'label': 'Cuts packed snow'}, 'icePower': {'label': 'Cuts ice'}, 'forecast': {'label': 'Forecast'}, 'radarRange': {'label': 'Radar range', 'unit': 'm'},
  'saltDuration': {'label': 'Salt lasts', 'unit': 's'}, 'saltCost': {'label': 'Salt price'}, 'contractPay': {'label': 'Contract rates'}, 'melterLines': {'label': 'Extra melters'},
  'agentSpeed': {'label': 'Machine speed'}, 'agentCapacity': {'label': 'Machine load'}, 'agentYield': {'label': 'Machine bite'}, 'agentRate': {'label': 'Machine pace'}, 'sellPrice': {'label': 'Price paid'},
 },
 'presentation': {
  'environment': 'snow', 'sun': [0.35, 0.42, 0.84], 'sunColor': [1, 0.95, 0.88], 'ambientSky': [0.66, 0.74, 0.88], 'ambientGround': [0.82, 0.84, 0.9],
  'fog': [0.82, 0.86, 0.92], 'fogDensity': 0.0034, 'far': 2200, 'fov': 72,
  'sky': {'type': 'gradient', 'zenith': [0.48, 0.6, 0.78], 'clouds': True},
  'titleCamera': {'center': [-10, 6, 120], 'radius': 80, 'height': 34, 'speed': 0.03, 'look': [0, 0, 100], 'pitch': -0.3},
  'terrain': {'grassCenter': [9999, 9999], 'grassRadius': 0, 'sand': [0.95, 0.97, 1], 'rock': [0.5, 0.5, 0.53], 'rock2': [0.42, 0.43, 0.46], 'grass': [0.95, 0.97, 1], 'outerRing': True, 'outerMaterial': 'fresh-snow', 'ripple': 0.018, 'cracks': 0.05, 'coverDepth': 0.1,
              'materials': {'fresh-snow': [0.95, 0.97, 1], 'packed-snow': [0.84, 0.87, 0.93], 'road-ice': [0.62, 0.74, 0.84], 'lake-ice': [0.56, 0.74, 0.86], 'firn': [0.8, 0.84, 0.9]}},
  'map': {'background': '#eef3f8'},
  'glints': {'collectible': [1, 0.6, 0.5], 'rare': [1, 0.85, 0.4], 'artifact': [0.6, 0.9, 1]},
  'particles': {'sand': [0.97, 0.98, 1], 'treasure': [1, 0.85, 0.4]},
  'markers': {'structure': '#203048', 'artifact': '#2a6a8a'},
  'decorDistance': 360, 'emitters': emitters,
 },
 'buildings': buildings,
 'ui': {
  'theme': {'accent': '#b8322a', 'accentDark': '#7c1f19', 'panel': 'rgba(18,28,44,.78)', 'ink': '#f4f7fb', 'card': '#f3f6fa', 'cardInk': '#1c2a3c', 'gold': '#ffcf5a',
            'glass': '#bfe0f4', 'soft': '#dfe8f1', 'line': '#b9c8d8', 'good': '#2f8a5a', 'font': 'Source Sans 3', 'display': 'Oswald',
            'fontsUrl': 'https://fonts.googleapis.com/css2?family=Oswald:wght@500;700&family=Source+Sans+3:wght@500;700;800;900&display=swap',
            'titleGradient': 'linear-gradient(180deg,rgba(220,235,250,0) 30%,rgba(16,26,42,.7))', 'titleShadow': '0 3px 0 #7c1f19,0 10px 30px rgba(10,20,40,.5)', 'titleColor': '#ffffff', 'titleAccent': '#ffcf5a'},
  'title': {'heading': ['Snowbound', 'The Long Winter'], 'button': 'Grab a shovel', 'continue': 'Back to work'},
  'pauseText': 'The snow keeps falling while you are away.',
  'terms': {'extract': 'shovel', 'full': '{carry} full! Take it to the ski hill or the melter, tip it out (G), or press F to throw snow instead', 'aim': 'Aim at the snow in front of you', 'empty': 'Nothing left to shovel here',
            'blocked': 'Too hard for your blade', 'storage': 'In the yard', 'journal': 'Notebook', 'shop': 'Garage', 'returnHome': 'Garage', 'perAction': 'per scoop',
            'cargo': 'Load', 'touchPrimary': 'SHOVEL', 'upgradesTab': 'Garage', 'researchTab': 'Town hall', 'processingTab': 'Yard', 'marketTab': 'Mercantile',
            'walletLabel': 'Cash', 'menu': 'Menu', 'revealed': 'Something is under the snow', 'revealedSub': 'Dig it out.', 'glint': 'Something in the snow. Shovel right on top of it!',
            'outOfRange': 'Too far from the garage', 'floaterUnit': ' kg', 'storageEmpty': 'Nothing in the yard yet.'},
  'hud': {'carrySlot': 'carry', 'toolSlot': 'tool', 'rideSlot': 'carry', 'goal': 'economic-victory', 'home': 'garage', 'homeLabel': 'Garage', 'homeArrowDistance': 40, 'siteLabelRange': 80,
          'storage': [{'resource': 'meltwater', 'label': 'Meltwater'}, {'resource': 'groomed-snow', 'label': 'Ski snow'}, {'resource': 'ice-blocks', 'label': 'Ice blocks'}],
          'labels': [{'facility': 'garage', 'text': 'Garage', 'height': 7.5}, {'facility': 'town-hall', 'text': 'Town hall', 'height': 14}, {'facility': 'mercantile', 'text': 'Mercantile', 'height': 8},
                     {'facility': 'melter', 'text': 'Snow melter', 'height': 6}, {'facility': 'ski-hill', 'text': 'Ski hill', 'height': 11}, {'facility': 'icehouse', 'text': 'Icehouse', 'height': 7}]},
  'tabs': ['upgrades', 'research', 'contracts', 'weather', 'processing', 'market', 'journal', 'goals', 'settings'],
  'itemStats': {'tool': ['extractionAmount', 'throwDistance', 'packPower', 'icePower'], 'carry': ['capacity', 'movementSpeed'], 'forecast': ['forecast', 'radarRange']},
  'glyphs': {
   'five-dots': 'M12 4a1.6 1.6 0 1 0 0.01 0M19.6 9.5a1.6 1.6 0 1 0 0.01 0M16.7 18.5a1.6 1.6 0 1 0 0.01 0M7.3 18.5a1.6 1.6 0 1 0 0.01 0M4.4 9.5a1.6 1.6 0 1 0 0.01 0',
   'car': 'M3 15h18v-3l-3-4H7l-3 4zM7 15a2 2 0 1 0 0.01 0M17 15a2 2 0 1 0 0.01 0', 'gauge': 'M12 4a8 8 0 1 0 0.01 0M12 12l4-4M12 6v1M6 12h1M17 12h1',
   'train': 'M5 18V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v11M5 13h14M8 18l-2 3M16 18l2 3M9 8h6', 'ledger': 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM8 8h8M8 11h8M8 14h5',
   'eye': 'M3 12c3-5 15-5 18 0c-3 5-15 5-18 0zM12 9.5a2.5 2.5 0 1 0 0.01 0'},
  'tutorial': [
   {'when': {'not': {'counter': 'snow:cleared', 'gte': 10}}, 'text': 'Look at the snow on Main Street and hold the mouse button to shovel it. Your shovel throws it off the road.', 'textTouch': 'Look at the snow on Main Street and hold SHOVEL. Your shovel throws it off the road.'},
   {'when': {'not': {'counter': 'contracts:earned', 'gte': 4}}, 'text': 'The council pays for every kilo you move off Main Street. Keep going: the Main Street bar on the left shows how clear it is.'},
   {'when': {'not': {'tech': 'extraction-wide-pusher'}}, 'text': 'Walk to the Garage (east along Main Street) and press E to buy the wide pusher', 'textTouch': 'Walk to the Garage (east along Main Street) and tap USE to buy the wide pusher'},
   {'when': {'not': {'counter': 'open:main-street', 'gte': 1}}, 'text': 'Open Main Street: get it 85% clear and the council pays a bonus every minute it stays open. The map shows roads red, yellow or green.'},
   {'when': {'not': {'tech': 'contracts-school-lane'}}, 'text': 'Sign another road at the Town hall (E): more roads, more pay'},
   {'when': {'all': [{'counter': 'ice:formed', 'gte': 1}, {'not': {'tech': 'extraction-steel-scoop'}}]}, 'text': 'Ice! A plastic shovel will not touch it. Buy the steel scoop and chipper at the garage.'},
   {'when': {'all': [{'flag': 'ability:salt'}, {'not': {'counter': 'salt:spread', 'gte': 1}}]}, 'text': 'Press T on a road to salt it before the next storm: less snow sticks and none of it packs or freezes', 'textTouch': 'Tap SALT on a road before the next storm'},
   {'when': {'not': {'tech': 'forecast-barometer'}}, 'text': 'A barometer at the garage tells you when the next storm is coming'},
  ],
 },
 'audio': {
  'sounds': {
   'shovel': [{'burst': 1800, 'q': 0.9, 'dur': 0.14, 'gain': 0.2, 'jitter': 400}, {'burst': 4200, 'q': 1.5, 'dur': 0.08, 'gain': 0.05, 'delay': 0.05}],
   'chip': [{'tone': 2400, 'dur': 0.06, 'wave': 'triangle', 'gain': 0.07, 'to': 1900}, {'burst': 2800, 'q': 1.4, 'dur': 0.12, 'gain': 0.18, 'delay': 0.02}],
   'blower': [{'burst': 900, 'q': 0.7, 'dur': 0.28, 'gain': 0.2, 'to': 2200}, {'burst': 3500, 'q': 1, 'dur': 0.2, 'gain': 0.06, 'delay': 0.05}],
   'plow': [{'burst': 380, 'q': 0.8, 'dur': 0.4, 'gain': 0.26, 'filter': 'lowpass', 'to': 900}, {'burst': 1800, 'q': 0.8, 'dur': 0.3, 'gain': 0.08, 'delay': 0.08}],
   'rotary': [{'burst': 600, 'q': 0.6, 'dur': 0.45, 'gain': 0.28, 'to': 2600}, {'tone': 70, 'dur': 0.4, 'wave': 'sawtooth', 'gain': 0.04}],
   'step': [{'burst': 1400, 'jitter': 400, 'q': 1.2, 'dur': 0.09, 'gain': 0.06, 'filter': 'bandpass'}, {'burst': 3600, 'q': 2, 'dur': 0.04, 'gain': 0.025, 'delay': 0.03}],
   'deposit': [{'burst': 900, 'q': 0.5, 'dur': 0.7, 'gain': 0.2, 'filter': 'bandpass', 'to': 2400}],
   'salt': [{'burst': 5200, 'q': 0.8, 'dur': 0.7, 'gain': 0.08, 'filter': 'highpass'}, {'burst': 2600, 'q': 1.2, 'dur': 0.5, 'gain': 0.05, 'delay': 0.1}],
   'sell': [{'burst': 5200, 'q': 3, 'dur': 0.08, 'gain': 0.08, 'filter': 'highpass'}, {'tone': 1760, 'dur': 0.12, 'wave': 'triangle', 'gain': 0.08, 'delay': 0.06}, {'tone': 2637, 'dur': 0.45, 'wave': 'triangle', 'gain': 0.1, 'delay': 0.14}],
   'buy': [{'tone': 392, 'dur': 0.18, 'wave': 'triangle', 'gain': 0.13}, {'tone': 494, 'dur': 0.18, 'wave': 'triangle', 'gain': 0.13, 'delay': 0.08}, {'tone': 587, 'dur': 0.3, 'wave': 'triangle', 'gain': 0.13, 'delay': 0.16}],
   'find': [{'tone': 784, 'dur': 0.2, 'wave': 'triangle', 'gain': 0.12}, {'tone': 1175, 'dur': 0.3, 'wave': 'triangle', 'gain': 0.12, 'delay': 0.08}],
   'find-rare': [{'tone': 587, 'dur': 0.25, 'wave': 'triangle', 'gain': 0.13}, {'tone': 784, 'dur': 0.25, 'wave': 'triangle', 'gain': 0.13, 'delay': 0.09}, {'tone': 1175, 'dur': 0.5, 'wave': 'triangle', 'gain': 0.13, 'delay': 0.18}],
   'full': [{'tone': 196, 'dur': 0.18, 'wave': 'square', 'gain': 0.05, 'to': 140}],
   'dump': [{'burst': 700, 'q': 0.6, 'dur': 0.5, 'gain': 0.2, 'filter': 'lowpass', 'to': 250}],
   'machine': [{'burst': 160, 'q': 0.7, 'dur': 0.3, 'gain': 0.1, 'filter': 'lowpass'}],
   'discovery': [{'tone': 262, 'dur': 0.5, 'wave': 'triangle', 'gain': 0.11}, {'tone': 311, 'dur': 0.5, 'wave': 'triangle', 'gain': 0.11, 'delay': 0.14}, {'tone': 392, 'dur': 0.5, 'wave': 'triangle', 'gain': 0.11, 'delay': 0.28}, {'tone': 466, 'dur': 0.9, 'wave': 'triangle', 'gain': 0.1, 'delay': 0.42}],
   'journal': [{'burst': 4000, 'q': 0.6, 'dur': 0.25, 'gain': 0.05, 'to': 2000}, {'tone': 880, 'dur': 0.3, 'wave': 'sine', 'gain': 0.05, 'delay': 0.15}],
   'beep': [{'tone': 1900, 'dur': 0.05, 'wave': 'sine', 'gain': 0.05}],
  },
  'loops': {
   'wind': {'noise': 'lowpass', 'f': 480, 'q': 0.5}, 'gale': {'noise': 'bandpass', 'f': 900, 'q': 0.8},
   'motor': {'osc': 'sawtooth', 'f': 70, 'lowpass': 480}, 'engine': {'osc': 'sawtooth', 'f': 55, 'lowpass': 320}, 'diesel': {'osc': 'sawtooth', 'f': 44, 'lowpass': 260},
   'drill': {'osc': 'square', 'f': 92, 'lowpass': 700}, 'hum': {'osc': 'sine', 'f': 120, 'lowpass': 1600},
  },
  'ambient': 'wind',
 },
 'controls': [['W A S D', 'walk'], ['Mouse', 'look'], ['Hold click', 'shovel'], ['F', 'throw / load'], ['T', 'salt the road'], ['G', 'tip out your load'], ['E', 'garage / town hall'], ['J', 'notebook'], ['Shift', 'run'], ['M', 'mute']],
}
J('game.json', game)
print(len(res), 'resources,', len(recipes), 'recipes,', len(nodes), 'technologies,', len(agents), 'machines,', len(discoveries), 'discoveries,', len(entries), 'entries,', len(objectives), 'objectives,', len(buildings), 'buildings')
