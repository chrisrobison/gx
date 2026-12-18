#!/usr/bin/env python3
"""Generates the Gold Fever definition files that are tedious to keep consistent by hand:
resources.json, recipes.json, technology.json and automation.json.

Every recipe balances its gold: gold recovered + gold left in tailings + declared losses equals
the gold that went in (checked here and again by the GX validator). Story, discoveries, objectives
and game.json are hand-written next to the generated files.

    python3 tools/dev/gen-gold-fever.py
"""
import json, os

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'games', 'gold-fever')
def J(name, obj):
    with open(os.path.join(OUT, name), 'w') as f: json.dump(obj, f, indent=1); f.write('\n')

# ---------------------------------------------------------------- resources
GOLD = {'river-sand': 0.02, 'gravel-low': 0.05, 'gravel-medium': 0.25, 'gravel-high': 1.2, 'black-sand': 3.0, 'clay': 0.04,
        'quartz-ore': 2.0, 'high-grade-ore': 25.0, 'tailings': 2.0, 'rich-tailings': 10.0,
        'gold-dust': 1, 'gold-nuggets': 1, 'refined-gold': 1, 'gold-concentrate': 100}
COL = {'topsoil': [0.36, 0.5, 0.22], 'river-sand': [0.84, 0.76, 0.56], 'river-gravel': [0.55, 0.54, 0.5], 'black-sand': [0.22, 0.21, 0.23],
       'clay': [0.66, 0.44, 0.32], 'rock': [0.48, 0.47, 0.46], 'quartz-ore': [0.88, 0.87, 0.82], 'high-grade-ore': [0.9, 0.8, 0.55]}
PLACER = ['river-sand', 'gravel-low', 'gravel-medium', 'gravel-high', 'black-sand']
res = [
 {'id': 'topsoil', 'name': 'Topsoil', 'unit': 'kg', 'category': 'overburden', 'value': 0, 'sellable': False, 'color': COL['topsoil'], 'description': 'Meadow turf and dark earth. Nothing in it but roots: dump it (G) or take it to the spoil heap.'},
 {'id': 'river-sand', 'name': 'River sand', 'unit': 'kg', 'category': 'raw', 'value': 0, 'sellable': False, 'color': COL['river-sand'], 'description': 'Fine sand from the banks. A few specks of flour gold, about 0.02 g per kg.'},
 {'id': 'river-gravel', 'name': 'River gravel', 'unit': 'kg', 'category': 'appearance', 'value': 0, 'sellable': False, 'color': COL['river-gravel'], 'description': 'Rounded stones and grit. Only a test pan or an assay can tell you what it holds.'},
 {'id': 'gravel-low', 'name': 'Low-grade gravel', 'looksLike': 'river-gravel', 'unit': 'kg', 'category': 'raw', 'value': 0, 'sellable': False, 'color': COL['river-gravel'], 'description': 'Gravel with a little fine gold, about 0.05 g per kg. Barely worth the washing.'},
 {'id': 'gravel-medium', 'name': 'Medium-grade gravel', 'looksLike': 'river-gravel', 'unit': 'kg', 'category': 'raw', 'value': 0, 'sellable': False, 'color': COL['river-gravel'], 'description': 'Pay dirt: steady colour in every pan, about 0.25 g per kg.'},
 {'id': 'gravel-high', 'name': 'High-grade gravel', 'looksLike': 'river-gravel', 'unit': 'kg', 'category': 'raw', 'value': 0, 'sellable': False, 'color': COL['river-gravel'], 'description': 'Rich placer gravel: flakes, pickers and the odd nugget, about 1.2 g per kg.'},
 {'id': 'black-sand', 'name': 'Black sand', 'unit': 'kg', 'category': 'raw', 'value': 0, 'sellable': False, 'color': COL['black-sand'], 'description': 'Heavy magnetite and garnet sand that settles where gold settles: about 3 g per kg, plus iron and garnets.'},
 {'id': 'clay', 'name': 'Clay', 'unit': 'kg', 'category': 'raw', 'value': 0, 'sellable': False, 'color': COL['clay'], 'requires': {'digPower': 2}, 'description': 'Sticky blue-grey clay: needs a shovel to dig and a long tom or trommel to break up. It often hides richer gravel beneath.'},
 {'id': 'rock', 'name': 'Rock', 'unit': 'kg', 'category': 'overburden', 'value': 0, 'sellable': False, 'color': COL['rock'], 'requires': {'rockPower': 1}, 'description': 'Weathered granite. Waste, unless it is in the way.'},
 {'id': 'quartz-ore', 'name': 'Quartz ore', 'unit': 'kg', 'category': 'raw', 'value': 1, 'color': COL['quartz-ore'], 'requires': {'rockPower': 1}, 'description': 'White quartz threaded with gold, about 2 g per kg. Needs a stamp mill.'},
 {'id': 'high-grade-ore', 'name': 'High-grade ore', 'unit': 'kg', 'category': 'raw', 'value': 30, 'color': COL['high-grade-ore'], 'requires': {'rockPower': 2}, 'description': 'Quartz so rich the gold shows in wires and leaves: about 25 g per kg. Needs a rock drill.'},
 {'id': 'gold-dust', 'name': 'Gold dust', 'unit': 'g', 'mass': 0.001, 'volume': 0.0001, 'category': 'product', 'value': 5, 'color': [1, 0.82, 0.3], 'description': 'Flakes and flour gold, cleaned and dried.'},
 {'id': 'gold-nuggets', 'name': 'Gold nuggets', 'unit': 'g', 'mass': 0.001, 'volume': 0.0001, 'category': 'product', 'value': 9, 'color': [1, 0.78, 0.22], 'description': 'Coarse gold. Collectors pay more than the assay weight.'},
 {'id': 'gold-concentrate', 'name': 'Gold concentrate', 'unit': 'kg', 'category': 'product', 'value': 350, 'color': [0.6, 0.5, 0.3], 'description': 'Milled ore concentrate, about 100 g of gold per kilogram. Refining it pays twice as much.'},
 {'id': 'refined-gold', 'name': 'Refined gold', 'unit': 'g', 'mass': 0.001, 'volume': 0.0001, 'category': 'product', 'value': 7.5, 'color': [1, 0.85, 0.35], 'description': 'Assay-grade bars, stamped with your mark.'},
 {'id': 'silver', 'name': 'Silver', 'unit': 'g', 'mass': 0.001, 'category': 'product', 'value': 0.12, 'description': 'Parted from the gold at the mill and the refinery.'},
 {'id': 'copper', 'name': 'Copper', 'unit': 'kg', 'category': 'product', 'value': 2, 'description': 'From the sulphides in the quartz.'},
 {'id': 'iron-concentrate', 'name': 'Iron concentrate', 'unit': 'kg', 'category': 'product', 'value': 0.05, 'description': 'Magnetite from black sand. The blacksmith in town buys it.'},
 {'id': 'gem-garnet', 'name': 'Garnets', 'unit': 'ct', 'mass': 0.0002, 'category': 'product', 'value': 1, 'description': 'Little wine-red crystals from black sand.'},
 {'id': 'gem-sapphire', 'name': 'Sapphires', 'unit': 'ct', 'mass': 0.0002, 'category': 'product', 'value': 20, 'description': 'Blue pebbles at the bottom of the richest pans.'},
 {'id': 'gem-quartz', 'name': 'Quartz crystals', 'unit': 'ct', 'mass': 0.0002, 'category': 'product', 'value': 0.5, 'description': 'Clear points from the veins.'},
 {'id': 'gem-tourmaline', 'name': 'Tourmaline', 'unit': 'ct', 'mass': 0.0002, 'category': 'product', 'value': 40, 'description': 'Green and pink pencils, only in the richest ore.'},
 {'id': 'tailings', 'name': 'Tailings', 'unit': 'kg', 'category': 'byproduct', 'value': 0, 'sellable': False, 'description': 'What the washing left behind: about 2 g of gold per kilogram that a sluice can still catch, once.'},
 {'id': 'rich-tailings', 'name': 'Rich tailings', 'unit': 'kg', 'category': 'byproduct', 'value': 0, 'sellable': False, 'description': 'Mill tailings from high-grade ore, about 10 g per kilogram.'},
 {'id': 'waste-rock', 'name': 'Washed waste', 'unit': 'kg', 'category': 'byproduct', 'value': 0, 'sellable': False, 'description': 'Clean gravel and crushed rock, tipped on the spoil heap.'},
 # evidence: never sold, never consumed by recipes (validator: "keep")
 {'id': 'historical-coin', 'name': 'Coins of 1854', 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'Coins dated 1853 and 1854, from the Alder Creek camp.'},
 {'id': 'claim-documents', 'name': 'Claim documents', 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'The Alder Creek claim, and your family name on it.'},
 {'id': 'mineral-specimen', 'name': 'Rare mineral specimens', 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'Crystals no assayer can name.'},
 {'id': 'metallic-artifact', 'name': 'Unusual metallic artifacts', 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'Regular, woven, and warm to the touch.'},
 {'id': 'engraved-quartz', 'name': 'Engraved quartz fragments', 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': 'Quartz with a pattern no chisel made.'},
 {'id': 'survey-records', 'name': 'Historical survey records', 'unit': '', 'category': 'artifact', 'value': 0, 'sellable': False, 'keep': True, 'description': "The company surveyor's ledger, 1853 to 1854."},
]
for r in res:
    if r['id'] in GOLD: r['contains'] = {'gold': GOLD[r['id']]}
    if r.get('unit') == 'kg' and 'mass' not in r: r['mass'] = 1
J('resources.json', res)
NAME = {r['id']: r['name'] for r in res}

# ---------------------------------------------------------------- recipes
NUG = {'gravel-medium': 0.03, 'gravel-high': 0.14, 'black-sand': 0.08, 'clay': 0.02}
GEMS = {'gravel-high': ('gem-sapphire', 0.002), 'black-sand': ('gem-garnet', 0.06)}
# id, name, batch kg, seconds, recovery, energy per batch, priority, unlocking tech, also takes clay
METHODS = [
 ('pan', 'Pan', 2, 0.5, 0.60, 0, 1, None, False),
 ('rocker', 'Rocker box', 8, 1.0, 0.70, 0, 2, 'processing-rocker-box', False),
 ('sluice', 'Sluice box', 40, 1.6, 0.80, 0, 3, 'processing-sluice-box', False),
 ('longtom', 'Long tom', 120, 2.0, 0.85, 0, 4, 'processing-long-tom', True),
 ('trommel', 'Trommel', 500, 2.5, 0.90, 5, 5, 'processing-mechanical-trommel', True),
 ('centrifuge', 'Centrifugal concentrator', 2000, 3.0, 0.96, 16, 6, 'processing-centrifugal-concentrator', True),
]
r6 = lambda x: round(x, 6)
recipes, unlocks = [], {}
def wash(fid, rid, label, mat, B, dur, rec, energy, prio, tech, keep_tailings=True):
    c = GOLD[mat] * B; G = rec * c; nug = G * NUG.get(mat, 0); dust = G - nug
    out = {'gold-dust': r6(dust)}
    if nug > 0: out['gold-nuggets'] = r6(nug)
    lost = 0.0; rest = float(B)
    if keep_tailings:
        T = (1 - rec) * c / GOLD['tailings']; out['tailings'] = r6(T); rest -= T
    else: lost = c - G
    if mat == 'black-sand': out['iron-concentrate'] = r6(rest * 0.7); rest *= 0.3
    if mat in GEMS: g, k = GEMS[mat]; out[g] = r6(B * k * (0.5 + rec / 2))
    if keep_tailings: out['waste-rock'] = r6(rest)
    rc = {'id': rid, 'name': f'{label}: {NAME[mat].lower()}', 'facility': fid, 'inputs': {mat: B}, 'outputs': out, 'duration': dur, 'energy': energy, 'priority': prio}
    if lost > 0: rc['losses'] = {'gold': r6(lost)}
    if tech: rc['locked'] = True; unlocks.setdefault(tech, []).append(rid)
    recipes.append(rc)
for (mid, mname, B, dur, rec, en, prio, tech, clay) in METHODS:
    for mat in PLACER + (['clay'] if clay else []):
        wash('wash-station', f'wash-{mid}-{mat}', mname, mat, B, dur, rec, en, prio, tech)
# panning right in the creek: quick, but whatever the pan misses washes downstream (a declared loss)
for mat in PLACER: wash('pan', f'creek-pan-{mat}', 'Pan in the creek', mat, 2, 1.6, 0.60, 0, 1, None, keep_tailings=False)
# tailings can be caught once more; the rest is gone for good (declared)
for (mid, mname, B, dur, rec, en, prio, tech, mats) in [
        ('sluice', 'Sluice box', 40, 1.6, 0.5, 0, 2.5, 'processing-sluice-box', ['tailings']),
        ('centrifuge', 'Centrifugal concentrator', 1000, 3.0, 0.85, 12, 5.5, 'processing-centrifugal-concentrator', ['tailings', 'rich-tailings'])]:
    for t in mats:
        c = GOLD[t] * B; G = rec * c
        rid = f'rewash-{mid}-{t}'
        recipes.append({'id': rid, 'name': f'{mname}: rewash {NAME[t].lower()}', 'facility': 'wash-station', 'inputs': {t: B}, 'outputs': {'gold-dust': r6(G), 'waste-rock': B},
                        'losses': {'gold': r6(c - G)}, 'duration': dur, 'energy': en, 'priority': prio, 'locked': True})
        unlocks.setdefault(tech, []).append(rid)
def mill(rid, name, mat, B, rec, nug_share, tail_share, extras, dur, energy, prio, tech):
    c = GOLD[mat] * B; G = rec * c; nug = G * nug_share; conc = (G - nug) / 100
    tail_res = 'rich-tailings' if mat == 'high-grade-ore' else 'tailings'
    T = (c - G) * tail_share / GOLD[tail_res]; lost = (c - G) * (1 - tail_share)
    out = {}
    if nug > 0: out['gold-nuggets'] = r6(nug)
    out['gold-concentrate'] = r6(conc); out[tail_res] = r6(T); out.update(extras)
    mass_out = conc + T + sum(v for k, v in extras.items() if k in ('copper',))
    out['waste-rock'] = r6(max(0, B - mass_out))
    rc = {'id': rid, 'name': name, 'facility': 'ore-bin', 'inputs': {mat: B}, 'outputs': out, 'duration': dur, 'energy': energy, 'priority': prio, 'locked': True}
    if lost > 1e-9: rc['losses'] = {'gold': r6(lost)}
    unlocks.setdefault(tech, []).append(rid); recipes.append(rc)
mill('mill-quartz', 'Stamp mill: quartz ore', 'quartz-ore', 25, 0.75, 0, 1, {'silver': 3.75, 'copper': 0.075, 'gem-quartz': 0.25}, 0.4, 0.8, 2, 'processing-stamp-mill')
mill('mill-high-grade', 'Stamp mill: high-grade ore', 'high-grade-ore', 10, 0.8, 0.25, 1, {'silver': 8, 'gem-tourmaline': 0.05}, 0.5, 1.2, 3, 'processing-stamp-mill')
mill('mill-quartz-fine', 'Concentrator mill: quartz ore', 'quartz-ore', 100, 0.93, 0, 1, {'silver': 15, 'copper': 0.3, 'gem-quartz': 1}, 0.3, 1.8, 4, 'processing-centrifugal-concentrator')
mill('mill-high-grade-fine', 'Concentrator mill: high-grade ore', 'high-grade-ore', 40, 0.96, 0.2, 1, {'silver': 32, 'gem-tourmaline': 0.2}, 0.6, 3.6, 5, 'processing-centrifugal-concentrator')
recipes += [
 {'id': 'refine-concentrate', 'name': 'Refine concentrate', 'facility': 'refinery', 'inputs': {'gold-concentrate': 10}, 'outputs': {'refined-gold': 992, 'silver': 60, 'waste-rock': 9}, 'losses': {'gold': 8}, 'duration': 2, 'energy': 10, 'priority': 2},
 {'id': 'refine-dust', 'name': 'Refine gold dust', 'facility': 'refinery', 'inputs': {'gold-dust': 200}, 'outputs': {'refined-gold': 199}, 'losses': {'gold': 1}, 'duration': 1.5, 'energy': 6, 'priority': 1},
 {'id': 'spoil-topsoil', 'name': 'Spread topsoil', 'facility': 'spoil-heap', 'inputs': {'topsoil': 1}, 'outputs': {}, 'duration': 0},
 {'id': 'spoil-rock', 'name': 'Tip waste rock', 'facility': 'spoil-heap', 'inputs': {'rock': 1}, 'outputs': {}, 'duration': 0},
 {'id': 'spoil-waste', 'name': 'Tip washed waste', 'facility': 'spoil-heap', 'inputs': {'waste-rock': 1}, 'outputs': {}, 'duration': 0},
]
def balance(rc):
    cin = sum(q * GOLD.get(k, 0) for k, q in rc['inputs'].items())
    cout = sum(q * GOLD.get(k, 0) for k, q in rc['outputs'].items()) + rc.get('losses', {}).get('gold', 0)
    return cin, cout
for rc in recipes:
    a, b = balance(rc)
    if abs(a - b) > 1e-5 * max(1, a): raise SystemExit(f'unbalanced {rc["id"]}: in {a} out {b}')
FAC = [
 {'id': 'wash-station', 'name': 'Wash station', 'kind': 'processor', 'position': [-11, 0, 226], 'radius': 7, 'label': 'Wash station',
  'accepts': PLACER + ['clay', 'tailings', 'rich-tailings'], 'autoDeposit': True, 'auto': True, 'autoFromStorage': True, 'queue': 40, 'parallel': 1, 'parallelStat': 'washLines', 'speedStat': 'processingSpeed', 'sellFromHold': False,
  'description': 'Where the camp washes gravel for gold. Walk in with anything that might hold colour.'},
 {'id': 'pan', 'name': 'Your gold pan', 'kind': 'processor', 'accepts': PLACER, 'auto': True, 'queue': 8, 'speedStat': 'panSpeed', 'sellFromHold': False,
  'description': 'Pan right in the creek: stand by the water and press R. Quick, but what the pan misses washes away.'},
 {'id': 'ore-bin', 'name': 'Ore bin', 'kind': 'processor', 'position': [-4, 0, 252], 'radius': 7, 'accepts': ['quartz-ore', 'high-grade-ore'], 'autoDeposit': True, 'auto': True, 'queue': 10, 'parallel': 1, 'parallelStat': 'millLines', 'speedStat': 'processingSpeed', 'sellFromHold': True,
  'description': 'Hard-rock ore waits here. Once you build a stamp mill it is crushed and the gold caught on shaking tables; until then the assayer buys it raw.'},
 {'id': 'spoil-heap', 'name': 'Spoil heap', 'kind': 'processor', 'position': [30, 0, 252], 'radius': 7, 'accepts': ['topsoil', 'rock', 'waste-rock'], 'autoDeposit': True, 'auto': True, 'queue': 6, 'drawFromStorage': True, 'autoFromStorage': True, 'sellFromHold': False,
  'description': 'Dump topsoil and waste rock here.'},
 {'id': 'refinery', 'name': 'Refinery', 'kind': 'processor', 'position': [38, 0, 206], 'radius': 7, 'locked': True, 'accepts': ['gold-dust', 'gold-concentrate'], 'auto': True, 'autoFromStorage': True, 'queue': 6, 'speedStat': 'processingSpeed', 'sellFromHold': False,
  'description': 'Turns dust and concentrate into assay bars.'},
 {'id': 'assay-office', 'name': 'Assay office', 'kind': 'market', 'position': [6, 0, 207], 'radius': 6, 'label': 'Assay office',
  'sells': 'all', 'autoSell': ['gold-dust', 'gold-nuggets', 'gold-concentrate', 'refined-gold', 'silver', 'copper', 'iron-concentrate', 'gem-garnet', 'gem-sapphire', 'gem-quartz', 'gem-tourmaline'], 'autoSellKeepInputs': True,
  'description': 'Weighs your gold and pays cash on the spot.'},
 {'id': 'outfitter', 'name': 'Outfitter', 'kind': 'processor', 'position': [24, 0, 214], 'radius': 5, 'opensPanel': 'shop', 'label': 'Outfitter', 'description': 'Tools, transport and instruments.'},
 {'id': 'noticeboard', 'name': 'Noticeboard', 'kind': 'processor', 'position': [12, 0, 226], 'radius': 3.5, 'opensPanel': 'goals', 'description': 'Notices, claims and wanted posters.'},
 {'id': 'map-table', 'name': 'Map table', 'kind': 'processor', 'position': [21, 0, 230], 'radius': 3.5, 'opensPanel': 'survey', 'description': 'Your survey map and sample log.'},
]
J('recipes.json', {'facilities': FAC, 'recipes': recipes})

# ---------------------------------------------------------------- technology
tracks = [
 {'id': 'extraction', 'name': 'Digging tools', 'ladder': True, 'icon': 'tool'},
 {'id': 'transport', 'name': 'Hauling', 'ladder': True, 'icon': 'carry'},
 {'id': 'survey', 'name': 'Prospecting instruments', 'ladder': True, 'icon': 'sight'},
 {'id': 'processing', 'name': 'Processing', 'branch': True, 'icon': 'gear'},
 {'id': 'power', 'name': 'Power', 'branch': True, 'icon': 'gear'},
 {'id': 'automation', 'name': 'Crews and machines', 'branch': True, 'icon': 'scan'},
 {'id': 'camp', 'name': 'Camp and trade', 'branch': True, 'icon': 'feet'},
 {'id': 'science', 'name': 'Field science', 'branch': True, 'icon': 'glyph'},
]
nodes, equipment = [], []
def ladder(track, slot, items):
    prev = None
    for tier, it in enumerate(items):
        nid = f'{track}-{it["id"]}'
        equipment.append({'id': it['id'], 'name': it['name'], 'slot': slot, 'tier': tier, 'description': it['desc'], 'stats': it['stats'], **({'visual': it['visual']} if 'visual' in it else {})})
        n = {'id': nid, 'name': it['name'], 'description': it['desc'], 'track': track, 'tier': tier, 'cost': {'dollars': it.get('cost', 0)}, 'requires': ([prev] if prev else []) + it.get('requires', []), 'effects': [{'type': 'equip', 'item': it['id']}] + it.get('effects', [])}
        if it.get('locked'): n['locked'] = True
        if it.get('conditions'): n['conditions'] = it['conditions']
        nodes.append(n); prev = nid

ladder('extraction', 'tool', [
 {'id': 'gold-pan', 'name': 'Gold pan', 'desc': 'A steel pan. You can scoop loose gravel and sand with it.', 'stats': {'extractionAmount': 1, 'extractionInterval': 0.42, 'extractionRadius': 0.6, 'reach': 3.3, 'digPower': 0, 'rockPower': 0}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 0, 'sound': 'scoop', 'particleCount': 6, 'particleScale': 0.05}},
 {'id': 'hand-trowel', 'name': 'Hand trowel', 'cost': 12, 'desc': 'A proper scoop: twice the gravel per dig.', 'stats': {'extractionAmount': 2, 'extractionInterval': 0.4, 'extractionRadius': 0.6, 'reach': 3.3, 'digPower': 1, 'rockPower': 0}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 1, 'sound': 'scoop', 'particleCount': 8, 'particleScale': 0.05}},
 {'id': 'prospector-shovel', 'name': "Prospector's shovel", 'cost': 110, 'desc': 'A long-handled shovel. Digs five kilos at a time and cuts through clay.', 'stats': {'extractionAmount': 5, 'extractionInterval': 0.5, 'extractionRadius': 0.8, 'reach': 3.6, 'digPower': 2, 'rockPower': 0}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 2, 'sound': 'shovel', 'particleCount': 10, 'particleScale': 0.06}},
 {'id': 'pickaxe-shovel', 'name': 'Pickaxe and shovel', 'cost': 4000, 'desc': 'Breaks weathered rock and quartz: your first hard-rock tool.', 'stats': {'extractionAmount': 9, 'extractionInterval': 0.55, 'extractionRadius': 0.9, 'reach': 3.6, 'digPower': 3, 'rockPower': 1}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 3, 'sound': 'pick', 'particleCount': 12, 'particleScale': 0.07}},
 {'id': 'powered-auger', 'name': 'Powered auger', 'cost': 28000, 'desc': 'A petrol auger that chews 25 kg a bite out of anything short of solid ore.', 'stats': {'extractionAmount': 25, 'extractionInterval': 0.4, 'extractionRadius': 1.2, 'reach': 4, 'digPower': 3, 'rockPower': 1}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 4, 'sound': 'auger', 'loop': 'motor', 'loopGain': 0.12, 'particleCount': 16, 'particleScale': 0.07}},
 {'id': 'hydraulic-excavator', 'name': 'Hydraulic excavator', 'cost': 120000, 'desc': 'You sit in a cab now. A bucket the size of a bathtub.', 'stats': {'extractionAmount': 120, 'extractionInterval': 0.7, 'extractionRadius': 2.4, 'reach': 7.5, 'digPower': 4, 'rockPower': 1, 'eyeHeight': 2.7}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 5, 'sound': 'bucket', 'loop': 'diesel', 'loopGain': 0.14, 'particleCount': 22, 'particleScale': 0.12}},
 {'id': 'industrial-rock-drill', 'name': 'Industrial rock drill', 'cost': 600000, 'desc': 'A tracked drill rig with a breaker: opens up high-grade ore.', 'stats': {'extractionAmount': 220, 'extractionInterval': 0.5, 'extractionRadius': 2.4, 'reach': 7.5, 'digPower': 4, 'rockPower': 2, 'eyeHeight': 2.9}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 6, 'sound': 'drill', 'loop': 'drill', 'loopGain': 0.12, 'particleCount': 24, 'particleScale': 0.1}},
 {'id': 'heavy-mining-excavator', 'name': 'Heavy mining excavator', 'cost': 1600000, 'desc': 'A forty-tonne shovel that takes a tonne a scoop, rock and all.', 'stats': {'extractionAmount': 900, 'extractionInterval': 0.8, 'extractionRadius': 3.8, 'reach': 10, 'digPower': 5, 'rockPower': 2, 'eyeHeight': 3.6}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 7, 'sound': 'bucket', 'loop': 'diesel', 'loopGain': 0.16, 'particleCount': 30, 'particleScale': 0.16}},
 {'id': 'autonomous-rig', 'name': 'Autonomous excavation rig', 'cost': 6000000, 'desc': 'You point; it digs. Three tonnes a bite, guided by your survey.', 'stats': {'extractionAmount': 3000, 'extractionInterval': 0.8, 'extractionRadius': 5.5, 'reach': 13, 'digPower': 6, 'rockPower': 3, 'eyeHeight': 4.2}, 'visual': {'viewmodel': 'vm-gf-tool', 'tool': 8, 'sound': 'bucket', 'loop': 'hum', 'loopGain': 0.12, 'particleCount': 34, 'particleScale': 0.2}},
])
ladder('transport', 'carry', [
 {'id': 'small-sack', 'name': 'Small sack', 'desc': 'A canvas sack. Holds 8 kg of gravel.', 'stats': {'capacity': 8, 'movementSpeed': 5}},
 {'id': 'bucket', 'name': 'Bucket', 'cost': 18, 'desc': 'A tin bucket: 20 kg.', 'stats': {'capacity': 20, 'movementSpeed': 5}, 'visual': {'ride': 'carry-bucket'}},
 {'id': 'backpack', 'name': 'Pack frame', 'cost': 85, 'desc': 'A pack frame with two canvas bags: 45 kg, hands free.', 'stats': {'capacity': 45, 'movementSpeed': 5.2}, 'visual': {'ride': 'carry-backpack'}},
 {'id': 'wheelbarrow', 'name': 'Wheelbarrow', 'cost': 420, 'desc': '120 kg in an iron barrow. A little slower on rough ground.', 'stats': {'capacity': 120, 'movementSpeed': 4.9}, 'visual': {'ride': 'carry-wheelbarrow'}},
 {'id': 'handcart', 'name': 'Handcart', 'cost': 1900, 'desc': 'Two big wheels and a tray: 300 kg.', 'stats': {'capacity': 300, 'movementSpeed': 5.2}, 'visual': {'ride': 'carry-handcart'}},
 {'id': 'mule-cart', 'name': 'Mule and cart', 'cost': 8500, 'desc': 'Jenny the mule pulls 900 kg and walks faster than you.', 'stats': {'capacity': 900, 'movementSpeed': 6.5}, 'visual': {'ride': 'carry-mule-cart', 'footsteps': True}},
 {'id': 'minecart', 'name': 'Minecart', 'cost': 34000, 'desc': 'A steel minecart on a portable track: three tonnes.', 'stats': {'capacity': 3000, 'movementSpeed': 7}, 'visual': {'ride': 'carry-minecart', 'loop': 'rails'}},
 {'id': 'utility-vehicle', 'name': 'Utility vehicle', 'cost': 150000, 'desc': 'A six-wheeled runabout with a tipping bed: eight tonnes, and quick.', 'stats': {'capacity': 8000, 'movementSpeed': 11, 'vehicle': 1}, 'visual': {'ride': 'carry-utility', 'loop': 'engine', 'bob': 0}},
 {'id': 'dump-truck', 'name': 'Dump truck', 'cost': 650000, 'desc': 'Twenty-five tonnes and a view from the cab.', 'stats': {'capacity': 25000, 'movementSpeed': 13, 'vehicle': 1}, 'visual': {'ride': 'carry-dump-truck', 'loop': 'diesel', 'bob': 0}},
 {'id': 'autonomous-hauler', 'name': 'Autonomous haul truck', 'cost': 2600000, 'desc': 'Eighty tonnes that follow you around and never complain.', 'stats': {'capacity': 80000, 'movementSpeed': 16, 'vehicle': 1}, 'visual': {'ride': 'carry-hauler', 'loop': 'hum', 'bob': 0}},
])
for e in equipment:
    if e['slot'] == 'carry' and e['id'] != 'small-sack' and 'visual' not in e: e['visual'] = {}
ladder('survey', 'survey', [
 {'id': 'visual-inspection', 'name': 'Visual inspection', 'desc': 'Your own eyes. Press Q to look closely at the ground: you will learn the material, and guess at the gold.', 'stats': {'surveyAccuracy': 1.1, 'surveyRadius': 0, 'surveyDepth': 0.25, 'sampleTime': 1.0, 'surveyReport': 0}},
 {'id': 'test-pan', 'name': 'Test pan', 'cost': 8, 'desc': 'Swirl a handful of ground in your pan: a fair idea of the grade of the top layer.', 'stats': {'surveyAccuracy': 0.5, 'surveyRadius': 0, 'surveyDepth': 0.45, 'sampleTime': 1.6, 'surveyReport': 1}},
 {'id': 'sample-kit', 'name': 'Geological sample kit', 'cost': 55, 'desc': 'Bags, a hand auger and a sieve: samples a metre deep and three cells wide, and tells you how thick the pay layer is.', 'stats': {'surveyAccuracy': 0.4, 'surveyRadius': 1, 'surveyDepth': 1.0, 'sampleTime': 1.4, 'surveyReport': 2}},
 {'id': 'assay-kit', 'name': 'Assay equipment', 'cost': 320, 'desc': 'Scales, a blowpipe and acids: grades you can trust, and the minerals in the sample.', 'stats': {'surveyAccuracy': 0.22, 'surveyRadius': 1, 'surveyDepth': 1.0, 'sampleTime': 1.2, 'surveyReport': 3}},
 {'id': 'metal-detector', 'name': 'Metal detector', 'cost': 1400, 'desc': 'Sweeps the ground as you walk and chirps over coarse gold. Everything you walk over is logged.', 'stats': {'surveyAccuracy': 0.22, 'surveyRadius': 1, 'surveyDepth': 1.0, 'sampleTime': 1.1, 'surveyReport': 3, 'detector': 1}},
 {'id': 'core-drill', 'name': 'Core sampling drill', 'cost': 7500, 'locked': True, 'desc': 'Pulls a four-metre core: every layer down to bedrock, measured.', 'stats': {'surveyAccuracy': 0.18, 'surveyRadius': 1, 'surveyDepth': 4, 'sampleTime': 1.4, 'surveyReport': 4, 'detector': 1}},
 {'id': 'survey-instruments', 'name': 'Geological survey instruments', 'cost': 60000, 'desc': 'Theodolite, soil geochemistry and a plane table: each survey covers a 20-metre square.', 'stats': {'surveyAccuracy': 0.18, 'surveyRadius': 3, 'surveyDepth': 3, 'sampleTime': 1.4, 'surveyReport': 4, 'detector': 1}},
 {'id': 'ground-radar', 'name': 'Ground-penetrating radar', 'cost': 220000, 'desc': 'Sees six metres down, through rock, and shows what does not belong there.', 'stats': {'surveyAccuracy': 0.15, 'surveyRadius': 5, 'surveyDepth': 6, 'sampleTime': 1.2, 'surveyReport': 4, 'detector': 2, 'gpr': 1, 'gprRange': 90}},
 {'id': 'survey-drone', 'name': 'Automated survey drone', 'cost': 420000, 'desc': 'Two drones that map the valley on their own, cell by cell.', 'stats': {'surveyAccuracy': 0.15, 'surveyRadius': 5, 'surveyDepth': 6, 'sampleTime': 1.0, 'surveyReport': 4, 'detector': 2, 'gpr': 1, 'gprRange': 90}, 'effects': [{'type': 'add-agent', 'agent': 'survey-drone', 'count': 2}]},
])
# processing, power, machines, camp and science: a branching tree
def node(id, name, track, cost, desc, effects, requires=(), **kw):
    n = {'id': id, 'name': name, 'description': desc, 'track': track, 'cost': {'dollars': cost}, 'requires': list(requires), 'effects': effects}
    n.update(kw); nodes.append(n)
def unl(tech): return [{'type': 'unlock-recipe', 'id': r} for r in unlocks.get(tech, [])]
node('processing-rocker-box', 'Rocker box', 'processing', 55, 'A cradle you rock by hand: 70% of the gold instead of 60%, and four times the throughput of a pan.', unl('processing-rocker-box'), tier=1)
node('processing-sluice-box', 'Sluice box', 'processing', 420, 'Riffles and a stream of water: 80% recovery, 25 kg a second, and it can rewash your old tailings once.', unl('processing-sluice-box'), ['processing-rocker-box'], tier=2)
node('processing-long-tom', 'Long tom', 'processing', 2800, 'A long trough that breaks up clay: 85% recovery and clay is worth washing.', unl('processing-long-tom'), ['processing-sluice-box'], tier=3)
node('processing-stamp-mill', 'Stamp mill', 'processing', 14000, 'Iron stamps crush quartz ore; shaking tables catch the gold. Needs steam power.', unl('processing-stamp-mill'), ['processing-long-tom', 'power-steam-engine'], tier=4)
node('processing-mechanical-trommel', 'Mechanical trommel', 'processing', 24000, 'A rotating screen drum: 90% recovery at 200 kg a second. Needs steam power.', unl('processing-mechanical-trommel'), ['processing-long-tom', 'power-steam-engine'], tier=4)
node('processing-refinery', 'Industrial refinery', 'processing', 75000, 'Turns dust and concentrate into assay bars worth half again as much.', [{'type': 'unlock-facility', 'id': 'refinery'}], ['processing-stamp-mill'], tier=5)
node('processing-centrifugal-concentrator', 'Centrifugal concentrator', 'processing', 260000, '96% recovery at two tonnes a batch; also mills ore finer and rewashes rich tailings.', unl('processing-centrifugal-concentrator'), ['processing-mechanical-trommel', 'power-hydro-plant'], tier=6)
node('processing-wash-line', 'Another wash line', 'processing', 2400, 'One more line at the wash station, so two kinds of gravel wash at once.', [{'type': 'add-stat', 'stat': 'washLines', 'value': 1}], ['processing-sluice-box'], repeatable=True, maxLevel=4, costScale=3.2, tier=3)
node('processing-mill-line', 'Another battery of stamps', 'processing', 30000, 'Mill quartz and high-grade ore at the same time.', [{'type': 'add-stat', 'stat': 'millLines', 'value': 1}], ['processing-stamp-mill'], repeatable=True, maxLevel=2, costScale=4, tier=5)
node('power-steam-engine', 'Steam engine', 'power', 7000, 'A wood-fired engine shed: power for machinery.', [{'type': 'add-stat', 'stat': 'energyGeneration', 'value': 12}, {'type': 'add-stat', 'stat': 'energyCapacity', 'value': 300}], ['processing-sluice-box'], tier=1)
node('power-hydro-plant', 'Water wheel and dynamo', 'power', 85000, 'A flume from the falls turns a great wheel: five times the power.', [{'type': 'add-stat', 'stat': 'energyGeneration', 'value': 60}, {'type': 'add-stat', 'stat': 'energyCapacity', 'value': 1500}], ['power-steam-engine'], tier=2)
node('power-grid', 'Electric grid', 'power', 700000, 'A power line over the pass: power for every machine you can build.', [{'type': 'add-stat', 'stat': 'energyGeneration', 'value': 400}, {'type': 'add-stat', 'stat': 'energyCapacity', 'value': 8000}], ['power-hydro-plant'], tier=3)
node('automation-hired-prospector', 'Hire a prospector', 'automation', 180, 'Old Wen test-pans the valley for you and logs every result on your survey map.', [{'type': 'add-agent', 'agent': 'hired-prospector'}], ['survey-test-pan'], repeatable=True, maxLevel=3, costScale=3, tier=1)
node('automation-hired-miner', 'Hire a miner', 'automation', 750, 'A miner digs placer gravel, strips the topsoil off it and carries 80 kg a trip to the wash station.', [{'type': 'add-agent', 'agent': 'hired-miner'}], ['transport-bucket'], repeatable=True, maxLevel=8, costScale=1.55, tier=1)
node('automation-pack-mule', 'Mule team', 'automation', 4200, 'A muleskinner and his mule: digs and hauls 400 kg a trip.', [{'type': 'add-agent', 'agent': 'pack-mule'}], ['automation-hired-miner', 'transport-wheelbarrow'], repeatable=True, maxLevel=6, costScale=1.6, tier=2)
node('automation-survey-office', 'Survey office', 'automation', 2500, 'Your crews read your survey map: send them to the richest ground you know of, or to an area you choose.', [{'type': 'ability', 'id': 'survey-office', 'label': 'Crews can target known deposits'}, {'type': 'add-stat', 'stat': 'agentSurvey', 'value': 1}], ['automation-hired-miner', 'survey-sample-kit'], tier=2)
node('automation-mechanical-sluice', 'Mechanical sluice', 'automation', 6500, 'A pump-fed sluice that never stops: the wash station works half again as fast.', [{'type': 'multiply-stat', 'stat': 'processingSpeed', 'value': 1.5}], ['processing-sluice-box', 'power-steam-engine'], tier=2)
node('automation-dredge', 'Automated dredge', 'automation', 45000, 'A floating dredge that sucks gravel off the river bed, a tonne and a half a trip.', [{'type': 'add-agent', 'agent': 'dredge'}], ['automation-mechanical-sluice', 'processing-long-tom'], repeatable=True, maxLevel=4, costScale=1.7, tier=3)
node('automation-excavator', 'Automated excavator', 'automation', 140000, 'A self-driving excavator: digs anything short of high-grade ore, four tonnes a trip.', [{'type': 'add-agent', 'agent': 'auto-excavator'}], ['automation-dredge', 'extraction-hydraulic-excavator'], repeatable=True, maxLevel=6, costScale=1.6, tier=4)
node('automation-haul-trucks', 'Haul trucks', 'automation', 220000, 'Trucks shuttle for every machine: they carry 2.5 times as much and travel faster.', [{'type': 'multiply-stat', 'stat': 'agentCapacity', 'value': 2.5}, {'type': 'multiply-stat', 'stat': 'agentSpeed', 'value': 1.3}], ['automation-excavator'], tier=4)
node('automation-mobile-plant', 'Mobile processing plant', 'automation', 520000, 'A plant on tracks beside the wash station: two more lines and twice the speed.', [{'type': 'add-stat', 'stat': 'washLines', 'value': 2}, {'type': 'multiply-stat', 'stat': 'processingSpeed', 'value': 2}], ['processing-centrifugal-concentrator', 'automation-haul-trucks'], tier=5)
node('automation-ore-drills', 'Autonomous ore drills', 'automation', 900000, 'Drill rigs that mine quartz and high-grade ore for the stamp mill on their own.', [{'type': 'add-agent', 'agent': 'ore-drill'}], ['automation-excavator', 'extraction-industrial-rock-drill'], repeatable=True, maxLevel=3, costScale=1.5, tier=5)
node('automation-integrated-operation', 'Integrated autonomous operation', 'automation', 2600000, 'One control room for every machine: they dig, haul and process twice as fast, day and night.', [{'type': 'multiply-stat', 'stat': 'agentRate', 'value': 2}, {'type': 'multiply-stat', 'stat': 'agentYield', 'value': 1.5}, {'type': 'multiply-stat', 'stat': 'agentSpeed', 'value': 1.4}, {'type': 'set-flag', 'flag': 'integrated-operation', 'label': 'Machines run themselves'}], ['automation-mobile-plant', 'automation-ore-drills', 'power-grid'], tier=6)
node('camp-tin-roof', 'Better scales', 'camp', 140, 'The assayer re-weighs fairly once you know the trade: +10% on everything you sell.', [{'type': 'multiply-stat', 'stat': 'sellPrice', 'value': 1.1}], ['transport-bucket'], tier=1)
node('camp-boots', 'Hobnail boots', 'camp', 260, 'Sure footing on wet stones: walk 15% faster.', [{'type': 'multiply-stat', 'stat': 'movementSpeed', 'value': 1.15}], ['transport-bucket'], tier=1)
node('camp-cookhouse', 'Cookhouse', 'camp', 3200, 'Fed crews work harder: machines and crews dig 25% faster.', [{'type': 'multiply-stat', 'stat': 'agentRate', 'value': 1.25}], ['automation-hired-miner'], tier=2)
node('camp-bunkhouse', 'Bunkhouse', 'camp', 12000, 'Room for a bigger crew: every crew member carries 50% more.', [{'type': 'multiply-stat', 'stat': 'agentCapacity', 'value': 1.5}], ['camp-cookhouse'], tier=3)
node('camp-mint-contract', 'Mint contract', 'camp', 90000, 'The San Francisco mint takes your bars direct: +25% on everything you sell.', [{'type': 'multiply-stat', 'stat': 'sellPrice', 'value': 1.25}], ['processing-refinery'], tier=4)
node('camp-restore-settlement', 'Rebuild Alder Creek', 'camp', 240000, 'Carpenters, lumber and a wagon road: raise the settlement on its old foundations, for your crews and their families.', [{'type': 'set-flag', 'flag': 'settlement-restored', 'label': 'The settlement lives again'}, {'type': 'multiply-stat', 'stat': 'agentRate', 'value': 1.2}], [], conditions={'discovery': 'settlement-ruins', 'state': 'investigated', 'label': 'Find the lost settlement'}, tier=4)
node('science-reading-the-river', 'Reading the river', 'science', 600, "Hartley's notes on where gold settles: your samples are 25% more accurate and cover more ground.", [{'type': 'multiply-stat', 'stat': 'surveyAccuracy', 'value': 0.75}, {'type': 'add-stat', 'stat': 'surveyRadius', 'value': 1}], [], locked=True, tier=1)
node('science-microscopy', 'Ore microscopy', 'science', 60000, 'Polished sections and a good microscope: what is the metal in the white quartz?', [{'type': 'set-flag', 'flag': 'microscopy', 'label': 'Analyse the vein samples'}], ['survey-assay-kit'], locked=True, tier=2)
node('science-crystallography', 'X-ray crystallography', 'science', 250000, 'A diffraction camera from Berkeley. The lattice in the vein metal is not a mineral.', [{'type': 'set-flag', 'flag': 'crystallography', 'label': 'Read the lattice'}], ['science-microscopy'], locked=True, tier=3)
# one knob for the mid and late game: everything past the first few minutes is scaled by COST_SCALE
COST_SCALE = 0.35
for n in nodes:
    c = n['cost'].get('dollars', 0)
    if c >= 300: n['cost']['dollars'] = int(round(c * COST_SCALE, -1 if c * COST_SCALE < 10000 else -2))
J('technology.json', {'tracks': tracks, 'nodes': nodes, 'equipment': equipment})

# ---------------------------------------------------------------- automation
PL = PLACER
agents = [
 {'id': 'hired-prospector', 'name': 'Hired prospector', 'description': 'Test-pans unsurveyed ground and logs it on your map.', 'home': 'map-table', 'movement': 'ground', 'speed': 3.4, 'capacity': 1,
  'behavior': 'survey', 'survey': {'accuracy': 0.45, 'radius': 0, 'depth': 0.6, 'time': 6, 'range': 220}, 'asset': 'agent-prospector'},
 {'id': 'hired-miner', 'name': 'Hired miner', 'description': 'Digs placer gravel and carries it to the wash station.', 'home': 'wash-station', 'movement': 'ground', 'speed': 4, 'capacityMass': 80,
  'extraction': {'amount': 8, 'interval': 0.8, 'radius': 0.8}, 'capabilities': {'digPower': 2}, 'resources': PL + ['clay'], 'overburden': ['topsoil'], 'range': 260, 'asset': 'agent-miner'},
 {'id': 'pack-mule', 'name': 'Mule team', 'description': 'A muleskinner digs, the mule carries 400 kg.', 'home': 'wash-station', 'movement': 'ground', 'speed': 3.6, 'capacityMass': 400,
  'extraction': {'amount': 14, 'interval': 0.8, 'radius': 1}, 'capabilities': {'digPower': 2}, 'resources': PL + ['clay'], 'overburden': ['topsoil'], 'range': 320, 'asset': 'agent-mule'},
 {'id': 'dredge', 'name': 'Automated dredge', 'description': 'Works the river bed only.', 'home': 'wash-station', 'movement': 'ground', 'speed': 5, 'capacityMass': 1500, 'waterOnly': True,
  'extraction': {'amount': 80, 'interval': 0.6, 'radius': 1.6}, 'capabilities': {'digPower': 3}, 'resources': PL + ['clay'], 'range': 360, 'targeting': 'richest', 'asset': 'agent-dredge'},
 {'id': 'auto-excavator', 'name': 'Automated excavator', 'description': 'Strips overburden and digs placer gravel and clay.', 'home': 'wash-station', 'movement': 'ground', 'speed': 8, 'capacityMass': 4000,
  'extraction': {'amount': 200, 'interval': 0.8, 'radius': 2.4}, 'capabilities': {'digPower': 4, 'rockPower': 1}, 'resources': PL + ['clay'], 'overburden': ['topsoil', 'rock'], 'range': 420, 'targeting': 'richest', 'asset': 'agent-excavator'},
 {'id': 'ore-drill', 'name': 'Autonomous ore drill', 'description': 'Mines quartz and high-grade ore for the stamp mill.', 'home': 'ore-bin', 'movement': 'ground', 'speed': 8, 'capacityMass': 6000,
  'extraction': {'amount': 400, 'interval': 0.8, 'radius': 2.4}, 'capabilities': {'digPower': 4, 'rockPower': 2}, 'resources': ['quartz-ore', 'high-grade-ore'], 'overburden': ['topsoil', 'rock', 'river-sand', 'gravel-low', 'clay'], 'range': 460, 'targeting': 'richest', 'asset': 'agent-drill'},
 {'id': 'survey-drone', 'name': 'Survey drone', 'description': 'Maps unsurveyed ground with radar from the air.', 'home': 'map-table', 'movement': 'air', 'cruise': 9, 'speed': 14, 'capacity': 1,
  'behavior': 'survey', 'survey': {'accuracy': 0.18, 'radius': 4, 'depth': 5, 'time': 2.5, 'range': 600}, 'energy': {'capacity': 240, 'drain': 1, 'recharge': 12}, 'asset': 'agent-survey-drone'},
]
J('automation.json', {'agents': agents})
print(len(res), 'resources,', len(recipes), 'recipes,', len(nodes), 'technologies,', len(agents), 'machines')
